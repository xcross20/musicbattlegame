"""Backend contract and abuse-regression tests. All upstream calls are mocked."""
import importlib
import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

api = importlib.import_module("server.app")


def upstream_result(data):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(data)))])


def judgment(points=(90, 80, 70, 60, 50), year=None, check="not-applicable"):
    return {
        "criteria": {key: {"points": point, "reason": f"Synthetic {key} rationale."}
                     for key, point in zip(api.RUBRIC, points)},
        "estimatedReleaseYear": year,
        "factualCategoryCheck": check,
        "factualCategoryReason": "Synthetic factual check.",
        "uncertainty": "Model estimate only; no audio analysis.",
        "evidence": [{"type": "model-knowledge", "detail": "Synthetic contextual evidence."}, {"type": "subjective", "detail": "Synthetic musical judgment."}],
    }


def detailed_result(a=None, b=None):
    # Any model-supplied totals/winner must be disregarded.
    return {"song1": a if a is not None else judgment(),
            "song2": b if b is not None else judgment((70, 65, 60, 55, 50)),
            "song1Score": 0, "song2Score": 100, "winner": "song2"}


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = api.app.test_client()
        self.ai = Mock()
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result())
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
        # Always prevent official YouTube metadata requests in this existing
        # API suite, even when a developer happens to have a configured key.
        self.patch_screening = patch.object(api, "youtube_screening", api.YouTubeScreening(None))
        self.patch_ai.start()
        self.patch_yt.start()
        self.patch_screening.start()
        self.addCleanup(self.patch_ai.stop)
        self.addCleanup(self.patch_yt.stop)
        self.addCleanup(self.patch_screening.stop)
        for history in api._budgets.values():
            history.clear()
        self.payload = {"promptText": "A category", "song1": "Pick A", "song2": "Pick B"}

    def test_health_and_valid_search(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.json["judge"])
        self.assertFalse(health.json["youtubeScreening"])
        result = self.client.get("/api/search", query_string={"q": "synthetic title"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json, [{
            "videoId": "testVideo01", "title": "Synthetic Title", "artist": "Synthetic Artist",
            "thumbnail": "https://i.ytimg.com/vi/testVideo01/default.jpg", "year": 2001, "embeddability": "unknown", "matchQuality": "close",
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
            "videoId": "validTest01", "title": "Clean", "artist": "", "thumbnail": "", "year": None, "embeddability": "unknown", "matchQuality": "other",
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
        self.assertEqual(result.json["song1Score"], 75.0)
        self.assertEqual(result.json["song2Score"], 62.5)
        self.assertEqual(result.json["winner"], "song1")
        self.assertEqual(result.json["rubricVersion"], "weighted-v3")
        self.assertEqual(result.json["breakdown"]["song1"]["criteria"]["categoryRelevance"]["points"], 90)
        self.assertIn("Song B's strongest criterion", result.json["opponentStrength"])
        self.assertIn("Synthetic categoryRelevance rationale.", result.json["reason"])
        self.assertEqual(result.json["breakdown"]["song1"]["yearSource"], "unknown")
        self.assertEqual(result.json["profile"], "general")
        self.assertEqual(result.json["weights"], dict(zip(api.RUBRIC, (30,25,20,15,10))))
        self.assertTrue(result.json["decisiveFactor"])
        self.assertTrue(result.json["song1Strength"])
        self.assertTrue(result.json["song2Strength"])
        evidence = result.json["breakdown"]["song1"]["evidence"]
        self.assertEqual([item["type"] for item in evidence], ["provided", "model-knowledge", "subjective"])
        self.assertIn("not independently verified", evidence[1]["detail"])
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

    def test_all_dynamic_profiles_and_weight_arithmetic(self):
        for profile, weights in (("era", (25,40,20,10,5)), ("genre", (30,35,15,15,5)),
                                 ("mood", (30,15,25,25,5)), ("situation", (40,15,15,20,10)),
                                 ("unknown", (30,25,20,15,10))):
            with self.subTest(profile=profile):
                result = self.client.post("/api/ai-judge", json={**self.payload, "promptKind": profile})
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.json["profile"], profile if profile != "unknown" else "general")
                self.assertEqual(result.json["weights"], dict(zip(api.RUBRIC, weights)))
                self.assertEqual(result.json["song1Score"], (sum(v*w for v,w in zip((90,80,70,60,50), weights))+5)//10/10)
                self.assertEqual(sum(result.json["weights"].values()),100)

    def test_explicit_genre_profile_with_year_gate_and_subjective_mismatch_not_disqualified(self):
        response = self.client.post("/api/ai-judge", json={**self.payload, "promptKind":"genre", "yearFrom":1990, "yearTo":1999, "song1Year":1991, "song2Year":2001})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["profile"], "genre")
        self.assertEqual(response.json["breakdown"]["song2"]["eligibility"], "ineligible")
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(judgment(check="mismatch"), judgment()))
        response = self.client.post("/api/ai-judge", json={**self.payload, "promptKind":"situation"})
        self.assertEqual(response.status_code, 200)
        self.assertNotEqual(response.json["breakdown"]["song1"]["eligibility"], "ineligible")
        self.assertGreater(response.json["song1Score"], 0)

    def test_compound_era_omitted_genre_check_is_provisional_and_pure_decade_not_model_gated(self):
        payload={**self.payload,"promptKind":"era","promptText":"2000s Hip Hop","hint":"Hip hop and rap. Original release years 2000–2009.","yearFrom":2000,"yearTo":2009,"song1Year":2003,"song2Year":2005}
        result=self.client.post("/api/ai-judge",json=payload)
        self.assertEqual(result.status_code,200)
        for row in result.json["breakdown"].values():
            self.assertEqual(row["eligibility"],"uncertain")
            self.assertIn("not checked",row["eligibilityReason"])
            self.assertIn("not independently verified",row["uncertainty"])
        prompt=self.ai.chat.completions.create.call_args.kwargs["messages"][1]["content"]
        self.assertIn("Additional factual category check required: true",prompt)
        self.ai.chat.completions.create.return_value=upstream_result(detailed_result(judgment(check="mismatch"), judgment(check="uncertain")))
        result=self.client.post("/api/ai-judge",json={**payload,"promptText":"2000s Hits","hint":"Any genre. Release year 2000–2009."})
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.json["breakdown"]["song1"]["eligibility"],"eligible")
        self.assertEqual(result.json["breakdown"]["song2"]["eligibility"],"eligible")
        self.assertGreater(result.json["song1Score"],0)

    def test_contextual_win_quantifies_why_legacy_advantage_was_overcome(self):
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(
            judgment((100,50,95,95,90)), judgment((45,100,80,70,60))))
        result = self.client.post("/api/ai-judge", json={**self.payload, "promptKind":"situation"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "song1")
        self.assertIn("higher on legacy", result.json["reason"])
        self.assertIn("category relevance (+22.0)", result.json["reason"])

    def test_reversing_players_preserves_model_input_and_swaps_verdict(self):
        one = self.client.post("/api/ai-judge", json={**self.payload, "player1Name": "Alice", "player2Name": "Bob"})
        first_prompt = self.ai.chat.completions.create.call_args.kwargs["messages"][1]["content"]
        two = self.client.post("/api/ai-judge", json={**self.payload, "song1": "Pick B", "song2": "Pick A",
                                                      "player1Name": "Bob", "player2Name": "Alice"})
        second_prompt = self.ai.chat.completions.create.call_args.kwargs["messages"][1]["content"]
        self.assertEqual(first_prompt, second_prompt)
        self.assertNotIn("Alice", first_prompt)
        self.assertEqual(one.json["song1Score"], two.json["song2Score"])
        self.assertEqual(one.json["winner"], "song1")
        self.assertEqual(two.json["winner"], "song2")

    def test_same_pick_ties_even_if_model_scores_differ(self):
        result = self.client.post("/api/ai-judge", json={**self.payload, "song2": "Pick A"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "tie")
        self.assertEqual(result.json["song1Score"], result.json["song2Score"])

    def test_model_cannot_claim_provided_or_verified_evidence(self):
        bad = judgment()
        bad["evidence"] = [{"type": "provided", "detail": "Pretend verified"}]
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(bad))
        self.assertEqual(self.client.post("/api/ai-judge", json=self.payload).status_code, 502)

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

    def test_tie_threshold_and_model_totals_ignored(self):
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(
            judgment((81, 81, 81, 81, 81)), judgment((79, 79, 79, 79, 79))))
        result = self.client.post("/api/ai-judge", json=self.payload)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "tie")
        self.assertEqual(result.json["song1Score"], 81)
        self.assertEqual(result.json["song2Score"], 79)
        self.assertIn("Song A's strongest criterion", result.json["opponentStrength"])
        self.assertIn("Song B's strongest criterion", result.json["opponentStrength"])

    def test_rounding_weighted_total(self):
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(
            judgment((0, 1, 0, 0, 0)), judgment((0, 0, 0, 0, 0))))
        result = self.client.post("/api/ai-judge", json=self.payload)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["song1Score"], 0.3)  # 0.25 rounded half-up

    def test_known_out_of_range_is_ineligible_even_with_model_preference(self):
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(
            judgment((100, 100, 100, 100, 100), year=1992), judgment((2, 2, 2, 2, 2))))
        result = self.client.post("/api/ai-judge", json={**self.payload, "yearFrom": 1990, "yearTo": 1999,
            "song1Year": 2001, "song2Year": 1995})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "song2")
        self.assertEqual(result.json["song1Score"], 0)
        first = result.json["breakdown"]["song1"]
        self.assertEqual(first["eligibility"], "ineligible")
        self.assertEqual(first["releaseYear"], 2001)
        self.assertEqual(first["yearSource"], "provided")
        self.assertIn("outside", first["eligibilityReason"])
        self.assertTrue(first["evidence"])
        self.assertTrue(all(item["type"] == "provided" for item in first["evidence"]))

    def test_both_out_of_range_tie_and_missing_pick_zero(self):
        result = self.client.post("/api/ai-judge", json={**self.payload, "yearFrom": 1990, "yearTo": 1999,
            "song1Year": 2001, "song2Year": 2005})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "tie")
        self.assertEqual(result.json["song1Score"], 0)
        self.assertEqual(result.json["song2Score"], 0)
        result = self.client.post("/api/ai-judge", json={**self.payload, "song1": "(no pick)"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "song2")
        self.assertEqual(result.json["song1Score"], 0)
        self.assertTrue(result.json["breakdown"]["song1"]["evidence"])

    def test_unknown_year_is_provisional_even_when_estimated(self):
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(judgment(year=2002)))
        result = self.client.post("/api/ai-judge", json={**self.payload, "yearFrom": 1990, "yearTo": 1999,
            "song2Year": 1992})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["breakdown"]["song1"]["eligibility"], "uncertain")
        self.assertEqual(result.json["breakdown"]["song1"]["yearSource"], "estimate")
        self.assertIn("unverified", result.json["reason"])

    def test_clear_factual_category_mismatch_ineligible_unknown_provisional(self):
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(
            judgment(check="mismatch"), judgment(check="uncertain")))
        result = self.client.post("/api/ai-judge", json={**self.payload, "promptKind": "genre", "promptText": "Group Songs"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["winner"], "song2")
        self.assertEqual(result.json["song1Score"], 0)
        self.assertIn("not independently verified", result.json["breakdown"]["song1"]["eligibilityReason"])
        self.assertEqual(result.json["breakdown"]["song2"]["eligibility"], "uncertain")

    def test_invalid_model_scores_rejected_and_errors_do_not_leak(self):
        for score in (101, -1, True, "90", 90.5, float("nan"), float("inf")):
            self.ai.chat.completions.create.return_value = upstream_result(detailed_result(
                judgment((score, 80, 70, 60, 50))))
            result = self.client.post("/api/ai-judge", json=self.payload)
            self.assertEqual(result.status_code, 502)
        missing = judgment()
        del missing["criteria"]["creativity"]
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(missing))
        self.assertEqual(self.client.post("/api/ai-judge", json=self.payload).status_code, 502)
        malformed = judgment()
        malformed["criteria"]["creativity"]["reason"] = ""
        self.ai.chat.completions.create.return_value = upstream_result(detailed_result(malformed))
        self.assertEqual(self.client.post("/api/ai-judge", json=self.payload).status_code, 502)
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
        self.assertEqual(self.search.search.call_count, 2)
        self.assertEqual([call.kwargs["filter"] for call in self.search.search.call_args_list], ["songs", "videos"])
        self.ai.chat.completions.create.assert_called_once()


if __name__ == "__main__":
    unittest.main()
