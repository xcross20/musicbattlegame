# Song Battle V2.3 — Visual experience upgrade

The visual brief called this upgrade V2.2; the application already shipped the V2.2 YouTube selection and playback recovery release. V2.3 keeps those reliability improvements intact.

## What changed
- New game lobby with responsive vinyl artwork, quick rules, start and saved-match resume.
- Rivalry-first setup with blue and pink player cards, Quick Battle and Main Event, all three judges, collapsed advanced defense settings.
- Compact Battle Board with score-integrated veto details, equal-height short category labels, searchable original wording, dramatic random draw and sticky lock-in bar.
- Active picker sees the larger countdown, song search and secret pick first, with three quick power-ups and a collapsed inventory; the UI discloses only the controls relevant to the current phase.
- Shared midnight, lime, player blue/pink and victory gold visual language; no added gameplay mode.

## Compatibility and boundaries
- Existing saved round schema, player picks, embedded playback screening, alternate-version recovery, host-timed fallback, weighted AI verdicts, score guardrails and all three judging modes are retained.
- Home is a navigation view, not a match reset. A new match requires confirmation if one is saved. Existing setup and game routes remain valid.
- User-supplied selection determines song identity; no media fetched or reconstructed in automated tests. YouTube metadata eligibility does not guarantee playable media.
- Match sessions remain browser-tab-local. Arena Mode is not included.

## Validation
Run the TypeScript/production build, Node unit tests, mocked Flask API tests, and browser tests. Browser fixtures use synthetic selections and mocked player events. Verify fresh entry, saved-match resume, setup configuration, both responsive layouts, board selection/veto, lifeline behavior and existing reveal/recovery/award flows.
