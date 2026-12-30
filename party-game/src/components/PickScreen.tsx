import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import Countdown from './Countdown'
import GameNav from './GameNav'
import { normalizeSongQuery, rankSongResults, searchSongs, songEmbeddingLabel, songMatchLabel, type SongResult } from '../lib/api'
import type { GameState } from '../App'
import LifelineCard, { POWER_UPS, type PowerUp } from './LifelineCard'
import { activePlayer, beginReveal, changeDraft, consumeLifeline, lockPick, startTurn as beginTurn, swapLockedPick } from '../gameState'
import type { Phase, PlayerKey } from '../types'
import './PickScreen.css'


type ReadyPowerUp = Exclude<PowerUp, 'categoryVeto' | 'songSwap'>
const QUICK_POWER_UPS: ReadyPowerUp[] = ['timeOut', 'doubleDown', 'judgesClue']
const OTHER_POWER_UPS: PowerUp[] = ['phoneFriend', 'crowdHype', 'songSwap', 'categoryVeto']
const READY_POWER_UPS: ReadyPowerUp[] = [...QUICK_POWER_UPS, 'phoneFriend', 'crowdHype']

const ACCENTS: Record<PlayerKey, { text: string; ring: string; soft: string; hex: string }> = {
  p1: {
    text: 'text-blue-400',
    ring: 'border-blue-400/30',
    soft: 'bg-blue-500/10',
    hex: '#60a5fa',
  },
  p2: {
    text: 'text-pink-400',
    ring: 'border-pink-400/30',
    soft: 'bg-pink-500/10',
    hex: '#f472b6',
  },
}

