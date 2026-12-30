import test from 'node:test'
import assert from 'node:assert/strict'
import { RUBRIC, DYNAMIC_RUBRIC, PROFILE_WEIGHTS, PROFILE_LABELS, hasWeightedBreakdown, isAiVerdict, judgeProfileForKind, matchesJudgeProfile, type JudgeProfile, type DynamicSongJudgment, type DynamicVerdict, type SongJudgment } from '../src/judgeTypes'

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


const expectedProfileWeights = {
  era: [25, 40, 20, 10, 5],
  genre: [30, 35, 15, 15, 5],
  mood: [30, 15, 25, 25, 5],
  situation: [40, 15, 15, 20, 10],
  general: [30, 25, 20, 15, 10],
} as const

function dynamicSong(profile: JudgeProfile, points: number[], eligibility: DynamicSongJudgment['eligibility'] = 'not-applicable'): DynamicSongJudgment {
  const weights = PROFILE_WEIGHTS[profile]
  const raw = DYNAMIC_RUBRIC.reduce((sum, criterion, index) => sum + weights[criterion.key] * points[index], 0)
  return {
    criteria: Object.fromEntries(DYNAMIC_RUBRIC.map((criterion, index) => [criterion.key, {
      points: points[index], reason: 'Synthetic criterion, no protected content.',
    }])) as DynamicSongJudgment['criteria'],
    total: Math.floor((raw + 5) / 10) / 10,
    releaseYear: null,
    yearSource: 'unknown',
    eligibility,
    eligibilityReason: eligibility === 'not-applicable' ? null : 'Synthetic eligibility.',
    uncertainty: 'Unverified metadata and subjective judgment.',
    evidence: [
      { type: 'provided', detail: 'Synthetic title and artist.' },
      { type: 'model-knowledge', detail: 'Synthetic unverified contextual assessment.' },
      { type: 'subjective', detail: 'Synthetic estimate of musical impact.' },
    ],
  }
}

function dynamicVerdict(profile: JudgeProfile, song1 = dynamicSong(profile, [90,80,70,60,50]), song2 = dynamicSong(profile,[70,65,60,55,50]), winner: DynamicVerdict['winner'] = 'song1'): DynamicVerdict {
  return {
    rubricVersion: 'weighted-v3', profile, weights: { ...PROFILE_WEIGHTS[profile] },
    song1Score: song1.total, song2Score: song2.total, winner,
    reason: 'Synthetic relative rationale.', opponentStrength: 'Synthetic opponent strength.',
    decisiveFactor: 'Synthetic deciding factor.',
    song1Strength: 'Synthetic strength A.', song2Strength: 'Synthetic strength B.',
    breakdown: { song1, song2 },
  }
}

test('dynamic category profiles have exact deterministic weights and original v2 remains distinct', () => {
  for (const profile of Object.keys(expectedProfileWeights) as JudgeProfile[]) {
    const weights = DYNAMIC_RUBRIC.map(c => PROFILE_WEIGHTS[profile][c.key])
    assert.deepEqual(weights, [...expectedProfileWeights[profile]])
    assert.equal(weights.reduce((sum, weight) => sum + weight, 0), 100)
    assert.ok(PROFILE_LABELS[profile])
    const current = dynamicVerdict(profile)
    assert.equal(hasWeightedBreakdown(current), true)
    assert.equal(isAiVerdict(current), true)
    assert.equal(current.song1Score, Math.floor((weights.reduce((sum, weight, index) => sum + weight * [90,80,70,60,50][index], 0) + 5) / 10) / 10)
  }
  assert.equal(verdict.song1Score, 77.5)
  assert.equal(dynamicVerdict('era').song1Score, 77)
  assert.equal(isAiVerdict(verdict), true)
})

