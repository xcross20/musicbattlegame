import { useCallback, useState, useEffect, useLayoutEffect, useRef } from 'react'
import SceneBackground from './components/SceneBackground'
import PromptScreen from './components/PromptScreen'
import PickScreen from './components/PickScreen'
import RevealScreen from './components/RevealScreen'
import WinnerScreen from './components/WinnerScreen'
import { judgeWithAi, pickLabel } from './lib/api'
import { playEffect, unlockEffects } from './lib/sound'
import { activePlayer, canVisit, choosePrompt, closeDefense, freshGame, furthest, lockCategory, lockPick, makeGame, navigate, nextRound, recordAward, restoreGame, roundToken, vetoCategory, STORAGE_KEY } from './gameState'
import type { GameState, GameConfig } from './gameState'
import type { Phase, Prompt, RoundWinner, JudgeMode, PlayerKey } from './types'
export type { GameState } from './gameState'

const phaseHash = (phase: Phase) => '#/' + phase
function readStored() {
  try {
    const saved = restoreGame(sessionStorage.getItem(STORAGE_KEY))
    const requested = location.hash.slice(2)
    return canVisit(saved, requested) ? navigate(saved, requested) : saved
  } catch { return freshGame() }
}

export default function App() {
  const [state, renderState] = useState<GameState>(readStored)
  const live = useRef(state)
  const [storageFailed, setStorageFailed] = useState(false)
  const requested = useRef<string | null>(null)
  const [effects, setEffects] = useState(() => { try { return sessionStorage.getItem('song-battle-effects') === 'on' } catch { return false } })
  const previousPhase = useRef(state.phase)
  useEffect(() => {
    if (effects && previousPhase.current !== state.phase) playEffect(state.phase === 'winner' ? 'victory' : state.phase === 'reveal' ? 'reveal' : 'click')
    previousPhase.current = state.phase
  }, [state.phase, effects])
  useEffect(() => {
    if (!effects) return
    const unlock = () => unlockEffects()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [effects])
  const toggleEffects = () => {
    if (!effects) unlockEffects()
    setEffects(!effects)
    try { sessionStorage.setItem('song-battle-effects', !effects ? 'on' : 'off') } catch { /* unavailable */ }
  }

  // One synchronous transaction per state change: save the complete session before
  // navigation, and prevent delayed/repeated callbacks from overwriting it.
  const commit = useCallback((action: React.SetStateAction<GameState>, historyMode: 'push' | 'replace' | 'none' = 'push') => {
    const previous = live.current
    const next = typeof action === 'function' ? action(previous) : action
    live.current = next
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { setStorageFailed(true) }
    if (next !== previous) renderState(next)
    if (historyMode !== 'none') {
      const hash = phaseHash(next.phase)
      if (location.hash !== hash || roundToken(previous) !== roundToken(next)) {
        const mode = historyMode === 'replace' ? 'replaceState' : 'pushState'
        history[mode]({ songBattle: roundToken(next), phase: next.phase }, '', hash)
      }
    }
  }, [])

  useLayoutEffect(() => {
    // On reload the saved round is authoritative. Back/forward changes only the
    // view of the current round, never the game or its awarded points.
    const requested = location.hash.slice(2)
    if (canVisit(live.current, requested)) commit(s => navigate(s, requested), 'replace')
    history.replaceState({ songBattle: roundToken(live.current), phase: live.current.phase }, '', phaseHash(live.current.phase))
    const pop = () => {
      const target = location.hash.slice(2)
      const current = live.current
      const phase = canVisit(current, target) ? target : furthest(current)
      commit(s => navigate(s, phase), 'replace')
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [commit])

  // Absolute pick/defend deadlines are not reset by a view change or refresh.
  useEffect(() => {
    const deadline = state.pickDeadline
    if (deadline === null) return
    const token = roundToken(state)
    const key = activePlayer(state)
    const expire = () => commit(s => roundToken(s) === token && s.pickDeadline === deadline && Date.now() >= deadline ? lockPick(s, key) : s)
    const timer = window.setTimeout(expire, Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [state.gameId, state.round, state.pickDeadline, commit])
  useEffect(() => {
    if (state.reveal.stage !== 'defend' || state.reveal.defendDeadline === null) return
    const token = roundToken(state)
    const deadline = state.reveal.defendDeadline
    const defender = state.reveal.defender
    const timer = window.setTimeout(() => commit(s => roundToken(s) === token ? closeDefense(s, defender, deadline) : s), Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [state.gameId, state.round, state.reveal.stage, state.reveal.defender, state.reveal.defendDeadline, commit])

  // AI prefetch is owned by the round, not a mounted reveal screen.
  useEffect(() => {
    const token = roundToken(state)
    if (state.judgeMode !== 'ai' || !state.revealStarted || !state.locked.p1 || !state.locked.p2 ||
        state.roundWinner !== null || state.reveal.verdict || state.reveal.judgeError || requested.current === token) return
    requested.current = token
    const p = state.prompt
    judgeWithAi({ promptText: p.text, promptKind: p.kind, yearFrom: p.yearFrom, yearTo: p.yearTo, hint: p.hint,
      song1: pickLabel(state.picks.p1), song2: pickLabel(state.picks.p2),
      song1Year: state.picks.p1?.year, song2Year: state.picks.p2?.year,
      player1Name: state.player1.name, player2Name: state.player2.name })
      .then(verdict => commit(s => roundToken(s) === token ? { ...s, reveal: { ...s.reveal, verdict } } : s))
      .catch(() => commit(s => roundToken(s) === token ? { ...s, reveal: { ...s.reveal, judgeError: 'AI judge unavailable. You can award this round manually.' } } : s))
  }, [state.gameId, state.round, state.locked.p1, state.locked.p2, state.revealStarted, state.judgeMode, state.reveal.verdict, state.reveal.judgeError, state.roundWinner, commit])

  const token = roundToken(state)
  const onJump = (phase: Phase) => commit(s => navigate(s, phase))
  const startGame = (config: GameConfig) => {
    if (live.current.gameId && !window.confirm('Start a new match? This discards your current match.')) return
    commit(makeGame(config))
  }

  return (
    <div className="min-h-screen bg-[#0f0a1e] text-white">
      <div className="relative z-30 flex items-center justify-between px-4 py-2 bg-[#0b101c] border-b border-white/10 text-[10px] tracking-widest uppercase">
        <span className="font-bold text-white/60">Song Battle · V2.1</span>
        <button type="button" aria-pressed={effects} onClick={toggleEffects} className="text-lime-200 px-2 py-1 rounded border border-white/20">Effects {effects ? 'on' : 'off'}</button>
      </div>
      {storageFailed && <div role="alert" className="text-center text-xs bg-amber-900 text-white p-2">Session storage is unavailable. Keep this tab open to retain your match.</div>}
      {state.phase === 'setup' && <SetupScreen onStart={startGame} resume={state.gameId ? () => onJump(furthest(state)) : undefined}
        initial={{ player1Name: state.player1.name === 'Player 1' ? '' : state.player1.name,
          player2Name: state.player2.name === 'Player 2' ? '' : state.player2.name, judgeMode: state.judgeMode,
          targetPoints: state.targetPoints, defenseEnabled: state.defenseEnabled }} />}
      {state.phase === 'prompt' && <PromptScreen state={state} onSelect={(p: Prompt) => commit(s => roundToken(s) === token ? choosePrompt(s, p) : s)}
        onStartPicking={() => commit(s => roundToken(s) === token ? lockCategory(s) : s)} onVeto={(key: PlayerKey) => commit(s => roundToken(s) === token ? vetoCategory(s,key) : s)} onJump={onJump} />}
      {state.phase === 'pick' && <PickScreen key={token} state={state}
        setState={action => commit(s => roundToken(s) === token ? (typeof action === 'function' ? action(s) : action) : s)} onJump={onJump} />}
      {state.phase === 'reveal' && <RevealScreen key={token} state={state}
        setState={action => commit(s => roundToken(s) === token ? (typeof action === 'function' ? action(s) : action) : s)}
        onAward={(winner: RoundWinner) => commit(s => recordAward(s, winner, token))} onJump={onJump} />}
      {state.phase === 'winner' && <WinnerScreen state={state} onNextRound={() => commit(s => nextRound(s, token))}
        onPlayAgain={() => commit(s => roundToken(s) === token && s.champion !== null ? freshGame() : s)} onJump={onJump} />}
    </div>
  )
}

/* ─── Setup ─────────────────────────────────────────────────────── */
function SetupScreen({
  onStart,
  initial,
  resume,
}: {
  resume?: () => void
  onStart: (config: {
    player1Name: string
    player2Name: string
    judgeMode: JudgeMode
    targetPoints: number
    defenseEnabled: boolean
  }) => void
  initial?: {
    player1Name: string
    player2Name: string
    judgeMode: JudgeMode
    targetPoints: number
    defenseEnabled: boolean
  }
}) {
  const [draft] = useState(() => {
    if (resume) return initial
    try { return JSON.parse(sessionStorage.getItem('song-battle-setup') || 'null') || initial } catch { return initial }
  })
  const [player1Name, setPlayer1Name] = useState<string>(draft?.player1Name ?? '')
  const [player2Name, setPlayer2Name] = useState<string>(draft?.player2Name ?? '')
  const [judgeMode, setJudgeMode] = useState<JudgeMode>(draft?.judgeMode ?? 'ai')
  const [targetPoints, setTargetPoints] = useState<number>(draft?.targetPoints ?? 2)
  const [defenseEnabled, setDefenseEnabled] = useState<boolean>(draft?.defenseEnabled ?? true)

  useEffect(() => {
    if (!resume) {
      try { sessionStorage.setItem('song-battle-setup', JSON.stringify({ player1Name, player2Name, judgeMode, targetPoints, defenseEnabled })) } catch { /* unavailable */ }
    }
  }, [player1Name, player2Name, judgeMode, targetPoints, defenseEnabled, resume])
  const ready = player1Name.trim().length > 0 && player2Name.trim().length > 0

  const judges: { id: JudgeMode; label: string; sub: string; icon: string; accent: string }[] = [
    {
      id: 'ai',
      label: 'AI Judge',
      sub: 'Scores both picks',
      icon: '🤖',
      accent: 'cyan',
    },
    {
      id: 'human',
      label: 'Human Judge',
      sub: 'You call it',
      icon: '⚖️',
      accent: 'amber',
    },
    {
      id: 'crowd',
      label: 'Crowd Vote',
      sub: 'Room decides',
      icon: '📣',
      accent: 'emerald',
    },
  ]

  const accentClasses: Record<string, string> = {
    cyan: 'bg-cyan-500/20 border border-cyan-400/40',
    amber: 'bg-amber-500/20 border border-amber-400/40',
    emerald: 'bg-emerald-500/20 border border-emerald-400/40',
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 sm:p-6">
      <SceneBackground />

      <div className="relative z-10 w-full max-w-md">
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/20 mb-4">
            <svg viewBox="0 0 24 24" className="w-7 h-7 text-purple-400" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight gradient-text-hero mb-2">
            Song Battle
          </h1>
          <p className="text-sm text-white/40 tracking-wide">
            One prompt. Two hidden picks. One winner.
          </p>
        </div>

        <div className="glass-card-elevated p-6 sm:p-8 space-y-6">
          {resume && <button onClick={resume} className="glass-btn w-full py-4 bg-lime-300 text-black font-black">Resume current match →</button>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-medium text-white/45 uppercase tracking-[0.15em] mb-2">
                Player 1
              </label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-blue-500/20 border border-blue-400/30 flex items-center justify-center">
                  <span className="text-[10px] font-bold text-blue-400">1</span>
                </div>
                <input
                  type="text"
                  value={player1Name}
                  onChange={e => setPlayer1Name(e.target.value)}
                  placeholder="Name" aria-label="Player 1 name" maxLength={60}
                  className="w-full pl-11 pr-3 py-3 glass-input text-white placeholder-white/25 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-white/45 uppercase tracking-[0.15em] mb-2">
                Player 2
              </label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-pink-500/20 border border-pink-400/30 flex items-center justify-center">
                  <span className="text-[10px] font-bold text-pink-400">2</span>
                </div>
                <input
                  type="text"
                  value={player2Name}
                  onChange={e => setPlayer2Name(e.target.value)}
                  placeholder="Name" aria-label="Player 2 name" maxLength={60}
                  className="w-full pl-11 pr-3 py-3 glass-input text-white placeholder-white/25 text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-white/45 uppercase tracking-[0.15em] mb-2">
              Length
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { val: 2, label: 'Best of 3', sub: 'first to 2 points' },
                { val: 3, label: 'First to 3', sub: 'first to 3 points' },
              ].map(opt => (
                <button
                  key={opt.val}
                  onClick={() => setTargetPoints(opt.val)}
                  className={`py-3 rounded-xl text-center transition-all duration-200 ${
                    targetPoints === opt.val
                      ? 'bg-purple-500/20 border border-purple-400/40 text-white'
                      : 'bg-white/[0.03] border border-white/[0.06] text-white/50 hover:bg-white/[0.06] hover:text-white/70'
                  }`}
                >
                  <div className="text-sm font-bold">{opt.label}</div>
                  <div className="text-[10px] uppercase tracking-wider opacity-60">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-white/45 uppercase tracking-[0.15em] mb-2">
              Who Judges
            </label>
            <div className="grid grid-cols-3 gap-2">
              {judges.map(j => (
                <button
                  key={j.id}
                  onClick={() => setJudgeMode(j.id)}
                  className={`py-3 px-1 rounded-xl text-center transition-all duration-200 ${
                    judgeMode === j.id
                      ? `${accentClasses[j.accent]} text-white`
                      : 'bg-white/[0.03] border border-white/[0.06] text-white/50 hover:bg-white/[0.06] hover:text-white/70'
                  }`}
                >
                  <div className="text-xl mb-1">{j.icon}</div>
                  <div className="text-xs font-bold leading-tight">{j.label}</div>
                  <div className="text-[9px] text-white/40 mt-0.5">{j.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={() => setDefenseEnabled(v => !v)}
            className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all duration-200 ${
              defenseEnabled
                ? 'bg-cyan-500/10 border border-cyan-400/30'
                : 'bg-white/[0.03] border border-white/[0.06]'
            }`}
          >
            <div
              className={`w-9 h-5 rounded-full relative transition-colors duration-200 shrink-0 ${
                defenseEnabled ? 'bg-cyan-500' : 'bg-white/10'
              }`}
            >
              <div
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                  defenseEnabled ? 'translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </div>
            <div className="text-left">
              <div
                className={`text-sm font-medium ${
                  defenseEnabled ? 'text-cyan-300' : 'text-white/60'
                }`}
              >
                30-second defenses
              </div>
              <div className="text-[11px] text-white/35">
                Each player gets a separate 30-second spotlight
              </div>
            </div>
          </button>

          <button
            onClick={() =>
              onStart({
                player1Name: player1Name.trim(),
                player2Name: player2Name.trim(),
                judgeMode,
                targetPoints,
                defenseEnabled,
              })
            }
            disabled={!ready}
            className="glass-btn w-full py-4 text-base bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-glow-purple disabled:shadow-none disabled:from-gray-700 disabled:to-gray-700"
          >
            {resume ? "Start New Battle" : "Start Battle"}
          </button>
        </div>
      </div>
    </div>
  )
}
