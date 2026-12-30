import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import GameNav from './GameNav'
import { canonicalPrompt, canonicalPromptId, categoryLibrary, categorySearchableText, normalizeCategoryText } from '../lib/categoryLibrary'
import type { GameState } from '../App'
import type { Phase, PlayerKey, Prompt, PromptKind } from '../types'
import LifelineCard from './LifelineCard'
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
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const busyRef = useRef(false)
  const reducedMotion = useReducedMotion()
  const frozen = state.categoryLocked || state.locked.p1 || state.locked.p2 || state.roundWinner !== null
  const selectedId = state.promptSelected ? canonicalPrompt(state.prompt) : ''
  const used = useMemo(() => new Set(state.usedPromptIds.map(canonicalPromptId)), [state.usedPromptIds])
  useEffect(() => () => clearTimeout(timer.current), [])

  const available = seed.filter(p => !used.has(p.id) || p.id === selectedId)
  const term = normalizeCategoryText(query)
  const matches = available.filter(p => !term || normalizeCategoryText(`${categorySearchableText(p)} ${families.find(f => f.kind === p.kind)?.name ?? ''}`).includes(term))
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
  const canDraw = !frozen && !busy && drawPool.length > 0
  const canVeto = !frozen && !busy && state.promptSelected && available.some(p => p.id !== selectedId)

  function choose(prompt: Prompt) {
    if (frozen || busyRef.current) return
    setActive('')
    onSelect(prompt)
  }
  function draw() {
    if (!canDraw || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    const winner = random(drawPool)
    let index = 0
    const finish = () => {
      setActive('')
      onSelect(winner)
      busyRef.current = false
      setBusy(false)
    }
    if (reducedMotion) { finish(); return }
    const tick = () => {
      if (index++ >= 16) { finish(); return }
      setActive(random(drawPool).id)
      timer.current = setTimeout(tick, 50 + index * 10)
    }
    tick()
  }

  function toggleFamily(kind: PromptKind) {
    setExpanded(prev => prev.includes(kind) ? prev.filter(k => k !== kind) : [...prev, kind])
  }
  const allExpanded = expanded.length === families.length
  const empty = matches.length === 0
  const availableCount = categoryLibrary.filter(p => !used.has(p.id)).length

  return (
    <div className="relative min-h-screen battle-board">
      <SceneBackground />
      <GameNav phase="prompt" onBack={() => onJump('setup')} onJump={onJump} p1Name={state.player1.name} p2Name={state.player2.name} p1Points={state.player1.points} p2Points={state.player2.points} round={state.round} />
      <main className="battle-board-main relative z-10 mx-auto">
        <header className="board-header">
          <div className="board-kicker"><span className="board-live-dot" /> SONG BATTLE LIVE <span className="board-slash">/</span> ROUND {String(state.round).padStart(2, '0')}</div>
          <h1 className="font-display board-title">THE BATTLE <span>BOARD</span></h1>
          <div className="board-scoreband">
            <span className="board-player board-player-one"><strong>{state.player1.name}</strong><b>{state.player1.points}</b></span>
            <span className="board-versus">VS</span>
            <span className="board-player board-player-two"><b>{state.player2.points}</b><strong>{state.player2.name}</strong></span>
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
        <motion.div layout={!reducedMotion} className="board-selection" aria-live="polite">
          <div className="board-selection-copy"><span className="board-selection-label">{busy ? 'DRAW IN PROGRESS' : frozen ? 'LOCKED CATEGORY' : 'SELECTED CATEGORY'}</span><h2>{busy ? 'Finding your battleground…' : state.promptSelected ? state.prompt.text : 'Choose your battleground'}</h2>{!busy && state.prompt.hint && <p>{state.prompt.hint}</p>}</div>
          <button type="button" className="board-primary board-lock" disabled={!state.promptSelected || busy} onClick={onStartPicking}>{frozen ? 'CONTINUE →' : 'LOCK IN →'}</button>
        </motion.div>
        <section className="lifeline-panel board-veto" aria-label="Category power-ups">
          <div className="lifeline-heading">
            <h2>⚡ Category power-ups</h2>
            <span className="lifeline-count">{Number(state.lifelines.categoryVeto.p1) + Number(state.lifelines.categoryVeto.p2)} / 2 vetoes left</span>
            <p>{frozen ? 'This round’s category is locked.' : state.promptSelected ? 'Reject the category to draw a different one.' : 'Choose a category to activate a veto.'}</p>
          </div>
          <div className="lifeline-grid">
            {(['p1', 'p2'] as const).map(key => <LifelineCard key={key} kind="categoryVeto"
              playerName={key === 'p1' ? state.player1.name : state.player2.name}
              remaining={state.lifelines.categoryVeto[key]}
              enabled={canVeto}
              onActivate={() => { setQuery(''); onVeto(key) }}
              blockedText={frozen ? 'Category locked' : !state.promptSelected ? 'Choose a category first' : !canVeto ? 'No alternative category' : undefined} />)}
          </div>
        </section>
        <div aria-live="polite" className="board-veto-feedback">
          {(['p1', 'p2'] as const).flatMap(key => state.lifelineNotes[key]
            .filter(note => note.startsWith('Category Veto'))
            .map((note, idx) => <p key={key + idx}>{key === 'p1' ? state.player1.name : state.player2.name} · {note}</p>))}
        </div>
        <div className="board-meta" aria-live="polite"><span>{term ? `${matches.length} results` : `${availableCount} unused categories`}</span><span>{frozen ? 'Category locked · Round in progress' : 'Choose a tile or let fate decide'}</span></div>

        {empty ? <section className="board-empty" role="status"><h2>{term ? 'No categories match' : 'Every category has been played'}</h2><p>{term ? 'Try a different search.' : 'Start a new match to reset the board.'}</p>{term && <button className="board-secondary" onClick={() => setQuery('')}>Clear search</button>}</section> : (
          <div className="board-families" aria-busy={busy}>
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
                    return <button type="button" key={p.id} disabled={busy || frozen} aria-pressed={selected} onClick={() => choose(p)} className={`board-tile ${highlighted ? 'board-tile-active' : ''}`}>
                      <span>{p.text}</span>{selected && !busy && <span className="board-tile-check" aria-hidden="true">✓</span>}
                    </button>
                  })}
                  {f.tiles.length === 0 && <p className="board-no-tiles">All played</p>}
                </div>
                {!term && f.all.length > FEATURED_COUNT && <button type="button" className="board-expand" disabled={busy} aria-expanded={f.full} onClick={() => toggleFamily(f.kind)}>{f.full ? '− Show featured' : `+ Explore all ${f.all.length}`}</button>}
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
