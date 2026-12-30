# Song Battle V2.2 — YouTube playback resilience

## Search and selection
- Song metadata search continues to work even when the optional official YouTube Data API key is absent.
- When configured, the server checks a bounded batch of candidates using YouTube Data API v3 `videos.list` (status, duration, age/region restrictions). Known blocked/unavailable/private/age-restricted results are removed. When there are few eligible candidates or a replacement is requested, filtered official `search.list` can supplement the results using embeddable/syndicated criteria.
- Eligible results rank first, but are explicitly **metadata-only, not guaranteed to play**. A failed or missing check returns an unchecked status, not a false guarantee. No video or audio is downloaded by our server.
- Debounced query, short-lived cache and bounded process-local request budgets conserve quota. Quotas remain subject to Google Cloud limits.
- Players may still type their song manually if nothing matches.

## Recovery during an individual preview
- Separate error messages and codes for invalid IDs (2), player failure (5), unavailable video (100), embed restriction (101/150), embedded-client identity (153), network failures, and stalls. Playback pauses, ordinary buffering, blocked autoplay and short tracks are not falsely labeled as rights-holder rejection.
- Retry transient errors, or **Find another version**. The host must explicitly choose an upload of the same recording. The canonical locked song, original metadata and AI verdict do not change; the alternate upload gets a fresh verified preview.
- **Play externally** opens the official YouTube watch page at the current checkpoint (or the host may use their own authorized player). The host starts a timer after audio becomes audible and must confirm listening. This timer is explicitly unverified: it does not increment embedded verified playback or automatically award anything. A paused external track can be retimed or skipped.
- Recovery state, failed upload IDs, selected alternate, manual timer and host confirmation persist across refresh and navigation. Old player callbacks cannot alter replacement attempts or award points.
- No unauthorized media extraction, proxying, embedding bypass, automated external playback or music downloads.

## Enable official metadata screening
In Google Cloud Console, enable **YouTube Data API v3**, create an API key restricted to that API and add it to the existing Railway `song-battle` production service as `YOUTUBE_API_KEY`. Do not put credentials in the repo or chat. Optionally set `YOUTUBE_REGION_CODE` (defaults to US). Deploy the change. GET `/api/health` returns `youtubeScreening:true` when a key is configured; actual eligibility still depends on successful metadata requests and YouTube player policy.

## Verification
```sh
npm ci
npm run build
npm test
python -m pip install -r requirements.txt
python -m unittest discover -s tests -p 'test_*.py'
npx playwright install --with-deps chromium
npm run test:e2e
```
All browser/metadata tests use mocked providers and synthetic IDs; they do not fetch or play protected music. Live production health and synthetic browser failure/recovery smoke tests follow merge.

Official references: [YouTube search.list](https://developers.google.com/youtube/data/reference/rest/v3/search/list), [YouTube videos metadata](https://developers.google.com/youtube/data/reference/rest/v3/videos), [IFrame Player API errors](https://developers.google.com/youtube/iframe_api_reference).
