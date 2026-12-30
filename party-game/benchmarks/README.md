# Song Battle V2.6 — independent dynamic-judge calibration

This benchmark measures the **weighted-v3 contract** and helps calibrate the more subjective task of judging a music battle. It does not provide a musical ground truth. It contains **55 metadata-only battles**: 47 distinct matchups plus 8 explicitly reversed cases, spanning the era, genre, mood, situation and general profiles.

The fixture includes the founder's 2000s Hip Hop example (50 Cent's **In Da Club** versus Chamillionaire's **Ridin'**), era eligibility, inclusive year boundaries, missing/unknown years, absent picks, identical selections, iconic-versus-lower-profile choices, famous artists' lower-profile tracks versus signature hits, contextual appropriateness, near parity, and modern-versus-older selections. Titles, artist names, and years are *supplied fixture labels* (not independently researched facts). Editorial winner predictions are **hypotheses**, not independently verified historical or artistic judgments. No lyrics, recordings, chart statistics or external music are fetched by this runner.

## Run

From `party-game/`, Python 3.10+ (standard library only):

```sh
# Offline runner/invariant smoke (does not evaluate musical taste):
python -m unittest discover -s benchmarks -p 'test_*.py' -v
python benchmarks/judge_benchmark.py --mock --output /tmp/songbattle-judge-mock.json

# Explicitly target a permitted local/staging endpoint before the full calibration:
python benchmarks/judge_benchmark.py \
  --endpoint http://127.0.0.1:3001/api/ai-judge \
  --limit 12 --output /tmp/songbattle-judge-sample.json

# Full calibration (replace with the exact authorized HTTPS judge endpoint):
python benchmarks/judge_benchmark.py \
  --endpoint https://your-authorized-host/api/ai-judge \
  --output /tmp/songbattle-judge-calibration.json
```

The runner makes **no live request unless `--endpoint` is supplied**. Each attempted POST is a real model-backed judge call when the chosen server uses a model, may incur provider charges, and shares the endpoint's rate budget. Use `--limit` for a balanced deterministic subset across profiles (explicit reversal pairs stay together when possible), `--profile era` to focus a category, and a separate staging deployment when possible. Full run has 55 cases and normally takes several minutes. There is at least six seconds between network attempt starts by default (minimum permitted five), no parallelism, a 45s per-attempt timeout, and at most one retry by default (configurable up to two). Retry-After is respected across cases; an excessive wait pauses further network requests instead of ignoring the requested delay. Only HTTPS or loopback HTTP endpoints are accepted; redirects and credentials embedded in URLs are prohibited.

`--output` atomically writes the current JSON report after each case (including an initial empty checkpoint), and a final report, or an interrupted report if Ctrl-C was used. A forcibly terminated process leaves the most recent checkpoint marked `in-progress`. The runner does not automatically resume or replay any paid calls. No raw error bodies, headers, credential-bearing URLs or provider exceptions are recorded. Review the report locally before sharing it.

## Read the report

| Section | Meaning |
| --- | --- |
| Contract | Expected weighted-v3 profile and exact weight set, integer criterion points, half-up totals, top-level totals, two-point tie rule, zero points for ineligible picks, correctly labeled evidence, strengths and the largest score contribution as decisive factor. |
| Objective fixture check | Missing picks and out-of-range *supplied* years are ineligible. In-range supplied years remain preserved; unknown years must remain uncertain/unverified. A genre-specific eligibility assessment is necessarily provisional with title/artist metadata alone. Subjective categories should not acquire a hard factual exclusion. Identical input cases expect a tie as a fairness invariant. |
| Editorial agreement | Directional predictions only, excluding exact objective-winner cases, non-directional expectations and reversed duplicates. A disagreement is a candidate for human review, **not a failed factual assertion or accuracy metric**. |
| Near parity | A separate review flag for selected close matchups (eight-point hypothesis, **not** the deterministic tie threshold). |
| Reversal symmetry | Maps song identity between forward/reversed inputs and checks winner consistency, eligibility consistency and per-song total drift (five-point default). Can vary with model sampling. Run with `--strict-symmetry` to make measured reversal inconsistency affect exit status, or adjust `--symmetry-tolerance`. |
| Per-case analysis | Input fixture, expected profile/weights, expected gate and editorial rationale, actual scores/margins, criterion points and reasons, evidence types and details, strengths, decisive factor and any explicit validation failure. |

Exit code 1 signals incomplete transport or failed objective/contract checks (plus observed symmetry failures if requested), **never** subjective disagreement by itself. On factual conflicts, investigate whether the fixture's supplied label/year was inaccurate or whether the server violated its gate, before changing weights. Genre mismatch classifications and model-knowledge evidence should be reviewed separately from supplied-year checks.

Do not tune weights simply to maximize agreement with the editorial hypotheses: they are a small curated sample, not population-level ground truth. A future calibration pass should ask music-literate raters with diverse genre and age backgrounds to evaluate metadata-only cases independently, record their confidence and disagreement, and compare against the judge across profiles and scenario families. Consider another held-out set before changing weights again. This runner verifies response structure and policy and flags comparative outputs for review. It **cannot** validate chart history, awards, lyrical content, audio quality, actual crowd response, or external music knowledge.

## Coverage and mock results

The offline test command passes ten runner tests, including fixture coverage, exact profile weights, weighted totals, supplied-year rules, tie threshold, order reversals, safe error reporting, bounded rate-limit behavior, and incremental atomic checkpoints. The synthetic mock passes all 55 contract and objective fixture checks and all eight reversed pairs. Mock editorial scores are deliberately arbitrary deterministic values, not evidence of real model calibration.
