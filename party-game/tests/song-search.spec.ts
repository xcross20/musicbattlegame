import { expect, test, type Page } from '@playwright/test'

const base = 'http://127.0.0.1:4173'
const session = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('song-battle-v2')!))
const fixture = (videoId: string, title: string, embeddability?: 'eligible' | 'unknown') => ({
  videoId, title, artist: 'Synthetic artist', thumbnail: '', embeddability, durationSeconds: 213,
})
async function setup(page: Page) {
  await page.goto('/')
  await page.getByRole('button', {name:'Start a battle', exact:true}).click()
  await page.getByRole('textbox', { name: 'Player 1 name' }).fill('A')
  await page.getByRole('textbox', { name: 'Player 2 name' }).fill('B')
  await page.getByRole('button', { name: /Human Judge/ }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await page.locator('.board-tile').first().click()
  await page.getByRole('button', { name: /Lock In/i }).click()
  await page.getByRole('button', { name: /start my 30s/i }).click()
}
test('search debounces, caches repeated queries, ranks metadata eligibility and keeps picks private', async ({ page }, testInfo) => {
  const calls: string[] = []
  await page.route('**/*', route => {
    const url = route.request().url()
    if (!url.startsWith(base)) return route.abort()
    if (!url.includes('/api/search?')) return route.continue()
    calls.push(new URL(url).searchParams.get('q')!)
    return route.fulfill({ json: [
      fixture('testVideo01','Unknown one'),
      fixture('testVideo02','Eligible first','eligible'),
      fixture('testVideo03','Unknown two','unknown'),
      fixture('testVideo04','Eligible second','eligible'),
      fixture('testVideo02','Duplicate result','eligible'),
    ] })
  })
  await setup(page)
  const input = page.getByRole('textbox', { name: 'Search a song' })
  await input.fill('S')
  await expect(page.getByRole('button', { name: 'Find videos' })).toBeDisabled()
  await page.waitForTimeout(500)
  expect(calls).toEqual([])
  await input.fill('Synthetic')
  await input.fill('Synthetic track')
  // Explicit submit flushes debounce but should not additionally schedule a later request.
  await page.getByRole('button', { name: 'Find videos' }).click()
  const results = page.locator('.pick-search-result')
  await expect(results).toHaveCount(4)
  expect(calls).toEqual(['Synthetic track'])
  await expect(results.locator('.pick-result-title')).toHaveText(['Eligible first', 'Eligible second', 'Unknown one', 'Unknown two'])
  await expect(results.nth(0)).toContainText('Metadata eligible · playback unverified')
  await expect(results.nth(2)).toContainText('Playback not checked')
  await expect(results.nth(0)).toContainText('3:33')
  await expect(page.getByText(/metadata is not a guarantee/)).toBeVisible()
  await page.waitForTimeout(500)
  expect(calls).toHaveLength(1)
  await input.fill('  SYNTHETIC    TRACK ')
  await expect(results).toHaveCount(4)
  await page.getByRole('button', { name: 'Find videos' }).click()
  expect(calls).toHaveLength(1)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.locator('.pick-search-panel').screenshot({ path: testInfo.outputPath('search-metadata-mobile.png') })
  await results.nth(0).click()
  await expect(page.getByText('Metadata eligible · playback unverified')).toBeVisible()
  await expect(input).toHaveValue('Eligible first')
  await page.reload()
  await expect(input).toHaveValue('Eligible first')
  expect((await session(page)).drafts.p1.selected.embeddability).toBe('eligible')
  expect((await session(page)).drafts.p1.selected.durationSeconds).toBe(213)
  await page.getByRole('button', { name: /Lock In/ }).click()
  await expect(page.getByText('Eligible first')).toHaveCount(0)
  expect((await session(page)).picks.p1.videoId).toBe('testVideo02')
})

test('stale search responses are ignored and no match / service errors allow manual lock', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/*', async route => {
    const url = route.request().url()
    if (!url.startsWith(base)) return route.abort()
    if (!url.includes('/api/search?')) return route.continue()
    const query = new URL(url).searchParams.get('q')!
    calls.push(query)
    if (query === 'Slow response') {
      await new Promise(resolve => setTimeout(resolve, 900))
      return route.fulfill({ json: [fixture('testVideo01','Stale result','eligible')] }).catch(() => {})
    }
    if (query === 'Service issue') return route.fulfill({ status: 429, json: [] })
    if (query === 'New response') return route.fulfill({ json: [fixture('testVideo02','Current result','unknown')] })
    return route.fulfill({ json: [] })
  })
  await setup(page)
  const input = page.getByRole('textbox', { name: 'Search a song' })
  await input.fill('Slow response')
  await expect.poll(() => calls).toContain('Slow response')
  await input.fill('New response')
  await expect(page.getByRole('button', { name: /Current result/ })).toBeVisible()
  await page.waitForTimeout(1000)
  await expect(page.getByText('Stale result')).toHaveCount(0)
  await input.fill('No matches')
  await expect(page.getByText(/No matching videos found/)).toBeVisible()
  await expect(page.locator('.pick-search-result')).toHaveCount(0)
  await input.fill('Service issue')
  await expect(page.getByText(/Video search is temporarily unavailable/)).toBeVisible()
  await expect(page.getByText('Manual pick · no video selected')).toBeVisible()
  await input.clear()
  await expect(page.getByText(/Type at least 2 characters/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Lock In/ })).toBeDisabled()
  await input.fill('X')
  await page.getByRole('button', { name: /Lock In/ }).click()
  expect((await session(page)).picks.p1).toMatchObject({title:'X',videoId:''})
  expect(calls).not.toContain('X')
})

test('strong recording match beats metadata-eligible instrumental; failed IDs are filtered even if server sends them',async({page})=>{
  const calls:string[]=[]
  await page.addInitScript(()=>{
    sessionStorage.setItem('song-battle-rejected-uploads',JSON.stringify([
      {id:'blocked0001',expires:Date.now()+60_000},
      {id:'expired0001',expires:Date.now()-1},
    ]))
  })
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin!==base)return route.abort()
    if(u.pathname!=='/api/search')return route.continue()
    calls.push(u.searchParams.get('exclude')||'')
    return route.fulfill({json:[
      {...fixture('testVideo01','Synthetic track (instrumental)','eligible'),matchQuality:'variant'},
      {...fixture('blocked0001','Rejected upload','eligible'),matchQuality:'close'},
      {...fixture('testVideo02','Synthetic track','unknown'),matchQuality:'close'},
      {...fixture('testVideo03','Other artist','eligible'),matchQuality:'other'},
      {...fixture('expired0001','Synthetic track (authorized version)','eligible'),matchQuality:'close'},
    ]})
  })
  await setup(page)
  await page.getByRole('textbox',{name:'Search a song'}).fill('Synthetic track')
  const rows=page.locator('.pick-search-result')
  await expect(rows).toHaveCount(4)
  await expect(rows.locator('.pick-result-title')).toHaveText(['Synthetic track (authorized version)','Synthetic track','Synthetic track (instrumental)','Other artist'])
  await expect(rows.first()).toContainText('Metadata eligible · playback unverified')
  await expect(rows.nth(2)).toContainText('Different version')
  expect(calls).toEqual(['blocked0001'])
})
