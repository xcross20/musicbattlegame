import { useCallback, useState, useEffect } from 'react'
import SceneBackground from './components/SceneBackground'
import PromptScreen from './components/PromptScreen'
import PickScreen from './components/PickScreen'
import RevealScreen from './components/RevealScreen'
import WinnerScreen from './components/WinnerScreen'
import type {
  JudgeMode,
  LifelineFlags,
  Phase,
  PlayerKey,
  PlayerState,
  Prompt,
  RoundWinner,
  SongPick,
} from './types'

export interface GameState {
  phase: Phase
  player1: PlayerState
  player2: PlayerState
  judgeMode: JudgeMode
  targetPoints: number
  defenseEnabled: boolean
  round: number
  prompt: Prompt
  promptSelected: boolean
  usedPromptIds: string[]
  picks: Record<PlayerKey, SongPick | null>
  locked: Record<PlayerKey, boolean>
  lifelines: LifelineFlags
  doubled: Record<PlayerKey, boolean>
  roundWinner: RoundWinner | null
  champion: PlayerKey | null
}

const PLACEHOLDER_PROMPT: Prompt = {
  id: 'none',
  text: 'Pick a category',
  kind: 'mood',
}

const emptyLifelines: LifelineFlags = {
  timeOut: { p1: true, p2: true },
  songSwap: { p1: true, p2: true },
  doubleDown: { p1: true, p2: true },
}

const initialState: GameState = {
  phase: 'setup',
  player1: { name: 'Player 1', points: 0 },
  player2: { name: 'Player 2', points: 0 },
  judgeMode: 'ai',
  targetPoints: 2,
  defenseEnabled: true,
  round: 1,
  prompt: PLACEHOLDER_PROMPT,
  promptSelected: false,
  usedPromptIds: [],
  picks: { p1: null, p2: null },
  locked: { p1: false, p2: false },
  lifelines: emptyLifelines,
  doubled: { p1: false, p2: false },
  roundWinner: null,
  champion: null,
}