export default function PickScreen({
  state,
  setState,
  onJump,
}: {
  state: GameState
  setState: React.Dispatch<React.SetStateAction<GameState>>
  onJump: (phase: Phase) => void
}) {
  const turn = activePlayer(state)
  const bothLocked = state.locked.p1 && state.locked.p2
  const stage = state.pickDeadline === null ? 'handoff' : 'picking'
  const deadline = state.pickDeadline ?? 0
  const draft = state.drafts[turn]
  const [suggestions, setSuggestions] = useState<SongResult[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [inventoryOpen, setInventoryOpen] = useState(false)
  const [searchStatus, setSearchStatus] = useState<'idle' | 'searching' | 'results' | 'empty' | 'error'>('idle')
  const searchCache = useRef(new Map<string, SongResult[]>())
  const queryKeyRef = useRef('')
  const startSearchRef = useRef<(() => void) | null>(null)
  const requestRef = useRef<AbortController | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelSearch = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    requestRef.current?.abort()
    requestRef.current = null
    startSearchRef.current = null
    queryKeyRef.current = ''
  }, [])

  useEffect(() => {
    cancelSearch()
    setSuggestions([])
    setShowSuggestions(false)
    setSearchStatus('idle')
    searchCache.current.clear()
    return cancelSearch
  }, [turn, stage, cancelSearch])

  // Inventory is a per-turn presentation preference, never an inherited
  // gameplay action or a view of the other player's power-up state.
  useEffect(() => { setInventoryOpen(false) }, [turn, stage, state.round])

  const queueSearch = (value: string, immediately = false) => {
    const clean = normalizeSongQuery(value)
    const key = clean.toLocaleLowerCase()
    if (clean.length < 2) {
      cancelSearch()
      setSuggestions([])
      setShowSuggestions(false)
      setSearchStatus('idle')
      return
    }
    const cached = searchCache.current.get(key)
    if (cached) {
      cancelSearch()
      setSuggestions(cached)
      setShowSuggestions(cached.length > 0)
      setSearchStatus(cached.length > 0 ? 'results' : 'empty')
      return
    }
    // Enter / explicit search can flush a pending debounce but never duplicate an in-flight request.
    if (queryKeyRef.current === key && requestRef.current) {
      if (immediately && timerRef.current && startSearchRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
        startSearchRef.current()
      }
      return
    }
    cancelSearch()
    setSuggestions([])
    setShowSuggestions(false)
    setSearchStatus('searching')
    const controller = new AbortController()
    requestRef.current = controller
    queryKeyRef.current = key
    const start = async () => {
      timerRef.current = null
      startSearchRef.current = null
      try {
        const results = rankSongResults(await searchSongs(clean, controller.signal))
        if (controller.signal.aborted || requestRef.current !== controller) return
        // Cache this turn's completed queries, not private picks or permanent account data.
        if (searchCache.current.size >= 20) {
          const oldest = searchCache.current.keys().next().value
          if (oldest !== undefined) searchCache.current.delete(oldest)
        }
        searchCache.current.set(key, results)
        setSuggestions(results)
        setShowSuggestions(results.length > 0)
        setSearchStatus(results.length > 0 ? 'results' : 'empty')
      } catch {
        if (!controller.signal.aborted && requestRef.current === controller) {
          setSearchStatus('error')
        }
      } finally {
        if (requestRef.current === controller) {
          requestRef.current = null
          queryKeyRef.current = ''
        }
      }
    }
    startSearchRef.current = start
    if (immediately) void start()
    else timerRef.current = setTimeout(start, 425)
  }
  const handleInput = (value: string) => {
    setState(s => changeDraft(s, turn, { query: value, selected: null }))
    queueSearch(value)
  }

  const chooseSuggestion = (song: SongResult) => {
    cancelSearch()
    setState(s => changeDraft(s, turn, { query: song.title, selected: song }))
    setSuggestions([])
    setShowSuggestions(false)
    setSearchStatus('idle')
  }

  const finishTurn = (key: PlayerKey) => {
    cancelSearch()
    setState(s => lockPick(s, key))
  }
  const startTurn = () => setState(s => beginTurn(s, turn))
  const handleTimeUp = () => finishTurn(turn)
  const activate = (kind: ReadyPowerUp) =>
    setState(s => consumeLifeline(s, turn, kind))
  const activateSwap = (key: PlayerKey) => {
    cancelSearch()
    setSuggestions([])
    setShowSuggestions(false)
    setSearchStatus('idle')
    setState(s => swapLockedPick(s, key))
  }
  const playerName = turn === 'p1' ? state.player1.name : state.player2.name
  const other = turn === 'p1' ? 'p2' : 'p1'
  const otherName = turn === 'p1' ? state.player2.name : state.player1.name
  const accent = ACCENTS[turn]
  const panel = { ...draft, suggestions, showSuggestions, searchStatus }
  const hasPick = !!(panel.selected || panel.query.trim())
  const pickTitle = panel.selected ? panel.selected.title : panel.query.trim() || 'Nothing picked yet'
  const pickArtist = panel.selected?.artist || ''
  const notes = state.lifelineNotes[turn]
  const availableCount = READY_POWER_UPS.filter(kind => state.lifelines[kind][turn]).length
  const heldCount = (Object.keys(POWER_UPS) as PowerUp[]).filter(kind => state.lifelines[kind][turn]).length

  return (
    <div className="relative min-h-screen flex flex-col pick-page" style={{ '--pick-player': accent.hex } as React.CSSProperties}>
      <SceneBackground />
      <GameNav
        phase="pick"
        onBack={() => onJump('prompt')}
        onJump={onJump}
        p1Name={state.player1.name}
        p2Name={state.player2.name}
        p1Points={state.player1.points}
        p2Points={state.player2.points}
        round={state.round}
      />

      <div className="relative z-10 flex-1 pick-content">
        <div className="pick-shell">
          <header className="pick-prompt-strip">
            <div className="pick-prompt-meta"><span className="pick-live-mark">SONG SELECTION</span><span>{state.prompt.kind} · Round {state.round}</span></div>
            <h1 className="font-display pick-prompt-title">{state.prompt.text}</h1>
            {state.categoryMode === 'single' && <p className="text-[11px] mt-1 font-bold text-lime-200 uppercase tracking-wider">Single category · Locked for this match</p>}
          </header>

          {bothLocked && <div className="pick-intermission text-center">
            <span className="text-[11px] font-bold tracking-[0.2em] uppercase text-lime-200">ROUND {state.round} · DOUBLE LOCK</span>
            <h2 className="font-display text-2xl font-bold mt-2 mb-3">Both picks are locked</h2>
            {state.revealStarted ? <>
              <p className="text-white/60 mb-5">Your picks are preserved. Continue your round.</p>
              <button onClick={() => onJump(state.roundWinner !== null ? 'winner' : 'reveal')} className="pick-primary-action">Resume round →</button>
            </> : <>
              <p className="text-white/75 mb-5">Songs are still hidden. This is the last chance for either player to use a Song Swap.</p>
              <section className="lifeline-panel text-left mb-5" aria-label="Pre-reveal Song Swap">
                <div className="lifeline-heading"><h2>Last chance power-up</h2><span className="lifeline-count">{Number(state.lifelines.songSwap.p1) + Number(state.lifelines.songSwap.p2)} / 2 available</span></div>
                <p className="text-xs text-white/65 mb-3">A swap returns the phone to that player for a fresh 30 seconds. Their opponent's locked song stays hidden.</p>
                <div className="lifeline-grid">
                  {(['p1','p2'] as const).map(key => <LifelineCard key={key} kind="songSwap" playerName={key === 'p1' ? state.player1.name : state.player2.name} remaining={state.lifelines.songSwap[key]} enabled={true} onActivate={() => activateSwap(key)} />)}
                </div>
              </section>
              <button onClick={() => setState(beginReveal)} className="pick-primary-action">Reveal songs →</button>
            </>}
          </div>}
          {!bothLocked && stage === 'handoff' && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="pick-intermission pick-handoff text-center"
            >
              <div
                className="pick-player-medallion"
              >
                <span className={`text-lg font-bold ${accent.text}`}>{turn === 'p1' ? '1' : '2'}</span>
              </div>
              <div className="text-[11px] uppercase tracking-[0.22em] text-white/35 mb-2">
                Pass the phone
              </div>
              <h2 className="font-display pick-handoff-name">{playerName}</h2>
              <p className="text-sm text-white/50 mb-2">
                {state.locked[other]
                  ? `${otherName} is locked in. Do not peek. You get 30 seconds.`
                  : `${otherName} looks away. You get 30 seconds.`}
              </p>
              <p className="text-xs text-white/30 mb-6">Picks stay hidden until both players are done.</p>
              <button
                onClick={startTurn}
                className="pick-primary-action"
              >
                I&apos;m ready — start my 30s
              </button>
            </motion.div>
          )}

          {!bothLocked && stage === 'picking' && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="pick-turn-layout"
            >
              <header className="pick-turn-header">
                <div className="pick-turn-identity">
                  <div className="pick-turn-number" aria-hidden="true">0{turn === 'p1' ? '1' : '2'}</div>
                  <div className="min-w-0">
                    <div className="pick-turn-kicker">PLAYER {turn === 'p1' ? 'ONE' : 'TWO'} · YOUR TURN</div>
                    <h2 className="font-display pick-turn-title">{playerName}&apos;s turn</h2>
                    <p className="pick-private-label"><span aria-hidden="true">●</span> Your pick is hidden from {otherName}</p>
                  </div>
                </div>
                <div className="pick-clock" aria-label="Song selection countdown">
                  <Countdown deadline={deadline} onEnd={handleTimeUp} label="Your timer" />
                </div>
              </header>

              <section className="pick-main-card" aria-label="Choose your secret song">
                <div className="pick-main-heading">
                  <div><p className="pick-section-kicker">01 / THE PICK</p><h3 className="font-display">Find your track.</h3></div>
                  <span className="pick-private-chip"><span aria-hidden="true">●</span> SECRET PICK</span>
                </div>

                {state.doubled[turn] && (
                  <div className="pick-double-badge">
                    DOUBLE DOWN · 2 points if you win
                  </div>
                )}

                {notes.length > 0 && <ul className="lifeline-notes" aria-live="polite" aria-label="Active power-ups">
                  {notes.map((note, idx) => <li key={idx}>{note}</li>)}
                </ul>}

                <div className="pick-search-panel">
                  <div className="pick-search-row">
                    <input
                      type="text"
                      value={panel.query}
                      onChange={e => handleInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); queueSearch(panel.query, true) } }}
                      placeholder="Search a song or artist…" aria-label="Search a song" maxLength={160}
                      autoFocus
                      className="pick-song-input"
                    />
                    <button
                      type="button" className="pick-search-button"
                      disabled={normalizeSongQuery(panel.query).length < 2}
                      onClick={() => queueSearch(panel.query, true)}
                    >Find videos</button>
                  </div>
                  <div className="pick-search-status" aria-live="polite">
                    {panel.searchStatus === 'searching' ? <>
                      <span className="pick-search-spinner" aria-hidden="true" /> Searching for matching videos…
                    </> : panel.searchStatus === 'empty'
                      ? 'No matching videos found. Try title + artist, or lock in your typed song.'
                      : panel.searchStatus === 'error'
                      ? 'Video search is temporarily unavailable. Retry or lock in your typed song.'
                      : panel.searchStatus === 'results'
                      ? 'Select a video below. Embedding metadata is not a guarantee of playback.'
                      : panel.selected
                      ? 'Video selected. Actual playback will be checked during reveal.'
                      : 'Type at least 2 characters to search. You can also lock in a song manually.'}
                  </div>
                  {panel.showSuggestions && panel.suggestions.length > 0 && (
                    <div className="pick-search-results" aria-label="Matching song videos">
                      {panel.suggestions.map(song => (
                        <button
                          key={song.videoId}
                          type="button"
                          onClick={() => chooseSuggestion(song)}
                          className="pick-search-result"
                        >
                          {song.thumbnail && <img src={song.thumbnail} alt="" className="pick-result-thumb" />}
                          <div className="min-w-0 flex-1">
                            <div className="pick-result-title">{song.title}</div>
                            {song.artist && <div className="pick-result-artist">{song.artist}</div>}
                            <div className="pick-result-meta">
                              <span className={`pick-result-badge ${song.embeddability === 'eligible' ? 'pick-result-eligible' : ''}`}>
                                {songEmbeddingLabel(song)}
                              </span>
                              {songMatchLabel(song) && <span>{songMatchLabel(song)}</span>}
                              {song.durationSeconds !== undefined && <span>{Math.floor(song.durationSeconds / 60)}:{String(song.durationSeconds % 60).padStart(2, '0')}</span>}
                            </div>
                          </div>
                          <span className="pick-result-select" aria-hidden="true">↵</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className={`pick-secret-card ${hasPick ? 'has-pick' : ''}`}>
                  <div className="pick-secret-art" aria-hidden="true">
                    {panel.selected?.thumbnail ? <img src={panel.selected.thumbnail} alt="" /> : <span>♫</span>}
                  </div>
                  <div className="pick-secret-info">
                    <div className="pick-section-kicker">YOUR SECRET PICK</div>
                    <div className="pick-secret-title">{pickTitle}</div>
                    {pickArtist && <div className="pick-secret-artist">{pickArtist}</div>}
                    {hasPick && <div className="pick-secret-meta">
                      {panel.selected ? songEmbeddingLabel(panel.selected) : 'Manual pick · no video selected'}
                    </div>}
                  </div>
                  {hasPick && <span className="pick-secret-ready" aria-hidden="true">✓</span>}
                </div>

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  onClick={() => finishTurn(turn)}
                  disabled={!hasPick}
                  className="pick-primary-action"
                >
                  <span aria-hidden="true">🔒</span> Lock In <span aria-hidden="true">→</span>
                </motion.button>
              </section>

              <aside className={`pick-power-drawer ${inventoryOpen ? 'is-open' : ''}`} id="lifeline-powerups" aria-label="Lifeline power-ups">
                <section className="pick-quick-panel" aria-label="Quick power-ups">
                  <div className="pick-quick-heading">
                    <div><p className="pick-section-kicker">02 / TACTICS</p><h3 className="font-display">Quick power-ups</h3></div>
                    <span aria-hidden="true" className="pick-lightning">⚡</span>
                  </div>
                  <div className="pick-quick-grid">
                    {QUICK_POWER_UPS.map(kind => <LifelineCard key={kind} kind={kind}
                      remaining={state.lifelines[kind][turn]} enabled={true} compact onActivate={() => activate(kind)} />)}
                  </div>
                </section>
                <section className="pick-inventory">
                  <button type="button" className="pick-inventory-toggle" aria-expanded={inventoryOpen}
                    aria-controls="pick-lifeline-inventory" onClick={() => setInventoryOpen(open => !open)}>
                    <span><strong>All lifelines</strong><span className="pick-inventory-count">{availableCount} ready now · {heldCount} held</span></span>
                    <span className="pick-inventory-chevron" aria-hidden="true">{inventoryOpen ? '−' : '+'}</span>
                  </button>
                  <div id="pick-lifeline-inventory" className="pick-inventory-body" hidden={!inventoryOpen}>
                    <p className="pick-inventory-caption">Quick powers stay above. More tactics are available here at the right stage.</p>
                    <div className="lifeline-grid">
                      {OTHER_POWER_UPS.map(kind => <LifelineCard
                        key={kind} kind={kind} remaining={state.lifelines[kind][turn]}
                        enabled={kind !== 'songSwap' && kind !== 'categoryVeto'}
                        blockedText={kind === 'songSwap' ? 'Available after both picks lock' : kind === 'categoryVeto' ? (state.categoryMode === 'single' ? 'Category locked for this match' : 'Available on a future unlocked category') : undefined}
                        onActivate={() => { if (kind !== 'songSwap' && kind !== 'categoryVeto') activate(kind) }}
                      />)}
                    </div>
                  </div>
                </section>
              </aside>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}
