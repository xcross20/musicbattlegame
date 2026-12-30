# Song Battle V2.1 — gameplay upgrade

## Round flow
Category selection → secret 30-second picks → both-locked pre-reveal gate → individual 30-second verified previews → head-to-head matchup → separate 30-second defenses (if enabled) → AI/human/crowd judging → winner and scoreboard. Finish a defense early to give the next speaker the floor; the second gets a full independent clock. The active speaker is highlighted; music playback is disabled during speeches. Round order alternates by round.

## Power-ups
| Power-up | Effect | Limit |
|---|---|---|
| Time-Out | +30 seconds on the selection clock | Per player, per category |
| Song Swap | At the both-locked gate, reopen only your own secret selection for 30 seconds; opponent stays locked | Per player, per game |
| Double Down | Owner earns 2 points if they win | Per player, per game |
| Phone-a-Friend | Ask a real person for a song suggestion; clock continues, no automated call | Per player, per game |
| Category Veto | Force a different unused category draw before locking the category | Per player, per game |
| Crowd Hype | +15 seconds to ask the audience for support | Per player, per category |
| Judge's Clue | Category-specific strategy guidance, not a fabricated AI message | Per player, per game |

Steal a Pick is intentionally deferred. Consumed powers persist during navigation/refresh. Per-category Time-Out and Crowd Hype replenish only on the next round. Other powers stay spent until a new match.

## Playback
Default window is 1:30–2:00. Shorter videos use the last 30 seconds (or start at 0 if duration <30); remaining verified play and media position are persisted. A player must explicitly replay or skip if less than 30 seconds is available. No time is credited during loading, buffering, pauses or seeks.

## AI scorecard
The model returns per-criterion normalized 0–100 scores and specific rationale. The server calculates the weighted score, one decimal, and determines the recommendation deterministically. Weights: category relevance 40%; emotional and lyrical fit 25%; musical energy and atmosphere 15%; cultural impact 10%; creativity 10%. Eligibility is evaluated first for factual categories, and uncertain facts are disclosed. A score difference of 2 or less between eligible songs ties. Winner rationale and opponent strength are distinct. The AI uses song metadata and model knowledge, does not independently listen/verify lyrics or hear defenses; human and crowd judges hear oral defenses. No microphone is used.

## Verification
```sh
npm ci
npm run build
npm test
python -m pip install -r requirements.txt
python -m unittest discover -s tests -p 'test_api.py'
npx playwright install --with-deps chromium
npm run test:e2e
```
Browser tests use synthetic metadata/player and mocked judging rather than fetching external media. Legacy totals-only verdicts remain reviewable without inventing component scores.
