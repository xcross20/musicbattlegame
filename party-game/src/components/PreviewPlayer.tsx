import { useEffect, useRef, useState } from 'react'
import { creditPlaybackSeconds } from '../lib/playback'
import type { PlaybackSample } from '../lib/playback'

type Player = {
  destroy(): void
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getPlayerState(): number
  getCurrentTime(): number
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
  /** Last verified position for the current track; not inferred from seconds. */
  position?: number
  onProgress: (seconds: number, position: number) => void
  onDone: () => void
  /** Explicit opt-out for unavailable, too-short or persistently stalled videos. */
  onSkip?: () => void
}
type PlaybackStatus = 'loading' | 'ready' | 'playing' | 'paused' | 'buffering' |
  'blocked' | 'unavailable' | 'stalled' | 'ended'

const statusText: Record<PlaybackStatus, string> = {
  loading: 'Loading preview…',
  ready: 'Ready. Tap play if autoplay is blocked.',
  playing: 'Now playing — listening time counts.',
  paused: 'Paused. The timer is stopped.',
  buffering: 'Buffering. The timer is stopped.',
  blocked: 'Autoplay is blocked. Tap Play / resume to begin.',
  unavailable: 'This video is unavailable for embedded playback.',
  stalled: 'Playback has stalled. Retry or continue without the full preview.',
  ended: 'The video ended before the full preview was heard.',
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
    const startPosition = fromBeginning ? 0 : Math.max(0, resume.current.position ?? (30 - remaining))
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

    const done = () => {
      if (disposed || finished) return
      finished = true
      try { instance?.pauseVideo() } catch { /* player may already be gone */ }
      callbacks.current.onDone()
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
            if (disposed || finished) return
            reset()
            report('ready')
            if (instance && startPosition > 0) {
              try { instance.seekTo(startPosition, true) } catch { /* start param provides fallback */ }
            }
          },
          onAutoplayBlocked: () => { baseline = null; report('blocked') },
          onError: () => halt('unavailable'),
          onStateChange: (e: { data: number }) => {
            if (disposed || finished || halted) return
            reset()
            if (e.data === 1) report('playing')
            else if (e.data === 0) halt('ended')
            else if (e.data === 3) report('buffering')
            else if (e.data === 2) report('paused')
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
        const state = instance.getPlayerState()
        const wallTime = performance.now()
        if (state !== 1) {
          baseline = null
          if (state === 3 && wallTime - lastMovement > 18000) halt('stalled')
          // An unstarted player without an autoplay event can still be blocked.
          else if ((state === -1 || state === 5) && wallTime - lastMovement > 18000) halt('stalled')
          return
        }
        const current = { position: instance.getCurrentTime(), wallTime }
        const credited = creditPlaybackSeconds(baseline, current, instance.getPlaybackRate?.() ?? 1)
        baseline = current
        if (credited <= 0) {
          if (wallTime - lastMovement > 18000) halt('stalled')
          return
        }
        lastMovement = wallTime
        report('playing')
        remaining = Math.max(0, remaining - credited)
        callbacks.current.onProgress(remaining, current.position)
        if (remaining <= 0) done()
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
  const failed = status === 'unavailable' || status === 'stalled' || status === 'ended'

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
            onClick={() => retry(status === 'ended')}
          >{status === 'ended' ? 'Replay from start' : 'Retry preview'}</button>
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
