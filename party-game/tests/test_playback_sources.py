"""Automatic sources use exact catalog identity and official metadata only."""
from unittest.mock import patch
from test_youtube_screening import candidate, metadata, response, api
import test_youtube_screening as harness


# Reuse the metadata-only test harness without inheriting its test methods.
import unittest
class PlaybackSourcesTests(unittest.TestCase):
    setUp = harness.ScreeningApiTests.setUp

    def sources(self, title="Synthetic selection", artist="Synthetic artist", **kwargs):
        return self.client.get('/api/playback-sources', query_string={"title": title, "artist": artist, **kwargs})

    def test_exact_identity_and_album_audio_preference(self):
        self.yt.search.side_effect = [
            [candidate("testVideo01"), {**candidate("testVideo02"), "album": {"name": "Synthetic release"}},
             candidate("testVideo03", "Synthetic selection (remix)"), candidate("testVideo04", "Synthetic selection", "Someone else")],
            [candidate("testVideo05"), candidate("testVideo06", "Selection synthetic"), candidate("testVideo07", artist="Artist synthetic"),
             candidate("testVideo08", artist="Synthetic artist tribute"), candidate("testVideo09", artist=""),
             {**candidate("testVideo10"), "videoType": "MUSIC_VIDEO_TYPE_UGC"}],
        ]
        self.get.return_value = response([metadata(i) for i in ("testVideo01", "testVideo02", "testVideo05")])
        result = self.sources()
        self.assertEqual([r["videoId"] for r in result.json], ["testVideo02", "testVideo01", "testVideo05"])
        self.assertEqual([r["sourceKind"] for r in result.json], ["album-audio", "catalog-song", "catalog-video"])
        self.assertTrue(all(r["embeddability"] == "eligible" and r["matchQuality"] == "close" for r in result.json))
        self.assertEqual(self.get.call_count, 1)
        self.assertCountEqual(self.get.call_args.kwargs["params"]["id"].split(","), ["testVideo01", "testVideo02", "testVideo05"])

    def test_normalization_without_reordering(self):
        self.yt.search.return_value = [candidate("testVideo01", "Café Bleu", "A, B & C")]
        self.get.return_value = response([metadata("testVideo01")])
        self.assertEqual(len(self.sources("Cafe Bleu", "A B and C").json), 1)
        self.assertEqual(self.sources("Bleu Cafe", "A B and C").json, [])

    def test_configured_catalog_region_and_explicit_unknown_region(self):
        self.yt.search.return_value = [candidate(f"testVideo{i:02d}") for i in range(1,7)]
        self.get.return_value = response([
            metadata("testVideo01", restriction={"allowed": ["US"]}),
            metadata("testVideo02", restriction={"blocked": ["GB"]}),
            metadata("testVideo03", restriction={"blocked": []}),
            metadata("testVideo04", duration="PT29S"),
            metadata("testVideo05", embeddable=False),
            {"id": "testVideo06"},
        ])
        with patch.object(api, "YOUTUBE_REGION", "US"):
            self.assertEqual([r["videoId"] for r in self.sources().json], ["testVideo01", "testVideo02", "testVideo03"])
        self.assertEqual([r["videoId"] for r in self.sources(region="unknown").json], ["testVideo03"])
        self.assertEqual([r["videoId"] for r in self.sources(region="US").json], ["testVideo01", "testVideo02", "testVideo03"])
        self.assertEqual([r["videoId"] for r in self.sources(region="GB").json], ["testVideo03"])

    def test_exclusion_before_screening_and_cap(self):
        ids = [f"testVideo{i:02d}" for i in range(1,10)]
        self.yt.search.return_value = [candidate(i) for i in ids]
        self.get.return_value = response([metadata(i) for i in ids[1:]])
        result = self.sources(exclude=ids[0])
        self.assertEqual([r["videoId"] for r in result.json], ids[1:6])
        self.assertNotIn(ids[0], self.get.call_args.kwargs["params"]["id"])
        self.assertEqual(self.sources(exclude="malformed").status_code, 400)
        self.assertEqual(self.sources(region="US;GB").status_code, 400)
        self.assertEqual(self.sources(title="a"*241).status_code, 400)
        self.assertEqual(self.sources(artist="").json, [])

    def test_fail_closed_on_api_failure_or_missing_credentials(self):
        for provider_failure in (response(code=403), response(body={"notItems": []})):
            with patch.object(api, "youtube_screening", type(self.screening)("synthetic", request_get=lambda *a, **k:provider_failure)):
                self.assertEqual(self.sources().json, [])
        with patch.object(api, "youtube_screening", type(self.screening)(None, request_get=self.get)):
            self.yt.search.reset_mock()
            self.assertEqual(self.sources().json, [])
            self.yt.search.assert_not_called()
        self.get.assert_not_called()

    def test_catalog_failure_and_budget(self):
        self.yt.search.side_effect = RuntimeError("private upstream detail")
        self.assertEqual(self.sources().json, [])
        self.get.assert_not_called()
        with patch.object(api, "_allow_upstream", return_value=False):
            self.assertEqual(self.sources().status_code, 429)
