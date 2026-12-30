"""Official YouTube Data API metadata screening, never media retrieval.

Only uploader/platform metadata is examined. Even metadata-eligible videos
can fail in the actual player due to claims, playback policy or user region.
"""
from collections import OrderedDict, deque
from html import unescape
import re
import time
from threading import Lock
from urllib.parse import urlsplit

import requests

VIDEO_ID_RE = re.compile(r"[A-Za-z0-9_-]{11}\Z")
REGION_RE = re.compile(r"[A-Z]{2}\Z")
DURATION_RE = re.compile(r"P(?:(\d{1,3})D)?(?:T(?:(\d{1,4})H)?(?:(\d{1,4})M)?(?:(\d{1,4})S)?)?\Z")
BASE_URL = "https://www.googleapis.com/youtube/v3"


def valid_video_id(value):
    return isinstance(value, str) and VIDEO_ID_RE.fullmatch(value) is not None


def valid_region(value):
    return isinstance(value, str) and REGION_RE.fullmatch(value) is not None


def duration_seconds(value):
    if not isinstance(value, str):
        return None
    match = DURATION_RE.fullmatch(value)
    if not match or not any(part is not None for part in match.groups()):
        return None
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def safe_thumbnail(value):
    if not isinstance(value, str) or len(value) > 2048:
        return ""
    try:
        parsed = urlsplit(value)
        host = parsed.hostname
        if (parsed.scheme == "https" and host and not parsed.username and not parsed.password and
                (host == "ytimg.com" or host.endswith(".ytimg.com") or
                 host == "googleusercontent.com" or host.endswith(".googleusercontent.com"))):
            return value
    except ValueError:
        pass
    return ""


def thumbnail_url(thumbnails):
    if isinstance(thumbnails, list):
        items = list(reversed(thumbnails))
    elif isinstance(thumbnails, dict):
        items = [thumbnails.get(size) for size in ("maxres", "standard", "high", "medium", "default")]
    else:
        items = []
    for item in items:
        if isinstance(item, dict) and safe_thumbnail(item.get("url")):
            return item["url"]
    return ""


def _region_status(restriction, region):
    if restriction is None:
        return "eligible"
    if not isinstance(restriction, dict):
        return "unknown"
    for key in ("allowed", "blocked"):
        if key in restriction:
            values = restriction[key]
            if not isinstance(values, list) or not all(valid_region(value) for value in values):
                return "unknown"
    # An unknown listener region cannot establish access to country-limited uploads.
    if region is None:
        return "unknown" if "allowed" in restriction or restriction.get("blocked") else "eligible"
    # YouTube documents an empty allowed list as blocked everywhere, an
    # empty blocked list as allowed everywhere.
    if ("allowed" in restriction and region not in restriction["allowed"]) or region in restriction.get("blocked", []):
        return "blocked"
    return "eligible"


def classify_video(item, region):
    """Return a status and optional duration; never guess from search rank."""
    if not isinstance(item, dict):
        return ("unknown", None)
    status, content = item.get("status"), item.get("contentDetails")
    duration = duration_seconds(content.get("duration")) if isinstance(content, dict) else None
    if isinstance(status, dict):
        if (status.get("embeddable") is False or status.get("privacyStatus") == "private" or
                status.get("uploadStatus") in ("deleted", "failed", "rejected")):
            return ("blocked", duration)
    if isinstance(content, dict):
        rating = content.get("contentRating")
        if isinstance(rating, dict) and rating.get("ytRating") == "ytAgeRestricted":
            return ("blocked", duration)
        region_status = _region_status(content.get("regionRestriction"), region)
        if region_status == "blocked":
            return ("blocked", duration)
        if region_status == "unknown" or (rating is not None and not isinstance(rating, dict)):
            return ("unknown", duration)
    # Missing or malformed fields aren't proof of eligibility. A duration
    # of zero (e.g. upcoming/live content) also leaves the preview uncertain.
    if (not isinstance(status, dict) or not isinstance(content, dict) or
            status.get("embeddable") is not True or status.get("privacyStatus") not in ("public", "unlisted") or
            status.get("uploadStatus") not in (None, "processed") or not duration):
        return ("unknown", duration)
    return ("eligible", duration)


