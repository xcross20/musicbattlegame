import os
import json
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from ytmusicapi import YTMusic
from openai import OpenAI

DIST_DIR = os.path.join(os.path.dirname(__file__), "..", "dist")

app = Flask(__name__, static_folder=DIST_DIR, static_url_path="")
CORS(app)

yt = YTMusic()

API_KEY = os.environ.get("OPENAI_API_KEY") or os.environ.get("AI_INTEGRATIONS_OPENAI_API_KEY")
BASE_URL = os.environ.get("OPENAI_BASE_URL") or os.environ.get("AI_INTEGRATIONS_OPENAI_BASE_URL")
MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")

openai_client = None
if API_KEY:
    kwargs = {"api_key": API_KEY}
    if BASE_URL:
        kwargs["base_url"] = BASE_URL
    openai_client = OpenAI(**kwargs)


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({
        "status": "ok",
        "judge": bool(openai_client),
        "model": MODEL if openai_client else None,
    })


@app.route("/api/search", methods=["GET"])
def search_songs():
    query = request.args.get("q", "")
    if not query:
        return jsonify([])

    try:
        results = yt.search(query, filter="videos", limit=8)[:8]
        mapped = []
        for item in results:
            video_id = item.get("videoId", "")
            title = item.get("title", "")
            artists = ", ".join(a.get("name", "") for a in item.get("artists", []) if a.get("name"))
            thumbnails = item.get("thumbnails", [])
            thumb_url = thumbnails[-1]["url"] if thumbnails else ""
            year = item.get("year")
            try:
                year_int = int(year) if year else None
            except (TypeError, ValueError):
                year_int = None

            mapped.append({
                "videoId": video_id,
                "title": title,
                "artist": artists,
                "thumbnail": thumb_url,
                "year": year_int,
            })
        return jsonify(mapped)
    except Exception as e:
        print(f"Search error: {e}")
        return jsonify([])


JUDGE_SYSTEM = (
    "You are the judge of a two-player music battle game. You are decisive, concise, and fair. "
    "You always answer with a single valid JSON object and nothing else."
)


def _year_hint(value):
    if value is None or value == "":
        return "unknown"
    return str(value)


@app.route("/api/ai-judge", methods=["POST"])
def ai_judge():
    if not openai_client:
        return jsonify({"error": "AI judge not available. Set OPENAI_API_KEY."}), 503

    data = request.get_json(silent=True) or {}
    prompt_text = data.get("promptText") or data.get("prompt") or data.get("category") or ""
    prompt_kind = data.get("promptKind", "")
    year_from = data.get("yearFrom")
    year_to = data.get("yearTo")
    hint = data.get("hint", "")
    song1 = data.get("song1", "")
    song2 = data.get("song2", "")
    song1_year = data.get("song1Year")
    song2_year = data.get("song2Year")
    player1_name = data.get("player1Name", "Player 1")
    player2_name = data.get("player2Name", "Player 2")

    if not prompt_text or not song1 or not song2:
        return jsonify({"error": "Missing prompt or songs"}), 400

    era_block = ""
    if year_from is not None and year_to is not None:
        era_block = f"""
RULE CHECK — this prompt names a year range ({year_from}–{year_to}):
Verify each song's original release year first.
A song released outside that range cannot win, no matter how famous it is.
A song 1–2 years outside the range is a weak fit, not an automatic zero.
Known release years (if provided): Song 1 = {_year_hint(song1_year)}; Song 2 = {_year_hint(song2_year)}.
If a year is unknown, use your own knowledge of the original recording.
"""
    hint_block = f"\nExtra guidance: {hint}\n" if hint else ""
    kind_block = f"Prompt type: {prompt_kind}\n" if prompt_kind else ""

    user_prompt = f"""PROMPT THE PLAYERS ANSWERED:
"{prompt_text}"
{kind_block}{hint_block}
Song 1 ({player1_name}): "{song1}"
Song 2 ({player2_name}): "{song2}"
{era_block}
SCORE each song 0–100 using only these four criteria:
- Prompt fit: 40. How directly the song answers this specific prompt.
- Cultural / emotional impact: 25. The feeling, weight, or cultural meaning it carries for this prompt.
- Recognition: 20. How well-known the song is; a song nobody knows cannot land with an audience.
- Creativity: 15. The risk and originality of the pick versus the obvious answer.

A song that does not exist, or a placeholder like "(no pick)", scores 0.
Fame alone does not answer the prompt. The only question is: which song better answered the prompt, and why?

Decide a winner. Higher score wins. If the scores are within 2 points, call it a tie.

Respond with valid JSON only:
{{
  "song1Score": 82,
  "song2Score": 76,
  "winner": "song1",
  "reason": "Song 1 fits the prompt more directly and has a stronger emotional payoff."
}}

winner must be one of: "song1", "song2", "tie".
reason is one or two sentences.
"""

    try:
        response = openai_client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": JUDGE_SYSTEM},
                {"role": "user", "content": user_prompt},
            ],
            response_format={"type": "json_object"},
            max_completion_tokens=2500,
        )
        result_text = response.choices[0].message.content or "{}"
        finish_reason = response.choices[0].finish_reason
        print(f"AI Judge finish={finish_reason} bytes={len(result_text)}")
        if not result_text.strip() or result_text.strip() == "{}":
            return jsonify({"error": "AI judge returned an empty verdict. Try again."}), 502
        result = json.loads(result_text)

        winner = result.get("winner")
        if winner not in ("song1", "song2", "tie"):
            s1 = result.get("song1Score", 0) or 0
            s2 = result.get("song2Score", 0) or 0
            winner = "song1" if s1 > s2 else "song2" if s2 > s1 else "tie"

        return jsonify({
            "song1Score": int(result.get("song1Score") or 0),
            "song2Score": int(result.get("song2Score") or 0),
            "winner": winner,
            "reason": result.get("reason") or "The judge did not explain.",
        })
    except Exception as e:
        print(f"AI Judge error: {e}")
        return jsonify({"error": f"AI judge failed: {str(e)}"}), 500


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path):
    if path and os.path.exists(os.path.join(DIST_DIR, path)):
        return send_from_directory(DIST_DIR, path)
    return send_from_directory(DIST_DIR, "index.html")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 3001))
    app.run(host="0.0.0.0", port=port)
