import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import PreviewPlayer from '../../src/components/PreviewPlayer'
import { PREVIEW_START_SECONDS } from '../../src/lib/playback'

// Test harness only: no real artist, track, video, iframe, or network request
// participates. The browser spec installs a synthetic YouTube-compatible clock.
type Snapshot = { seconds: number; position?: number; done: number; skipped: number }
const empty: Snapshot = { seconds: 30, done: 0, skipped: 0 }
function Fixture() {
  const [snapshot, setSnapshot] = useState<Snapshot>(() => JSON.parse(sessionStorage.getItem('fixture-preview') || 'null') || empty)
  const [mounted, setMounted] = useState(true)
  useEffect(() => { sessionStorage.setItem('fixture-preview', JSON.stringify(snapshot)) }, [snapshot])
  return (
    <main>
      <span data-testid="remaining">{snapshot.seconds.toFixed(3)}</span>
      <span data-testid="position">{(snapshot.position ?? PREVIEW_START_SECONDS).toFixed(3)}</span>
      <span data-testid="done">{snapshot.done}</span>
      <span data-testid="skipped">{snapshot.skipped}</span>
      <button onClick={() => setMounted(m => !m)}>{mounted ? 'Unmount' : 'Mount'}</button>
      {mounted && (
        <PreviewPlayer
          videoId="testVideo01"
          seconds={snapshot.seconds}
          position={snapshot.position}
          onProgress={(seconds, position) => setSnapshot(s => ({ ...s, seconds, position }))}
          onDone={() => setSnapshot(s => ({ ...s, done: s.done + 1 }))}
          onSkip={() => { setSnapshot(s => ({ ...s, skipped: s.skipped + 1 })); setMounted(false) }}
        />
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><Fixture /></React.StrictMode>)
