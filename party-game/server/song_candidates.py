"""Rank discovery metadata, not audio; a high match or eligibility isn't verified playback."""
import re
import unicodedata

_VARIANTS = {
    "instrumental", "karaoke", "cover", "remix", "live", "slowed", "reverb",
    "sped", "nightcore", "mashup", "reaction", "tutorial", "performance",
    "extended", "acoustic", "demo", "clean", "edit", "dance practice",
    "ringtone", "tribute", "reacts", "react", "performs", "halftime show",
    "marching band", "medley", "vs", "concert", "snippet", "shorts",
}

def words(text):
    folded = unicodedata.normalize("NFKD", text.casefold())
    folded = "".join(c for c in folded if not unicodedata.combining(c))
    folded = folded.replace("&", " and ").replace("’", "").replace("'", "")
    return set(re.findall(r"[^\W_]+", folded))

def match_quality(query, row):
    query_words = words(query)
    title = row.get("title", "")
    fields = words(title + " " + row.get("artist", ""))
    title_words = words(title)
    variant = any(words(term) <= fields and not words(term) <= query_words for term in _VARIANTS)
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
        query_words = words(query)
        title_words = words(row.get("title", ""))
        artist_words = words(row.get("artist", ""))
        # Prefer clean title + actual catalog artist metadata to a video
        # whose upload title merely contains the requested artist name.
        identity_rank = (0 if title_words and title_words <= query_words and artist_words and artist_words <= query_words
                         else 1 if title_words == query_words
                         else 2 if title_words and title_words <= query_words else 3)
        overlap = len(query_words & fields)
        duration = row.get("durationSeconds")
        return (
            {"close": 0, "variant": 1, "other": 2}[quality],
            isinstance(duration, (int, float)) and duration < 30,
            row.get("embeddability") != "eligible",
            identity_rank,
            -overlap,
        )
    seen = set()
    unique = []
    for row in candidates:
        if row["videoId"] not in seen:
            seen.add(row["videoId"])
            unique.append({**row, "matchQuality": match_quality(query, row)})
    return sorted(unique, key=key)


def recording_identity(text):
    """Normalize punctuation, accents and ampersands without losing word order."""
    folded = unicodedata.normalize("NFKD", text.casefold())
    folded = "".join(c for c in folded if not unicodedata.combining(c))
    folded = folded.replace("&", " and ").replace("’", "").replace("'", "")
    return tuple(re.findall(r"[^\W_]+", folded))


def same_recording_candidate(title, artist, row):
    # Search-word containment is deliberately insufficient for automatic alternatives.
    # Only exact catalog title and credited artist are accepted, never uploader
    # strings, covers or newly introduced variant modifiers. Metadata can still
    # misidentify an upload, and does not establish actual playback.
    wanted_title, wanted_artist = recording_identity(title), recording_identity(artist)
    return bool(wanted_title and wanted_artist and
                wanted_title == recording_identity(row.get("title", "")) and
                wanted_artist == recording_identity(row.get("artist", "")))
