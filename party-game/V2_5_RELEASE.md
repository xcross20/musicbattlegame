# Song Battle V2.5 — playback selection reliability

## What we diagnosed
The live search could return instrumental/remix/unrelated choices before the requested recording, because it queried only YouTube Music video metadata and interpreted embedding eligibility as a strong ranking signal. YouTube error 150 is an actual refusal to embed even when the uploader metadata is positive. The official documentation distinguishes the flag from playback under platform policies and third-party claims.

## Changes
- Query both YouTube Music song and video metadata, normalize punctuation/ampersands/accents, prioritize matching credited artist and title, rank close song/artist matches ahead of variants and weaker matches, and prefer full-length previews; preserve metadata from the actual returned candidate and never automatically substitute a recording.
- Use quota-bounded official embeddable/syndicated search when metadata-eligible close matches are missing, even if many weaker uploads are eligible.
- Replace misleading “Embedding allowed” with “Metadata eligible · playback unverified.” Actual embedding can still be denied. Alternative styles and weaker search matches are explicitly labelled.
- Remember actual restricted/not-found/invalid failures in the current browser tab for six hours (maximum 32 video IDs), including failures persisted before upgrade. Exclude those IDs before the server truncates results; transient player, network, or identity errors do not cause a tab-wide exclusion. No cross-user blacklist or upstream query modification.
- Keep the original locked song, AI judgment, score logic, official player, and host-controlled external playback fallback intact. No unauthorized media retrieval, streaming, or bypass.

## Validation
Synthetic mocked upstream and browser tests verify metadata ranking, exclusions, error 150, recovery and unchanged gameplay. Actual video availability remains controlled by YouTube; no metadata API guarantees playback.
