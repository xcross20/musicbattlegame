import { useState, useEffect, useRef } from 'react'
import SceneBackground from './SceneBackground'
import GameNav from './GameNav'
import { categories, categoryToPrompt } from '../assets/categories'
import { ALL_PROMPTS } from '../data/prompts'
import type { GameState } from '../App'
import type { Phase, Prompt } from '../types'

const library = [...categories.map(categoryToPrompt), ...ALL_PROMPTS].filter((p,i,a)=>a.findIndex(x=>x.text.toLowerCase().replace(/2000-2010/g,'2000-2009')===p.text.toLowerCase().replace(/2000-2010/g,'2000-2009'))===i)
const families = [{name:'Situations',kind:'situation',color:'#c4a1ff'},{name:'Decades',kind:'era',color:'#69c7ff'},{name:'Genres',kind:'genre',color:'#ff87b5'},{name:'Vibes',kind:'mood',color:'#f9c86b'}] as const
function shuffle<T,>(a:T[]):T[]{return a.map(x=>({x,r:Math.random()})).sort((a,b)=>a.r-b.r).map(x=>x.x)}
export default function PromptScreen({state,onSelect,onStartPicking,onJump}:{state:GameState;onSelect:(p:Prompt)=>void;onStartPicking:()=>void;onJump:(p:Phase)=>void}){
 const [seed,setSeed]=useState(()=>shuffle(library))
 const [all,setAll]=useState(false)
 const [query,setQuery]=useState('')
 const [active,setActive]=useState('')
 const [busy,setBusy]=useState(false)
 const timer=useRef<ReturnType<typeof setTimeout>>()
 useEffect(()=>()=>clearTimeout(timer.current),[])
 const available=seed.filter(p=>!state.usedPromptIds.includes(p.id)||p.id===state.prompt.id)
 const shown=families.flatMap(f=>available.filter(p=>p.kind===f.kind&&p.text.toLowerCase().includes(query.toLowerCase())).slice(0,all||query?Infinity:5))
 function draw(){if(busy||!shown.length)return;setBusy(true);const winner=shown[Math.floor(Math.random()*shown.length)];let n=0;function tick(){if(n++>=22){setActive(winner.id);onSelect(winner);setBusy(false);return}setActive(shown[Math.floor(Math.random()*shown.length)].id);timer.current=setTimeout(tick,45+n*9)}tick()}
 return <div className="relative min-h-screen"><SceneBackground/><GameNav phase="prompt" onBack={()=>onJump('setup')} onJump={onJump} p1Name={state.player1.name} p2Name={state.player2.name} p1Points={state.player1.points} p2Points={state.player2.points} round={state.round}/>
 <main className="relative z-10 max-w-6xl mx-auto p-4 sm:p-8"><header className="text-center mb-8"><p className="text-lime-300 tracking-[.3em] text-xs font-bold">ROUND {state.round} / CHOOSE YOUR BATTLEGROUND</p><h1 className="font-display text-4xl sm:text-7xl font-black italic tracking-tighter">THE BATTLE BOARD</h1></header>
 <div className="flex flex-wrap gap-2 mb-5"><button disabled={busy} onClick={draw} className="bg-lime-300 text-black font-black rounded-lg px-5 py-3">⚡ RANDOM DRAW</button><button disabled={busy} onClick={()=>setSeed(shuffle(library))} className="glass-btn border border-white/20 px-4 py-3">Refresh board</button><button disabled={busy} onClick={()=>setAll(!all)} className="glass-btn border border-white/20 px-4 py-3">{all?'Featured board':'All categories'}</button><input disabled={busy} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search categories" className="glass-input px-4 py-3 flex-1 min-w-[140px]"/></div>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{families.map(f=><section key={f.kind}><h2 className="uppercase font-black tracking-wider text-center mb-3" style={{color:f.color}}>{f.name}</h2><div className="grid gap-2">{shown.filter(p=>p.kind===f.kind).map(p=><button key={p.id} disabled={busy||state.locked.p1||state.locked.p2} onClick={()=>{setActive(p.id);onSelect(p)}} className="min-h-[76px] rounded-lg border p-3 font-bold transition-all" style={{borderColor:f.color,background:active===p.id||(!busy&&state.prompt.id===p.id)?f.color:f.color+'19',color:active===p.id||(!busy&&state.prompt.id===p.id)?'#101019':'white'}}>{p.text}</button>)}</div></section>)}</div>
 <div className="sticky bottom-3 mt-6 bg-[#171725] border border-white/20 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs text-lime-300 tracking-widest">SELECTED CATEGORY</p><h2 className="text-xl font-black">{state.promptSelected?state.prompt.text:'Choose a tile or draw randomly'}</h2><p className="text-sm text-white/60">{state.prompt.hint}</p></div><button disabled={!state.promptSelected||busy} onClick={onStartPicking} className="bg-lime-300 text-black rounded-lg px-6 py-3 font-black disabled:opacity-30">LOCK IN →</button></div></main></div>
}
