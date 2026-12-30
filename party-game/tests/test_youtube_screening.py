"""Synthetic, metadata-only selection screening tests. No live provider calls."""
import importlib
import unittest
from unittest.mock import Mock, patch

from server.youtube_screening import YouTubeScreening, classify_video, duration_seconds
from server.song_candidates import match_quality, rank_candidates

api = importlib.import_module("server.app")


def candidate(video_id, title="Synthetic selection", artist="Synthetic artist"):
    return {
        "videoId": video_id, "title": title, "artists": [{"name": artist}],
        "year": "2001", "thumbnails": [{"url": f"https://i.ytimg.com/vi/{video_id}/default.jpg"}],
    }


def metadata(video_id, *, embeddable=True, privacy="public", upload="processed",
             duration="PT3M30S", restriction=None, rating=None):
    content = {"duration": duration}
    if restriction is not None:
        content["regionRestriction"] = restriction
    if rating is not None:
        content["contentRating"] = rating
    return {
        "id": video_id,
        "status": {"embeddable": embeddable, "privacyStatus": privacy, "uploadStatus": upload},
        "contentDetails": content,
    }


def official(video_id, title="Synthetic alternative &amp; version"):
    return {
        "id": {"videoId": video_id},
        "snippet": {"title": title, "thumbnails": {"default": {"url": f"https://i.ytimg.com/vi/{video_id}/default.jpg"}}},
    }


def response(items=None, code=200, body=None):
    obj = Mock()
    obj.status_code = code
    obj.json.return_value = body if body is not None else {"items": items or []}
    return obj


class ClassificationTests(unittest.TestCase):
    def test_duration_parser(self):
        for raw, expected in (("PT42S", 42), ("PT3M", 180), ("PT1H2M3S", 3723),
                              ("P1DT2H", 93600), ("PT0S", 0), ("bad", None), (None, None), ("PT", None)):
            with self.subTest(raw=raw):
                self.assertEqual(duration_seconds(raw), expected)

    def test_variant_search_is_intent_sensitive_and_short_candidates_rank_lower(self):
        row = {"title": "Solar Flare (remix)", "artist": "Example Artist"}
        self.assertEqual(match_quality("Solar Flare Example Artist", row), "variant")
        self.assertEqual(match_quality("Solar Flare Example Artist remix", row), "close")
        ranks = rank_candidates("Solar Flare", [
            {**row, "videoId": "testVideo01", "durationSeconds": 210, "embeddability": "eligible"},
            {"title": "Solar Flare", "artist": "Example Artist", "videoId": "testVideo02", "durationSeconds": 19, "embeddability": "eligible"},
            {"title": "Solar Flare", "artist": "Example Artist", "videoId": "testVideo03", "durationSeconds": 210, "embeddability": "eligible"},
        ])
        self.assertEqual([r["videoId"] for r in ranks], ["testVideo03", "testVideo02", "testVideo01"])

    def test_artist_punctuation_and_credit_rank_original_above_medley_and_tribute(self):
        rows = [
            {"title": "September, Set The Scene", "artist": "Earth Wind and Fire cover tribute", "videoId": "testVideo01"},
            {"title": "September", "artist": "Earth, Wind & Fire", "videoId": "testVideo02"},
            {"title": "Earth Wind and Fire: September", "artist": "A concert upload", "videoId": "testVideo03"},
            {"title": "Earth Wind and Fire - September", "artist": "Some channel", "videoId": "testVideo04"},
        ]
        rows = [{**r, "embeddability":"eligible", "durationSeconds": 215} for r in rows]
        ranked = rank_candidates("September Earth Wind and Fire", rows)
        self.assertEqual([r["videoId"] for r in ranked], ["testVideo02", "testVideo04", "testVideo03", "testVideo01"])
        self.assertEqual(ranked[0]["matchQuality"], "close")
        self.assertEqual(ranked[2]["matchQuality"], "variant")
        self.assertEqual(match_quality("Cafe del Mar", {"title":"Café del Mar", "artist":""}), "close")

    def test_privacy_embeddability_age_live_and_region(self):
        for kwargs, expected in (
            ({}, "eligible"), ({"privacy": "unlisted"}, "eligible"),
            ({"embeddable": False}, "blocked"), ({"privacy": "private"}, "blocked"),
            ({"upload": "deleted"}, "blocked"), ({"upload": "uploaded"}, "unknown"),
            ({"rating": {"ytRating": "ytAgeRestricted"}}, "blocked"),
            ({"restriction": {"blocked": ["US"]}}, "blocked"),
            ({"restriction": {"blocked": ["GB"]}}, "eligible"),
            ({"restriction": {"allowed": ["GB"]}}, "blocked"),
            ({"restriction": {"allowed": ["US"]}}, "eligible"),
            ({"restriction": {"allowed": []}}, "blocked"),
            ({"restriction": {"blocked": []}}, "eligible"),
            ({"restriction": {"allowed": "US"}}, "unknown"),
            ({"rating": "malformed"}, "unknown"),
            ({"duration": "PT0S"}, "unknown"), ({"duration": "bad"}, "unknown"),
            ({"embeddable": None}, "unknown"), ({"privacy": None}, "unknown"),
        ):
            with self.subTest(kwargs=kwargs):
                self.assertEqual(classify_video(metadata("testVideo01", **kwargs), "US")[0], expected)
        self.assertEqual(classify_video({"id": "testVideo01"}, "US"), ("unknown", None))


