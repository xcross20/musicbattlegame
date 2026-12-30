/** Fresh previews default to 1:30, with an earlier offset for short tracks. */
export const PREVIEW_START_SECONDS = 90
export const PREVIEW_LENGTH_SECONDS = 30

export function previewStartForDuration(duration?: number): number {
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) return PREVIEW_START_SECONDS
  return Math.min(PREVIEW_START_SECONDS, Math.max(0, duration - PREVIEW_LENGTH_SECONDS))
}

/** Conservative accounting: a timer advances only when both the media clock
 * and the monotonic wall clock move forward during consecutive playing samples.
 * Seeks, stalled frames and large gaps in polling do not earn listening time. */
export interface PlaybackSample {
  position: number
  wallTime: number
}

export function creditPlaybackSeconds(
  previous: PlaybackSample | null,
  current: PlaybackSample,
  playbackRate = 1,
): number {
  if (!previous || !Number.isFinite(current.position) || !Number.isFinite(current.wallTime)) return 0
  const wallSeconds = (current.wallTime - previous.wallTime) / 1000
  const mediaSeconds = current.position - previous.position
  if (wallSeconds <= 0 || wallSeconds > 0.8 || mediaSeconds <= 0 ||
      !Number.isFinite(playbackRate) || playbackRate <= 0) return 0
  // Account for the player's playback speed. A discontinuity larger than this
  // playback could have produced is a seek, not time spent hearing the song.
  const mediaWallSeconds = mediaSeconds / playbackRate
  if (mediaWallSeconds > wallSeconds + 0.2) return 0
  return Math.min(wallSeconds, mediaWallSeconds)
}

/** Distinct IFrame API errors and locally observed delivery failures. */
export type PreviewFailureReason =
  'restricted' | 'not-found' | 'client-identity' | 'invalid' | 'player' | 'network' | 'stalled'

export interface PreviewFailure {
  reason: PreviewFailureReason
  code?: number
}

export function classifyIframeFailure(rawCode: unknown): PreviewFailure {
  const code = typeof rawCode === 'number' && Number.isFinite(rawCode) ? rawCode : undefined
  switch (code) {
    case 2: return { reason: 'invalid', code }
    case 5: return { reason: 'player', code }
    case 100: return { reason: 'not-found', code }
    case 101:
    case 150: return { reason: 'restricted', code }
    case 153: return { reason: 'client-identity', code }
    default: return { reason: 'player', code }
  }
}

export function describePreviewFailure(reason: PreviewFailureReason, code?: number): string {
  const messages: Record<PreviewFailureReason, string> = {
    restricted: 'The video owner does not permit embedded playback. Choose another available version, or open the original on YouTube.',
    'not-found': 'This video is unavailable on YouTube (it may be private, deleted, or not found). Choose another version.',
    'client-identity': 'YouTube could not identify the embedded player or its referring site. Refresh and retry, or open the original on YouTube.',
    invalid: 'The video ID or player request is invalid. Choose another valid version.',
    player: 'The embedded YouTube player could not play this video. Retry or choose another version.',
    network: 'The YouTube player API could not load. Check your connection or browser restrictions, then retry.',
    stalled: 'Playback has stalled. Retry or choose another version.',
  }
  return `${messages[reason]}${code === undefined ? '' : ` (YouTube error ${code})`}`
}
