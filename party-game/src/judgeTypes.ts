/** Original fixed weights, retained for already-issued weighted-v2 verdicts. */
export const RUBRIC = [
  { key: 'categoryRelevance', label: 'Category relevance', weight: 40 },
  { key: 'emotionalLyricalFit', label: 'Emotional and lyrical fit', weight: 25 },
  { key: 'musicalEnergyAtmosphere', label: 'Musical energy and atmosphere', weight: 15 },
  { key: 'culturalImpact', label: 'Cultural impact', weight: 10 },
  { key: 'creativity', label: 'Creativity of selection', weight: 10 },
] as const

export const DYNAMIC_RUBRIC = [
  { key: 'categoryRelevance', label: 'Category relevance' },
  { key: 'culturalImpact', label: 'Cultural impact & legacy' },
  { key: 'crowdResonance', label: 'Crowd resonance & recognizability' },
  { key: 'musicalImpact', label: 'Musical impact & atmosphere' },
  { key: 'creativity', label: 'Creativity & intentionality' },
] as const

export type CriterionKey = typeof RUBRIC[number]['key']
export type DynamicCriterionKey = typeof DYNAMIC_RUBRIC[number]['key']
export type JudgeProfile = 'era' | 'genre' | 'mood' | 'situation' | 'general'
export type JudgeWeights = Record<DynamicCriterionKey, number>

/** These are part of the server/client scoring contract, never AI-selected. */
export const PROFILE_WEIGHTS = {
  era: { categoryRelevance: 25, culturalImpact: 40, crowdResonance: 20, musicalImpact: 10, creativity: 5 },
  genre: { categoryRelevance: 30, culturalImpact: 35, crowdResonance: 15, musicalImpact: 15, creativity: 5 },
  mood: { categoryRelevance: 30, culturalImpact: 15, crowdResonance: 25, musicalImpact: 25, creativity: 5 },
  situation: { categoryRelevance: 40, culturalImpact: 15, crowdResonance: 15, musicalImpact: 20, creativity: 10 },
  general: { categoryRelevance: 30, culturalImpact: 25, crowdResonance: 20, musicalImpact: 15, creativity: 10 },
} as const satisfies Record<JudgeProfile, JudgeWeights>

export const PROFILE_LABELS: Record<JudgeProfile, string> = {
  era: 'Decades',
  genre: 'Genres',
  mood: 'Vibes',
  situation: 'Situations',
  general: 'General',
}

export function judgeProfileForKind(promptKind: string): JudgeProfile {
  return promptKind === 'era' || promptKind === 'genre' || promptKind === 'mood' || promptKind === 'situation'
    ? promptKind : 'general'
}

export interface CriterionScore {
  points: number
  reason: string
}

export interface JudgmentMetadata {
  total: number
  releaseYear: number | null
  yearSource: 'provided' | 'estimate' | 'unknown'
  eligibility: 'eligible' | 'ineligible' | 'uncertain' | 'not-applicable'
  eligibilityReason: string | null
  uncertainty: string
}

export interface SongJudgment extends JudgmentMetadata {
  criteria: Record<CriterionKey, CriterionScore>
}

export interface JudgeEvidence {
  type: 'provided' | 'model-knowledge' | 'subjective'
  detail: string
}

export interface DynamicSongJudgment extends JudgmentMetadata {
  criteria: Record<DynamicCriterionKey, CriterionScore>
  evidence: JudgeEvidence[]
}

interface VerdictBase {
  song1Score: number
  song2Score: number
  winner: 'song1' | 'song2' | 'tie'
  reason: string
}

/** Saved sessions may lack a breakdown; never infer one or recalculate scores. */
export interface LegacyVerdict extends VerdictBase {
  rubricVersion?: undefined
  breakdown?: undefined
  opponentStrength?: string
}

export interface WeightedV2Verdict extends VerdictBase {
  rubricVersion: 'weighted-v2'
  opponentStrength: string
  breakdown: { song1: SongJudgment; song2: SongJudgment }
}

export interface DynamicVerdict extends VerdictBase {
  rubricVersion: 'weighted-v3'
  profile: JudgeProfile
  weights: JudgeWeights
  opponentStrength: string
  decisiveFactor: string
  song1Strength: string
  song2Strength: string
  breakdown: { song1: DynamicSongJudgment; song2: DynamicSongJudgment }
}

export type WeightedVerdict = WeightedV2Verdict | DynamicVerdict
export type AiVerdict = LegacyVerdict | WeightedVerdict

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const validScore = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max
const validTotal = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-7
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isProfile = (p: unknown): p is JudgeProfile => typeof p === 'string' && Object.prototype.hasOwnProperty.call(PROFILE_WEIGHTS, p)
const exactKeys = (obj: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(obj).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(obj, key))

