import test from 'node:test'
import assert from 'node:assert/strict'
import { RUBRIC, hasWeightedBreakdown, isAiVerdict, type SongJudgment } from '../src/judgeTypes'

function song(points: number[], eligibility: SongJudgment['eligibility'] = 'not-applicable'): SongJudgment {
  const raw = RUBRIC.reduce((sum, criterion, index) => sum + criterion.weight * points[index], 0)
  return {
    criteria: Object.fromEntries(RUBRIC.map((criterion, index) => [criterion.key, {
      points: points[index], reason: 'Synthetic reason, no protected content.',
    }])) as SongJudgment['criteria'],
    total: Math.floor((raw + 5) / 10) / 10,
    releaseYear: null,
    yearSource: 'unknown',
    eligibility,
    eligibilityReason: eligibility === 'not-applicable' ? null : 'Synthetic eligibility.',
    uncertainty: 'Unverified metadata.',
  }
}

const a = song([90, 80, 70, 60, 50])
const b = song([70, 65, 60, 55, 50])
const verdict = {
  song1Score: a.total, song2Score: b.total, winner: 'song1', reason: 'Synthetic winner rationale.',
  opponentStrength: 'Synthetic opponent strength.', rubricVersion: 'weighted-v2',
  breakdown: { song1: a, song2: b },
}

test('weighted verdict validates exact normalized and calculated total shape', () => {
  assert.equal(a.total, 77.5)
  assert.equal(b.total, 63.8)
  assert.equal(isAiVerdict(verdict), true)
  assert.equal(hasWeightedBreakdown(verdict), true)
})

test('legacy scores survive but no fabricated weighted details', () => {
  const legacy = { song1Score: 80, song2Score: 80, winner: 'tie', reason: 'Legacy verdict' }
  assert.equal(isAiVerdict(legacy), true)
  assert.equal(hasWeightedBreakdown(legacy), false)
})

test('malformed detailed responses, inconsistent totals/winner and missing opponent strength fail', () => {
  for (const malformed of [
    { ...verdict, opponentStrength: undefined },
    { ...verdict, song1Score: 77.6 },
    { ...verdict, winner: 'song2' },
    { ...verdict, breakdown: { song1: { ...a, total: 99 }, song2: b } },
    { ...verdict, breakdown: { song1: { ...a, eligibility: 'ineligible', eligibilityReason: 'Wrong era.' }, song2: b } },
    { ...verdict, breakdown: { song1: { ...a, criteria: { ...a.criteria, categoryRelevance: { points: 101, reason: 'Invalid' } } }, song2: b } },
  ]) assert.equal(isAiVerdict(malformed), false)
})

test('2-point tie rule and eligibility gates are checked client-side', () => {
  const nearA = song([81, 81, 81, 81, 81])
  const nearB = song([79, 79, 79, 79, 79])
  assert.equal(isAiVerdict({ ...verdict, song1Score: nearA.total, song2Score: nearB.total,
    winner: 'tie', breakdown: { song1: nearA, song2: nearB } }), true)
  const invalid = song([0, 0, 0, 0, 0], 'ineligible')
  assert.equal(isAiVerdict({ ...verdict, song1Score: 0, song2Score: nearB.total,
    winner: 'song2', breakdown: { song1: invalid, song2: nearB } }), true)
})
