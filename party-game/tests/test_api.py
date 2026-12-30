"""Backend contract and abuse-regression tests. All upstream calls are mocked."""
import importlib
import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

api = importlib.import_module("server.app")


def upstream_result(data):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(data)))])


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = api.app.test_client()
        self.ai = Mock()
        self.ai.chat.completions.create.return_value = upstream_result({
            "song1Score": 90, "song2Score": 72, "winner": "song1", "reason": "Better category fit.",
        })
        self.search = Mock()
        self.search.search.return_value = [{
            "videoId": "testVideo01",
            "title": "Synthetic Title",
            "artists": [{"name": "Synthetic Artist"}],
            "year": "2001",
            "thumbnails": [{"url": "https://i.ytimg.com/vi/testVideo01/default.jpg"}],
        }]
        self.patch_ai = patch.object(api, "openai_client", self.ai)
        self.patch_yt = patch.object(api, "yt", self.search)
        self.patch_ai.start()
        self.patch_yt.start()
        self.addCleanup(self.patch_ai.stop)
        self.addCleanup(self.patch_yt.stop)
        for history in api._budgets.values():
            history.clear()
        self.payload = {"promptText": "A category", "song1": "Pick A", "song2": "Pick B"}

    def test_health_and_valid_search(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.json["judge"])
        result = self.client.get("/api/search", query_string={"q": "synthetic title"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json, [{
            "videoId": "testVideo01", "title": "Synthetic Title", "artist": "Synthetic Artist",
            "thumbnail": "https://i.ytimg.com/vi/testVideo01/default.jpg", "year": 2001,
        }])
        self.assertEqual(result.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(result.headers["Cache-Control"], "no-store")

    def test_malformed_upstream_search_results_are_sanitized(self):
        self.search.search.return_value = [
            None, {"videoId": "../not-a-real-id", "title": "Invalid"},
            {"videoId": "validTest01", "title": "Clean", "artists": [None, {"name": 7}],
             "year": True, "thumbnails": [{"url": "javascript:alert(1)"}, {"url": "https://invalid.example/track"}]},
        ]
        result = self.client.get("/api/search?q=synthetic")
        self.assertEqual(result.json, [{
            "videoId": "validTest01", "title": "Clean", "artist": "", "thumbnail": "", "year": None,
        }])

    def test_empty_or_oversized_search_never_calls_upstream(self):
        self.assertEqual(self.client.get("/api/search?q=%20").json, [])
        self.assertEqual(self.client.get("/api/search", query_string={"q": "x"*161}).status_code, 400)
        self.search.search.assert_not_called()

    def test_search_provider_failure_is_safe(self):
        self.search.search.side_effect = RuntimeError("PRIVATE_UPSTREAM_VALUE")
        result = self.client.get("/api/search?q=synthetic")
        self.assertEqual(result.json, [])
        self.assertNotIn("PRIVATE_UPSTREAM_VALUE", result.get_data(as_text=True))

    def test_valid_judge_preserves_contract(self):
        result = self.client.post("/api/ai-judge", json=self.payload)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json, {"song1Score": 90, "song2Score": 72, "winner": "song1", "reason": "Better category fit."})
        params = self.ai.chat.completions.create.call_args.kwargs
        self.assertIn("untrusted game data", params["messages"][0]["content"])
        self.assertIn('"song1": "Pick A"', params["messages"][1]["content"])

    def test_legacy_prompt_field_and_era_fields(self):
        result = self.client.post("/api/ai-judge", json={
            "category": "Era", "song1": "Pick A", "song2": "Pick B",
            "yearFrom": 1990, "yearTo": 1999, "song1Year": 1995, "song2Year": "1993",
        })
        self.assertEqual(result.status_code, 200)
        prompt = self.ai.chat.completions.create.call_args.kwargs["messages"][1]["content"]
        self.assertIn("1990–1999", prompt)
        self.assertIn("Song 1 = 1995", prompt)

    def test_invalid_judge_fields_do_not_call_upstream(self):
        for payload in ([], "string", {}, {**self.payload, "song1": []},
                        {**self.payload, "song2": " "}, {**self.payload, "player1Name": "x"*81},
                        {**self.payload, "yearFrom": 2000, "yearTo": 1990},
                        {**self.payload, "song1Year": False}, {**self.payload, "yearTo": "<script>"},
                        {**self.payload, "song2Year": 1999.5}):
            with self.subTest(payload=payload):
                self.assertEqual(self.client.post("/api/ai-judge", json=payload).status_code, 400)
        self.ai.chat.completions.create.assert_not_called()

    def test_json_content_type_body_limit_and_no_permissive_cors(self):
        self.assertEqual(self.client.post("/api/ai-judge", data="text").status_code, 415)
        self.assertEqual(self.client.post("/api/ai-judge", json={**self.payload, "oversize": "x" * 17000}).status_code, 413)
        result = self.client.options("/api/ai-judge", headers={"Origin": "https://untrusted.example", "Access-Control-Request-Method": "POST"})
        self.assertNotIn("Access-Control-Allow-Origin", result.headers)
        self.ai.chat.completions.create.assert_not_called()

    def test_invalid_winner_falls_back_to_score_and_tie_rule(self):
        self.ai.chat.completions.create.return_value = upstream_result({
            "song1Score": 81, "song2Score": 79, "winner": "bad value", "reason": "",
        })
        result = self.client.post("/api/ai-judge", json=self.payload)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "tie")

    def test_invalid_model_scores_rejected_and_errors_do_not_leak(self):
        for score in (101, -1, True, "90", 90.5, float("nan"), float("inf")):
            self.ai.chat.completions.create.return_value = upstream_result({
                "song1Score": score, "song2Score": 72, "winner": "song1",
            })
            result = self.client.post("/api/ai-judge", json=self.payload)
            self.assertEqual(result.status_code, 502)
        self.ai.chat.completions.create.side_effect = RuntimeError("PRIVATE_UPSTREAM_VALUE")
        result = self.client.post("/api/ai-judge", json=self.payload)
        self.assertEqual(result.status_code, 502)
        self.assertNotIn("PRIVATE_UPSTREAM_VALUE", result.get_data(as_text=True))

    def test_judge_not_configured(self):
        with patch.object(api, "openai_client", None):
            result = self.client.post("/api/ai-judge", json=self.payload)
            self.assertEqual(result.status_code, 503)
            self.assertFalse(self.client.get("/api/health").json["judge"])

    def test_upstream_request_budgets(self):
        with patch.dict(api._budget_limits, {"search": 1, "judge": 1}):
            self.assertEqual(self.client.get("/api/search?q=synthetic").status_code, 200)
            result = self.client.get("/api/search?q=synthetic")
            self.assertEqual(result.status_code, 429)
            self.assertEqual(result.headers["Retry-After"], "60")
            self.assertEqual(self.client.post("/api/ai-judge", json=self.payload).status_code, 200)
            result = self.client.post("/api/ai-judge", json=self.payload)
            self.assertEqual(result.status_code, 429)
            self.assertEqual(result.headers["Retry-After"], "60")
        self.search.search.assert_called_once()
        self.ai.chat.completions.create.assert_called_once()


if __name__ == "__main__":
    unittest.main()
