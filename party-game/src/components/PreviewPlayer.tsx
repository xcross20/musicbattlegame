import { useEffect, useRef, useState } from 'react'
import { classifyIframeFailure, creditPlaybackSeconds, describePreviewFailure, PREVIEW_START_SECONDS, previewStartForDuration } from '../lib/playback'
import type { PlaybackSample, PreviewFailure, PreviewFailureReason } from '../lib/playback'
export type { PreviewFailureReason } from '../lib/playback'

type Player = {
  destroy(): void
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getPlayerState(): number
  getCurrentTime(): number
  getDuration?(): number
  getPlaybackRate?(): number
  isMuted?(): boolean
  getVolume?(): number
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
  /** A delivery failure, not an ordinary playback pause, autoplay prompt or early end. */
  onFailure?: (reason: PreviewFailureReason, code?: number) => void
  /** Explicit opt-out for unavailable, too-short or persistently stalled videos. */
  onSkip?: () => void
  recoverEarlyEnd?: boolean
  smoothRecovery?: boolean
}
type PlaybackStatus = 'loading' | 'ready' | 'playing' | 'paused' | 'buffering' |
  'blocked' | 'muted' | 'failed' | 'ended' | 'short' | 'seeking'

const statusText: Record<PlaybackStatus, string> = {
  loading: 'Loading preview…',
  ready: 'Ready — press Play to start your 30-second preview.',
  playing: 'Now playing — listening time counts.',
  paused: 'Paused. The timer is stopped.',
  buffering: 'Buffering. The timer is stopped.',
  seeking: 'Waiting for the requested preview start position. The timer is stopped.',
  muted: 'Unmute to continue the listening timer.',
  blocked: 'Autoplay is blocked. Tap Play / resume to begin.',
  failed: 'Playback could not continue.',
  ended: 'The video ended before the full preview was heard.',
  short: 'This saved preview position is beyond the end of the video. Replay from the beginning or continue without the full preview.',
}

