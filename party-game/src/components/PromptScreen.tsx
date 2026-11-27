import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import SpinWheel from './SpinWheel'
import GameNav from './GameNav'
import { categories } from '../assets/categories'
import { KIND_LABEL, SITUATION_PROMPTS } from '../data/prompts'
import type { GameState } from '../App'
import type { Phase, Prompt } from '../types'

type Tab = 'spin' | 'choose' | 'situations'

export default function PromptScreen({
  state,
  onSelect,
  onStartPicking,
  onJump,
}: {
  state: GameState
  onSelect: (prompt: Prompt) => void
  onStartPicking: () => void
  onJump: (phase: Phase) => void
}) {
  const [tab, setTab] = useState<Tab>('spin')
  const [filter, setFilter] = useState('')
  const usedNames = state.usedPromptIds
    .map(id => (id.startsWith('cat-') ? id.slice(4) : ''))
    .filter(Boolean)

  const filteredCategories = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return categories
    return categories.filter(c => c.name.toLowerCase().includes(q))
  }, [filter])

  return (
    <div className="relative min-h-screen flex flex-col">
      <SceneBackground />
      <GameNav
        phase="prompt"
        onBack={() => onJump('setup')}
        onJump={onJump}
        p1Name={state.player1.name}
        p2Name={state.player2.name}
        p1Points={state.player1.points}
        p2Points={state.player2.points}
        round={state.round}
      />

      <div className="relative z-10 flex-1 flex flex-col items-center p-4 sm:p-6">
        <div className="w-full max-w-3xl">
          <div className="text-center mb-4">
            <div className="text-[11px] uppercase tracking-[0.3em] text-white/30 mb-1">
              Round {state.round} · Category
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold gradient-text-hero">
              {state.promptSelected ? state.prompt.text : 'Pick a category'}
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-5">
            {(
              [
                { id: 'spin', label: 'Spin' },
                { id: 'choose', label: 'Choose' },
                { id: 'situations', label: 'Situations' },
              ] as { id: Tab; label: string }[]
            ).map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  tab === t.id
                    ? 'bg-purple-500/20 border border-purple-400/40 text-white'
                    : 'bg-white/[0.03] border border-white/[0.06] text-white/50 hover:text-white/80'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'spin' && (
            <div className="glass-card-elevated p-5 sm:p-8">
              <SpinWheel
                key={state.round}
                usedCategories={usedNames}
                onCategorySelected={name => {
                  const cat = categories.find(c => c.name === name)
                  if (!cat) return
                  onSelect({
                    id: `cat-${cat.name}`,
                    text: cat.name,
                    kind: cat.kind,
                    yearFrom: cat.yearFrom,
                    yearTo: cat.yearTo,
                    hint: cat.hint,
                  })
                }}
              />
            </div>
          )}

          {tab === 'choose' && (
            <div className="glass-card-elevated p-4 sm:p-6">
              <input
                type="text"
                value={filter}
                onChange={e => setFilter(e.target.value)}
                placeholder="Search categories..."
                className="w-full mb-4 px-4 py-3 glass-input text-white placeholder-white/25 text-sm"
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[52vh] overflow-y-auto pr-1">
                {filteredCategories.map(cat => {
                  const used = usedNames.includes(cat.name)
                  const selected = state.promptSelected && state.prompt.text === cat.name
                  return (
                    <button
                      key={cat.name}
                      onClick={() =>
                        onSelect({
                          id: `cat-${cat.name}`,
                          text: cat.name,
                          kind: cat.kind,
                          yearFrom: cat.yearFrom,
                          yearTo: cat.yearTo,
                          hint: cat.hint,
                        })
                      }
                      className={`text-left px-3 py-3 rounded-xl text-sm transition-all ${
                        selected
                          ? 'bg-purple-500/25 border border-purple-400/50 text-white'
                          : used
                            ? 'bg-white/[0.02] border border-white/[0.04] text-white/30'
                            : 'bg-white/[0.03] border border-white/[0.06] text-white/80 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-2"
                        style={{ background: cat.color }}
                      />
                      {cat.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {tab === 'situations' && (
            <div className="glass-card-elevated p-4 sm:p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[52vh] overflow-y-auto pr-1">
                {SITUATION_PROMPTS.map(p => {
                  const selected = state.promptSelected && state.prompt.id === p.id
                  return (
                    <button
                      key={p.id}
                      onClick={() => onSelect(p)}
                      className={`text-left px-3 py-3 rounded-xl text-sm leading-snug transition-all ${
                        selected
                          ? 'bg-purple-500/25 border border-purple-400/50 text-white'
                          : 'bg-white/[0.03] border border-white/[0.06] text-white/80 hover:bg-white/[0.07]'
                      }`}
                    >
                      {p.text}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {state.promptSelected && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-5 glass-card p-4 flex flex-col sm:flex-row sm:items-center gap-3"
            >
              <div className="flex-1 min-w-0">
                <div className="text-[10px] uppercase tracking-[0.18em] text-white/35 mb-1">
                  {KIND_LABEL[state.prompt.kind]}
                  {state.prompt.yearFrom ? ` · ${state.prompt.yearFrom}–${state.prompt.yearTo}` : ''}
                </div>
                <div className="font-display text-lg font-bold text-white truncate">
                  {state.prompt.text}
                </div>
              </div>
              <button
                onClick={onStartPicking}
                className="glass-btn px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-glow-purple shrink-0"
              >
                Start Picking →
              </button>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}
