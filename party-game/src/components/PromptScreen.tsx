import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import GameNav from './GameNav'
import { canonicalPrompt, canonicalPromptId, categoryLibrary, categorySearchableText, normalizeCategoryText } from '../lib/categoryLibrary'
import type { GameState } from '../App'
import type { Phase, PlayerKey, Prompt, PromptKind } from '../types'
import { categoryTileLabel } from '../data/categoryDisplay'
import './PromptScreen.css'

const families: { name: string; kind: PromptKind; color: string; icon: string; description: string }[] = [
  { name: 'Situations', kind: 'situation', color: '#b8a1ff', icon: '01', description: 'Set the scene' },
  { name: 'Decades', kind: 'era', color: '#66d9ff', icon: '02', description: 'Time travel' },
  { name: 'Genres', kind: 'genre', color: '#ff8cbd', icon: '03', description: 'Play your lane' },
  { name: 'Vibes', kind: 'mood', color: '#f7c968', icon: '04', description: 'Match the energy' },
]
const FEATURED_COUNT = 5
function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const random = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)]

export default function PromptScreen({ state, onSelect, onStartPicking, onJump, onVeto }: {
  state: GameState
  onSelect: (p: Prompt) => void
  onStartPicking: () => void
  onJump: (p: Phase) => void
  onVeto: (key: PlayerKey) => void
}) {
  const [seed, setSeed] = useState(() => shuffle(categoryLibrary))
  const [expanded, setExpanded] = useState<PromptKind[]>([])
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const [busy, setBusy] = useState(false)
  const [landed, setLanded] = useState('')
  const [drawLanding, setDrawLanding] = useState(false)
  const [vetoOpen, setVetoOpen] = useState<PlayerKey | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const landedTimer = useRef<ReturnType<typeof setTimeout>>()
  const busyRef = useRef(false)
  const reducedMotion = useReducedMotion()
  const frozen = state.categoryLocked || state.locked.p1 || state.locked.p2 || state.roundWinner !== null
  const selectedId = state.promptSelected ? canonicalPrompt(state.prompt) : ''
  const used = useMemo(() => new Set(state.usedPromptIds.map(canonicalPromptId)), [state.usedPromptIds])
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(landedTimer.current) }, [])

  const available = seed.filter(p => !used.has(p.id) || p.id === selectedId)
  const term = normalizeCategoryText(query)
  const matches = available.filter(p => !term || normalizeCategoryText(`${categoryTileLabel(p)} ${categorySearchableText(p)} ${families.find(f => f.kind === p.kind)?.name ?? ''}`).includes(term))
  const board = families.map(f => {
    const all = matches.filter(p => p.kind === f.kind)
    const full = expanded.includes(f.kind) || !!term
    const tiles = full ? all : all.slice(0, FEATURED_COUNT)
    const selected = all.find(p => p.id === selectedId)
    // Keep the current selection on the board after refresh or history navigation.
    if (selected && !tiles.some(p => p.id === selected.id)) tiles.splice(0, tiles.length, selected, ...tiles.slice(0, FEATURED_COUNT - 1))
    return { ...f, all, tiles, full }
  })
  const shown = board.flatMap(f => f.tiles)
  const drawPool = shown.filter(p => p.id !== selectedId)
  const single = state.categoryMode === 'single'
  const canDraw = !frozen && !busy && drawPool.length > 0
  const canVeto = !frozen && !busy && state.promptSelected && available.some(p => p.id !== selectedId)

  function choose(prompt: Prompt) {
    if (frozen || busyRef.current) return
    setActive('')
    setLanded('')
    onSelect(prompt)
  }
  function draw() {
    if (!canDraw || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setDrawLanding(false)
    setLanded('')
    clearTimeout(landedTimer.current)
    const winner = random(drawPool)
    let index = 0
    let previous = ''
    const finish = () => {
      setActive('')
      setLanded(winner.id)
      setDrawLanding(false)
      onSelect(winner)
      busyRef.current = false
      setBusy(false)
      landedTimer.current = setTimeout(() => setLanded(''), 900)
    }
    if (reducedMotion) { finish(); return }
    const tick = () => {
      if (index++ >= 18) {
        setActive(winner.id)
        setDrawLanding(true)
        timer.current = setTimeout(finish, 340)
        return
      }
      const pool = drawPool.length > 1 ? drawPool.filter(p => p.id !== previous) : drawPool
      previous = random(pool).id
      setActive(previous)
      timer.current = setTimeout(tick, 34 + Math.round(index ** 1.5 * 2.6))
    }
    tick()
  }

  function toggleFamily(kind: PromptKind) {
    setExpanded(prev => prev.includes(kind) ? prev.filter(k => k !== kind) : [...prev, kind])
  }
  const allExpanded = expanded.length === families.length
  const empty = matches.length === 0
  const availableCount = categoryLibrary.filter(p => !used.has(p.id)).length
  const playerName = (key: PlayerKey) => key === 'p1' ? state.player1.name : state.player2.name
  const vetoRemaining = (key: PlayerKey) => state.lifelines.categoryVeto[key]

  function vetoDetails(key: PlayerKey) {
    return (
      <div className="board-player-copy">
        <strong title={playerName(key)}>{playerName(key)}</strong>
        <button type="button"
          className={`board-veto-toggle ${vetoRemaining(key) ? '' : 'board-veto-spent'}`}
          aria-expanded={vetoOpen === key}
          aria-controls="board-veto-details"
          aria-label={`Veto details — ${playerName(key)}, ${vetoRemaining(key) ? '1 left' : 'used'}`}
          onClick={() => setVetoOpen(prev => prev === key ? null : key)}
        >
          <span aria-hidden="true">↻</span> {vetoRemaining(key) ? '1 veto' : 'Veto used'} <span aria-hidden="true" className="board-veto-chevron">{vetoOpen === key ? '−' : '+'}</span>
        </button>
      </div>
    )
  }

  return (
    <div className="relative min-h-screen battle-board">
      <SceneBackground />
      <GameNav hideScore={true} phase="prompt" onBack={() => onJump('setup')} onJump={onJump} p1Name={state.player1.name} p2Name={state.player2.name} p1Points={state.player1.points} p2Points={state.player2.points} round={state.round} />
      <main className="battle-board-main relative z-10 mx-auto">
        <header className="board-header">
          <div className="board-kicker"><span className="board-live-dot" /> SONG BATTLE LIVE <span className="board-slash">/</span> ROUND {String(state.round).padStart(2, '0')}</div>
          <h1 className="font-display board-title">THE BATTLE <span>BOARD</span></h1>
          <div className="board-scoreband" role="group" aria-label="Match scoreboard">
            <div className="board-player board-player-one">{vetoDetails('p1')}<b aria-label={`${state.player1.points} points`}>{state.player1.points}</b></div>
            <span className="board-versus">VS</span>
            <div className="board-player board-player-two"><b aria-label={`${state.player2.points} points`}>{state.player2.points}</b>{vetoDetails('p2')}</div>
          </div>
          {vetoOpen && <section id="board-veto-details" className="board-veto-details" aria-label={`${playerName(vetoOpen)} category veto details`}>
            <div>
              <h2>{playerName(vetoOpen)} · Category Veto</h2>
              <p>{!vetoRemaining(vetoOpen) ? 'Used for this match.' : frozen ? (single ? 'The category is locked for the whole match. Vetoes can only be used before the first lock-in.' : 'This category is locked. Save your veto for a future round.') : !state.promptSelected ? 'Select a category first. Use this once per game to force a new draw.' : !canVeto ? 'No other category is available.' : 'Reject the selected category and draw a different one. Once per game.'}</p>
            </div>
            <button type="button"
              className="board-secondary board-veto-action"
              aria-label={`Category Veto — ${playerName(vetoOpen)}, ${vetoRemaining(vetoOpen) ? '1 available' : 'used'}`}
              disabled={!canVeto || !vetoRemaining(vetoOpen)}
              onClick={() => { setQuery(''); setLanded(''); onVeto(vetoOpen) }}
            >{vetoRemaining(vetoOpen) ? '↻ Use veto' : 'Veto used'}</button>
          </section>}
          <div aria-live="polite" className="board-veto-feedback">
            {(['p1', 'p2'] as const).flatMap(key => state.lifelineNotes[key]
              .filter(note => note.startsWith('Category Veto'))
              .map((note, idx) => <p key={key + idx}>{playerName(key)} · {note}</p>))}
          </div>
        </header>

        <div className="board-toolbar">
          <label className="board-search">
            <svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>
            <input value={query} onChange={e => setQuery(e.target.value)} disabled={busy} placeholder="Search categories" aria-label="Search categories" />
            {query && <button type="button" aria-label="Clear category search" disabled={busy} onClick={() => setQuery('')}>×</button>}
          </label>
          <button type="button" className="board-secondary" disabled={busy} onClick={() => setSeed(shuffle(categoryLibrary))}>↻ <span>Refresh board</span></button>
          <button type="button" className="board-secondary" disabled={busy || !!term} onClick={() => setExpanded(allExpanded ? [] : families.map(f => f.kind))}>{allExpanded ? 'Featured board' : 'All categories'}</button>
          <button type="button" className="board-primary board-draw" disabled={!canDraw} onClick={draw}>{busy ? 'DRAWING…' : '⚡ RANDOM DRAW'}</button>
        </div>
        <div className="board-meta" aria-live="polite"><span>{term ? `${matches.length} results` : `${availableCount} unused categories`}</span><span>{single ? (frozen ? 'One category locked for the entire match' : 'Choose one category for the entire match') : frozen ? 'Category locked · Round in progress' : 'Choose a tile or let fate decide'}</span></div>

        {empty ? <section className="board-empty" role="status"><h2>{term ? 'No categories match' : 'Every category has been played'}</h2><p>{term ? 'Try a different search.' : 'Start a new match to reset the board.'}</p>{term && <button className="board-secondary" onClick={() => setQuery('')}>Clear search</button>}</section> : (
          <div className={`board-families ${busy ? 'board-drawing' : ''} ${drawLanding ? 'board-draw-landing' : ''}`} aria-busy={busy}>
            {board.filter(f => !term || f.all.length > 0).map(f => (
              <section key={f.kind} className="board-family" style={{ '--family-accent': f.color } as CSSProperties} aria-label={f.name}>
                <div className="board-family-head">
                  <div><span className="board-family-index">{f.icon} / {f.description}</span><h2>{f.name}</h2></div>
                  <span className="board-family-count">{f.all.length}</span>
                </div>
                <div className="board-tiles">
                  {f.tiles.map(p => {
                    const selected = selectedId === p.id
                    const highlighted = busy ? active === p.id : selected
                    return <button type="button" key={p.id} disabled={busy || frozen} aria-pressed={selected} onClick={() => choose(p)} title={p.text} className={`board-tile ${highlighted ? 'board-tile-active' : ''} ${landed === p.id && !busy ? 'board-tile-landed' : ''}`}>
                      <span className="board-tile-label">{categoryTileLabel(p)}</span>{selected && !busy && <span className="board-tile-check" aria-hidden="true">✓</span>}
                    </button>
                  })}
                  {f.tiles.length === 0 && <p className="board-no-tiles">All played</p>}
                </div>
                {!term && f.all.length > FEATURED_COUNT && <button type="button" className="board-expand" disabled={busy} aria-expanded={f.full} onClick={() => toggleFamily(f.kind)}>{f.full ? '− Show featured' : `+ Explore all ${f.all.length}`}</button>}
              </section>
            ))}
          </div>
        )}
        <div className="board-selection" aria-live="polite">
          <div className="board-selection-copy">
            <span className="board-selection-label">{busy ? 'DRAW IN PROGRESS' : frozen ? (single ? 'LOCKED MATCH CATEGORY' : 'LOCKED CATEGORY') : (single ? 'MATCH CATEGORY' : 'SELECTED CATEGORY')}</span>
            <h2>{busy ? (drawLanding ? 'The battleground is chosen…' : 'Finding your battleground…') : state.promptSelected ? state.prompt.text : 'Choose your battleground'}</h2>
            {!busy && state.prompt.hint && <p>{state.prompt.hint}</p>}
          </div>
          <motion.button whileTap={reducedMotion ? undefined : { scale: .97 }} type="button"
            className="board-primary board-lock" disabled={!state.promptSelected || busy} onClick={onStartPicking}>{frozen ? 'CONTINUE →' : 'LOCK IN →'}</motion.button>
        </div>
      </main>
    </div>
  )
}