export default function PreviewPlayer({ videoId, seconds, position, onProgress, onDone, onFailure, onSkip, recoverEarlyEnd, smoothRecovery }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<Player | null>(null)
  const callbacks = useRef({ onProgress, onDone, onFailure, recoverEarlyEnd })
  callbacks.current = { onProgress, onDone, onFailure, recoverEarlyEnd }
  const resume = useRef({ seconds, position })
  resume.current = { seconds, position }
  const [status, setStatus] = useState<PlaybackStatus>('loading')
  const [failure, setFailure] = useState<PreviewFailure | null>(null)
  const [attempt, setAttempt] = useState(0)
  const restartingFromBeginning = useRef(false)
  const playAction = useRef<() => void>(() => {})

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
    let ready = false
    let waitingForGesture = true
    let playRequested = false
    let interval: number | undefined
    const container = host.current
    let lastMovement = performance.now()
    const report = (next: PlaybackStatus) => { if (!disposed && !finished) setStatus(next) }
    const reset = () => { baseline = null; lastMovement = performance.now() }
    const teardownPlayer = () => {
      const current = instance
      instance = null
      if (player.current === current) player.current = null
      try { current?.pauseVideo() } catch { /* failed iframe may be unavailable */ }
      try { current?.destroy() } catch { /* construction may not have completed */ }
      container?.replaceChildren()
    }
    const halt = (next: 'ended' | 'short') => {
      if (disposed || finished || halted) return
      if(callbacks.current.recoverEarlyEnd){failAttempt({reason:'stalled'});return}
      halted = true
      baseline = null
      if (interval !== undefined) window.clearInterval(interval)
      try { instance?.pauseVideo() } catch { /* failed iframe may be unavailable */ }
      report(next)
    }
    const failAttempt = (problem: PreviewFailure) => {
      // Set the guard before destroying: YouTube can synchronously emit stale
      // events during teardown, and parent recovery may immediately remount.
      if (disposed || finished || halted) return
      halted = true
      baseline = null
      if (interval !== undefined) window.clearInterval(interval)
      teardownPlayer()
      setFailure(problem)
      report('failed')
      callbacks.current.onFailure?.(problem.reason, problem.code)
    }
    const stalled = () => failAttempt({ reason: 'stalled' })
    playAction.current = () => {
      if (disposed || finished || halted || !instance) return
      waitingForGesture = false
      playRequested = true
      reset()
      report('ready')
      try { instance.playVideo() } catch { failAttempt({ reason: 'player' }) }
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
        try { if (playRequested || instance.getPlayerState() === 1) instance.seekTo(chosen, true) } catch { /* timer remains stopped until the position is observed */ }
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
      // Player-reported muted/zero-volume time must not earn credit.
      // Volume may be unavailable; this measures media progression, not audibility.
      if(instance?.isMuted?.()===true||instance?.getVolume?.()===0){baseline=null;lastMovement=current.wallTime;return}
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
    container?.replaceChildren(node)
    setFailure(null)
    report('loading')
    if (remaining <= 0) {
      // A remount immediately after persisting zero must complete the transition,
      // but never construct or play another iframe.
      const timeout = window.setTimeout(done, 0)
      return () => { disposed = true; playAction.current = () => {}; window.clearTimeout(timeout); node.remove() }
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      // Deferring a synchronous invalid-ID result also prevents a duplicate
      // callback during React StrictMode's setup/cleanup effect probe.
      const timeout = window.setTimeout(() => failAttempt({ reason: 'invalid' }), 0)
      return () => { disposed = true; playAction.current = () => {}; window.clearTimeout(timeout); node.remove() }
    }

    load().then(api => {
      if (disposed || halted) return
      try {
        instance = new api.Player(node, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0, playsinline: 1, rel: 0,
            start: Math.floor(startPosition), origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (disposed || finished || halted) return
              ready = true
              reset()
              const resolved = resolveOffset()
              if (resolved && isTooShort()) { halt('short'); return }
              report(resolved ? 'ready' : 'seeking')
              // The start parameter cues the video without initiating playback.
            },
            onAutoplayBlocked: () => {
              if (!halted && !finished && !disposed) {
                waitingForGesture = true
                baseline = null
                report('blocked')
              }
            },
            onError: (event?: { data?: number }) => failAttempt(classifyIframeFailure(event?.data)),
            onStateChange: (e: { data: number }) => {
              if (disposed || finished || halted) return
              if (e.data === 1) {
                playRequested = true
                waitingForGesture = false
                try { if (instance && instance.getCurrentTime() < startPosition - 2) instance.seekTo(startPosition, true) } catch { /* verify position in polling */ }
                reset()
                try {
                  const current = sample()
                  if (current) record(current)
                  report(current ? (instance?.isMuted?.()===true||instance?.getVolume?.()===0?'muted':'playing') : 'seeking')
                } catch { report('seeking') }
              } else if (e.data === 0) {
                // Capture the final media interval instead of losing the fraction
                // between the last poll and the actual end-of-video event.
                const before = startPosition
                try { const current = sample(); if (current && baseline) record(current) } catch { /* no unverifiable credit */ }
                // YouTube's end callback and monotonic clock can differ by a
                // few milliseconds. Treat only a sub-frame (10ms) remainder
                // at a genuine end event as completed, never a substantive gap.
                if (!finished && remaining <= 0.01 && reachedStart) {
                  remaining = 0
                  callbacks.current.onProgress(0, baseline?.position ?? startPosition)
                  done()
                }
                if (startPosition !== before && !finished) {
                  // Some short embeds immediately end at an out-of-range default
                  // seek before returning duration. The earlier valid offset is
                  // now known; give playback another chance automatically.
                  reset()
                  report('ready')
                  waitingForGesture = true
                  playRequested = false
                } else if (!finished) halt(isTooShort() ? 'short' : 'ended')
              } else {
                reset()
                if (e.data === 3) report('buffering')
                else if (e.data === 2) report('paused')
              }
            },
          },
        })
        if (halted || disposed) teardownPlayer()
        else player.current = instance
      } catch { failAttempt({ reason: 'player' }) }
    }, () => failAttempt({ reason: 'network' }))

    interval = window.setInterval(() => {
      if (disposed || finished || halted) return
      if (!instance) {
        if (performance.now() - lastMovement > 18000) stalled()
        return
      }
      try {
        const resolved = resolveOffset()
        if (resolved && isTooShort()) { halt('short'); return }
        const state = instance.getPlayerState()
        const wallTime = performance.now()
        if (state !== 1) {
          baseline = null
          if (state === 3 && wallTime - lastMovement > 18000 && !waitingForGesture) stalled()
          // A ready player waiting for a user gesture is ordinary autoplay
          // behavior, not a delivery failure just because the user takes time.
          else if ((state === -1 || state === 5) && wallTime - lastMovement > 18000 && !waitingForGesture) {
            if (ready && !playRequested) {
              waitingForGesture = true
              report('blocked')
            } else stalled()
          }
          return
        }
        const current = sample()
        if (!current) {
          baseline = null
          report('seeking')
          if (wallTime - lastMovement > 18000) stalled()
          return
        }
        record(current)
        if (!finished) report(instance?.isMuted?.()===true||instance?.getVolume?.()===0?'muted':'playing')
        if (wallTime - lastMovement > 18000) stalled()
      } catch {
        if (performance.now() - lastMovement > 18000) stalled()
      }
    }, 200)

    return () => {
      disposed = true
      playAction.current = () => {}
      if (interval !== undefined) window.clearInterval(interval)
      teardownPlayer()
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
    setFailure(null)
    setStatus('loading')
    setAttempt(a => a + 1)
  }
  const replay = status === 'ended' || status === 'short'
  const failed = status === 'failed' || replay
  const canRetry = replay || (failure && ['player', 'client-identity', 'network', 'stalled'].includes(failure.reason))
  const validVideoId = /^[A-Za-z0-9_-]{11}$/.test(videoId)

  return (
    <>
      <div ref={host} className="w-full max-w-xl mx-auto aspect-video rounded-xl overflow-hidden bg-black" />
      <p className="text-sm text-white/80 mt-2" role="status" aria-live="polite">{failure && status === 'failed' ? (smoothRecovery?'Playback interrupted.':describePreviewFailure(failure.reason, failure.code)) : statusText[status]}</p>
      <div className="flex flex-wrap gap-2 justify-center mt-3">
        {!failed && (
          <button type="button" className="glass-btn rounded-lg border border-white/20 px-4 py-2 text-sm"
            onClick={() => playAction.current()}
          >{status === 'ready' ? '▶ Play song' : 'Play / resume'}</button>
        )}
        {failed && canRetry && (
          <button type="button" className="glass-btn rounded-lg border border-white/20 px-4 py-2 text-sm"
            onClick={() => retry(replay)}
          >{replay ? 'Replay from start' : 'Retry preview'}</button>
        )}
        {status === 'failed' && validVideoId && (
          <a className="glass-btn rounded-lg border border-white/20 px-4 py-2 text-sm"
            href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
            target="_blank" rel="noopener noreferrer">Open on YouTube</a>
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
