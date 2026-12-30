import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import Countdown from './Countdown'
import GameNav from './GameNav'
import { searchSongs, type SongResult } from '../lib/api'
import type { GameState } from '../App'
import type { Phase, PlayerKey, SongPick } from '../types'
import { PICK_SECONDS, TIME_OUT_BONUS } from '../types'

interface PanelState {
  query: string
  suggestions: SongResult[]
  showSuggestions: boolean
  selected: SongResult | null
  searching: boolean
}

const blankPanel = (): PanelState => ({
  query: '',
  suggestions: [],
  showSuggestions: false,
  selected: null,
  searching: false,
})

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

function toPick(panel: PanelState): SongPick {
  if (panel.selected) {
    return {
      title: panel.selected.title,
      artist: panel.selected.artist,
      videoId: panel.selected.videoId,
      thumbnail: panel.selected.thumbnail,
      year: panel.selected.year,
    }
  }
  const typed = panel.query.trim()
  if (!typed) {
    return { title: '(no pick)', artist: '', videoId: '', thumbnail: '' }
  }
  return { title: typed, artist: '', videoId: '', thumbnail: '' }
}

export default function PickScreen({
  state,
  setState,
  onLocked,
  onJump,
}: {
  state: GameState
  setState: React.Dispatch<React.SetStateAction<GameState>>
  onLocked: (picks: Record<PlayerKey, SongPick | null>) => void
  onJump: (phase: Phase) => void
}) {
  const [turn, setTurn] = useState<PlayerKey>(state.locked.p1?'p2':'p1')
  const [stage, setStage] = useState<'handoff' | 'picking'>('handoff')
  const [panels, setPanels] = useState<Record<PlayerKey, PanelState>>({
    p1: {...blankPanel(),query:state.picks.p1?.title||'',selected:state.picks.p1},
    p2: {...blankPanel(),query:state.picks.p2?.title||'',selected:state.picks.p2},
  })
  const [locked, setLocked] = useState<Record<PlayerKey, boolean>>(state.locked)
  const [deadline, setDeadline] = useState(() => Date.now() + PICK_SECONDS * 1000)

  const panelsRef = useRef(panels)
  panelsRef.current = panels
  const turnRef = useRef(turn)
  turnRef.current = turn

  const requestRef = useRef<AbortController | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suggestionsRef = useRef<HTMLDivElement | null>(null)

  const runSearch = useCallback((key: PlayerKey, query: string) => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(async () => {
      if (!query.trim()) {
        setPanels(p => ({
          ...p,
          [key]: { ...p[key], suggestions: [], showSuggestions: false, searching: false },
        }))
        return
      }
      requestRef.current?.abort()
      const controller = new AbortController()
      requestRef.current = controller
      setPanels(p => ({ ...p, [key]: { ...p[key], searching: true } }))
      try {
        const results = await searchSongs(query, controller.signal)
        setPanels(p => ({
          ...p,
          [key]: {
            ...p[key],
            suggestions: results,
            showSuggestions: results.length > 0,
            searching: false,
          },
        }))
      } catch {
        if (!controller.signal.aborted) {
          setPanels(p => ({ ...p, [key]: { ...p[key], searching: false } }))
        }
      }
    }, 300)
  }, [])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const node = suggestionsRef.current
      if (node && !node.contains(e.target as Node)) {
        setPanels(p => ({
          ...p,
          [turnRef.current]: { ...p[turnRef.current], showSuggestions: false },
        }))
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleInput = (value: string) => {
    const key = turn
    setPanels(p => ({
      ...p,
      [key]: { ...p[key], query: value, selected: null },
    }))
    runSearch(key, value)
  }

  const chooseSuggestion = (song: SongResult) => {
    const key = turn
    setPanels(p => ({
      ...p,
      [key]: {
        ...p[key],
        query: song.title,
        selected: song,
        suggestions: [],
        showSuggestions: false,
        searching: false,
      },
    }))
  }

  const finishTurn = (key: PlayerKey) => {
    setLocked(l => ({ ...l, [key]: true }))
    setState(s=>({...s,picks:{...s.picks,[key]:toPick(panelsRef.current[key])},locked:{...s.locked,[key]:true}}))
    setPanels(p => ({ ...p, [key]: { ...p[key], showSuggestions: false } }))
    if (key === 'p1') {
      setTurn('p2')
      setStage('handoff')
    } else {
      onLocked({
        p1: toPick(panelsRef.current.p1),
        p2: toPick(panelsRef.current.p2),
      })
    }
  }

  const startTurn = () => {
    if(state.locked.p1&&state.locked.p2){onLocked(state.picks);return}
    setStage('picking')
    setDeadline(Date.now() + PICK_SECONDS * 1000)
  }

  const handleTimeUp = () => {
    if (stage !== 'picking' || locked[turn]) return
    finishTurn(turn)
  }

  const useLifeline = (key: 'timeOut' | 'songSwap' | 'doubleDown', player: PlayerKey) => {
    if (!state.lifelines[key][player]) return false
    setState(s => {
      if (!s.lifelines[key][player]) return s
      const next: GameState = {
        ...s,
        lifelines: {
          ...s.lifelines,
          [key]: { ...s.lifelines[key], [player]: false },
        },
      }
      if (key === 'doubleDown') {
        next.doubled = { ...s.doubled, [player]: true }
      }
      return next
    })
    return true
  }

  const handleTimeOut = () => {
    if (!useLifeline('timeOut', turn)) return
    setDeadline(d => d + TIME_OUT_BONUS * 1000)
  }

  const handleSongSwap = () => {
    if (!useLifeline('songSwap', turn)) return
    setPanels(p => ({ ...p, [turn]: blankPanel() }))
  }

  const handleDoubleDown = () => {
    useLifeline('doubleDown', turn)
  }

  const playerName = turn === 'p1' ? state.player1.name : state.player2.name
  const otherName = turn === 'p1' ? state.player2.name : state.player1.name
  const accent = ACCENTS[turn]
  const panel = panels[turn]
  const hasPick = !!(panel.selected || panel.query.trim())
  const pickTitle = panel.selected ? panel.selected.title : panel.query.trim() || 'Nothing picked yet'
  const pickArtist = panel.selected?.artist || ''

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
        <div className="w-full max-w-md flex flex-col gap-4">
          <div className="glass-card px-4 sm:px-5 py-3">
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/30 mb-1">
              {state.prompt.kind} · Round {state.round}
            </div>
            <div className="font-display text-lg font-bold text-white">{state.prompt.text}</div>
          </div>

          {stage === 'handoff' && (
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
                {turn === 'p1'
                  ? `${otherName} looks away. You get 30 seconds.`
                  : `${otherName} is locked in. Do not peek. You get 30 seconds.`}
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

          {stage === 'picking' && (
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
                <Countdown deadline={deadline} onEnd={handleTimeUp} label="Your 30s" />
              </div>

              {state.doubled[turn] && (
                <div className="rounded-lg px-2 py-1.5 bg-amber-500/10 border border-amber-400/25 text-[10px] font-semibold text-amber-300 text-center">
                  DOUBLE DOWN · 2 points if you win
                </div>
              )}

              <div className="relative" ref={suggestionsRef}>
                <input
                  type="text"
                  value={panel.query}
                  onChange={e => handleInput(e.target.value)}
                  placeholder="Search a song..."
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

              <div className="grid grid-cols-3 gap-1.5">
                <LifelineBtn
                  label="Time Out"
                  hint="+15s"
                  available={state.lifelines.timeOut[turn]}
                  used={!state.lifelines.timeOut[turn]}
                  onClick={handleTimeOut}
                  accentClass="bg-teal-500/10 border border-teal-500/20 text-teal-300"
                />
                <LifelineBtn
                  label="Swap"
                  hint="re-pick"
                  available={state.lifelines.songSwap[turn] && hasPick}
                  used={!state.lifelines.songSwap[turn]}
                  onClick={handleSongSwap}
                  accentClass="bg-orange-500/10 border border-orange-500/20 text-orange-300"
                />
                <LifelineBtn
                  label="Double"
                  hint="2 pts"
                  available={state.lifelines.doubleDown[turn]}
                  used={!state.lifelines.doubleDown[turn]}
                  onClick={handleDoubleDown}
                  accentClass="bg-amber-500/10 border border-amber-500/20 text-amber-300"
                />
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}

function LifelineBtn({
  label,
  hint,
  available,
  used,
  onClick,
  accentClass,
}: {
  label: string
  hint: string
  available: boolean
  used: boolean
  onClick: () => void
  accentClass: string
}) {
  return (
    <motion.button
      whileTap={available ? { scale: 0.93 } : undefined}
      onClick={onClick}
      disabled={!available}
      className={`py-2 rounded-lg border transition-opacity ${accentClass} ${
        available ? 'opacity-100' : 'opacity-25'
      }`}
    >
      <div className="text-[10px] font-semibold leading-tight">{label}</div>
      <div className="text-[9px] opacity-60 leading-tight">{used ? 'used' : hint}</div>
    </motion.button>
  )
}
