import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import { KIND_LABEL } from '../data/prompts'
import type { GameState } from '../App'

export default function PromptScreen({
  state,
  onReroll,
  onStartPicking,
}: {
  state: GameState
  onReroll: () => void
  onStartPicking: () => void
}) {
  const { prompt, player1, player2, round, judgeMode } = state

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 sm:p-6">
      <SceneBackground />

      <div className="relative z-10 w-full max-w-xl">
        {/* Score strip */}
        <div className="flex items-center justify-between mb-6 px-1">
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-[0.18em] text-blue-300/60">
              {player1.name}
            </div>
            <div className="font-display text-3xl font-bold text-blue-400">
              {player1.points}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-[0.18em] text-white/30">
              Round {round}
            </div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-white/30 mt-1">
              {judgeMode === 'ai' ? 'AI Judge' : judgeMode === 'human' ? 'Human Judge' : 'Crowd Vote'}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-[0.18em] text-pink-300/60">
              {player2.name}
            </div>
            <div className="font-display text-3xl font-bold text-pink-400">
              {player2.points}
            </div>
          </div>
        </div>

        <motion.div
          key={prompt.id}
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="glass-card-elevated p-7 sm:p-10 text-center"
        >
          <div className="text-[11px] uppercase tracking-[0.3em] text-white/30 mb-4">
            Prompt
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] mb-5">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
            <span className="text-[10px] uppercase tracking-[0.18em] text-white/50">
              {KIND_LABEL[prompt.kind]}
              {prompt.yearFrom ? ` · ${prompt.yearFrom}–${prompt.yearTo}` : ''}
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-4xl font-bold leading-tight text-white mb-8 break-words">
            {prompt.text}
          </h1>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={onReroll}
              className="glass-btn py-4 px-4 bg-white/[0.04] border border-white/[0.08] text-white/60 hover:bg-white/[0.08] hover:text-white/90"
            >
              New Prompt
            </button>
            <button
              onClick={onStartPicking}
              className="glass-btn py-4 px-4 bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-glow-purple"
            >
              Start Picking →
            </button>
          </div>

          <div className="mt-5 text-[11px] text-white/30">
            30 seconds. Both players pick at the same time.
          </div>
        </motion.div>
      </div>
    </div>
  )
}
