"""Runner tests are entirely offline. No real endpoint, audio, or provider API."""
from copy import deepcopy
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

try:
    from . import judge_benchmark as b
except ImportError:
    import judge_benchmark as b

class CalibrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc,cls.cases=b.load_cases(b.HERE/"battles.json")
        cls.by_id={c["id"]:c for c in cls.cases}

    def test_fixture_coverage_and_pairs(self):
        self.assertEqual(len(self.cases),55)
        self.assertEqual({c["profile"] for c in self.cases},set(b.PROFILES))
        self.assertEqual(len({c["pairId"] for c in self.cases if "pairId" in c}),8)
        self.assertEqual(len(b.select_cases(self.cases,11)),11)
        self.assertEqual({c["profile"] for c in b.select_cases(self.cases,11)},set(b.PROFILES))
        self.assertIn("In Da Club",self.by_id["E01"]["input"]["song1"])
        self.assertIn("Ridin'",self.by_id["E01"]["input"]["song2"])

    def test_all_synthetic_contracts_and_reversals(self):
        rows=[]
        for c in self.cases:
            row=b.assess(c,b.synthetic_verdict(c),None,0,0)
            self.assertTrue(row["contractPass"],row)
            self.assertTrue(row["objectivePass"],row)
            rows.append(row)
        pairs=b.symmetry(rows,0)
        self.assertEqual(len(pairs),8)
        self.assertTrue(all(p["status"]=="pass" for p in pairs),pairs)

    def test_wrong_profile_weights_rounding_and_decisive_factor_rejected(self):
        c=self.by_id["M01"];v=b.synthetic_verdict(c)
        v["weights"]["creativity"]=12
        v["song1Score"]=v["breakdown"]["song1"]["total"]=17.1
        v["profile"]="era"
        v["decisiveFactor"]="unsupported"
        failures,_=b.check_verdict(c,v)
        self.assertTrue(any("weight" in f for f in failures))
        self.assertIn("wrong category profile",failures)
        self.assertTrue(any("arithmetic" in f for f in failures))
        self.assertTrue(any("decisive factor" in f for f in failures))

    def test_provided_out_of_era_winner_and_evidence(self):
        c=self.by_id["E06"];v=b.synthetic_verdict(c)
        v["winner"]="song1";v["breakdown"]["song1"]["eligibility"]="eligible"
        v["breakdown"]["song2"]["releaseYear"]=2000
        v["breakdown"]["song1"]["evidence"]=[]
        failures,objective=b.check_verdict(c,v)
        self.assertTrue(any("evidence" in f for f in failures))
        self.assertTrue(any("supplied fixture year" in f for f in objective))
        self.assertIn("objective winner song2 expected",objective)
        self.assertTrue(any("expected eligibility" in f for f in objective))

    def test_tie_boundary_and_missing_pick_override(self):
        a={"eligibility":"eligible","total":90.1};b2={"eligibility":"eligible","total":88.1}
        self.assertEqual(b.policy_winner(a,b2),"tie")
        b2["total"]=88.0
        self.assertEqual(b.policy_winner(a,b2),"song1")
        a["eligibility"]="ineligible"
        self.assertEqual(b.policy_winner(a,b2),"song2")

    def test_explicit_profile_precedes_year_inference(self):
        self.assertEqual(b.expected_profile({"promptKind":"mood","yearFrom":2000}),"mood")
        self.assertEqual(b.expected_profile({"promptKind":"unknown","yearFrom":2000}),"era")
        self.assertEqual(b.expected_profile({"promptKind":"unknown"}),"general")

    def test_malformed_response_can_be_reported_without_raw_nested_secrets(self):
        case=self.cases[0]
        v={"rubricVersion":"sk-verysecretvalue","song1Score":{"secret":"nested sensitive value"},
           "weights":{"creativity":{"secret":"nested sensitive value"}},"breakdown":{"song1":{"total":float("nan")}}}
        row=b.assess(case,v,None,1,0)
        serialized=json.dumps(row,allow_nan=False)
        self.assertNotIn("sk-verysecretvalue",serialized)
        self.assertNotIn("nested sensitive value",serialized)
        self.assertFalse(row["contractPass"])

    def test_atomic_checkpoint_and_mock_cli(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"check.json"
            original=b.atomic_report
            progress=[]
            def snapshot(dest,data):
                progress.append((data["status"],data["summary"]["completed"]))
                original(dest,data)
            with patch.object(b,"atomic_report",side_effect=snapshot):
                self.assertEqual(b.main(["--mock","--quiet","--limit","5","--output",str(path)]),0)
            self.assertEqual(progress[0],("in-progress",0))
            self.assertEqual(progress[-1],("complete",5))
            self.assertEqual([n for state,n in progress[1:-1]],[1,2,3,4,5])
            self.assertEqual(json.loads(path.read_text())["summary"]["contractPassed"],5)
            self.assertEqual(len(list(Path(directory).iterdir())),1)

    def test_endpoint_requires_explicit_safe_path(self):
        for url in ("http://example.org/api/ai-judge","https://secret:password@example.org/api/ai-judge","https://example.org/api/ai-judge?q=secret","https://example.org/"):
            with self.assertRaises(ValueError):b.validate_endpoint(url)
        self.assertEqual(b.validate_endpoint("http://127.0.0.1:3001/api/ai-judge"),"http://127.0.0.1:3001/api/ai-judge")

    def test_rate_limit_excess_wait_pauses_network_without_reading_error_body(self):
        client=b.EndpointClient("http://127.0.0.1:3001/api/ai-judge",6,45,1,10)
        client.opener=MagicMock()
        client.opener.open.side_effect=HTTPError(client.endpoint,429,"opaque",{"Retry-After":"75"},io.BytesIO(b"secret raw body"))
        with patch.object(b.time,"sleep"):
            _,err,attempts,_=client.request(self.cases[0])
            self.assertEqual(attempts,1)
            self.assertIn("network paused",err)
            self.assertNotIn("secret raw body",err)
            _,err,attempts,_=client.request(self.cases[1])
            self.assertEqual(attempts,0)
            self.assertIn("request budget paused",err)
            self.assertEqual(client.opener.open.call_count,1)

if __name__=="__main__":unittest.main()
