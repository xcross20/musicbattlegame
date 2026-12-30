"""Rank discovery metadata, not audio; a high match or eligibility isn't verified playback."""
import re
import unicodedata

_VARIANTS = {
    "instrumental", "karaoke", "cover", "remix", "live", "slowed", "reverb",
    "sped", "nightcore", "mashup", "reaction", "tutorial", "performance",
    "extended", "acoustic", "demo", "clean", "edit", "dance practice",
}

def words(text):
    return set(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold()))

def match_quality(query, row):
    query_words = words(query)
    title = row.get("title", "")
    fields = words(title + " " + row.get("artist", ""))
    title_words = words(title)
    variant = any(words(term) <= title_words and not words(term) <= query_words for term in _VARIANTS)
    if variant and query_words and query_words <= fields:
        return "variant"
    if query_words and query_words <= fields and query_words & title_words:
        return "close"
    return "other"

def rank_candidates(query, candidates):
    """Preserve input order to break ties; no guarantee of recording identity."""
    def key(row):
        quality = match_quality(query, row)
        fields = words(row.get("title", "") + " " + row.get("artist", ""))
        overlap = len(words(query) & fields)
        duration = row.get("durationSeconds")
        return (
            {"close": 0, "variant": 1, "other": 2}[quality],
            isinstance(duration, (int, float)) and duration < 30,
            row.get("embeddability") != "eligible",
            -overlap,
        )
    seen = set()
    unique = []
    for row in candidates:
        if row["videoId"] not in seen:
            seen.add(row["videoId"])
            unique.append({**row, "matchQuality": match_quality(query, row)})
    return sorted(unique, key=key)
