import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import PreviewPlayer from '../../src/components/PreviewPlayer'
import type { PreviewFailure } from '../../src/lib/playback'
import { PREVIEW_START_SECONDS } from '../../src/lib/playback'

// Test harness only: no real artist, track, video, iframe, or network request
// participates. The browser spec installs a synthetic YouTube-compatible clock.
type Snapshot = { seconds: number; position?: number; done: number; skipped: number; failures: PreviewFailure[] }
const empty: Snapshot = { seconds: 30, done: 0, skipped: 0, failures: [] }
function Fixture() {
  const [snapshot, setSnapshot] = useState<Snapshot>(() => ({ ...empty, ...JSON.parse(sessionStorage.getItem('fixture-preview') || 'null') }))
  const [mounted, setMounted] = useState(true)
  useEffect(() => { sessionStorage.setItem('fixture-preview', JSON.stringify(snapshot)) }, [snapshot])
  return (
    <main>
      <span data-testid="remaining">{snapshot.seconds.toFixed(3)}</span>
      <span data-testid="position">{(snapshot.position ?? PREVIEW_START_SECONDS).toFixed(3)}</span>
      <span data-testid="done">{snapshot.done}</span>
      <span data-testid="skipped">{snapshot.skipped}</span>
      <span data-testid="failures">{snapshot.failures.length}</span>
      <span data-testid="last-failure">{snapshot.failures.map(f => f.reason + ':' + (f.code ?? 'none')).at(-1) ?? ''}</span>
      <button onClick={() => setMounted(m => !m)}>{mounted ? 'Unmount' : 'Mount'}</button>
      {mounted && (
        <PreviewPlayer
          videoId={new URLSearchParams(location.search).get('videoId') ?? 'testVideo01'}
          seconds={snapshot.seconds}
          position={snapshot.position}
          onProgress={(seconds, position) => setSnapshot(s => ({ ...s, seconds, position }))}
          onDone={() => setSnapshot(s => ({ ...s, done: s.done + 1 }))}
          onFailure={(reason, code) => setSnapshot(s => ({ ...s, failures: [...s.failures, { reason, code }] }))}
          onSkip={() => { setSnapshot(s => ({ ...s, skipped: s.skipped + 1 })); setMounted(false) }}
        />
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><Fixture /></React.StrictMode>)