function validMetadata(data: unknown): data is JudgmentMetadata {
  if (!object(data) || !validTotal(data.total) || !text(data.uncertainty)) return false
  if (data.yearSource !== 'provided' && data.yearSource !== 'estimate' && data.yearSource !== 'unknown') return false
  if (data.releaseYear !== null && (typeof data.releaseYear !== 'number' || !Number.isInteger(data.releaseYear) || data.releaseYear < 1000 || data.releaseYear > 2100)) return false
  if ((data.yearSource === 'unknown') !== (data.releaseYear === null)) return false
  if (data.eligibility !== 'eligible' && data.eligibility !== 'ineligible' && data.eligibility !== 'uncertain' && data.eligibility !== 'not-applicable') return false
  if (data.eligibility !== 'not-applicable' && !text(data.eligibilityReason)) return false
  if (data.eligibility === 'ineligible' && data.total !== 0) return false
  if (data.eligibilityReason !== null && typeof data.eligibilityReason !== 'string') return false
  return true
}

function validCriteria(data: unknown, rubric: readonly {key: string; weight: number}[], total: number, strict: boolean): boolean {
  if (!object(data) || (strict && !exactKeys(data, rubric.map(c => c.key)))) return false
  let sum = 0
  for (const { key, weight } of rubric) {
    const criterion = data[key]
    if (!object(criterion) || !validScore(criterion.points, 100) || !text(criterion.reason)) return false
    sum += criterion.points * weight
  }
  // Integer numerator, half-up rounding to one decimal (same as server).
  return Math.floor((sum + 5) / 10) / 10 === total
}

function validV2Song(data: unknown): data is SongJudgment {
  if (!object(data) || !validMetadata(data)) return false
  return validCriteria(data.criteria, RUBRIC, data.total, false)
}

function validEvidence(data: unknown): data is JudgeEvidence[] {
  return Array.isArray(data) && data.length >= 1 && data.length <= 6 && data.every(item => object(item) &&
    (item.type === 'provided' || item.type === 'model-knowledge' || item.type === 'subjective') && text(item.detail))
}

function validDynamicSong(data: unknown, weights: JudgeWeights): data is DynamicSongJudgment {
  if (!object(data) || !validMetadata(data) || !validEvidence(data.evidence)) return false
  return validCriteria(data.criteria, DYNAMIC_RUBRIC.map(c => ({ ...c, weight: weights[c.key] })), data.total, true)
}

function validWeights(data: unknown, profile: JudgeProfile): data is JudgeWeights {
  if (!object(data) || !exactKeys(data, DYNAMIC_RUBRIC.map(c => c.key))) return false
  const weights = PROFILE_WEIGHTS[profile]
  return DYNAMIC_RUBRIC.every(c => data[c.key] === weights[c.key])
}

function consistentTotalsAndWinner(verdict: Record<string, unknown>, song1: JudgmentMetadata, song2: JudgmentMetadata): boolean {
  if (song1.total !== verdict.song1Score || song2.total !== verdict.song2Score) return false
  const a = song1.eligibility !== 'ineligible'
  const b = song2.eligibility !== 'ineligible'
  const expectedWinner = !a && !b ? 'tie' : !a ? 'song2' : !b ? 'song1' :
    Math.abs(Math.round(song1.total * 10) - Math.round(song2.total * 10)) <= 20 ? 'tie' : song1.total > song2.total ? 'song1' : 'song2'
  return verdict.winner === expectedWinner
}

export function hasWeightedBreakdown(verdict: unknown): verdict is WeightedVerdict {
  if (!object(verdict) || !object(verdict.breakdown) || !text(verdict.reason) || !text(verdict.opponentStrength)) return false
  const { song1, song2 } = verdict.breakdown
  if (verdict.rubricVersion === 'weighted-v2') {
    // Never apply the new rubric to an old result.
    return validV2Song(song1) && validV2Song(song2) && consistentTotalsAndWinner(verdict, song1, song2)
  }
  if (verdict.rubricVersion !== 'weighted-v3' || !isProfile(verdict.profile) ||
    !validWeights(verdict.weights, verdict.profile) || !text(verdict.decisiveFactor) ||
    !text(verdict.song1Strength) || !text(verdict.song2Strength)) return false
  return validDynamicSong(song1, verdict.weights) && validDynamicSong(song2, verdict.weights)
    && consistentTotalsAndWinner(verdict, song1, song2)
}

export function isAiVerdict(data: unknown): data is AiVerdict {
  if (!object(data) || !validTotal(data.song1Score) || !validTotal(data.song2Score) ||
    (data.winner !== 'song1' && data.winner !== 'song2' && data.winner !== 'tie') || typeof data.reason !== 'string') return false
  // Total-only legacy responses can have a different historical decision
  // policy. Keep the issued totals and winner, never infer new weighted data.
  if (data.rubricVersion === undefined && data.breakdown === undefined) {
    return data.profile === undefined && data.weights === undefined && data.decisiveFactor === undefined &&
      data.song1Strength === undefined && data.song2Strength === undefined
  }
  return hasWeightedBreakdown(data)
}

/** Verify a validated current response used the requested category's profile. */
export function matchesJudgeProfile(verdict: AiVerdict, promptKind: string): boolean {
  return verdict.rubricVersion !== 'weighted-v3' || verdict.profile === judgeProfileForKind(promptKind)
}
