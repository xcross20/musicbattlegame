# Song Battle V2 — release checklist

## Scope
Existing two-player shared-device game, not Arena Mode. Battle Board: 80 unique categories, expandable families, alias-aware search/deduplication, randomized draw, scores and responsive layout. Game state is a single tab-scoped session; refresh and browser back/forward change the view, not a round's identity, picks, scores, lifelines or verdict.

### Round invariants
- Category locks at entry to picking; a played category is excluded for the remainder of the match.
- Draft picks and absolute pick/defense deadlines are saved synchronously; elapsed deadlines settle the active turn, even on navigation.
- Locked picks cannot be modified; both players must lock before reveal. Previous-round callbacks are ignored.
- Each solo has 30 seconds of verified observed playback before advancing. Playback pauses during buffering, autoplay blocks, seeking and tab suspension. Failed/short/unavailable media allows an explicit skip; that is recorded as a skip, not as completed playback.
- Only judge stage may award a round; a second award and stale callbacks are no-ops. The winner view is final.
- Audio effects are optional original UI noise cues (off by default). No bundled song recordings.
- Existing AI/human/crowd modes retained. AI verdict failures allow a human decision; never expose provider secrets.

## Reproduce verification
```sh
cd party-game
npm ci
npm run build
npm test
python -m pip install -r requirements.txt
python -m unittest discover -s tests -p 'test_api.py'
npx playwright install --with-deps chromium
npm run test:e2e
```

Browser suites use synthetic search metadata, mocked AI results and a synthetic YouTube-compatible player; no protected tracks are downloaded or played in automated verification. The live app still depends on the availability and embedding rights of the user's chosen media, their browser autoplay policy and external API service. Game sessions are per browser tab, not synchronized across devices. The anonymous API has per-worker request budgets; distributed gateway rate limiting or authentication is recommended before broad public traffic.

## Deployment gate
All local build, regression and browser suites must pass; GitHub CI must be checked on the V2 PR before merging. Confirm the existing Railway production application's health and new build identity; smoke human game through winner and navigation. Roll back to the preceding known-good Railway deployment if a critical regression is found.
