import { expect, test, type Page } from '@playwright/test'
const session = async (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('song-battle-v2')!))
async function setup(page: Page, mode: 'AI Judge' | 'Human Judge' | 'Crowd Vote', defense = false) {
  // Test only synthetic metadata and manual picks; do not load external music.
  await page.route('**/*', route => {
    const url = route.request().url()
    if (!url.startsWith('http://127.0.0.1:4173')) return route.abort()
    if (url.includes('/api/search')) return route.fulfill({ json: [] })
    if (url.includes('/api/ai-judge')) return route.fulfill({ json: {
      song1Score: 92, song2Score: 71, winner: 'song1', reason: 'Synthetic test verdict'
    } })
    return route.continue()
  })
  await page.goto('/')
  await page.getByRole('button', {name:'Start a battle', exact:true}).click()
  await page.getByRole('textbox', { name: 'Player 1 name' }).fill('Immanuel')
  await page.getByRole('textbox', { name: 'Player 2 name' }).fill('Tiffy')
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Immanuel')
  await expect(page.getByRole('textbox', { name: 'Player 2 name' })).toHaveValue('Tiffy')
  await page.getByRole('button', { name: new RegExp(mode) }).click()
  if (!defense) {
    await page.getByRole('button', {name:/Advanced game settings/}).click()
    await page.getByRole('button', { name: /30-second defenses/ }).click()
  }
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await expect(page).toHaveURL(/#\/prompt/)
  await page.reload()
  await page.getByRole('button', { name: /Random draw/i }).click()
  await expect.poll(async () => (await session(page)).promptSelected).toBe(true)
  const selected = (await session(page)).prompt.id
  await page.getByRole('button', { name: /Lock in/i }).click()
  await expect(page).toHaveURL(/#\/pick/)
  await expect.poll(async () => (await session(page)).usedPromptIds).toContain(selected)
  return selected
}
async function choose(page: Page, title: string) {
  await page.getByRole('button', { name: /start my 30s/i }).click()
  await page.getByRole('textbox', { name: 'Search a song' }).fill(title)
  await page.getByRole('button', { name: /Lock In/ }).click()
}
async function revealSongs(page: Page) {
  await page.getByRole('button',{name:/Reveal songs/}).click()
}
async function soloFallback(page: Page) {
  await page.getByRole('button', { name: /Continue without preview/ }).click()
}
test('human match preserves drafts, deadlines, lifelines, locks and idempotent awards', async ({ page }) => {
  const selected = await setup(page,'Human Judge',true)
  await page.getByRole('button', { name: /start my 30s/i }).click()
  await page.getByRole('textbox', { name: 'Search a song' }).fill('Original test selection A')
  await page.getByRole('button', { name: /Time Out/ }).click()
  await page.getByRole('button', { name: /Double/ }).click()
  const first = await session(page)
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Search a song' })).toHaveValue('Original test selection A')
  expect((await session(page)).pickDeadline).toBe(first.pickDeadline)
  expect((await session(page)).lifelines.timeOut.p1).toBe(false)
  expect((await session(page)).doubled.p1).toBe(true)
  await page.goBack()
  await expect(page).toHaveURL(/#\/prompt/)
  expect((await session(page)).prompt.id).toBe(selected)
  await page.goForward()
  await expect(page).toHaveURL(/#\/pick/)
  await expect(page.getByRole('textbox', { name: 'Search a song' })).toHaveValue('Original test selection A')
  await page.getByRole('button', { name: /Lock In/ }).click()
  await page.reload()
  expect((await session(page)).locked.p1).toBe(true)
  await choose(page,'Original test selection B')
  await revealSongs(page)
  await expect(page).toHaveURL(/#\/reveal/)
  await soloFallback(page)
  await page.reload()
  expect((await session(page)).reveal.solo).toBe('p2')
  await page.goBack()
  await expect(page.getByText('Both picks are locked')).toBeVisible()
  await page.goForward()
  await soloFallback(page)
  await page.getByRole('button',{name:/Start defenses/}).click()
  await expect(page.getByRole('region',{name:'Immanuel defense'})).toBeVisible()
  const deadline = (await session(page)).reveal.defendDeadline
  await page.reload()
  expect((await session(page)).reveal.defendDeadline).toBe(deadline)
  await page.getByRole('button', { name: /Finish early/ }).click()
  await expect(page.getByRole('region',{name:'Tiffy defense'})).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region',{name:'Tiffy defense'})).toBeVisible()
  await page.getByRole('button', { name: /Finish early/ }).click()
  await page.getByRole('button', { name: 'Immanuel', exact: true }).click()
  await expect(page).toHaveURL(/#\/winner/)
  expect((await session(page)).player1.points).toBe(2)
  await page.reload()
  await page.goBack()
  await expect(page.getByText('Round result final')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Immanuel', exact: true })).toHaveCount(0)
  await page.goForward()
  expect((await session(page)).player1.points).toBe(2)
  await page.screenshot({ path: 'test-results/human-winner.png', fullPage: true })
})
test('crowd votes persist across reload and subsequent round cannot reuse category', async ({ page }) => {
  const selected = await setup(page,'Crowd Vote')
  await choose(page,'Synthetic song A')
  await choose(page,'Synthetic song B')
  await revealSongs(page)
  await soloFallback(page); await soloFallback(page)
  await page.getByRole('button', { name: /Song A Immanuel/ }).click()
  await page.getByRole('button', { name: /Song A Immanuel/ }).click()
  await page.getByRole('button', { name: /Song B Tiffy/ }).click()
  await page.reload()
  expect((await session(page)).reveal.crowdVotes).toEqual({p1:2,p2:1})
  await page.getByRole('button', { name: /Award the crowd/ }).click()
  expect((await session(page)).player1.points).toBe(1)
  await page.getByRole('button', { name: /Next Round/ }).click()
  const next = await session(page)
  expect(next.round).toBe(2)
  expect(next.player1.points).toBe(1)
  expect(next.usedPromptIds).toContain(selected)
  expect(next.reveal.solo).toBe('p2')
  await page.goBack()
  expect((await session(page)).round).toBe(2)
  expect((await session(page)).player1.points).toBe(1)
})
test('AI verdict persists and score is awarded once', async ({ page }) => {
  await setup(page,'AI Judge')
  await choose(page,'Synthetic pick A'); await choose(page,'Synthetic pick B')
  await revealSongs(page)
  await soloFallback(page); await soloFallback(page)
  await expect(page.getByText('Synthetic test verdict')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Synthetic test verdict')).toBeVisible()
  await page.getByRole('button', { name: /Song A AI PICK/ }).click()
  expect((await session(page)).player1.points).toBe(1)
  await page.goBack()
  await expect(page.getByText('Round result final')).toBeVisible()
  await page.getByRole('button', { name: /View result/ }).click()
  expect((await session(page)).player1.points).toBe(1)
})
test('two synthetic 30-second reveals resume actual listening and compare only after both finish', async ({ page }) => {
  await page.addInitScript(() => {
    class SyntheticPlayer {
      private mode = 2
      private offset = 0
      private start = performance.now()
      private disposed = false
      private events: any
      constructor(_node: HTMLElement, opts: any) {
        this.offset = opts.playerVars.start || 0
        this.events = opts.events
        ;(window as any).__syntheticPause = () => this.pauseVideo()
        setTimeout(() => { if (!this.disposed) { this.events.onReady?.(); this.events.onAutoplayBlocked?.() } }, 0)
      }
      getDuration() { return 200 }
      getPlayerState() { return this.mode }
      getPlaybackRate() { return 1 }
      getCurrentTime() { return this.offset + (this.mode === 1 ? (performance.now()-this.start)/1000 : 0) }
      seekTo(t: number) { this.offset = t; this.start = performance.now() }
      playVideo() { this.offset = this.getCurrentTime(); this.start = performance.now(); this.mode=1; this.events.onStateChange?.({data:1}) }
      pauseVideo() { this.offset = this.getCurrentTime(); this.mode=2; this.events.onStateChange?.({data:2}) }
      destroy() { this.disposed=true }
    }
    ;(window as any).YT = {Player:SyntheticPlayer}
  })
  await setup(page,'Human Judge')
  await page.clock.install()
  await page.route('**/api/search?*', route => {
    const q = new URL(route.request().url()).searchParams.get('q')!
    return route.fulfill({json:[{title:q,artist:'Synthetic artist',videoId:q.endsWith('A')?'testVideo01':'testVideo02',thumbnail:''}]})
  })
  for (const title of ['Synthetic A','Synthetic B']) {
    await page.getByRole('button', {name:/start my 30s/i}).click()
    await page.getByRole('textbox',{name:'Search a song'}).fill(title)
    await page.clock.runFor(500)
    await page.getByRole('button',{name:new RegExp(title+' Synthetic artist')}).click()
    await page.getByRole('button',{name:/Lock In/}).click()
  }
  await revealSongs(page)
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect((await session(page)).reveal.playback.p1.position).toBe(90)
  await page.getByRole('button',{name:'Play / resume'}).click()
  await page.clock.runFor(11000)
  await page.evaluate(() => (window as any).__syntheticPause())
  await expect(page.getByRole('status')).toContainText('Paused')
  const before = (await session(page)).reveal.playback.p1.remaining
  expect(before).toBeLessThan(20)
  expect(before).toBeGreaterThan(18)
  await page.reload()
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect((await session(page)).reveal.playback.p1.remaining).toBeCloseTo(before,1)
  await page.getByRole('button',{name:'Play / resume'}).click()
  await page.clock.runFor(21000)
  await expect.poll(async()=>(await session(page)).reveal.solo).toBe('p2')
  expect((await session(page)).reveal.playback.p1.remaining).toBe(0)
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  await page.getByRole('button',{name:'Play / resume'}).click()
  await page.clock.runFor(31000)
  await expect(page.getByText("Judge's Decision")).toBeVisible()
  const finished = (await session(page)).reveal
  expect(finished.playback.p2.remaining).toBe(0)
  expect(finished.playback.p1.skipped).toBe(false)
  expect(finished.playback.p2.skipped).toBe(false)
  await page.screenshot({path:'test-results/comparison.png',fullPage:true})
})
test('expired pick deadline locks draft instead of resetting on navigation', async ({ page }) => {
  await setup(page,'Human Judge')
  await page.clock.install()
  await page.getByRole('button',{name:/start my 30s/i}).click()
  await page.getByRole('textbox',{name:'Search a song'}).fill('Time-bound draft')
  await page.goBack()
  await page.clock.runFor(31000)
  expect((await session(page)).locked.p1).toBe(true)
  expect((await session(page)).picks.p1.title).toBe('Time-bound draft')
  await page.goForward()
  await expect(page.getByRole('button',{name:/start my 30s/i})).toBeVisible()
  expect((await session(page)).locked.p1).toBe(true)
})
test('individual defense clocks auto-advance and stay independent during refresh', async ({ page }) => {
  await setup(page,'Human Judge',true)
  await choose(page,'Synthetic A'); await choose(page,'Synthetic B')
  await revealSongs(page); await soloFallback(page); await soloFallback(page)
  await page.clock.install()
  await page.getByRole('button',{name:/Start defenses/}).click()
  await expect(page.getByRole('region',{name:'Immanuel defense'})).toBeVisible()
  const first = (await session(page)).reveal.defendDeadline
  expect(first - await page.evaluate(()=>Date.now())).toBeGreaterThan(29000)
  await page.clock.runFor(12000)
  await page.reload()
  await expect(page.getByRole('region',{name:'Immanuel defense'})).toBeVisible()
  expect((await session(page)).reveal.defendDeadline).toBe(first)
  await page.clock.runFor(18050)
  await expect(page.getByRole('region',{name:'Tiffy defense'})).toBeVisible()
  const second = (await session(page)).reveal.defendDeadline
  // The transition grants a full independent 30s; time spent awaiting
  // the rendered region is not part of that assertion (CI can be slower).
  expect(second - first).toBeGreaterThanOrEqual(30000)
  expect(second - first).toBeLessThan(32000)
  expect(second - await page.evaluate(()=>Date.now())).toBeGreaterThan(25000)
  await page.clock.runFor(30050)
  await expect(page.getByText("Judge's Decision")).toBeVisible()
  expect((await session(page)).reveal.defended).toEqual({p1:true,p2:true})
})
test('weighted judge scorecard shows exact rubric and preserves rationale after final award', async ({ page }) => {
  await setup(page,'AI Judge')
  const judge = (score:number) => ({
    criteria:Object.fromEntries(['categoryRelevance','emotionalLyricalFit','musicalEnergyAtmosphere','culturalImpact','creativity'].map(key=>[key,{points:score,reason:'Synthetic criterion evidence'}])),
    total:score, releaseYear:null, yearSource:'unknown', eligibility:'uncertain',
    eligibilityReason:'Synthetic metadata; verify before awarding', uncertainty:'No independently verified audio or metadata'
  })
  await page.route('**/api/ai-judge', route=>route.fulfill({json:{
    song1Score:92,song2Score:71,winner:'song1',reason:'Synthetic detailed winner rationale',
    opponentStrength:'Synthetic opponent strength',rubricVersion:'weighted-v2',
    breakdown:{song1:judge(92),song2:judge(71)}
  }}))
  await choose(page,'Synthetic pick A'); await choose(page,'Synthetic pick B')
  await revealSongs(page); await soloFallback(page); await soloFallback(page)
  await expect(page.getByText('Weighted scorecard')).toBeVisible()
  await expect(page.getByRole('heading',{name:'Category relevance',exact:true})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Emotional and lyrical fit',exact:true})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Musical energy and atmosphere',exact:true})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Cultural impact',exact:true})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Creativity of selection',exact:true})).toBeVisible()
  await expect(page.getByText('Synthetic detailed winner rationale')).toBeVisible()
  await expect(page.getByText('Synthetic opponent strength')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Synthetic detailed winner rationale')).toBeVisible()
  await page.getByRole('button',{name:/Song A AI PICK/}).click()
  await page.goBack()
  await expect(page.getByText('Round result final')).toBeVisible()
  await expect(page.getByText('Weighted scorecard')).toBeVisible()
  await expect(page.getByRole('button',{name:/Song A AI PICK/})).toHaveCount(0)
  await page.screenshot({path:'test-results/weighted-verdict.png',fullPage:true})
})
