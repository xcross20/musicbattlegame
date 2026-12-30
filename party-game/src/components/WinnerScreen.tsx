import { motion, useReducedMotion } from 'framer-motion'
import Confetti from 'react-confetti'
import SceneBackground from './SceneBackground'
import GameNav from './GameNav'
import type { GameState } from '../App'
import type { Phase } from '../types'

export default function WinnerScreen({
  state,
  onNextRound,
  onPlayAgain,
  onJump,
}: {
  state: GameState
  onNextRound: () => void
  onPlayAgain: () => void
  onJump: (phase: Phase) => void
}) {
  const reducedMotion = useReducedMotion()
  const { player1, player2, roundWinner, champion, round, targetPoints } = state
  const matchOver = champion !== null
  const winnerName =
    roundWinner === 'p1' ? player1.name : roundWinner === 'p2' ? player2.name : null
  const championName = champion === 'p1' ? player1.name : champion === 'p2' ? player2.name : null
  const winnerIsP1 = (matchOver ? champion : roundWinner) === 'p1'
  const isTie = roundWinner === 'tie'

  const accent =
    isTie && !matchOver
      ? { color: '#a78bfa', glow: 'rgba(167,139,250,0.2)' }
      : winnerIsP1
        ? { color: '#60a5fa', glow: 'rgba(96,165,250,0.2)' }
        : { color: '#f472b6', glow: 'rgba(244,114,182,0.2)' }

  return (
    <div className="relative min-h-screen flex flex-col">
      <SceneBackground />
      <GameNav
        phase="winner"
        onBack={() => onJump('reveal')}
        onJump={onJump}
        p1Name={player1.name}
        p2Name={player2.name}
        p1Points={player1.points}
        p2Points={player2.points}
        round={round}
      />
      {!reducedMotion && <Confetti
        numberOfPieces={matchOver ? 350 : 180}
        recycle={false}
        style={{ position: 'fixed', top: 0, left: 0, zIndex: 50, pointerEvents: 'none' }}
      />}

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="relative z-10 w-[calc(100%-2rem)] max-w-2xl mx-auto my-auto glass-card-elevated p-6 sm:p-12 text-center border-t-4 border-amber-300/70"
      >
        <motion.div
          animate={reducedMotion ? {} : { y: [0, -8, 0] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          className="inline-flex items-center justify-center w-20 h-20 rounded-full mb-5"
          style={{
            background: `radial-gradient(circle, ${accent.glow} 0%, transparent 70%)`,
            boxShadow: `0 0 40px ${accent.glow}`,
          }}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-10 h-10 text-amber-400"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
            <path d="M4 22h16" />
            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20 7 22" />
            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20 17 22" />
            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
          </svg>
        </motion.div>

        <div className="text-[10px] uppercase tracking-[0.25em] text-white/30 mb-2">
          {matchOver ? 'Champion' : `Round ${round}`}
        </div>

        {matchOver ? (
          <h1 className="font-display text-4xl sm:text-7xl font-black italic gradient-text-gold break-words mb-2">
            {championName}
          </h1>
        ) : isTie ? (
          <h1 className="font-display text-4xl font-bold text-white/80 mb-2">It&apos;s a tie</h1>
        ) : (
          <h1 className="font-display text-4xl sm:text-6xl font-black italic mb-2 break-words" style={{ color: accent.color }}>
            {winnerName}
          </h1>
        )}

        <p className="text-sm text-white/45 mb-8">
          {matchOver
            ? `First to ${targetPoints}. Game over.`
            : isTie
              ? 'No points this round.'
              : 'Takes the round.'}
        </p>

        {state.judgeMode==='ai' && state.reveal.verdict && <div className="rounded-xl bg-white/[0.05] border border-white/10 p-4 mb-5 text-left">
          <p className="text-xs tracking-widest uppercase text-lime-300 font-bold mb-2">AI recommendation</p>
          <p className="text-sm text-white/70 leading-relaxed">{state.reveal.verdict.reason}</p>
          {((state.reveal.verdict.winner==='song1'?'p1':state.reveal.verdict.winner==='song2'?'p2':'tie')!==roundWinner) && <p className="text-xs text-amber-300 mt-2">The host chose a different final result.</p>}
          <button onClick={()=>onJump('reveal')} className="mt-3 text-sm font-semibold text-lime-200 underline">Review weighted verdict →</button>
        </div>}
        <div className="grid grid-cols-2 gap-3 mb-6">
          <ScoreCard
            name={player1.name}
            points={player1.points}
            accent="p1"
            highlight={player1.points > player2.points}
          />
          <ScoreCard
            name={player2.name}
            points={player2.points}
            accent="p2"
            highlight={player2.points > player1.points}
          />
        </div>

        <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden flex mb-8">
          <div
            className="h-full bg-blue-400"
            style={{
              width: `${share(player1.points, player2.points)}%`,
              boxShadow: '0 0 8px rgba(96,165,250,0.4)',
            }}
          />
          <div
            className="h-full bg-pink-400"
            style={{
              width: `${share(player2.points, player1.points)}%`,
              boxShadow: '0 0 8px rgba(244,114,182,0.4)',
            }}
          />
        </div>

        {!matchOver && <p className="text-xs font-semibold text-lime-200 mb-3">{state.categoryMode === 'single' ? 'Next round: same category · ' + state.prompt.text : 'Next round: choose a new category'}</p>}
        {matchOver ? (
          <button
            onClick={onPlayAgain}
            className="glass-btn w-full py-4 text-lg bg-lime-300 text-[#10170c] font-black"
          >
            Play Again
          </button>
        ) : (
          <button
            onClick={onNextRound}
            className="glass-btn w-full py-4 text-lg bg-lime-300 text-[#10170c] font-black"
          >
            Next Round →
          </button>
        )}
      </motion.div>
    </div>
  )
}

function share(self: number, other: number): number {
  const total = self + other
  if (total === 0) return 50
  return (self / total) * 100
}

function ScoreCard({
  name,
  points,
  accent,
  highlight,
}: {
  name: string
  points: number
  accent: 'p1' | 'p2'
  highlight: boolean
}) {
  const isP1 = accent === 'p1'
  return (
    <div
      className="rounded-2xl p-5 text-center"
      style={{
        background: isP1 ? 'rgba(96,165,250,0.06)' : 'rgba(244,114,182,0.06)',
        border: isP1 ? '1px solid rgba(96,165,250,0.15)' : '1px solid rgba(244,114,182,0.15)',
        boxShadow: highlight
          ? isP1
            ? '0 0 30px rgba(96,165,250,0.12)'
            : '0 0 30px rgba(244,114,182,0.12)'
          : 'none',
      }}
    >
      <div className="text-xs text-white/40 uppercase tracking-wider mb-1 truncate">{name}</div>
      <div className={`font-display text-4xl font-bold ${isP1 ? 'text-blue-400' : 'text-pink-400'}`}>
        {points}
      </div>
    </div>
  )
}
