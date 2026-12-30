# Song Battle V2.6 — dynamic competitive AI judge

## Category-specific profiles

| Criterion | Decades | Genres | Vibes | Situations | General |
| --- | ---: | ---: | ---: | ---: | ---: |
| Category relevance | 25 | 30 | 30 | 40 | 30 |
| Cultural impact & legacy | 40 | 35 | 15 | 15 | 25 |
| Crowd resonance & recognizability | 20 | 15 | 25 | 15 | 20 |
| Musical impact & atmosphere | 10 | 15 | 25 | 20 | 15 |
| Creativity & intentionality | 5 | 5 | 5 | 10 | 10 |

The official battle judge compares recognizable, influential songs as competitive selections, not literal answers alone. The model returns normalized integer scores and song-specific rationale, not the winner. The server selects the immutable profile, applies eligibility, calculates totals (one decimal, integer half-up rounding), determines the winning song and decisive weighted contribution, and preserves the existing two-point tie band. When the winner has lower legacy, the verdict identifies and quantifies the other advantages that offset it.

The model sees the song pair in canonical ordering without player names. The server maps the result back to the original player order. Identical song/year selections tie. A deterministic prompt and low temperature reduce order sensitivity; model output can still vary across independent requests.

## Eligibility and evidence

- A missing pick or supplied original release year outside an explicit category window is ineligible, regardless of cultural stature. Provided years are metadata, not independently authenticated.
- Additional factual era/genre constraints are always provisional; even a model that omits the extra genre check cannot mark a compound category fully eligible. A plain decade uses the supplied-year gate. Unknown release years are estimates or unknown, never claimed as verified.
- A subjective vibe or scenario mismatch reduces the relevance/impact scores, not factual eligibility.
- Each criterion includes a reason; both songs have strengths, a decisive factor, and evidence labeled as supplied metadata, unverified model knowledge, or subjective musical judgment.
- No audio, lyrics, spoken defense recording, live audience measurement, chart verification, or external music research is performed by the model. The host can confirm uncertain facts.

## Compatibility

Old total-only and weighted-v2 saved verdicts retain their original scores and rubric. Dynamic responses must match their category profile and exact weights; invalid stored scorecards are not fabricated or used to change previously awarded points. All three judging modes and V2.5 playback recovery are retained.

## Calibration

The metadata-only benchmark in `benchmarks/` tests objective contract/eligibility, editorial leans (hypotheses, not a human-labeled ground truth), and order reversals. Run it against an explicit judge endpoint; it does not fetch music, lyrics, or recordings. Live calibration is reported separately from deterministic CI checks.
