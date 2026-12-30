import test from 'node:test'
import assert from 'node:assert/strict'
import { creditPlaybackSeconds, previewStartForDuration } from '../src/lib/playback.ts'

test('does not credit loading, pause/buffer boundaries or stalled media', () => {
  const start = { position: 4, wallTime: 1000 }
  assert.equal(creditPlaybackSeconds(null, start), 0)
  assert.equal(creditPlaybackSeconds(start, { position: 4, wallTime: 1200 }), 0)
  assert.equal(creditPlaybackSeconds(null, { position: 4.2, wallTime: 1800 }), 0)
})

test('credits only observed playback, never more than elapsed wall time', () => {
  const start = { position: 10, wallTime: 1000 }
  assert.ok(Math.abs(creditPlaybackSeconds(start, { position: 10.17, wallTime: 1200 }) - .17) < 1e-9)
  assert.equal(creditPlaybackSeconds(start, { position: 10.3, wallTime: 1200 }), .2)
  assert.equal(creditPlaybackSeconds(start, { position: 10.4, wallTime: 1200 }, 2), .2)
})

test('forward/backward seeks and suspended tab gaps do not earn playback time', () => {
  const start = { position: 10, wallTime: 1000 }
  for (const sample of [
    { position: 100, wallTime: 1200 },
    { position: 2, wallTime: 1200 },
    { position: 20, wallTime: 11000 },
    { position: 10.2, wallTime: 1000 },
  ]) assert.equal(creditPlaybackSeconds(start, sample), 0)
})

test('at least 30 seconds of elapsed observed playback are required', () => {
  let previous = { position: 0, wallTime: 0 }
  let total = 0
  for (let i = 1; i <= 150; i++) {
    const current = { position: i / 5, wallTime: i * 200 }
    total += creditPlaybackSeconds(previous, current)
    previous = current
  }
  assert.ok(total <= 30 + 1e-10)
  assert.ok(total > 29.999)
})

test('fresh preview starts at 1:30 or the final 30 seconds for a shorter track', () => {
  assert.equal(previewStartForDuration(), 90)
  assert.equal(previewStartForDuration(0), 90)
  assert.equal(previewStartForDuration(180), 90)
  assert.equal(previewStartForDuration(120), 90)
  assert.equal(previewStartForDuration(105), 75)
  assert.equal(previewStartForDuration(73), 43)
  assert.equal(previewStartForDuration(22), 0)
})
