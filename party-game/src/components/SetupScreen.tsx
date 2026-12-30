import { useEffect, useState } from 'react'
import type { GameConfig } from '../gameState'
import type { CategoryMode, JudgeMode } from '../types'
import { unlockEffects } from '../lib/sound'
import SceneBackground from './SceneBackground'
import './LobbyScreen.css'

const judges:{id:JudgeMode;label:string;sub:string;icon:string}[] = [
  {id:'ai',label:'AI Judge',sub:'Scores both picks',icon:'✦'},
  {id:'human',label:'Human Judge',sub:'You call it',icon:'⚖'},
  {id:'crowd',label:'Crowd Vote',sub:'Room decides',icon:'▥'},
]
const defaults:GameConfig = {player1Name:'',player2Name:'',judgeMode:'ai',targetPoints:2,categoryMode:'rotation',defenseEnabled:true}
function readDraft(initial:GameConfig):GameConfig {
  try {
    const saved=JSON.parse(sessionStorage.getItem('song-battle-setup')||'null')
    if (!saved || typeof saved.player1Name!=='string' || typeof saved.player2Name!=='string') return initial
    return {player1Name:saved.player1Name.slice(0,60),player2Name:saved.player2Name.slice(0,60),judgeMode:judges.some(j=>j.id===saved.judgeMode)?saved.judgeMode:initial.judgeMode,targetPoints:saved.targetPoints===3?3:2,categoryMode:saved.categoryMode==='single'?'single':saved.categoryMode==='rotation'?'rotation':initial.categoryMode,defenseEnabled:typeof saved.defenseEnabled==='boolean'?saved.defenseEnabled:initial.defenseEnabled}
  } catch {return initial}
}
export default function SetupScreen({onStart,onHome,hasMatch,initial=defaults}:{onStart:(config:GameConfig)=>void;onHome:()=>void;hasMatch:boolean;initial?:GameConfig}) {
  const [draft,setDraft]=useState(()=>readDraft(initial))
  const [advanced,setAdvanced]=useState(false)
  const [audioReady,setAudioReady]=useState(false)
  const ready=!!draft.player1Name.trim() && !!draft.player2Name.trim()
  const set=<K extends keyof GameConfig>(key:K,value:GameConfig[K])=>setDraft(d=>({...d,[key]:value}))
  useEffect(()=>{try{sessionStorage.setItem('song-battle-setup',JSON.stringify(draft))}catch{/* unavailable */}},[draft])
  return (
    <main className="lobby-shell setup-shell">
      <SceneBackground/>
      <form className="setup-content" onSubmit={e=>{e.preventDefault();if(ready)onStart({...draft,player1Name:draft.player1Name.trim(),player2Name:draft.player2Name.trim()})}}>
        <button type="button" onClick={onHome} className="lobby-rules-link setup-home">← Home</button>
        <header className="setup-heading"><p className="lobby-kicker">SET UP YOUR BATTLE</p><h1>WHO'S ON THE AUX<span>?</span></h1><p>Two players. One obsession. Let the music do the talking.</p></header>
        <section className="setup-matchup" aria-label="Choose your players">
          <label className="setup-player setup-player-blue"><span>PLAYER 01</span><input type="text" aria-label="Player 1 name" placeholder="Name" maxLength={60} value={draft.player1Name} onChange={e=>set('player1Name',e.target.value)} required/><small>EDIT NAME <span aria-hidden="true">↗</span></small></label>
          <div className="setup-vs" aria-hidden="true">VS<span>.</span></div>
          <label className="setup-player setup-player-pink"><span>PLAYER 02</span><input type="text" aria-label="Player 2 name" placeholder="Name" maxLength={60} value={draft.player2Name} onChange={e=>set('player2Name',e.target.value)} required/><small>EDIT NAME <span aria-hidden="true">↗</span></small></label>
        </section>
        <fieldset className="setup-options"><legend>MATCH FORMAT</legend><div className="setup-format">
          {[{val:2,title:'Best of 3',sub:'Quick Battle · First to 2 points'},{val:3,title:'Best of 5',sub:'Main Event · First to 3 points'}].map(o=><button type="button" key={o.val} aria-pressed={draft.targetPoints===o.val} onClick={()=>set('targetPoints',o.val)}><span className="setup-check" aria-hidden="true">{draft.targetPoints===o.val?'✓':'○'}</span><strong>{o.title}</strong><small>{o.sub}</small></button>)}
        </div><p className="setup-option-note">Ties and Double Down may change the number of rounds.</p></fieldset>
        <fieldset className="setup-options"><legend>CATEGORY MODE</legend><div className="setup-format">
          {([{id:'rotation',title:'Change categories',sub:'Choose a new category each round'},{id:'single',title:'Single category',sub:'Battle in one category for the whole match'}] satisfies {id:CategoryMode;title:string;sub:string}[]).map(o=><button type="button" key={o.id} aria-pressed={draft.categoryMode===o.id} onClick={()=>set('categoryMode',o.id)}><span className="setup-check" aria-hidden="true">{draft.categoryMode===o.id?'✓':'○'}</span><strong>{o.title}</strong><small>{o.sub}</small></button>)}
        </div><p className="setup-option-note">{draft.categoryMode==='single'?'The category locks after the first selection; per-category power-ups do not refill.':'A fresh category every round; previously played categories stay unavailable.'}</p></fieldset>
        <fieldset className="setup-options"><legend>CHOOSE YOUR JUDGE</legend><div className="setup-judges">
          {judges.map(j=><button type="button" key={j.id} aria-pressed={draft.judgeMode===j.id} onClick={()=>set('judgeMode',j.id)}><span className="setup-judge-icon" aria-hidden="true">{j.icon}</span><strong>{j.label}</strong><small>{j.sub}</small></button>)}
        </div></fieldset>
        <section className="setup-advanced">
          <button type="button" className="setup-advanced-toggle" aria-expanded={advanced} aria-controls="setup-advanced-panel" onClick={()=>setAdvanced(v=>!v)}><span>Advanced game settings</span><small>{draft.defenseEnabled?'Defense on':'Defense off'} · {advanced?'−':'+'}</small></button>
          {advanced && <div id="setup-advanced-panel"><button type="button" aria-pressed={draft.defenseEnabled} className="setup-defense" onClick={()=>set('defenseEnabled',!draft.defenseEnabled)}><span className="setup-switch" aria-hidden="true">{draft.defenseEnabled?'●':'○'}</span><span><strong>30-second defenses</strong><small>Each player gets a separate 30-second spotlight</small></span></button></div>}
        </section>
        <section className="setup-options"><button type="button" className="glass-btn px-4 py-3 text-sm" aria-pressed={audioReady} onClick={()=>{unlockEffects();setAudioReady(true)}}>{audioReady?'Audio interaction enabled':'Enable game audio'}</button><p className="setup-option-note">This activates the game's audio context. Some browsers still require a tap on the video player.</p></section>
        {hasMatch&&<p className="setup-notice">You have a saved match. Starting a new one requires confirmation.</p>}
        <button type="submit" aria-label="Start Battle" disabled={!ready} className="lobby-primary setup-start">LET'S BATTLE <span aria-hidden="true">↗</span></button>
      </form>
    </main>
  )
}
