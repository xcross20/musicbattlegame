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
