import type { CSSProperties } from 'react'
import './LifelineCard.css'

export const POWER_UPS = {
  timeOut: { label: 'Time Out', icon: '+30', accent: '#5eead4', effect: 'Add 30 seconds', scope: 'Once per category' },
  songSwap: { label: 'Song Swap', icon: '⇄', accent: '#fdba74', effect: 'Replace your pick before reveal', scope: 'Once per game' },
  doubleDown: { label: 'Double Down', icon: '2×', accent: '#facc15', effect: 'Earn 2 points if you win', scope: 'Once per game' },
  phoneFriend: { label: 'Phone-a-Friend', icon: '↗', accent: '#93c5fd', effect: 'Ask someone for a song idea; timer keeps running', scope: 'Once per game' },
  categoryVeto: { label: 'Category Veto', icon: '↻', accent: '#f0abfc', effect: 'Force a new category draw', scope: 'Once per game' },
  crowdHype: { label: 'Crowd Hype', icon: '+15', accent: '#fda4af', effect: '15 seconds of audience support', scope: 'Once per category' },
  judgesClue: { label: "Judge's Clue", icon: '?', accent: '#a5b4fc', effect: 'Reveal helpful category guidance', scope: 'Once per game' },
} as const

export type PowerUp = keyof typeof POWER_UPS

export default function LifelineCard({ kind, remaining, enabled, onActivate, blockedText, playerName, compact = false }: {
  kind: PowerUp
  remaining: boolean
  enabled: boolean
  onActivate: () => void
  blockedText?: string
  playerName?: string
  compact?: boolean
}) {
  const power = POWER_UPS[kind]
  return (
    <button
      type="button"
      disabled={!enabled || !remaining}
      onClick={onActivate}
      className={`lifeline-card ${compact ? 'lifeline-card-compact' : ''} ${!remaining ? 'lifeline-spent' : ''}`}
      style={{ '--lifeline-accent': power.accent } as CSSProperties}
      data-lifeline={kind}
      title={compact ? `${power.effect} · ${power.scope}` : undefined}
      aria-label={`${power.label}${playerName ? ' — ' + playerName : ''}, ${remaining ? '1 available' : 'used'}, ${power.effect}, ${power.scope}${blockedText && remaining && !enabled ? ', ' + blockedText : ''}`}
    >
      <div className="lifeline-card-top">
        <span className="lifeline-symbol" aria-hidden="true">{compact && kind === 'timeOut' ? '+30s' : power.icon}</span>
        <span className="lifeline-status">{remaining ? '1 LEFT' : 'USED'}</span>
      </div>
      {playerName && <span className="lifeline-player">{playerName}</span>}
      <span className="lifeline-label">{power.label}</span>
      {!compact && <>
        <span className="lifeline-effect">{power.effect}</span>
        <span className="lifeline-scope">{power.scope}</span>
      </>}
      {remaining && !enabled && blockedText && <span className="lifeline-blocked">{blockedText}</span>}
    </button>
  )
}
