import { useEffect, useRef, useState } from 'react'
import { creditPlaybackSeconds, PREVIEW_START_SECONDS, previewStartForDuration } from '../lib/playback'
import type { PlaybackSample } from '../lib/playback'

type Player = {
  destroy(): void
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getPlayerState(): number
  getCurrentTime(): number
  getDuration?(): number
  getPlaybackRate?(): number
}
type YTApi = { Player: new (node: HTMLElement, options: object) => Player }
type YouTubeWindow = Window & { YT?: YTApi; onYouTubeIframeAPIReady?: () => void }

let loading: Promise<YTApi> | undefined
function load(): Promise<YTApi> {
  const w = window as YouTubeWindow
  if (w.YT?.Player) return Promise.resolve(w.YT)
  if (loading) return loading

  loading = new Promise<YTApi>((resolve, reject) => {
    const prior = w.onYouTubeIframeAPIReady
    const script = document.createElement('script')
    let settled = false
    const cleanup = () => {
      window.clearTimeout(timeout)
      if (w.onYouTubeIframeAPIReady === ready) w.onYouTubeIframeAPIReady = prior
      script.onerror = null
    }
    const fail = () => {
      if (settled) return
      settled = true
      cleanup()
      script.remove()
      reject(new Error('Preview player unavailable'))
    }
    const ready = () => {
      try { prior?.() } catch { /* another consumer cannot block this player */ }
      if (settled) return
      if (!w.YT?.Player) { fail(); return }
      settled = true
      cleanup()
      resolve(w.YT)
    }
    const timeout = window.setTimeout(fail, 12000)
    w.onYouTubeIframeAPIReady = ready
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = fail
    document.head.appendChild(script)
  }).catch(err => {
    // A failed load must never poison the retry path.
    loading = undefined
    throw err
  })
  return loading
}

type Props = {
  videoId: string
  /** Remaining verified listening time, in seconds (may be fractional). */
  seconds: number
  /** Last verified position for the current track; defaults to 1:30 when absent. Explicit zero means replay from the beginning. */
  position?: number
  onProgress: (seconds: number, position: number) => void
  onDone: () => void
  /** Explicit opt-out for unavailable, too-short or persistently stalled videos. */
  onSkip?: () => void
}
type PlaybackStatus = 'loading' | 'ready' | 'playing' | 'paused' | 'buffering' |
  'blocked' | 'unavailable' | 'stalled' | 'ended' | 'short' | 'seeking'

const statusText: Record<PlaybackStatus, string> = {
  loading: 'Loading preview…',
  ready: 'Ready. Tap play if autoplay is blocked.',
  playing: 'Now playing — listening time counts.',
  paused: 'Paused. The timer is stopped.',
  buffering: 'Buffering. The timer is stopped.',
  seeking: 'Waiting for the requested preview start position. The timer is stopped.',
  blocked: 'Autoplay is blocked. Tap Play / resume to begin.',
  unavailable: 'This video is unavailable for embedded playback.',
  stalled: 'Playback has stalled. Retry or continue without the full preview.',
  ended: 'The video ended before the full preview was heard.',
  short: 'This saved preview position is beyond the end of the video. Replay from the beginning or continue without the full preview.',
}