class YouTubeScreening:
    """Bounded metadata-only client. Limits/caches are process-local, not global.

    Two standard Gunicorn workers together use at most about 80 filtered
    search calls / rolling day and 2,000 metadata list calls / rolling day,
    absent worker restarts. The API project's quota remains authoritative.
    """

    def __init__(self, key=None, request_get=None, clock=None):
        self._key = key.strip() if isinstance(key, str) else ""
        self._get = request_get or requests.get
        self._clock = clock or time.monotonic
        self._lock = Lock()
        self._cache = OrderedDict()
        self._search_cache = OrderedDict()
        self._metadata_budget = deque()
        self._search_budget = deque()
        self._retry_after = {"videos": 0.0, "search": 0.0}

    @property
    def configured(self):
        return bool(self._key)

    def _cached(self, cache, key):
        with self._lock:
            entry = cache.get(key)
            if entry is not None:
                deadline, value = entry
                if deadline > self._clock():
                    cache.move_to_end(key)
                    return value
                del cache[key]
        return None

    def _remember(self, cache, key, value, ttl, maximum):
        with self._lock:
            cache[key] = (self._clock() + ttl, value)
            cache.move_to_end(key)
            while len(cache) > maximum:
                cache.popitem(last=False)

    def _allow(self, endpoint):
        now = self._clock()
        with self._lock:
            if now < self._retry_after[endpoint]:
                return False
            budget = self._search_budget if endpoint == "search" else self._metadata_budget
            while budget and now - budget[0] >= 86400:
                budget.popleft()
            limit, minute_limit = (40, 4) if endpoint == "search" else (1000, 40)
            if len(budget) >= limit or sum(now - value < 60 for value in budget) >= minute_limit:
                return False
            budget.append(now)
            return True

    def _request(self, endpoint, params):
        if not self.configured or not self._allow(endpoint):
            return None
        try:
            response = self._get(
                f"{BASE_URL}/{endpoint}",
                params={**params, "key": self._key},
                timeout=(3, 6),
                allow_redirects=False,
            )
            if response.status_code != 200:
                with self._lock:
                    self._retry_after[endpoint] = self._clock() + (300 if response.status_code in (401, 403, 429) else 30)
                return None
            data = response.json()
            if not isinstance(data, dict) or not isinstance(data.get("items"), list):
                return None
            return data["items"]
        except Exception:
            # Never include provider errors/request URLs (which may contain
            # the API key) in a client response or logs.
            with self._lock:
                self._retry_after[endpoint] = self._clock() + 30
            return None

    def screen(self, candidates, region):
        """Screen a bounded batch; exclude successful negative checks only."""
        unique = {}
        for candidate in candidates[:40]:
            if isinstance(candidate, dict) and valid_video_id(candidate.get("videoId")):
                unique.setdefault(candidate["videoId"], candidate)
        outcomes = {}
        missing = []
        for video_id in unique:
            # Include region in all positive and negative results.
            cached = self._cached(self._cache, (video_id, region)) if self.configured else None
            if cached is not None:
                outcomes[video_id] = cached
            else:
                missing.append(video_id)
        if missing and self.configured:
            result = self._request("videos", {
                "part": "status,contentDetails",
                "id": ",".join(missing),
                "fields": "items(id,status(embeddable,privacyStatus,uploadStatus),contentDetails(duration,regionRestriction,contentRating(ytRating)))",
            })
            if result is not None and all(isinstance(item, dict) and valid_video_id(item.get("id")) for item in result):
                items = {item["id"]: item for item in result}
                for video_id in missing:
                    # A successful, structurally valid list response that
                    # omits the requested ID is a negative availability check.
                    outcome = classify_video(items[video_id], region) if video_id in items else ("blocked", None)
                    outcomes[video_id] = outcome
                    self._remember(self._cache, (video_id, region), outcome, 60 if outcome[0] == "unknown" else 300, 1024)
        screened = []
        for video_id, candidate in unique.items():
            eligibility, duration = outcomes.get(video_id, ("unknown", None))
            if eligibility == "blocked":
                continue
            row = {**candidate, "embeddability": eligibility}
            # A source that wasn't the official metadata check is not proof.
            row.pop("durationSeconds", None)
            if duration is not None:
                row["durationSeconds"] = duration
            screened.append(row)
        # Eligible candidates first; within each group preserve search order.
        return sorted(screened, key=lambda row: row["embeddability"] != "eligible")

    def filtered_search(self, query, region):
        """Quota-limited official search for supplementary, user-selected versions."""
        if not self.configured:
            return []
        key = (" ".join(query.casefold().split()), region)
        cached = self._cached(self._search_cache, key)
        if cached is not None:
            return cached
        result = self._request("search", {
            "part": "snippet",
            "type": "video",
            "q": query,
            "maxResults": 8,
            "videoEmbeddable": "true",
            "videoSyndicated": "true",
            "regionCode": region,
            "fields": "items(id(videoId),snippet(title,thumbnails))",
        })
        if result is None:
            return []
        candidates = []
        for item in result:
            if not isinstance(item, dict) or not isinstance(item.get("id"), dict) or not isinstance(item.get("snippet"), dict):
                continue
            video_id = item["id"].get("videoId")
            title = item["snippet"].get("title")
            if not valid_video_id(video_id) or not isinstance(title, str) or not title.strip():
                continue
            # The raw title identifies this upload; the uploader's channel name
            # is not necessarily the song's artist, or upload date release year.
            candidates.append({
                "videoId": video_id, "title": unescape(title)[:240], "artist": "",
                "thumbnail": thumbnail_url(item["snippet"].get("thumbnails")), "year": None,
            })
        self._remember(self._search_cache, key, candidates, 600, 128)
        return candidates
