import { motion, useReducedMotion } from 'framer-motion'
import { hasWeightedBreakdown, RUBRIC, type AiVerdict, type SongJudgment } from '../judgeTypes'
import type { RoundWinner } from '../types'

interface Props {
  judging: boolean
  verdict: AiVerdict | null
  error: string | null
  player1Name: string
  player2Name: string
  onAward: (winner: RoundWinner) => void
  /** Show the persisted judgment without controls when reviewing a scored round. */
  readOnly?: boolean
}

const ACCENTS = {
  p1: { text: 'text-blue-300', soft: 'bg-blue-500/10', ring: 'border-blue-400/30', fill: 'bg-blue-400' },
  p2: { text: 'text-pink-300', soft: 'bg-pink-500/10', ring: 'border-pink-400/30', fill: 'bg-pink-400' },
}

function AwardButton({ name, accent, selected, disabled, onClick }: {
  name: string
  accent: 'p1' | 'p2'
  selected?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  const a = ACCENTS[accent]
  return <motion.button
    whileTap={disabled ? undefined : { scale: 0.97 }}
    onClick={onClick}
    disabled={disabled}
    className={`glass-btn px-3 py-3 border ${a.soft} ${a.ring} ${a.text} disabled:opacity-35 disabled:cursor-not-allowed`}
  >
    <span className="font-bold break-words">{name}</span>
    {selected && <span className="block text-[9px] text-amber-300 tracking-[.14em]">AI PICK</span>}
    {disabled && <span className="block text-[9px] text-white/60">Ineligible</span>}
  </motion.button>
}

function ScoreBox({ name, label, score, accent, selected, judgment }: {
  name: string
  label: string
  score: number
  accent: 'p1' | 'p2'
  selected: boolean
  judgment?: SongJudgment
}) {
  const a = ACCENTS[accent]
  return <div className={`rounded-xl p-3 sm:p-4 text-center border min-w-0 ${a.soft} ${a.ring} ${selected ? 'ring-2 ring-amber-300/50' : ''}`}>
    <div className="text-[10px] uppercase tracking-[.15em] text-white/45">{label}</div>
    <div className={`text-sm font-bold truncate ${a.text}`} title={name}>{name}</div>
    <div className={`font-display text-4xl font-bold tabular-nums mt-1 ${a.text}`}>
      {judgment ? score.toFixed(1) : score}<span className="text-lg font-normal text-white/45">/100</span>
    </div>
    {selected && <span className="block text-[10px] uppercase text-amber-300 mt-1 tracking-wider">AI pick</span>}
    {judgment?.eligibility !== undefined && judgment.eligibility !== 'not-applicable' && (
      <span className={`block text-[10px] mt-1 ${judgment.eligibility === 'ineligible' ? 'text-red-300' : judgment.eligibility === 'uncertain' ? 'text-amber-300' : 'text-emerald-300'}`}>
        {judgment.eligibility === 'eligible' ? 'Eligible' : judgment.eligibility === 'uncertain' ? 'Eligibility uncertain' : 'Ineligible'}
      </span>
    )}
  </div>
}

function ScoreCell({ judgment, criterion, accent, name }: {
  judgment: SongJudgment
  criterion: typeof RUBRIC[number]
  accent: 'p1' | 'p2'
  name: string
}) {
  const score = judgment.criteria[criterion.key]
  const a = ACCENTS[accent]
  return <div className="min-w-0">
    <div className="flex items-center justify-between gap-1">
      <span className={`text-[11px] font-semibold truncate ${a.text}`} title={name}>{name}</span>
      <span className="text-sm font-bold tabular-nums text-white shrink-0">{score.points}<span className="text-xs font-normal text-white/45">/100</span></span>
    </div>
    <div className="my-2 h-1.5 rounded-full bg-white/10 overflow-hidden" role="meter"
      aria-label={`${name} ${criterion.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={score.points}>
      <div className={`h-full rounded-full ${a.fill}`} style={{ width: `${score.points}%` }} />
    </div>
    <div className="text-[10px] text-white/50 mb-1 tabular-nums">+{(score.points * criterion.weight / 100).toFixed(2)} weighted points</div>
    <p className="text-xs text-white/70 leading-relaxed break-words">{score.reason}</p>
  </div>
}

function Metadata({ name, judgment, accent }: { name: string; judgment: SongJudgment; accent: 'p1' | 'p2' }) {
  const year = judgment.yearSource === 'unknown' ? 'Unknown' :
    judgment.yearSource === 'estimate' ? `${judgment.releaseYear} (AI estimate, unverified)` :
    `${judgment.releaseYear} (supplied metadata, not independently verified)`
  return <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.025] p-3">
    <div className={`text-xs font-bold mb-2 truncate ${ACCENTS[accent].text}`} title={name}>{name}</div>
    <div className="text-[11px] text-white/70">Release year: {year}</div>
    {judgment.eligibilityReason && <div className="text-[11px] text-white/65 mt-1">{judgment.eligibilityReason}</div>}
    <p className="text-xs leading-relaxed text-white/65 mt-2 break-words">{judgment.uncertainty}</p>
  </div>
}

export default function AiJudgePanel({ judging, verdict, error, player1Name, player2Name, onAward, readOnly = false }: Props) {
  const reducedMotion = useReducedMotion()
  if (judging && !verdict) return (
    <div role="status" className="text-center py-8">
      <div className="w-9 h-9 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mx-auto mb-4" />
      <div className="text-sm text-white/60">AI Judge is weighing the two picks…</div>
    </div>
  )

  if (error && !verdict) return (
    <div className="text-center py-6">
      <div role="alert" className="text-sm text-red-300 mb-4">{error}</div>
      {!readOnly && <>
        <p className="text-xs text-white/60">Pick a winner by hand.</p>
        <div className="grid grid-cols-2 gap-2 mt-4">
          <AwardButton name={player1Name} accent="p1" onClick={() => onAward('p1')} />
          <AwardButton name={player2Name} accent="p2" onClick={() => onAward('p2')} />
        </div>
        <button className="glass-btn w-full py-3 mt-2 border border-white/10 text-sm text-white/65" onClick={() => onAward('tie')}>Tie — no points</button>
      </>}
    </div>
  )

  if (!verdict) return <div className="text-center py-8 text-sm text-white/60">Waiting for the verdict…</div>
  const detailed = hasWeightedBreakdown(verdict) ? verdict.breakdown : null
  const aiPick = verdict.winner === 'song1' ? 'p1' : verdict.winner === 'song2' ? 'p2' : null
  const p1Invalid = detailed?.song1.eligibility === 'ineligible'
  const p2Invalid = detailed?.song2.eligibility === 'ineligible'

  return <section aria-label="AI verdict" className="space-y-4">
    <header className="text-center">
      <div className="text-[11px] uppercase tracking-[.24em] text-lime-300 font-bold">AI Verdict</div>
    </header>
    {detailed ? <>
      <div className="rounded-xl overflow-hidden border border-white/10 bg-black/20">
        <div className="p-3 sm:p-4 bg-white/[0.03] border-b border-white/10">
          <h4 className="text-sm font-bold text-white">Weighted scorecard</h4>
          <p className="text-xs text-white/60 mt-1">Each criterion is scored out of 100, multiplied by its weight, then summed. A score difference of 2 points or less is a tie, subject to eligibility.</p>
        </div>
        {RUBRIC.map((criterion, index) => <motion.div key={criterion.key} initial={reducedMotion || readOnly ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion || readOnly ? 0 : 0.22, delay: reducedMotion || readOnly ? 0 : index * 0.15 }} className="p-3 sm:p-4 border-b border-white/[0.07] last:border-0">
          <div className="flex items-center gap-2 mb-3">
            <h5 className="text-[13px] font-bold text-white">{criterion.label}</h5>
            <span className="shrink-0 bg-white/10 text-[10px] text-white/70 px-2 py-0.5 rounded-full">{criterion.weight}%</span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <ScoreCell judgment={detailed.song1} criterion={criterion} accent="p1" name={player1Name} />
            <ScoreCell judgment={detailed.song2} criterion={criterion} accent="p2" name={player2Name} />
          </div>
        </motion.div>)}
      </div>
    </> : null}
    <motion.div className="space-y-4" initial={!detailed || reducedMotion || readOnly ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }} transition={{ duration: !detailed || reducedMotion || readOnly ? 0 : 0.3, delay: !detailed || reducedMotion || readOnly ? 0 : 0.9 }}>
      <header className="text-center">
        <h3 className="font-display font-bold text-2xl text-white mt-1">
          {aiPick === 'p1' ? player1Name : aiPick === 'p2' ? player2Name : 'Tie — no points'}
          {aiPick && <span className="block text-xs font-normal text-white/60">AI recommendation</span>}
        </h3>
      </header>
      <div className="grid grid-cols-2 gap-3">
        <ScoreBox name={player1Name} label="Song A" score={verdict.song1Score} accent="p1" selected={aiPick === 'p1'} judgment={detailed?.song1} />
        <ScoreBox name={player2Name} label="Song B" score={verdict.song2Score} accent="p2" selected={aiPick === 'p2'} judgment={detailed?.song2} />
      </div>
      {verdict.reason && <div className="rounded-xl p-3.5 bg-white/[0.04] border border-white/10">
        <h4 className="text-sm font-bold text-white mb-1.5">{aiPick ? 'Why the winner won' : 'Why it was a tie'}</h4>
        <p className="text-sm text-white/80 leading-relaxed break-words">{verdict.reason}</p>
      </div>}
      {detailed && verdict.opponentStrength && <div className="rounded-xl p-3.5 bg-white/[0.04] border border-white/10">
        <h4 className="text-sm font-bold text-white mb-1.5">{aiPick ? 'What the opponent did well' : 'Strengths of both selections'}</h4>
        <p className="text-sm text-white/80 leading-relaxed break-words">{verdict.opponentStrength}</p>
      </div>}
    </motion.div>
    {detailed ? <>
      <div>
        <h4 className="text-sm font-bold text-white mb-2">Evidence &amp; uncertainty</h4>
        <p className="text-xs text-white/60 leading-relaxed mb-3">The judge uses supplied song metadata and general knowledge. It cannot hear the recording or spoken defenses, and does not verify lyrics, popularity metrics or release years independently.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Metadata name={player1Name} judgment={detailed.song1} accent="p1" />
          <Metadata name={player2Name} judgment={detailed.song2} accent="p2" />
        </div>
      </div>
    </> : <p className="text-xs text-white/60">This verdict contains a total score only. A detailed weighted breakdown is not available for this result.</p>}

    {!readOnly && <div>
      <div className="text-[10px] uppercase tracking-[.15em] text-white/50 text-center mb-2">Award the round</div>
      <div className="grid grid-cols-2 gap-2">
        <AwardButton name="Song A" accent="p1" selected={aiPick === 'p1'} disabled={p1Invalid} onClick={() => onAward('p1')} />
        <AwardButton name="Song B" accent="p2" selected={aiPick === 'p2'} disabled={p2Invalid} onClick={() => onAward('p2')} />
      </div>
      {aiPick === null && <button onClick={() => onAward('tie')} className="mt-2 w-full glass-btn py-3 text-sm border border-white/10 text-white/65">Tie — no points</button>}
    </div>}
  </section>
}
