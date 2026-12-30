export const RUBRIC = [
  { key: 'categoryRelevance', label: 'Category relevance', weight: 40 },
  { key: 'emotionalLyricalFit', label: 'Emotional and lyrical fit', weight: 25 },
  { key: 'musicalEnergyAtmosphere', label: 'Musical energy and atmosphere', weight: 15 },
  { key: 'culturalImpact', label: 'Cultural impact', weight: 10 },
  { key: 'creativity', label: 'Creativity of selection', weight: 10 },
] as const

export type CriterionKey = typeof RUBRIC[number]['key']
export interface CriterionScore {
  points: number
  reason: string
}
export interface SongJudgment {
  criteria: Record<CriterionKey, CriterionScore>
  total: number
  releaseYear: number | null
  yearSource: 'provided' | 'estimate' | 'unknown'
  eligibility: 'eligible' | 'ineligible' | 'uncertain' | 'not-applicable'
  eligibilityReason: string | null
  uncertainty: string
}

/** Legacy sessions may lack the new breakdown, which must never be invented. */
export interface AiVerdict {
  song1Score: number
  song2Score: number
  winner: 'song1' | 'song2' | 'tie'
  reason: string
  opponentStrength?: string
  rubricVersion?: 'weighted-v2'
  breakdown?: { song1: SongJudgment; song2: SongJudgment }
}
export type WeightedVerdict = AiVerdict & Required<Pick<AiVerdict, 'rubricVersion' | 'breakdown' | 'opponentStrength'>>

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const validScore = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max
const validTotal = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-7
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

function validSongJudgment(data: unknown): data is SongJudgment {
  if (!object(data) || !object(data.criteria) || !validTotal(data.total)) return false
  const criteria = data.criteria
  let total = 0
  for (const { key, weight } of RUBRIC) {
    const criterion = criteria[key]
    if (!object(criterion) || !validScore(criterion.points, 100) || !text(criterion.reason)) return false
    total += criterion.points * weight
  }
  if (Math.floor((total + 5) / 10) / 10 !== data.total || !text(data.uncertainty)) return false
  if (!['provided', 'estimate', 'unknown'].includes(String(data.yearSource))) return false
  if (data.releaseYear !== null && (typeof data.releaseYear !== 'number' || !Number.isInteger(data.releaseYear) || data.releaseYear < 1000 || data.releaseYear > 2100)) return false
  if ((data.yearSource === 'unknown') !== (data.releaseYear === null)) return false
  if (!['eligible', 'ineligible', 'uncertain', 'not-applicable'].includes(String(data.eligibility))) return false
  if (data.eligibility !== 'not-applicable' && !text(data.eligibilityReason)) return false
  if (data.eligibility === 'ineligible' && data.total !== 0) return false
  if (data.eligibilityReason !== null && typeof data.eligibilityReason !== 'string') return false
  return true
}

export function hasWeightedBreakdown(verdict: unknown): verdict is WeightedVerdict {
  if (!object(verdict) || verdict.rubricVersion !== 'weighted-v2' || !object(verdict.breakdown) || !text(verdict.reason) || !text(verdict.opponentStrength)) return false
  const { song1, song2 } = verdict.breakdown
  if (!validSongJudgment(song1) || !validSongJudgment(song2)) return false
  if (song1.total !== verdict.song1Score || song2.total !== verdict.song2Score) return false
  const a = song1.eligibility !== 'ineligible'
  const b = song2.eligibility !== 'ineligible'
  const expectedWinner = !a && !b ? 'tie' : !a ? 'song2' : !b ? 'song1' :
    Math.abs(Math.round(song1.total * 10) - Math.round(song2.total * 10)) <= 20 ? 'tie' : song1.total > song2.total ? 'song1' : 'song2'
  return verdict.winner === expectedWinner
}

export function isAiVerdict(data: unknown): data is AiVerdict {
  if (!object(data) || !validTotal(data.song1Score) || !validTotal(data.song2Score) ||
    !['song1', 'song2', 'tie'].includes(String(data.winner)) || typeof data.reason !== 'string') return false
  // Existing clients and persisted scores have no rubric. If detailed fields
  // are present, require the whole verified response contract.
  return data.rubricVersion === undefined && data.breakdown === undefined || hasWeightedBreakdown(data)
}
