# Song Battle V2.4 — configurable category modes

- Setup now offers Best of 3 (first to 2 points) and Best of 5 (first to 3 points), independently of category mode.
- **Change categories** keeps the existing Battle Board each round and excludes previously played/vetoed categories.
- **Single category** locks the first chosen category for the match. Later rounds open directly at song selection. Category Veto is only available before the first lock; per-category Time Out and Crowd Hype don't refill until a new category, while match-limited powers retain their previous behavior.
- Ties and Double Down preserve their existing scoring semantics; number of rounds can vary.
- Draft settings, saved match and current round persist on refresh and resume. Older sessions default to changing categories without losing state.
- Existing judging, private picks, playback recovery and score guards are unchanged.

Tests cover all four format/mode combinations in the state machine, migration, two browser matches, navigation, score preservation, and mobile layout; external media requests are blocked in browser tests.
