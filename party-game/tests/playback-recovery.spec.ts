import { expect, test } from '@playwright/test'
for(const automatic of [false,true])test(`restricted preview recovers with ${automatic?'automatic':'manual'} version and host-timed fallback, preserving the locked round`,async({page})=>{
  let judgeRequests=0
  const searchExclusions:string[]=[]
  const preparationTitles:string[]=[]
  const state=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('song-battle-v2')!))
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    // All media network requests are blocked. Search metadata and player are synthetic.
    if(u.origin!=='http://127.0.0.1:4173')return route.abort()
    if(u.pathname==='/api/playback-sources'){preparationTitles.push(u.searchParams.get('title')??'');return route.fulfill({json:automatic&&u.searchParams.get('title')==='Synthetic song A'?[
      {videoId:'badVideo001',title:'Unrelated song',artist:'Synthetic artist',thumbnail:'',embeddability:'eligible',matchQuality:'close',durationSeconds:220},
      {videoId:'altVideo001',title:'Synthetic song A',artist:'Synthetic artist',thumbnail:'',embeddability:'eligible',matchQuality:'close',durationSeconds:220}
    ]:[]})}
    if(u.pathname==='/api/search'){
      searchExclusions.push(u.searchParams.get('exclude')??'')
      const q=u.searchParams.get('q')??''
      const song1={videoId:'blockVideo1',title:'Synthetic song A',artist:'Synthetic artist',thumbnail:'',year:2000,embeddability:'eligible',matchQuality:'close'}
      const alt={...song1,videoId:'altVideo001',title:'Synthetic song A (alternate upload)',embeddability:'eligible'}
      const song2={videoId:'otherVideo1',title:'Synthetic song B',artist:'Synthetic artist',thumbnail:'',embeddability:'eligible'}
      return route.fulfill({json:u.searchParams.get('alternatives')==='1'?[song1,alt]:q.includes('A')?[song1]:[song2]})
    }
    if(u.pathname==='/api/ai-judge'){
      judgeRequests++
      return route.fulfill({json:{song1Score:86,song2Score:70,winner:'song1',reason:'Synthetic verdict persists'}})
    }
    return route.continue()
  })
  await page.addInitScript((auto)=>{
    class MockPlayer {
      private state=2
      private offset=0
      private started=performance.now()
      private destroyed=false
      private events:any
      private id:string
      constructor(_node:HTMLElement,o:any){
        this.offset=o.playerVars.start||0;this.events=o.events;this.id=o.videoId
        if(o.videoId==='blockVideo1') {
          sessionStorage.setItem('restricted-attempts',String(Number(sessionStorage.getItem('restricted-attempts')||0)+1))
          if(auto)setTimeout(()=>{if(!this.destroyed){this.events.onReady?.();this.events.onAutoplayBlocked?.()}},0)
          else setTimeout(()=>{if(!this.destroyed)this.events.onError?.({data:150})},0)
        }else setTimeout(()=>{if(!this.destroyed){this.events.onReady?.();this.events.onAutoplayBlocked?.()}},0)
      }
      getDuration(){return 220}
      getPlayerState(){return this.state}
      getPlaybackRate(){return 1}
      getCurrentTime(){return this.offset+(this.state===1?(performance.now()-this.started)/1000:0)}
      seekTo(p:number){this.offset=p;this.started=performance.now()}
      playVideo(){this.offset=this.getCurrentTime();this.started=performance.now();this.state=1;this.events.onStateChange?.({data:1});if(auto&&this.id==='blockVideo1')setTimeout(()=>{if(!this.destroyed)this.events.onError?.({data:150})},5000)}
      pauseVideo(){this.offset=this.getCurrentTime();this.state=2;this.events.onStateChange?.({data:2})}
      destroy(){this.destroyed=true}
    }
    ;(window as any).YT={Player:MockPlayer}
  },automatic)
  await page.goto('/')
  await page.getByRole('button', {name:'Start a battle', exact:true}).click()
  await page.getByRole('textbox',{name:'Player 1 name'}).fill('Immanuel')
  await page.getByRole('textbox',{name:'Player 2 name'}).fill('Tiffy')
  await page.getByRole('button',{name:/AI Judge/}).click()
  await page.getByRole('button',{name:/Advanced game settings/}).click()
  await page.getByRole('button',{name:/30-second defenses/}).click()
  await page.getByRole('button',{name:'Start Battle'}).click()
  await page.getByRole('button',{name:/Random draw/i}).click()
  await expect.poll(async()=>(await state()).promptSelected).toBe(true)
  await page.getByRole('button',{name:/Lock in/i}).click()
  await page.clock.install()
  for(const title of ['Synthetic song A','Synthetic song B']){
    await page.getByRole('button',{name:/start my 30s/i}).click()
    await page.getByRole('textbox',{name:'Search a song'}).fill(title)
    await page.clock.runFor(600)
    await page.getByRole('button',{name:new RegExp(title)}).click()
    await page.getByRole('button',{name:/Lock In/}).click()
  }
  await expect.poll(()=>preparationTitles).toEqual(expect.arrayContaining(['Synthetic song A','Synthetic song B']))
  expect(await page.evaluate(()=>sessionStorage.getItem('restricted-attempts'))).toBeNull()
  await page.getByRole('button',{name:/Reveal songs/}).click()
  const lockedBefore=(await state()).picks.p1
  if(!automatic){
  await expect(page.getByRole('alert')).toContainText('Embedding restricted')
  await expect(page.getByRole('alert')).not.toContainText('error 150')
  await expect(page.getByRole('button',{name:'Retry preview'})).toHaveCount(0)
  expect((await state()).reveal.playback.p1.failure).toEqual({reason:'restricted',code:150})
  await expect.poll(async()=>(await state()).reveal.verdict?.reason).toBe('Synthetic verdict persists')
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Embedding restricted')
  expect(await page.evaluate(()=>sessionStorage.getItem('restricted-attempts'))).toBe('1')
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('song-battle-rejected-uploads')||'[]').map((r:any)=>r.id))).toEqual(['blockVideo1'])
  await page.getByRole('button',{name:'Find another version'}).click()
  await expect(page.getByRole('button',{name:/Use this version: Synthetic song A \(alternate upload\)/})).toBeVisible()
  await expect(page.getByRole('button',{name:'Use this version: Synthetic song A',exact:true})).toHaveCount(0)
  expect(searchExclusions.at(-1)?.split(',')).toContain('blockVideo1')
  await page.getByRole('button',{name:/Use this version: Synthetic song A \(alternate upload\)/}).click()
  } else {
    await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
    await page.getByRole('button',{name:'Play / resume'}).click()
    await page.clock.runFor(5200)
    await expect.poll(async()=>(await state()).reveal.playback.p1.videoId).toBe('altVideo001')
    expect((await state()).reveal.playback.p1.autoSwitches).toBe(1)
    await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
    await page.reload()
    await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
    expect(await page.evaluate(()=>sessionStorage.getItem('restricted-attempts'))).toBe('1')
    expect((await state()).reveal.playback.p1.remaining).toBeLessThan(26)
    expect((await state()).reveal.playback.p1.remaining).toBeGreaterThan(24)
  }
  await expect(page.getByRole('status')).toContainText('Autoplay is blocked')
  expect((await state()).picks.p1).toEqual(lockedBefore)
  expect((await state()).reveal.playback.p1.videoId).toBe('altVideo001')
  expect((await state()).reveal.playback.p1.position).toBeGreaterThanOrEqual(90)
  await page.getByRole('button',{name:'Play / resume'}).click()
  await page.clock.runFor(automatic?27000:31000)
  await expect.poll(async()=>(await state()).reveal.solo).toBe('p2')
  expect((await state()).reveal.playback.p1.remaining).toBe(0)
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('song-battle-successful-uploads')||'[]').map((r:any)=>r.id))).toContain('altVideo001')
  await page.getByRole('button',{name:'Play externally instead'}).click()
  await expect(page.getByRole('link',{name:/Open on YouTube/})).toHaveAttribute('href','https://www.youtube.com/watch?v=otherVideo1&t=90s')
  await page.getByRole('button',{name:'Start host timer'}).click()
  const deadline=(await state()).reveal.playback.p2.manualDeadline
  await page.clock.runFor(15000)
  await page.reload()
  expect((await state()).reveal.playback.p2.manualDeadline).toBe(deadline)
  await expect(page.getByRole('button',{name:/Confirm listening/})).toBeDisabled()
  await page.clock.runFor(16000)
  await page.getByRole('button',{name:/Confirm listening/}).click()
  await expect(page.getByText('Synthetic verdict persists')).toBeVisible()
  expect((await state()).reveal.playback.p2.manualConfirmed).toBe(true)
  expect((await state()).reveal.playback.p2.remaining).toBe(30)
  expect((await state()).picks.p1).toEqual(lockedBefore)
  expect(judgeRequests).toBe(1)
  await page.getByRole('button',{name:/Song A AI PICK/}).click()
  expect((await state()).player1.points).toBe(1)
  await page.goBack()
  await expect(page.getByText('Round result final')).toBeVisible()
  expect((await state()).player1.points).toBe(1)
  await page.getByRole('button',{name:/View result/}).click()
  await page.getByRole('button',{name:/Next Round/}).click()
  await page.locator('.board-tile').first().click()
  await page.getByRole('button',{name:/Lock in/i}).click()
  await page.getByRole('button',{name:/start my 30s/i}).click()
  await page.getByRole('textbox',{name:'Search a song'}).fill('Synthetic song A')
  await page.clock.runFor(600)
  await expect(page.getByText(/No matching videos found/)).toBeVisible()
  expect(searchExclusions.at(-1)?.split(',')).toContain('blockVideo1')
  await expect(page.locator('.pick-search-result')).toHaveCount(0)
})
