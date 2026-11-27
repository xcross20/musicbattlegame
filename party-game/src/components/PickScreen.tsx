import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import Countdown from './Countdown'
import { searchSongs, type SongResult } from '../lib/api'
import type { GameState } from '../App'
import type { PlayerKey, SongPick } from '../types'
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
}: {
  state: GameState
  setState: React.Dispatch<React.SetStateAction<GameState>>
  onLocked: (picks: Record<PlayerKey, SongPick | null>) => void
}) {
  const [panels, setPanels] = useState<Record<PlayerKey, PanelState>>({
    p1: blankPanel(),
    p2: blankPanel(),
  })
  const [locked, setLocked] = useState<Record<PlayerKey, boolean>>({ p1: false, p2: false })
  const [deadline, setDeadline] = useState(() => Date.now() + PICK_SECONDS * 1000)

  const panelsRef = useRef(panels)
  panelsRef.current = panels

  /* ─── Search ─────────────────────────────────────────────────── */
  const requestRef = useRef<Record<PlayerKey, AbortController | null>>({ p1: null, p2: null })
  const timerRef = useRef<Record<PlayerKey, ReturnType<typeof setTimeout> | null>>({
    p1: null,
    p2: null,
  })
  const suggestionsRef = useRef<Record<PlayerKey, HTMLDivElement | null>>({ p1: null, p2: null })

  const runSearch = useCallback((key: PlayerKey, query: string) => {
    if (timerRef.current[key]) clearTimeout(timerRef.current[key])
    timerRef.current[key] = setTimeout(async () => {
      if (!query.trim()) {
        setPanels(p => ({
          ...p,
          [key]: { ...p[key], suggestions: [], showSuggestions: false, searching: false },
        }))
        return
      }
      requestRef.current[key]?.abort()
      const controller = new AbortController()
      requestRef.current[key] = controller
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
      ;(['p1', 'p2'] as PlayerKey[]).forEach(key => {
        const node = suggestionsRef.current[key]
        if (node && !node.contains(e.target as Node)) {
          setPanels(p => ({
            ...p,
            [key]: { ...p[key], showSuggestions: false },
          }))
        }
      })
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleInput = (key: PlayerKey, value: string) => {
    setPanels(p => ({
      ...p,
      [key]: { ...p[key], query: value, selected: null },
    }))
    runSearch(key, value)
  }

  const chooseSuggestion = (key: PlayerKey, song: SongResult) => {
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

  /* ─── Locking ────────────────────────────────────────────────── */
  const lockPlayer = (key: PlayerKey) => {
    setLocked(l => ({ ...l, [key]: true }))
    setPanels(p => ({ ...p, [key]: { ...p[key], showSuggestions: false } }))
  }

  useEffect(() => {
    if (locked.p1 && locked.p2) {
      onLocked({ p1: toPick(panelsRef.current.p1), p2: toPick(panelsRef.current.p2) })
    }
  }, [locked.p1, locked.p2, onLocked])

  const handleTimeUp = () => {
    setLocked({ p1: true, p2: true })
  }

  /* ─── Lifelines ──────────────────────────────────────────────── */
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

  const handleTimeOut = (player: PlayerKey) => {
    if (!useLifeline('timeOut', player)) return
    setDeadline(d => d + TIME_OUT_BONUS * 1000)
  }

  const handleSongSwap = (player: PlayerKey) => {
    if (!useLifeline('songSwap', player)) return
    setPanels(p => ({ ...p, [player]: blankPanel() }))
    setLocked(l => ({ ...l, [player]: false }))
  }

  const handleDoubleDown = (player: PlayerKey) => {
    useLifeline('doubleDown', player)
  }

  return (
    <div className="relative min-h-screen flex flex-col items-center p-4 sm:p-6">
      <SceneBackground />

      <div className="relative z-10 w-full max-w-3xl flex flex-col gap-4">
        {/* Prompt strip */}
        <div className="glass-card px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/30 mb-1">
              Prompt · Round {state.round}
            </div>
            <div className="font-display text-base sm:text-lg font-bold text-white truncate">
              {state.prompt.text}
            </div>
          </div>
          <Countdown deadline={deadline} onEnd={handleTimeUp} label="Pick" />
        </div>

        {/* Two players, picking at the same time */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {(['p1', 'p2'] as PlayerKey[]).map(key => (
            <PlayerPanel
              key={key}
              playerKey={key}
              name={key === 'p1' ? state.player1.name : state.player2.name}
              panel={panels[key]}
              locked={locked[key]}
              doubled={state.doubled[key]}
              lifelines={state.lifelines}
              onInput={v => handleInput(key, v)}
              onChoose={song => chooseSuggestion(key, song)}
              onLock={() => lockPlayer(key)}
              onLifeline={which => {
                if (which === 'timeOut') handleTimeOut(key)
                else if (which === 'songSwap') handleSongSwap(key)
                else handleDoubleDown(key)
              }}
              suggestionsRef={el => {
                suggestionsRef.current[key] = el
              }}
            />
          ))}
        </div>

        <div className="text-center text-[11px] text-white/30">
          Picks hide when locked. The reveal comes after the timer.
        </div>
      </div>
    </div>
  )
}

/* ═════════════════════════════════════════════════════════════════ */
function PlayerPanel({
  playerKey,
  name,
  panel,
  locked,
  doubled,
  lifelines,
  onInput,
  onChoose,
  onLock,
  onLifeline,
  suggestionsRef,
}: {
  playerKey: PlayerKey
  name: string
  panel: PanelState
  locked: boolean
  doubled: boolean
  lifelines: GameState['lifelines']
  onInput: (value: string) => void
  onChoose: (song: SongResult) => void
  onLock: () => void
  onLifeline: (which: 'timeOut' | 'songSwap' | 'doubleDown') => void
  suggestionsRef: (el: HTMLDivElement | null) => void
}) {
  const accent = ACCENTS[playerKey]
  const hasPick = !!(panel.selected || panel.query.trim())
  const pickTitle = panel.selected ? panel.selected.title : panel.query.trim() || 'Nothing picked yet'
  const pickArtist = panel.selected?.artist || ''

  return (
    <div className={`glass-card p-3 sm:p-5 flex flex-col gap-3 ${locked ? 'ring-glow-purple' : ''}`}>
      {/* Name + number */}
      <div className="flex items-center gap-2">
        <div
          className={`w-6 h-6 rounded-full ${accent.soft} ${accent.ring} border flex items-center justify-center shrink-0`}
        >
          <span className={`text-[10px] font-bold ${accent.text}`}>
            {playerKey === 'p1' ? '1' : '2'}
          </span>
        </div>
        <div className="min-w-0">
          <div className={`text-sm font-bold ${accent.text} truncate`}>{name}</div>
          <div className="text-[9px] uppercase tracking-[0.15em] text-white/30">
            {locked ? 'Locked in' : 'Picking'}
          </div>
        </div>
      </div>

      {doubled && (
        <div className="rounded-lg px-2 py-1.5 bg-amber-500/10 border border-amber-400/25 text-[10px] font-semibold text-amber-300 text-center">
          DOUBLE DOWN · 2 points if you win
        </div>
      )}

      {/* Search */}
      <div className="relative" ref={suggestionsRef}>
        <input
          type="text"
          value={panel.query}
          onChange={e => onInput(e.target.value)}
          disabled={locked}
          placeholder={locked ? 'Locked' : 'Search a song...'}
          className="w-full px-3 py-2.5 glass-input text-white placeholder-white/25 text-sm disabled:opacity-60"
        />
        {panel.searching && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-purple-400/40 border-t-purple-400 rounded-full animate-spin" />
        )}

        {panel.showSuggestions && panel.suggestions.length > 0 && (
          <div className="absolute z-50 w-full mt-1 rounded-xl overflow-hidden border border-white/[0.08] bg-gray-900/95 backdrop-blur-xl shadow-2xl max-h-56 overflow-y-auto">
            {panel.suggestions.map((song, idx) => (
              <button
                key={`${song.videoId}-${idx}`}
                onClick={() => onChoose(song)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-white/[0.06] transition-colors border-b border-white/[0.04] last:border-b-0"
              >
                {song.thumbnail && (
                  <img src={song.thumbnail} alt="" className="w-7 h-7 rounded object-cover flex-shrink-0" />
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

      {/* Pick preview */}
      <div
        className={`rounded-xl p-3 min-h-[64px] border ${
          locked
            ? 'bg-white/[0.02] border-white/[0.06]'
            : hasPick
              ? `${accent.soft} ${accent.ring}`
              : 'bg-white/[0.02] border-white/[0.06]'
        }`}
      >
        {locked ? (
          <div className="flex items-center gap-2">
            <span className="text-base">🔒</span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white/60">Pick locked</div>
              <div className="text-[10px] text-white/30 truncate">Hidden until the reveal</div>
            </div>
          </div>
        ) : (
          <>
            <div className="text-[9px] uppercase tracking-[0.15em] text-white/30 mb-1">Your pick</div>
            <div className="text-xs sm:text-sm font-semibold text-white/90 break-words leading-tight">
              {pickTitle}
            </div>
            {pickArtist && <div className="text-[11px] text-white/45 truncate mt-0.5">{pickArtist}</div>}
          </>
        )}
      </div>

      {/* Lock button */}
      {!locked ? (
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={onLock}
          disabled={!hasPick}
          className={`glass-btn w-full py-3 text-sm bg-gradient-to-r ${accent.gradient} text-white disabled:from-gray-700 disabled:to-gray-700 disabled:shadow-none`}
        >
          🔒 Lock In
        </motion.button>
      ) : (
        <div className="w-full py-3 rounded-xl text-center text-xs font-semibold text-white/40 bg-white/[0.03] border border-white/[0.06]">
          Waiting for {playerKey === 'p1' ? 'Player 2' : 'Player 1'}…
        </div>
      )}

      {/* Lifelines */}
      <div className="grid grid-cols-3 gap-1.5">
        <LifelineBtn
          label="Time Out"
          hint="+15s"
          available={lifelines.timeOut[playerKey]}
          used={!lifelines.timeOut[playerKey]}
          onClick={() => onLifeline('timeOut')}
          accentClass="bg-teal-500/10 border border-teal-500/20 text-teal-300"
        />
        <LifelineBtn
          label="Swap"
          hint="re-pick"
          available={lifelines.songSwap[playerKey] && locked}
          used={!lifelines.songSwap[playerKey]}
          onClick={() => onLifeline('songSwap')}
          accentClass="bg-orange-500/10 border border-orange-500/20 text-orange-300"
        />
        <LifelineBtn
          label="Double"
          hint="2 pts"
          available={lifelines.doubleDown[playerKey]}
          used={!lifelines.doubleDown[playerKey]}
          onClick={() => onLifeline('doubleDown')}
          accentClass="bg-amber-500/10 border border-amber-500/20 text-amber-300"
        />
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
