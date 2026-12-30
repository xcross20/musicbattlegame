import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const fixture = '/tests/fixtures/preview.html'
type MockControls = {
  state: (next: number) => void
  seek: (position: number) => void
  fail: () => void
  position: () => number
}
type MockWindow = Window & { __mockPreview?: MockControls }

async function setup(page: Page, options: { duration?: number; delayedDuration?: boolean; ignoreStart?: boolean } = {}) {
  const duration = options.duration ?? 220
  const delayedDuration = options.delayedDuration ?? false
  const ignoreStart = options.ignoreStart ?? false
  // Fail closed if a regression attempts to fetch external media or metadata.
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:4173\/|localhost:4173\/)/, route => route.abort())
  await page.clock.install()
  await page.addInitScript(({ duration, delayedDuration, ignoreStart }) => {
    class MockPlayer {
      private mode = -1
      private base = 0
      private started = performance.now()
      private destroyed = false
      private endTimer?: ReturnType<typeof setTimeout>
      private events: Record<string, (event?: any) => void>
      constructor(_node: HTMLElement, options: any) {
        this.events = options.events
        this.base = ignoreStart ? 0 : options.playerVars.start || 0
        ;(window as MockWindow).__mockPreview = {
          state: next => this.change(next),
          seek: position => this.seekTo(position),
          fail: () => this.events.onError?.({ data: 100 }),
          position: () => this.getCurrentTime(),
        }
        setTimeout(() => {
          if (!this.destroyed) {
            this.events.onReady?.()
            this.events.onAutoplayBlocked?.()
          }
        }, 0)
      }
      getCurrentTime() { return Math.min(duration, this.base + (this.mode === 1 ? (performance.now() - this.started) / 1000 : 0)) }
      getPlaybackRate() { return 1 }
      getDuration() { return delayedDuration && this.mode === -1 ? 0 : duration }
      getPlayerState() { return this.mode }
      seekTo(position: number) {
        this.base = ignoreStart ? 0 : position
        this.started = performance.now()
        this.scheduleEnd()
      }
      private scheduleEnd() {
        clearTimeout(this.endTimer)
        if (this.mode === 1 && !this.destroyed) {
          this.endTimer = setTimeout(() => this.change(0), (duration - this.getCurrentTime()) * 1000)
        }
      }
      private change(next: number) {
        this.base = this.getCurrentTime()
        this.started = performance.now()
        this.mode = next
        if (!this.destroyed) this.events.onStateChange?.({ data: next })
        this.scheduleEnd()
      }
      playVideo() { this.change(1) }
      pauseVideo() { this.change(2) }
      destroy() { this.destroyed = true; clearTimeout(this.endTimer) }
    }
    ;(window as any).YT = { Player: MockPlayer }
  }, { duration, delayedDuration, ignoreStart })
  await page.goto(fixture)
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
}
async function remaining(page: Page) {
  return Number(await page.getByTestId('remaining').textContent())
}
async function mode(page: Page, state: number) {
  await page.evaluate(next => (window as MockWindow).__mockPreview!.state(next), state)
}
async function play(page: Page) {
  await page.getByRole('button', { name: 'Play / resume' }).click()
  await expect(page.getByRole('status')).toContainText('Now playing')
}

test('counts playing time only, ignores seeks and completes exactly once', async ({ page }) => {
  await setup(page)
  await page.clock.runFor(4000)
  expect(await remaining(page)).toBe(30)
  await play(page)
  await page.clock.runFor(10000)
  const afterPlaying = await remaining(page)
  expect(afterPlaying).toBeGreaterThan(19.5)
  expect(afterPlaying).toBeLessThan(21)

  await mode(page, 2)
  await expect(page.getByRole('status')).toContainText('Paused')
  const paused = await remaining(page)
  await page.clock.runFor(5000)
  expect(await remaining(page)).toBe(paused)

  await mode(page, 3)
  await expect(page.getByRole('status')).toContainText('Buffering')
  await page.clock.runFor(5000)
  expect(await remaining(page)).toBe(paused)

  await play(page)
  await page.clock.runFor(400)
  const beforeSeek = await remaining(page)
  await page.evaluate(() => (window as MockWindow).__mockPreview!.seek(140))
  await page.clock.runFor(400)
  expect(beforeSeek - await remaining(page)).toBeLessThan(1)
  await expect(page.getByTestId('done')).toHaveText('0')

  await page.clock.runFor(22000)
  await expect(page.getByTestId('remaining')).toHaveText('0.000')
  await expect(page.getByTestId('done')).toHaveText('1')
  await page.clock.runFor(5000)
  await expect(page.getByTestId('done')).toHaveText('1')
})