class ScreeningApiTests(unittest.TestCase):
    def setUp(self):
        self.client = api.app.test_client()
        self.yt = Mock()
        self.yt.search.return_value = [candidate("testVideo01")]
        self.get = Mock()
        self.clock_value = 0
        self.screening = YouTubeScreening("SYNTHETIC_SECRET", request_get=self.get, clock=lambda: self.clock_value)
        self.patches = [patch.object(api, "yt", self.yt), patch.object(api, "youtube_screening", self.screening),
                        patch.object(api, "YOUTUBE_REGION", "US")]
        for patcher in self.patches:
            patcher.start()
            self.addCleanup(patcher.stop)
        for history in api._budgets.values():
            history.clear()

    def search(self, q="synthetic", **kwargs):
        return self.client.get("/api/search", query_string={"q": q, **kwargs})

    def test_configured_health_only_boolean(self):
        result = self.client.get("/api/health")
        self.assertTrue(result.json["youtubeScreening"])
        self.assertNotIn("SYNTHETIC_SECRET", result.get_data(as_text=True))
        self.get.assert_not_called()

    def test_unconfigured_never_calls_official_api(self):
        with patch.object(api, "youtube_screening", YouTubeScreening(None, request_get=self.get)):
            self.assertFalse(self.client.get("/api/health").json["youtubeScreening"])
            result = self.search(alternatives="1")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json[0]["embeddability"], "unknown")
            self.assertNotIn("durationSeconds", result.json[0])
            self.assertEqual(result.json[0]["artist"], "Synthetic artist")
        self.get.assert_not_called()

    def test_batch_uses_metadata_only_and_preserves_catalog_fields(self):
        ids = ["testVideo01", "testVideo02", "testVideo03", "testVideo04", "testVideo05", "testVideo06", "testVideo07"]
        self.yt.search.return_value = [candidate(id_, title=f"Synthetic pick {i}") for i, id_ in enumerate(ids)]
        self.get.return_value = response([
            metadata(ids[0], embeddable=False), metadata(ids[1], duration="PT1M23S"),
            metadata(ids[2], restriction={"allowed": ["US"]}), metadata(ids[3]),
            metadata(ids[4], rating={"ytRating": "ytAgeRestricted"}),
            metadata(ids[5], privacy="private"), metadata(ids[6], restriction={"blocked": ["US"]}),
        ])
        result = self.search()
        self.assertEqual([row["videoId"] for row in result.json], ids[1:4])
        self.assertEqual(result.json[0]["title"], "Synthetic pick 1")
        self.assertEqual(result.json[0]["artist"], "Synthetic artist")
        self.assertEqual(result.json[0]["year"], 2001)
        self.assertEqual(result.json[0]["durationSeconds"], 83)
        self.assertEqual(result.json[0]["embeddability"], "eligible")
        self.get.assert_called_once()
        args, kwargs = self.get.call_args
        self.assertEqual(args[0], "https://www.googleapis.com/youtube/v3/videos")
        self.assertEqual(kwargs["params"]["id"], ",".join(ids))
        self.assertEqual(kwargs["params"]["part"], "status,contentDetails")
        self.assertFalse(kwargs["allow_redirects"])
        self.assertNotIn("SYNTHETIC_SECRET", result.get_data(as_text=True))

    def test_all_known_unavailable_uses_filtered_supplement(self):
        self.get.side_effect = [
            response([metadata("testVideo01", embeddable=False)]),
            response([official("testVideo01"), official("testVideo02"), official("testVideo03")]),
            response([metadata("testVideo02", duration="PT58S"), metadata("testVideo03", restriction={"allowed": []})]),
        ]
        result = self.search()
        self.assertEqual([row["videoId"] for row in result.json], ["testVideo02"])
        self.assertEqual(result.json[0]["title"], "Synthetic alternative & version")
        self.assertEqual(result.json[0]["artist"], "")
        self.assertIsNone(result.json[0]["year"])
        self.assertEqual(result.json[0]["durationSeconds"], 58)
        params = self.get.call_args_list[1].kwargs["params"]
        self.assertEqual(self.get.call_args_list[1].args[0], "https://www.googleapis.com/youtube/v3/search")
        self.assertEqual(params["videoEmbeddable"], "true")
        self.assertEqual(params["videoSyndicated"], "true")
        self.assertEqual(params["regionCode"], "US")
        self.assertEqual(params["type"], "video")
        # Both official metadata and filtered query results are cached.
        self.assertEqual(self.search().json, result.json)
        self.assertEqual(self.get.call_count, 3)

    def test_explicit_alternatives_prioritize_new_choices_and_keep_known_metadata(self):
        self.yt.search.return_value = [candidate(f"testVideo{i:02d}", f"Canonical {i}") for i in range(1, 10)]
        self.get.side_effect = [
            response([metadata(f"testVideo{i:02d}") for i in range(1, 10)]),
            response([official("testVideo10"), official("testVideo01", "Noncanonical title")]),
            response([metadata("testVideo10")]),
        ]
        result = self.search(alternatives="1")
        self.assertEqual(len(result.json), 8)
        self.assertEqual([row["videoId"] for row in result.json[:2]], ["testVideo10", "testVideo01"])
        self.assertEqual(result.json[1]["title"], "Canonical 1")
        self.assertEqual(result.json[1]["artist"], "Synthetic artist")

    def test_song_catalog_matching_beats_instrumentals_and_unrelated_results(self):
        self.yt.search.side_effect = [
            [candidate("testVideo01", "Solar Flare", "Example Artist")],
            [candidate("testVideo02", "Solar Flare (instrumental)", "Example Artist"),
             candidate("testVideo03", "Different Song", "Example Artist"),
             candidate("testVideo04", "Solar Flare", "Example Artist"),
             {**candidate("testVideo05", "Solar Flare", "Example Artist"), "isAvailable": False}],
        ]
        self.get.return_value = response([metadata(f"testVideo{i:02d}") for i in range(1,5)])
        result = self.search(q="Solar Flare Example Artist")
        self.assertEqual([r["videoId"] for r in result.json], ["testVideo01", "testVideo04", "testVideo02", "testVideo03"])
        self.assertEqual([r["matchQuality"] for r in result.json], ["close", "close", "variant", "other"])
        self.assertEqual([c.kwargs["filter"] for c in self.yt.search.call_args_list], ["songs", "videos"])
        self.get.assert_called_once()

    def test_no_relevant_eligible_candidate_supplements_even_many_eligible_variants(self):
        self.yt.search.side_effect = [[], [
            candidate("testVideo01", "Solar Flare (instrumental)", "Example Artist"),
            candidate("testVideo02", "Different Song", "Example Artist"),
            candidate("testVideo03", "Solar Flare (live)", "Example Artist"),
        ]]
        self.get.side_effect = [
            response([metadata(f"testVideo{i:02d}") for i in range(1,4)]),
            response([official("testVideo04", "Example Artist - Solar Flare (Official Video)")]),
            response([metadata("testVideo04")]),
        ]
        result = self.search(q="Solar Flare Example Artist")
        self.assertEqual(result.json[0]["videoId"], "testVideo04")
        self.assertEqual(result.json[0]["matchQuality"], "close")
        self.assertEqual(self.get.call_count, 3)
        self.assertEqual(self.get.call_args_list[1].kwargs["params"]["videoSyndicated"], "true")

    def test_failed_ids_excluded_before_limit_and_never_sent_to_upstream_query(self):
        ids = [f"testVideo{i:02d}" for i in range(1,13)]
        self.yt.search.return_value = [candidate(id_) for id_ in ids]
        self.get.return_value = response([metadata(id_) for id_ in ids[8:]])
        result = self.search(q="Synthetic selection", exclude=",".join(ids[:8]))
        self.assertEqual([r["videoId"] for r in result.json], ids[8:])
        self.assertEqual(self.get.call_args.kwargs["params"]["id"], ",".join(ids[8:]))
        before = self.get.call_count
        self.assertEqual(self.search(exclude="invalid").status_code, 400)
        self.assertEqual(self.get.call_count, before)

    def test_quota_failure_unknown_and_cooldown(self):
        self.get.return_value = response(code=403)
        result = self.search()
        self.assertEqual(result.json[0]["embeddability"], "unknown")
        self.assertNotIn("durationSeconds", result.json[0])
        self.assertEqual(self.search().json, result.json)
        self.get.assert_called_once()
        self.assertNotIn("SYNTHETIC_SECRET", result.get_data(as_text=True))

    def test_transport_failure_and_malformed_metadata_are_unknown(self):
        for failure in (RuntimeError("SYNTHETIC_SECRET"), response(body={"invalid": []}),
                        response(items=[{"notId": True}])):
            self.screening = YouTubeScreening("SYNTHETIC_SECRET", request_get=Mock(return_value=failure)
                                                if not isinstance(failure, Exception) else Mock(side_effect=failure))
            with patch.object(api, "youtube_screening", self.screening):
                result = self.search()
                self.assertEqual(result.json[0]["embeddability"], "unknown")
                self.assertNotIn("SYNTHETIC_SECRET", result.get_data(as_text=True))

    def test_success_missing_id_excluded_but_missing_status_unknown(self):
        self.yt.search.return_value = [candidate("testVideo01"), candidate("testVideo02")]
        self.get.return_value = response([{"id": "testVideo02"}])
        result = self.search()
        self.assertEqual([row["videoId"] for row in result.json], ["testVideo02"])
        self.assertEqual(result.json[0]["embeddability"], "unknown")

    def test_region_cache_is_not_shared_across_countries(self):
        self.get.side_effect = [
            response([metadata("testVideo01", restriction={"blocked": ["GB"]})]),
            response([]),  # sparse US filtered search
            response([metadata("testVideo01", restriction={"blocked": ["GB"]})]),
            response([]),  # GB filtered search
        ]
        self.assertEqual(self.search(region="US").json[0]["embeddability"], "eligible")
        self.assertEqual(self.search(region="GB").json, [])
        self.assertEqual(self.get.call_count, 4)
        before = self.get.call_count
        self.assertEqual(self.search(region="US;XXX").status_code, 400)
        self.assertEqual(self.get.call_count, before)

    def test_explicit_search_quota_is_bounded_and_query_cached(self):
        self.get.return_value = response([])
        for index in range(5):
            self.screening.filtered_search(f"synthetic query {index}", "US")
        self.assertEqual(self.get.call_count, 4)
        self.screening.filtered_search("SYNTHETIC QUERY 0", "US")
        self.assertEqual(self.get.call_count, 4)
        self.clock_value = 61
        self.screening.filtered_search("new query", "US")
        self.assertEqual(self.get.call_count, 5)


if __name__ == "__main__":
    unittest.main()