export default function PreviewPlayer({ videoId, seconds, position, onProgress, onDone, onSkip }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<Player | null>(null)
  const callbacks = useRef({ onProgress, onDone })
  callbacks.current = { onProgress, onDone }
  const resume = useRef({ seconds, position })
  resume.current = { seconds, position }
  const [status, setStatus] = useState<PlaybackStatus>('loading')
  const [attempt, setAttempt] = useState(0)
  const restartingFromBeginning = useRef(false)
  const resetBaseline = useRef<() => void>(() => {})

  useEffect(() => {
    let disposed = false
    let instance: Player | null = null
    let baseline: PlaybackSample | null = null
    let remaining = Math.max(0, Math.min(30, resume.current.seconds))
    const fromBeginning = restartingFromBeginning.current
    const initialPosition = resume.current.position
    let startPosition = fromBeginning ? 0 : typeof initialPosition === 'number' && Number.isFinite(initialPosition)
      ? Math.max(0, initialPosition) : PREVIEW_START_SECONDS
    let reachedStart = false
    // An unplayed default checkpoint can choose an earlier starting point
    // when the embedded player exposes the actual video duration.
    let offsetResolved = fromBeginning || remaining !== 30 || startPosition !== PREVIEW_START_SECONDS
    let finished = false
    let halted = false
    let lastMovement = performance.now()
    const report = (next: PlaybackStatus) => { if (!disposed && !finished) setStatus(next) }
    const reset = () => { baseline = null; lastMovement = performance.now() }
    resetBaseline.current = reset
    const halt = (next: PlaybackStatus) => {
      halted = true
      baseline = null
      try { instance?.pauseVideo() } catch { /* failed iframe may be unavailable */ }
      report(next)
    }

    const duration = (): number | undefined => {
      try {
        const value = instance?.getDuration?.()
        return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
      } catch { return undefined }
    }
    const isTooShort = () => {
      const length = duration()
      return length !== undefined && startPosition >= length
    }

    // Returns true once the starting checkpoint is eligible for verification.
    // Never alter an already-heard or explicitly adjusted checkpoint on resume.
    const resolveOffset = () => {
      if (offsetResolved) return true
      if (!instance) return false
      if (!instance.getDuration) { offsetResolved = true; return true }
      const length = duration()
      if (length === undefined) return false
      offsetResolved = true
      const chosen = previewStartForDuration(length)
      if (chosen !== startPosition) {
        startPosition = chosen
        reachedStart = false
        reset()
        callbacks.current.onProgress(remaining, chosen)
        try { instance.seekTo(chosen, true) } catch { /* timer remains stopped until the position is observed */ }
      }
      return true
    }

    const done = () => {
      if (disposed || finished) return
      finished = true
      try { instance?.pauseVideo() } catch { /* player may already be gone */ }
      callbacks.current.onDone()
    }

    const sample = (): PlaybackSample | null => {
      if (!instance || !resolveOffset() || isTooShort()) return null
      const current = { position: instance.getCurrentTime(), wallTime: performance.now() }
      if (!reachedStart) {
        // YouTube can seek to an earlier keyframe; a previous position can also
        // linger during a backward seek. Only begin once the chosen position
        // itself has actually been observed.
        if (!Number.isFinite(current.position) ||
          current.position < startPosition || current.position > startPosition + 2) return null
        reachedStart = true
      }
      return current
    }

    const record = (current: PlaybackSample) => {
      const credited = creditPlaybackSeconds(baseline, current, instance?.getPlaybackRate?.() ?? 1)
      const firstSample = baseline === null
      baseline = current
      if (firstSample) lastMovement = current.wallTime
      if (credited <= 0) return
      lastMovement = current.wallTime
      remaining = Math.max(0, remaining - credited)
      // Remove only floating-point roundoff at an exact 30-second boundary.
      if (remaining < 1e-6) remaining = 0
      callbacks.current.onProgress(remaining, current.position)
      if (remaining <= 0) done()
    }

    const node = document.createElement('div')
    host.current?.replaceChildren(node)
    report('loading')
    if (remaining <= 0) {
      // A remount immediately after persisting zero must complete the transition,
      // but never construct or play another iframe.
      const timeout = window.setTimeout(done, 0)
      return () => { disposed = true; window.clearTimeout(timeout); node.remove() }
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      halt('unavailable')
      return () => { disposed = true; node.remove() }
    }

    load().then(api => {
      if (disposed) return
      instance = new api.Player(node, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1, playsinline: 1, rel: 0,
          start: Math.floor(startPosition), origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (disposed || finished || halted) return
            reset()
            const resolved = resolveOffset()
            if (resolved && isTooShort()) { halt('short'); return }
            report(resolved ? 'ready' : 'seeking')
            if (instance) {
              try { instance.seekTo(startPosition, true) } catch { /* start param provides fallback */ }
            }
          },
          onAutoplayBlocked: () => { if (!halted && !finished && !disposed) { baseline = null; report('blocked') } },
          onError: () => {
            if (!halted && !finished && !disposed) {
              const resolved = resolveOffset()
              halt(resolved && isTooShort() ? 'short' : 'unavailable')
            }
          },
          onStateChange: (e: { data: number }) => {
            if (disposed || finished || halted) return
            if (e.data === 1) {
              reset()
              try {
                const current = sample()
                if (current) record(current)
                report(current ? 'playing' : 'seeking')
              } catch { report('seeking') }
            } else if (e.data === 0) {
              // Capture the final media interval instead of losing the fraction
              // between the last poll and the actual end-of-video event.
              const before = startPosition
              try { const current = sample(); if (current && baseline) record(current) } catch { /* no unverifiable credit */ }
              if (startPosition !== before && !finished) {
                // Some short embeds immediately end at an out-of-range default
                // seek before returning duration. The earlier valid offset is
                // now known; give playback another chance automatically.
                reset()
                report('ready')
                try { instance?.playVideo() } catch { halt('unavailable') }
              } else if (!finished) halt(isTooShort() ? 'short' : 'ended')
            } else {
              reset()
              if (e.data === 3) report('buffering')
              else if (e.data === 2) report('paused')
            }
          },
        },
      })
      player.current = instance
    }).catch(() => halt('unavailable'))

    const interval = window.setInterval(() => {
      if (disposed || finished || halted) return
      if (!instance) {
        if (performance.now() - lastMovement > 18000) halt('stalled')
        return
      }
      try {
        const resolved = resolveOffset()
        if (resolved && isTooShort()) { halt('short'); return }
        const state = instance.getPlayerState()
        const wallTime = performance.now()
        if (state !== 1) {
          baseline = null
          if (state === 3 && wallTime - lastMovement > 18000) halt('stalled')
          // An unstarted player without an autoplay event can still be blocked.
          else if ((state === -1 || state === 5) && wallTime - lastMovement > 18000) halt('stalled')
          return
        }
        const current = sample()
        if (!current) {
          baseline = null
          report('seeking')
          if (wallTime - lastMovement > 18000) halt('stalled')
          return
        }
        record(current)
        if (!finished) report('playing')
        if (wallTime - lastMovement > 18000) halt('stalled')
      } catch {
        if (performance.now() - lastMovement > 18000) halt('stalled')
      }
    }, 200)

    return () => {
      disposed = true
      resetBaseline.current = () => {}
      window.clearInterval(interval)
      if (player.current === instance) player.current = null
      try { instance?.destroy() } catch { /* failed embeds may not be initialized */ }
      node.remove()
    }
  }, [videoId, attempt])

  const retry = (fromBeginning: boolean) => {
    if (fromBeginning) {
      // Persist the seek itself before restarting so a refresh at this instant
      // resumes from the beginning rather than the expired end of the video.
      callbacks.current.onProgress(resume.current.seconds, 0)
      resume.current.position = 0
    }
    restartingFromBeginning.current = fromBeginning
    setStatus('loading')
    setAttempt(a => a + 1)
  }
  const replay = status === 'ended' || status === 'short'
  const failed = status === 'unavailable' || status === 'stalled' || replay

  return (
    <>
      <div ref={host} className="w-full max-w-xl mx-auto aspect-video rounded-xl overflow-hidden bg-black" />
      <p className="text-sm text-white/80 mt-2" role="status" aria-live="polite">{statusText[status]}</p>
      <div className="flex flex-wrap gap-2 justify-center mt-3">
        {!failed && (
          <button type="button" className="glass-btn rounded-lg border border-white/20 px-4 py-2 text-sm"
            onClick={() => { resetBaseline.current(); try { player.current?.playVideo() } catch { setStatus('unavailable') } }}
          >Play / resume</button>
        )}
        {failed && (
          <button type="button" className="glass-btn rounded-lg border border-white/20 px-4 py-2 text-sm"
            onClick={() => retry(replay)}
          >{replay ? 'Replay from start' : 'Retry preview'}</button>
        )}
        {failed && onSkip && (
          <button type="button" className="glass-btn rounded-lg border border-amber-400/40 text-amber-200 px-4 py-2 text-sm"
            onClick={() => { try { player.current?.pauseVideo() } catch { /* unavailable */ }; onSkip() }}
          >Continue without full preview</button>
        )}
      </div>
      {failed && <p className="text-xs text-white/50 mt-2">Your verified listening time is preserved on retry. Skipping does not award points.</p>}
    </>
  )
}
