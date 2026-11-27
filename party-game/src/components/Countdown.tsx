import { useEffect, useRef, useState } from 'react'

/**
 * Countdown driven by an absolute deadline, so lifelines can add time without
 * resetting the clock.
 */
export default function Countdown({
  deadline,
  onEnd,
  label,
  tone = 'purple',
}: {
  deadline: number
  onEnd: () => void
  label: string
  tone?: 'purple' | 'amber' | 'red'
}) {
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  )
  const [maxSeconds, setMaxSeconds] = useState(() =>
    Math.max(1, Math.ceil((deadline - Date.now()) / 1000)),
  )
  const onEndRef = useRef(onEnd)
  onEndRef.current = onEnd
  const firedRef = useRef(false)

  useEffect(() => {
    firedRef.current = false
    setMaxSeconds(Math.max(1, Math.ceil((deadline - Date.now()) / 1000)))
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setRemaining(left)
      if (left === 0 && !firedRef.current) {
        firedRef.current = true
        onEndRef.current()
      }
    }
    tick()
    const id = setInterval(tick, 200)
    return () => clearInterval(id)
  }, [deadline])

  const ratio = Math.min(1, remaining / maxSeconds)
  const isLow = remaining <= 5 && remaining > 0

  const color =
    tone === 'red' || isLow
      ? '#ef4444'
      : tone === 'amber'
        ? '#fbbf24'
        : '#a78bfa'

  return (
    <div className="flex items-center gap-3">
      <div
        className="relative w-14 h-14 flex-shrink-0 rounded-full flex items-center justify-center"
        style={{
          background: `radial-gradient(circle, ${color}22 0%, transparent 70%)`,
          boxShadow: `0 0 18px ${color}33`,
        }}
      >
        <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 56 56">
          <circle cx="28" cy="28" r="24" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
          <circle
            cx="28"
            cy="28"
            r="24"
            fill="none"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={2 * Math.PI * 24}
            strokeDashoffset={2 * Math.PI * 24 * (1 - ratio)}
            style={{ transition: 'stroke-dashoffset 0.25s linear, stroke 0.2s ease' }}
          />
        </svg>
        <span
          className={`relative font-display text-lg font-bold tabular-nums ${
            isLow ? 'text-red-400 animate-pulse' : 'text-white'
          }`}
        >
          {remaining}
        </span>
      </div>
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-[0.18em] text-white/35">{label}</div>
        <div className="text-sm font-medium text-white/70">
          {remaining > 0 ? 'Keep going' : "Time's up"}
        </div>
      </div>
    </div>
  )
}