export default function App() {
  const [state, setState] = useState<GameState>(()=>{try{return JSON.parse(sessionStorage.getItem('song-battle-v2')||'null')||initialState}catch{return initialState}})
  useEffect(()=>{sessionStorage.setItem('song-battle-v2',JSON.stringify(state));const hash='#/'+state.phase;if(location.hash!==hash)history.pushState(null,'',hash)},[state])
  useEffect(()=>{const back=()=>{const phase=location.hash.slice(2) as Phase;setState(s=>{if(phase==='setup'||phase==='prompt'||(phase==='pick'&&s.promptSelected)||(phase==='reveal'&&s.locked.p1&&s.locked.p2)||(phase==='winner'&&s.roundWinner!==null))return {...s,phase};return {...s}})};window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back)},[])

  const startGame = (config: {
    player1Name: string
    player2Name: string
    judgeMode: JudgeMode
    targetPoints: number
    defenseEnabled: boolean
  }) => {
    setState({
      ...initialState,
      phase: 'prompt',
      player1: { name: config.player1Name, points: 0 },
      player2: { name: config.player2Name, points: 0 },
      judgeMode: config.judgeMode,
      targetPoints: config.targetPoints,
      defenseEnabled: config.defenseEnabled,
      prompt: PLACEHOLDER_PROMPT,
      promptSelected: false,
    })
  }

  const selectPrompt = (prompt: Prompt) => {
    setState(s => s.locked.p1 || s.locked.p2 || s.roundWinner !== null ? s : ({
      ...s,
      prompt,
      promptSelected: true,
      usedPromptIds: s.usedPromptIds.includes(prompt.id)
        ? s.usedPromptIds
        : [...s.usedPromptIds, prompt.id],
    }))
  }

  const startPicking = () =>
    setState(s => (s.promptSelected ? { ...s, phase: 'pick' } : s))

  const jumpTo = (phase: Phase) => {
    setState(s => {
      if(phase==='pick'&&!s.promptSelected)return s
      if(phase==='reveal'&&!(s.locked.p1&&s.locked.p2))return s
      if(phase==='winner'&&s.roundWinner===null)return s
      return {...s,phase}
    })
  }

  const startReveal = useCallback((picks: Record<PlayerKey, SongPick | null>) => {
    setState(s => ({ ...s, phase: 'reveal', picks, locked: {p1:true,p2:true} }))
  }, [])

  const awardRound = (winner: RoundWinner) => {
    setState(s => {
      if(s.roundWinner!==null)return {...s,phase:'winner'}
      let p1 = s.player1.points
      let p2 = s.player2.points
      if (winner === 'p1') p1 += s.doubled.p1 ? 2 : 1
      else if (winner === 'p2') p2 += s.doubled.p2 ? 2 : 1
      const champion: PlayerKey | null =
        p1 >= s.targetPoints ? 'p1' : p2 >= s.targetPoints ? 'p2' : null
      return {
        ...s,
        phase: 'winner',
        roundWinner: winner,
        champion,
        player1: { ...s.player1, points: p1 },
        player2: { ...s.player2, points: p2 },
      }
    })
  }

  const nextRound = () => {
    setState(s => ({
      ...s,
      phase: 'prompt',
      round: s.round + 1,
      prompt: PLACEHOLDER_PROMPT,
      promptSelected: false,
      picks: { p1: null, p2: null },
      locked: { p1: false, p2: false },
      doubled: { p1: false, p2: false },
      roundWinner: null,
      champion: null,
    }))
  }

  const playAgain = () => setState({ ...initialState, phase: 'setup' })

  return (
    <div className="min-h-screen bg-[#0f0a1e] text-white">
      {state.phase === 'setup' && (
        <SetupScreen
          onStart={startGame}
          initial={{
            player1Name: state.player1.name === 'Player 1' ? '' : state.player1.name,
            player2Name: state.player2.name === 'Player 2' ? '' : state.player2.name,
            judgeMode: state.judgeMode,
            targetPoints: state.targetPoints,
            defenseEnabled: state.defenseEnabled,
          }}
        />
      )}
      {state.phase === 'prompt' && (
        <PromptScreen
          state={state}
          onSelect={selectPrompt}
          onStartPicking={startPicking}
          onJump={jumpTo}
        />
      )}
      {state.phase === 'pick' && (
        <PickScreen
          key={`${state.round}-${state.prompt.id}`}
          state={state}
          setState={setState}
          onLocked={startReveal}
          onJump={jumpTo}
        />
      )}
      {state.phase === 'reveal' && (
        <RevealScreen
          state={state}
          onAward={awardRound}
          onJump={jumpTo}
        />
      )}
      {state.phase === 'winner' && (
        <WinnerScreen
          state={state}
          onNextRound={nextRound}
          onPlayAgain={playAgain}
          onJump={jumpTo}
        />
      )}
    </div>
  )
}

/* ─── Setup ─────────────────────────────────────────────────────── */
function SetupScreen({
  onStart,
  initial,
}: {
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
  const [player1Name, setPlayer1Name] = useState(initial?.player1Name ?? '')
  const [player2Name, setPlayer2Name] = useState(initial?.player2Name ?? '')
  const [judgeMode, setJudgeMode] = useState<JudgeMode>(initial?.judgeMode ?? 'ai')
  const [targetPoints, setTargetPoints] = useState(initial?.targetPoints ?? 2)
  const [defenseEnabled, setDefenseEnabled] = useState(initial?.defenseEnabled ?? true)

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
                  placeholder="Name"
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
                  placeholder="Name"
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
                15-second defense
              </div>
              <div className="text-[11px] text-white/35">
                Each player defends their pick before judging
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
            Start Battle
          </button>
        </div>
      </div>
    </div>
  )
}
