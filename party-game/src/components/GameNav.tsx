import type { Phase } from '../types'

const STEPS: { id: Phase; label: string }[] = [
  { id: 'setup', label: 'Setup' },
  { id: 'prompt', label: 'Category' },
  { id: 'pick', label: 'Pick' },
  { id: 'reveal', label: 'Reveal' },
  { id: 'winner', label: 'Winner' },
]

const ORDER: Phase[] = STEPS.map(s => s.id)

export default function GameNav({
  phase,
  onBack,
  onJump,
  p1Name,
  p2Name,
  p1Points,
  p2Points,
  round,
  hideScore = false,
}: {
  phase: Phase
  onBack?: () => void
  onJump: (phase: Phase) => void
  p1Name: string
  p2Name: string
  p1Points: number
  p2Points: number
  round: number
  hideScore?: boolean
}) {
  const currentIndex = ORDER.indexOf(phase)
  const showBack = currentIndex > 0 && onBack

  return (
    <nav aria-label="Game progress" className="relative z-20 w-full">
      <div className="game-nav-shell flex items-center gap-2 px-3 sm:px-4 py-2.5">
        {showBack ? (
          <button
            onClick={onBack}
            className="game-nav-back shrink-0 glass-btn px-3 py-1.5 text-xs bg-white/[0.04] border border-white/[0.08] text-white/70 hover:bg-white/[0.08]"
          >
            ← Back
          </button>
        ) : (
          <div className="game-nav-back-spacer w-[64px] shrink-0" />
        )}

        <div className="game-nav-steps flex-1 flex items-center justify-center gap-1 overflow-x-auto">
          {STEPS.map((step, i) => {
            const active = step.id === phase
            const reachable = i <= currentIndex
            return (
              <button
                key={step.id}
                disabled={!reachable}
                aria-current={active ? 'step' : undefined}
                onClick={() => reachable && onJump(step.id)}
                className={`px-2 py-1 rounded-md text-[10px] uppercase tracking-[0.12em] whitespace-nowrap transition-colors ${
                  active
                    ? 'text-lime-200 bg-white/[0.10]'
                    : reachable
                      ? 'text-white/45 hover:text-white/80'
                      : 'text-white/20 cursor-default'
                }`}
              >
                {step.label}
              </button>
            )
          })}
        </div>

        {!hideScore && <div className="game-nav-score shrink-0 text-right">
          <div className="text-[9px] uppercase tracking-[0.14em] text-white/30">R{round}</div>
          <div className="text-[11px] font-semibold tabular-nums">
            <span className="text-blue-400">{p1Name.split(' ')[0]} {p1Points}</span>
            <span className="text-white/25"> – </span>
            <span className="text-pink-400">{p2Points} {p2Name.split(' ')[0]}</span>
          </div>
        </div>}
      </div>
    </nav>
  )
}
