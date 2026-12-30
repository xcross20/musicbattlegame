import { useState } from 'react'
import type { GameState } from '../gameState'
import SceneBackground from './SceneBackground'
import './LobbyScreen.css'

const rules = [
  {number:'01', title:'Pick', detail:'Get a category. Find the perfect song.'},
  {number:'02', title:'Defend', detail:'Make your case in the spotlight.'},
  {number:'03', title:'Win', detail:'Let the judge decide. Claim the crown.'},
]

export default function LobbyScreen({state,onStart,onResume}:{state:GameState;onStart:()=>void;onResume:()=>void}) {
  const [showRules,setShowRules] = useState(false)
  return (
    <main className="lobby-shell">
      <SceneBackground />
      <div className="lobby-content">
        <div className="lobby-topline">
          <span className="lobby-kicker"><i/> LIVE FROM THE AUX</span>
          <button type="button" className="lobby-rules-link" aria-expanded={showRules} aria-controls="lobby-rules" onClick={()=>setShowRules(v=>!v)}>How to play <span>{showRules?'−':'+'}</span></button>
        </div>
        <section className="lobby-hero" aria-labelledby="lobby-title">
          <div className="lobby-copy">
            <p className="lobby-kicker">THE ULTIMATE MUSIC SHOWDOWN</p>
            <h1 id="lobby-title" className="lobby-title"><span>SONG</span><span>BATTLE<span className="lobby-dot">.</span></span></h1>
            <p className="lobby-tagline">Your music. Your argument. Your crown.</p>
            <p className="lobby-description">Think you have better music taste? Pick the perfect song, defend your choice, and battle your friends for bragging rights.</p>
            <div className="lobby-actions">
              <button type="button" onClick={onStart} aria-label="Start a battle" className="lobby-primary">START A BATTLE <span aria-hidden="true">↗</span></button>
              {state.gameId && <button type="button" onClick={onResume} className="lobby-resume">
                <span className="lobby-resume-icon" aria-hidden="true">▶</span>
                <span><strong>{state.champion ? 'View final result' : 'Resume current match'}</strong><small>{state.player1.name} vs. {state.player2.name} · Round {state.round} · {state.player1.points}–{state.player2.points}</small><small>Best of {state.targetPoints*2-1} · {state.categoryMode==='single'?'Single category':'Changing categories'}</small></span><span aria-hidden="true">→</span>
              </button>}
            </div>
          </div>
          <div className="lobby-art" aria-hidden="true">
            <div className="lobby-art-grid"/>
            <div className="lobby-record lobby-record-blue"><div className="lobby-record-label"><span>01</span><i/></div></div>
            <div className="lobby-record lobby-record-pink"><div className="lobby-record-label"><span>02</span><i/></div></div>
            <div className="lobby-vs">VS<span>.</span></div>
            <div className="lobby-art-caption"><span>PLAYER 01</span><b>HEAD TO HEAD</b><span>PLAYER 02</span></div>
            <div className="lobby-equalizer">{Array.from({length:24},(_,i)=><i key={i} style={{height:`${14 + (i*17%46)}px`}}/>)}</div>
          </div>
        </section>
        <section className="lobby-steps" aria-label="Three steps to battle">
          {rules.map(r=><article key={r.number}><span className="lobby-step-number">{r.number} /</span><div><h2>{r.title}</h2><p>{r.detail}</p></div></article>)}
        </section>
        {showRules && <section id="lobby-rules" className="lobby-expanded" aria-label="How to play">
          <h2>THREE STEPS. ONE CROWN.</h2>
          <ol><li>Choose one category for the whole match or a new one every round. Each player gets 30 seconds to choose a secret song.</li><li>Reveal both picks individually, then give each player their defense spotlight (if enabled).</li><li>Use an AI judge, a human judge, or a crowd vote to award points. The first player to the target wins.</li></ol>
          <p>Power-ups can help you pick, buy time, or raise the stakes. Use them wisely.</p>
        </section>}
        <footer className="lobby-footer"><span>1 V 1 · LOCAL SHOWDOWN</span><span>MADE FOR THE MUSIC HEADS.</span></footer>
      </div>
    </main>
  )
}