test('dynamic response must match requested profile; older persisted and rolling rollout results are accepted', () => {
  for (const profile of ['era', 'genre', 'mood', 'situation'] as const) {
    assert.equal(judgeProfileForKind(profile), profile)
    assert.equal(matchesJudgeProfile(dynamicVerdict(profile), profile), true)
    assert.equal(matchesJudgeProfile(dynamicVerdict('general'), profile), false)
  }
  assert.equal(judgeProfileForKind('unknown'), 'general')
  assert.equal(matchesJudgeProfile(dynamicVerdict('general'), 'unknown'), true)
  assert.equal(matchesJudgeProfile(dynamicVerdict('era'), 'unknown'), false)
  if (!isAiVerdict(verdict)) assert.fail('The weighted-v2 verdict should remain valid')
  assert.equal(matchesJudgeProfile(verdict, 'mood'), true)
  const legacy = { song1Score:80,song2Score:81,winner:'song2',reason:'Issued under historical scoring.' }
  if (!isAiVerdict(legacy)) assert.fail('Legacy verdict should remain valid')
  assert.equal(matchesJudgeProfile(legacy, 'era'), true)
})

test('dynamic contract rejects malformed weights, profile, criterion keys, totals and rationale fields', () => {
  const valid = dynamicVerdict('era')
  const { song1, song2 } = valid.breakdown
  for (const malformed of [
    { ...valid, profile: 'unknown' },
    { ...valid, profile: 'genre' },
    { ...valid, weights: { ...valid.weights, culturalImpact: 39, creativity: 6 } },
    { ...valid, weights: { ...valid.weights, legacy: 0 } },
    { ...valid, weights: { ...valid.weights, culturalImpact: '40' } },
    { ...valid, weights: undefined },
    { ...valid, rubricVersion: undefined, breakdown: undefined },
    { ...valid, decisiveFactor: '' },
    { ...valid, song1Strength: undefined },
    { ...valid, song2Strength: '  ' },
    { ...valid, opponentStrength: '' },
    { ...valid, song1Score: valid.song1Score + .1 },
    { ...valid, winner: 'song2' },
    { ...valid, breakdown: { song1: { ...song1, total: song1.total + .1 }, song2 } },
    { ...valid, breakdown: { song1: { ...song1, criteria: { ...song1.criteria, emotionalLyricalFit: { points:90, reason:'Legacy criterion' } } }, song2 } },
    { ...valid, breakdown: { song1: { ...song1, criteria: { ...song1.criteria, musicalImpact: undefined } }, song2 } },
    { ...valid, breakdown: { song1: { ...song1, criteria: { ...song1.criteria, crowdResonance: { points: 70.5, reason:'Noninteger' } } }, song2 } },
    { ...valid, breakdown: { song1: { ...song1, releaseYear:2000, yearSource:'unknown' }, song2 } },
    { ...valid, breakdown: { song1: { ...song1, uncertainty:'' }, song2 } },
  ]) assert.equal(isAiVerdict(malformed), false, JSON.stringify(malformed))
})

test('dynamic evidence uses only the supported provenance types and requires details', () => {
  const valid = dynamicVerdict('mood')
  const { song1, song2 } = valid.breakdown
  assert.equal(isAiVerdict(valid), true)
  for (const evidence of [
    undefined, null, {}, [], Array.from({length:7},()=>({type:'provided',detail:'Too many items'})), [{ type:'verified',detail:'Unsupported claim' }],
    [{ type:'provided',detail:'' }], [{ type:'model-knowledge' }], [{ detail:'Missing type' }],
  ]) assert.equal(isAiVerdict({ ...valid, breakdown: { song1:{ ...song1,evidence },song2 } }), false)
})

test('dynamic verdict enforces eligibility before score and 2-point tie rule', () => {
  const a = dynamicSong('genre',[81,81,81,81,81])
  const b = dynamicSong('genre',[79,79,79,79,79])
  assert.equal(isAiVerdict(dynamicVerdict('genre',a,b,'tie')), true)
  assert.equal(isAiVerdict(dynamicVerdict('genre',a,b,'song1')), false)
  const invalid = dynamicSong('genre',[0,0,0,0,0],'ineligible')
  const eligible = dynamicSong('genre',[0,0,0,0,0],'eligible')
  assert.equal(isAiVerdict(dynamicVerdict('genre',invalid,eligible,'song2')), true)
  assert.equal(isAiVerdict(dynamicVerdict('genre',invalid,eligible,'tie')), false)
  assert.equal(isAiVerdict(dynamicVerdict('genre',invalid,invalid,'tie')), true)
  const bad = { ...a, eligibility:'ineligible',eligibilityReason:'Synthetic disqualifier.' }
  assert.equal(isAiVerdict({ ...dynamicVerdict('genre',a,b),breakdown:{song1:bad,song2:b} }), false)
})
