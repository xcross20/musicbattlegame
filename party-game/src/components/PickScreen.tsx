import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import Countdown from './Countdown'
import GameNav from './GameNav'
import { searchSongs, type SongResult } from '../lib/api'
import type { GameState } from '../App'
import LifelineCard, { POWER_UPS, type PowerUp } from './LifelineCard'
import { activePlayer, beginReveal, changeDraft, consumeLifeline, lockPick, startTurn as beginTurn, swapLockedPick } from '../gameState'
import type { Phase, PlayerKey } from '../types'


const ACCENTS: Record<PlayerKey, { text: string; ring: string; soft: string; gradient: string }> = {
  p1: {
    text: 'text-blue-400',
    ring: 'border-blue-400/30',
    soft: 'bg-blue-500/10',
    gradient: 'from-blue-600 to-purple-600',
  },
  p2: {
    text: 'text-pink-400',
    ring: 'border-pink-400/30',
    soft: 'bg-pink-500/10',
    gradient: 'from-pink-600 to-purple-600',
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
  const [searching, setSearching] = useState(false)
  const requestRef = useRef<AbortController | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suggestionsRef = useRef<HTMLDivElement | null>(null)

  const cancelSearch = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    requestRef.current?.abort()
  }, [])

  useEffect(() => {
    cancelSearch()
    setSuggestions([])
    setShowSuggestions(false)
    setSearching(false)
    return cancelSearch
  }, [turn, stage, cancelSearch])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target as Node)) setShowSuggestions(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleInput = (value: string) => {
    setState(s => changeDraft(s, turn, { query: value, selected: null }))
    cancelSearch()
    setSuggestions([])
    setShowSuggestions(false)
    setSearching(!!value.trim())
    if (!value.trim()) return
    const controller = new AbortController()
    requestRef.current = controller
    timerRef.current = setTimeout(async () => {
      try {
        const results = await searchSongs(value, controller.signal)
        if (!controller.signal.aborted) {
          setSuggestions(results)
          setShowSuggestions(results.length > 0)
        }
      } catch { /* typed pick remains available */ }
      finally { if (!controller.signal.aborted) setSearching(false) }
    }, 300)
  }

  const chooseSuggestion = (song: SongResult) => {
    cancelSearch()
    setState(s => changeDraft(s, turn, { query: song.title, selected: song }))
    setSuggestions([])
    setShowSuggestions(false)
    setSearching(false)
  }

  const finishTurn = (key: PlayerKey) => {
    cancelSearch()
    setState(s => lockPick(s, key))
  }
  const startTurn = () => setState(s => beginTurn(s, turn))
  const handleTimeUp = () => finishTurn(turn)
  const activate = (kind: Exclude<PowerUp, 'categoryVeto' | 'songSwap'>) =>
    setState(s => consumeLifeline(s, turn, kind))
  const activateSwap = (key: PlayerKey) => {
    cancelSearch()
    setSuggestions([])
    setShowSuggestions(false)
    setSearching(false)
    setState(s => swapLockedPick(s, key))
  }
  const playerName = turn === 'p1' ? state.player1.name : state.player2.name
  const other = turn === 'p1' ? 'p2' : 'p1'
  const otherName = turn === 'p1' ? state.player2.name : state.player1.name
  const accent = ACCENTS[turn]
  const panel = { ...draft, suggestions, showSuggestions, searching }
  const hasPick = !!(panel.selected || panel.query.trim())
  const pickTitle = panel.selected ? panel.selected.title : panel.query.trim() || 'Nothing picked yet'
  const pickArtist = panel.selected?.artist || ''
  const pickPowerUps: Exclude<PowerUp, 'categoryVeto'>[] = ['timeOut', 'songSwap', 'doubleDown', 'phoneFriend', 'crowdHype', 'judgesClue']
  const notes = state.lifelineNotes[turn]
  const availableCount = pickPowerUps.filter(kind => kind !== 'songSwap' && state.lifelines[kind][turn]).length
  const heldCount = (Object.keys(POWER_UPS) as PowerUp[]).filter(kind => state.lifelines[kind][turn]).length

  return (
    <div className="relative min-h-screen flex flex-col">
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

      <div className="relative z-10 flex-1 flex flex-col items-center p-4 sm:p-6">
        <div className="w-full max-w-xl flex flex-col gap-4">
          <div className="glass-card px-4 sm:px-5 py-3">
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/30 mb-1">
              {state.prompt.kind} · Round {state.round}
            </div>
            <div className="font-display text-lg font-bold text-white">{state.prompt.text}</div>
          </div>

          {bothLocked && <div className="glass-card-elevated p-6 sm:p-8 text-center">
            <span className="text-[11px] font-bold tracking-[0.2em] uppercase text-lime-200">ROUND {state.round} · DOUBLE LOCK</span>
            <h2 className="font-display text-2xl font-bold mt-2 mb-3">Both picks are locked</h2>
            {state.revealStarted ? <>
              <p className="text-white/60 mb-5">Your picks are preserved. Continue your round.</p>
              <button onClick={() => onJump(state.roundWinner !== null ? 'winner' : 'reveal')} className="glass-btn w-full py-4 bg-lime-300 text-black font-bold">Resume round →</button>
            </> : <>
              <p className="text-white/75 mb-5">Songs are still hidden. This is the last chance for either player to use a Song Swap.</p>
              <section className="lifeline-panel text-left mb-5" aria-label="Pre-reveal Song Swap">
                <div className="lifeline-heading"><h2>Last chance power-up</h2><span className="lifeline-count">{Number(state.lifelines.songSwap.p1) + Number(state.lifelines.songSwap.p2)} / 2 available</span></div>
                <p className="text-xs text-white/65 mb-3">A swap returns the phone to that player for a fresh 30 seconds. Their opponent's locked song stays hidden.</p>
                <div className="lifeline-grid">
                  {(['p1','p2'] as const).map(key => <LifelineCard key={key} kind="songSwap" playerName={key === 'p1' ? state.player1.name : state.player2.name} remaining={state.lifelines.songSwap[key]} enabled={true} onActivate={() => activateSwap(key)} />)}
                </div>
              </section>
              <button onClick={() => setState(beginReveal)} className="glass-btn w-full py-4 bg-lime-300 text-black font-bold">Reveal songs →</button>
            </>}
          </div>}
          {!bothLocked && stage === 'handoff' && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass-card-elevated p-8 text-center"
            >
              <div
                className={`mx-auto mb-4 w-14 h-14 rounded-full ${accent.soft} ${accent.ring} border flex items-center justify-center`}
              >
                <span className={`text-lg font-bold ${accent.text}`}>{turn === 'p1' ? '1' : '2'}</span>
              </div>
              <div className="text-[11px] uppercase tracking-[0.22em] text-white/35 mb-2">
                Pass the phone
              </div>
              <h2 className={`font-display text-3xl font-bold mb-3 ${accent.text}`}>{playerName}</h2>
              <p className="text-sm text-white/50 mb-2">
                {state.locked[other]
                  ? `${otherName} is locked in. Do not peek. You get 30 seconds.`
                  : `${otherName} looks away. You get 30 seconds.`}
              </p>
              <p className="text-xs text-white/30 mb-6">Picks stay hidden until both players are done.</p>
              <button
                onClick={startTurn}
                className={`glass-btn w-full py-4 text-lg bg-gradient-to-r ${accent.gradient} text-white shadow-glow-purple`}
              >
                I&apos;m ready — start my 30s
              </button>
            </motion.div>
          )}

          {!bothLocked && stage === 'picking' && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass-card-elevated p-5 sm:p-6 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-full ${accent.soft} ${accent.ring} border flex items-center justify-center shrink-0`}
                  >
                    <span className={`text-[11px] font-bold ${accent.text}`}>
                      {turn === 'p1' ? '1' : '2'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className={`text-sm font-bold ${accent.text} truncate`}>{playerName}</div>
                    <div className="text-[9px] uppercase tracking-[0.15em] text-white/30">
                      Your pick · hidden from {otherName}
                    </div>
                  </div>
                </div>
                <Countdown deadline={deadline} onEnd={handleTimeUp} label="Your timer" />
              </div>

              <a href="#lifeline-powerups" onClick={e => { e.preventDefault(); document.getElementById('lifeline-powerups')?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }} className="flex items-center justify-between gap-2 border border-lime-300/30 bg-lime-300/10 text-lime-200 rounded-xl px-3 py-2 text-xs font-bold" aria-label="Browse lifeline power-ups">
                <span>⚡ POWER-UPS</span><span>{availableCount} ready now · {heldCount} held →</span>
              </a>

              {state.doubled[turn] && (
                <div className="rounded-lg px-2 py-1.5 bg-amber-500/10 border border-amber-400/25 text-[10px] font-semibold text-amber-300 text-center">
                  DOUBLE DOWN · 2 points if you win
                </div>
              )}

              {notes.length > 0 && <ul className="lifeline-notes" aria-live="polite" aria-label="Active power-ups">
                {notes.map((note, idx) => <li key={idx}>{note}</li>)}
              </ul>}

              <div className="relative" ref={suggestionsRef}>
                <input
                  type="text"
                  value={panel.query}
                  onChange={e => handleInput(e.target.value)}
                  placeholder="Search a song..." aria-label="Search a song" maxLength={160}
                  autoFocus
                  className="w-full px-3 py-3 glass-input text-white placeholder-white/25 text-sm"
                />
                {panel.searching && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-purple-400/40 border-t-purple-400 rounded-full animate-spin" />
                )}
                {panel.showSuggestions && panel.suggestions.length > 0 && (
                  <div className="absolute z-50 w-full mt-1 rounded-xl overflow-hidden border border-white/[0.08] bg-gray-900/95 backdrop-blur-xl shadow-2xl max-h-56 overflow-y-auto">
                    {panel.suggestions.map((song, idx) => (
                      <button
                        key={`${song.videoId}-${idx}`}
                        onClick={() => chooseSuggestion(song)}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-white/[0.06] transition-colors border-b border-white/[0.04] last:border-b-0"
                      >
                        {song.thumbnail && (
                          <img
                            src={song.thumbnail}
                            alt=""
                            className="w-7 h-7 rounded object-cover flex-shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs text-white/90 truncate">{song.title}</div>
                          {song.artist && (
                            <div className="text-[10px] text-white/40 truncate">{song.artist}</div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className={`rounded-xl p-3 min-h-[64px] border ${hasPick ? `${accent.soft} ${accent.ring}` : 'bg-white/[0.02] border-white/[0.06]'}`}>
                <div className="text-[9px] uppercase tracking-[0.15em] text-white/30 mb-1">Your pick</div>
                <div className="text-sm font-semibold text-white/90 break-words leading-tight">{pickTitle}</div>
                {pickArtist && <div className="text-[11px] text-white/45 truncate mt-0.5">{pickArtist}</div>}
              </div>

              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => finishTurn(turn)}
                disabled={!hasPick}
                className={`glass-btn w-full py-4 text-base bg-gradient-to-r ${accent.gradient} text-white disabled:from-gray-700 disabled:to-gray-700 disabled:shadow-none`}
              >
                🔒 Lock In
              </motion.button>

              <section className="lifeline-panel" id="lifeline-powerups" aria-label="Lifeline power-ups">
                <div className="lifeline-heading"><h2>⚡ Lifeline power-ups</h2><span className="lifeline-count">{availableCount} ready now</span></div>
                <div className="lifeline-grid">
                  {pickPowerUps.map(kind => <LifelineCard
                    key={kind} kind={kind} remaining={state.lifelines[kind][turn]}
                    enabled={kind !== 'songSwap'}
                    blockedText={kind === 'songSwap' ? 'Available after both picks lock' : undefined}
                    onActivate={() => { if (kind !== 'songSwap') activate(kind) }}
                  />)}
                </div>
                <div className="text-xs text-white/65 mt-3">Category Veto: {state.lifelines.categoryVeto[turn] ? '1 left for a future unlocked category.' : 'used for this match.'}</div>
              </section>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}
