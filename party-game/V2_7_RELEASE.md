# Song Battle V2.7 — smart playback recovery

## Scope

The existing 1v1 game retains its locked song identity, category, scoring, judging, lifelines, match format and navigation. This release improves preview delivery and recovery, not judging or Arena Mode.

### Playback behavior

- At lock-in the game prepares a bounded set of candidate uploads using **metadata only**. It does not create a hidden player or play the opponent's song. The selected upload remains the primary choice.
- The new `GET /api/playback-sources` endpoint requires title and artist, excludes rejected IDs, and returns up to five exact normalized catalog matches after official YouTube Data API screening. Catalog album audio is ranked first among automatic alternatives. Missing eligibility, unclear credit, a different title/artist, restrictions in the configured catalog region, short clips, and explicit non-catalog types are excluded. A metadata match is not proof of recording identity or successful playback. The catalog uses the same `YOUTUBE_REGION_CODE` (default US) as regular search; it does not infer the viewer’s location. `region=unknown` requests strictly worldwide eligibility; the normal official player enforces actual viewer-region availability.
- When the visible standard YouTube embed reports a recoverable failure, the recovery engine can try a different screened candidate. It does not retry the rejected upload automatically or bypass any platform/rights-holder restriction. Network or client-identity problems may affect the whole player and are handled as such.
- Verified listening progress is preserved through interrupted playback, source switches, refresh and navigation. Time is credited from actual player-reported media progression, not elapsed wall time while paused, buffering, or waiting for a gesture. The default preview starts at 1:30 where possible; short tracks use a valid earlier window.
- Autoplay blocks request a tap instead of consuming the timer or repeatedly switching sources. If the available candidates are exhausted, the host retains explicit manual controls, official watch-page/host-timed playback, and continue-without-preview. These do not forfeit a round or consume a lifeline.

## Boundaries

- YouTube's `status.embeddable` is uploader metadata, not guaranteed playback. Platform policy, regional restrictions, ads, browser policies, and third-party claims can still affect delivery. Successful embedded playback does not establish music licensing or independently identify the recording.
- No direct stream extraction, download, hidden playback, proxying, ad avoidance, or alternative unlicensed music provider is introduced. Only the normal visible official player is used for user-selected songs. This release does not claim that every song has an eligible alternate.
- Player-reported motion is the best available timing signal, not proof a person heard the music or that every streamed second was music rather than an ad. Testing uses invented metadata, synthetic IDs and a mocked player clock, not protected recordings.

References: [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference), [YouTube video metadata](https://developers.google.com/youtube/data/reference/rest/v3/videos), [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality).