test('reload and retry restore verified time and media position', async ({ page }) => {
  await setup(page)
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(90)
  await play(page)
  await page.clock.runFor(8000)
  await mode(page, 2)
  await expect(page.getByRole('status')).toContainText('Paused')
  const checkpoint = await remaining(page)
  const position = Number(await page.getByTestId('position').textContent())
  expect(checkpoint).toBeLessThan(23)
  expect(position).toBeGreaterThan(97)
  expect(position).toBeLessThan(99)

  await page.reload()
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect(await remaining(page)).toBeCloseTo(checkpoint, 1)
  const resumedPosition = await page.evaluate(() => (window as MockWindow).__mockPreview!.position())
  expect(resumedPosition).toBeCloseTo(position, 2)

  await play(page)
  await page.clock.runFor(3000)
  await page.evaluate(() => (window as MockWindow).__mockPreview!.fail())
  await expect(page.getByRole('status')).toContainText('unavailable')
  const afterError = await remaining(page)
  await page.clock.runFor(4000)
  expect(await remaining(page)).toBe(afterError)
  await page.getByRole('button', { name: 'Retry preview' }).click()
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect(await remaining(page)).toBe(afterError)
  await expect(page.getByTestId('done')).toHaveText('0')
})

test('early end is explicit fallback, never false 30-second completion', async ({ page }) => {
  await setup(page)
  await play(page)
  await page.clock.runFor(2000)
  await mode(page, 0)
  await expect(page.getByRole('status')).toContainText('ended before')
  await expect(page.getByTestId('done')).toHaveText('0')
  const beforeReplay = await remaining(page)
  await page.getByRole('button', { name: 'Replay from start' }).click()
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect(await remaining(page)).toBe(beforeReplay)
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(0)
  await page.evaluate(() => (window as MockWindow).__mockPreview!.fail())
  await page.getByRole('button', { name: 'Continue without full preview' }).click()
  await expect(page.getByTestId('skipped')).toHaveText('1')
  await expect(page.getByTestId('done')).toHaveText('0')
})

test('fresh preview starts at 1:30 and completes only after 30 verified seconds', async ({ page }) => {
  await setup(page)
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(90)
  await expect(page.getByTestId('remaining')).toHaveText('30.000')
  await play(page)
  await page.clock.runFor(29000)
  await expect(page.getByTestId('done')).toHaveText('0')
  expect(await remaining(page)).toBeGreaterThan(.5)
  await page.clock.runFor(2000)
  await expect(page.getByTestId('remaining')).toHaveText('0.000')
  await expect(page.getByTestId('done')).toHaveText('1')
  const position = Number(await page.getByTestId('position').textContent())
  expect(position).toBeGreaterThanOrEqual(120)
  expect(position).toBeLessThan(121.5)
})

test('short video automatically starts earlier and preserves the adjusted checkpoint on reload', async ({ page }) => {
  await setup(page, { duration: 73 })
  await expect(page.getByTestId('remaining')).toHaveText('30.000')
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(43)
  await expect(page.getByTestId('position')).toHaveText('43.000')
  await page.reload()
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(43)
  await play(page)
  await page.clock.runFor(29000)
  await expect(page.getByTestId('done')).toHaveText('0')
  await page.clock.runFor(2000)
  await expect(page.getByTestId('done')).toHaveText('1')
})

test('duration known only on play adjusts the offset before awarding listening credit', async ({ page }) => {
  await setup(page, { duration: 105, delayedDuration: true })
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(90)
  await page.getByRole('button', { name: 'Play / resume' }).click()
  await page.clock.runFor(1000)
  const position = Number(await page.getByTestId('position').textContent())
  expect(position).toBeGreaterThanOrEqual(75)
  expect(position).toBeLessThan(77)
  expect(await remaining(page)).toBeGreaterThan(28.5)
  await expect(page.getByTestId('done')).toHaveText('0')
  await page.clock.runFor(30000)
  await expect(page.getByTestId('done')).toHaveText('1')
})

test('video shorter than 30 seconds starts at zero without false completion', async ({ page }) => {
  await setup(page, { duration: 12 })
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(0)
  await expect(page.getByTestId('position')).toHaveText('0.000')
  await page.reload()
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBe(0)
  await play(page)
  await page.clock.runFor(13000)
  await expect(page.getByRole('status')).toContainText('ended before')
  await expect(page.getByTestId('done')).toHaveText('0')
  expect(await remaining(page)).toBeGreaterThanOrEqual(18)
  expect(await remaining(page)).toBeLessThan(19)
  await page.getByRole('button', { name: 'Continue without full preview' }).click()
  await expect(page.getByTestId('skipped')).toHaveText('1')
})

test('player ignoring start offset cannot earn listening time at 0:00', async ({ page }) => {
  await setup(page, { ignoreStart: true })
  await page.getByRole('button', { name: 'Play / resume' }).click()
  await expect(page.getByRole('status')).toContainText('Waiting for the requested preview start position')
  await page.clock.runFor(5000)
  expect(await page.evaluate(() => (window as MockWindow).__mockPreview!.position())).toBeLessThan(10)
  await expect(page.getByTestId('remaining')).toHaveText('30.000')
  await expect(page.getByTestId('done')).toHaveText('0')
  await page.clock.runFor(15000)
  await expect(page.getByRole('status')).toContainText('stalled')
})
