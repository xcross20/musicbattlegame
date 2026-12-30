import { sameManualSelection } from '../lib/smartPlayback'
import { useEffect, useRef, useState } from 'react'
import { searchSongs, songEmbeddingLabel, songMatchLabel, rememberRejectedUpload, type SongResult } from '../lib/api'
import type { PlaybackFailure, SongPick } from '../types'
import type { SoloProgress } from '../gameState'
import { canRetryPlayback } from '../gameState'

const reasons: Record<PlaybackFailure['reason'], { title: string; detail: string }> = {
  restricted: {title:'Embedding restricted by YouTube',detail:'YouTube refused playback of this upload, even if its metadata permits embedding. It will be excluded from future searches in this tab for six hours. Pick another version of the same recording that YouTube permits, or use the official watch page.'},
  'not-found': {title:'Video not available',detail:'The upload may have been removed, made private, or become unavailable. Try another version of the same recording.'},
  'client-identity': {title:'YouTube could not identify the player',detail:'The browser may be blocking the embedding request. Retry after allowing the page’s normal referrer, or use the official watch page.'},
  invalid: {title:'Invalid video selection',detail:'The player cannot load this video identifier. Choose a different permitted version of your locked song.'},
  player: {title:'Player could not load the video',detail:'The HTML5 player was unable to play this upload. Retry, or choose a different version.'},
  network: {title:'Player connection failed',detail:'The YouTube player could not load. Check your connection and retry, or use the official watch page.'},
  stalled: {title:'Playback stalled',detail:'No verified playback was received. Retry, choose an alternate permitted upload, or use the host-controlled option.'},
}

export const officialWatchUrl = (id: string, position: number) =>
  /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}&t=${Math.max(0, Math.floor(position))}s` : null

function HostClock({ deadline, onStart, onReset, onConfirm, remaining }: {
  deadline: number | null; onStart:()=>void; onReset:()=>void; onConfirm:()=>void; remaining:number
}) {
  const [now, setNow] = useState(Date.now)
  useEffect(()=>{
    setNow(Date.now())
    if(deadline===null)return
    const timer=window.setInterval(()=>setNow(Date.now()),200)
    return ()=>window.clearInterval(timer)
  },[deadline])
  const left=deadline===null?Math.ceil(remaining):Math.max(0,Math.ceil((deadline-now)/1000))
  return <div className="space-y-3 text-center">
    <div className="text-4xl font-black text-amber-200 tabular-nums" aria-label="Host timer">{left}s</div>
    <p className="text-xs text-amber-200/80">Host-timed playback · not verified by the game.</p>
    {deadline===null?<button type="button" onClick={onStart} className="glass-btn bg-lime-300 text-black font-black px-5 py-3">Start host timer</button>:<>
      <button type="button" onClick={onConfirm} disabled={left>0} className="glass-btn bg-lime-300 text-black font-black px-5 py-3 disabled:opacity-35 disabled:cursor-not-allowed">Confirm listening &amp; continue</button>
      <button type="button" onClick={onReset} className="block mx-auto text-sm underline text-white/75">Reset timer if playback paused</button>
    </>}
  </div>
}

export default function PlaybackRecovery({ original, current, progress, onRetry, onAlternate, onExternal, onReturn, onStart, onReset, onConfirm, onSkip }: {
  original:SongPick|null
  current:SongPick|null
  progress:SoloProgress
  onRetry:()=>void
  onAlternate:(candidate:SongResult)=>void
  onExternal:()=>void
  onReturn:()=>void
  onStart:()=>void
  onReset:()=>void
  onConfirm:()=>void
  onSkip:()=>void
}) {
  const [results,setResults]=useState<SongResult[]>([])
  const [loading,setLoading]=useState(false)
  const [searched,setSearched]=useState(false)
  const abort=useRef<AbortController|null>(null)
  const hasSong=!!original?.title.trim()&&!['(no pick)','no pick'].includes(original.title.trim().toLowerCase())
  const failure=progress.failure
  const watch=current?.videoId ? officialWatchUrl(current.videoId,progress.position) : null
  useEffect(()=>()=>abort.current?.abort(),[])
  // Also migrate a previously persisted failure from a V2.4 match.
  useEffect(()=>{
    if(current?.videoId&&failure&&['restricted','not-found','invalid'].includes(failure.reason))
      rememberRejectedUpload(current.videoId)
  },[current?.videoId,failure?.reason])
  const find=async()=>{
    if(!hasSong||loading)return
    abort.current?.abort()
    const controller=new AbortController()
    abort.current=controller
    setLoading(true);setSearched(false);setResults([])
    try {
      const q=[original?.title,original?.artist].filter(Boolean).join(' ').slice(0,160)
      const data=await searchSongs(q,controller.signal,{alternatives:true,exclude:[...progress.failedVideoIds,...(current?.videoId?[current.videoId]:[])]})
      if(controller.signal.aborted)return
      setResults(data.filter(item=>!!original&&sameManualSelection(original,item)&&item.videoId!==current?.videoId&&!progress.failedVideoIds.includes(item.videoId)))
      setSearched(true)
    }catch{
      if(!controller.signal.aborted)setSearched(true)
    }finally{if(!controller.signal.aborted)setLoading(false)}
  }
  if(progress.mode==='external')return <section className="rounded-2xl border border-amber-300/30 p-4 sm:p-6 bg-amber-400/5 space-y-4 text-left" aria-label="Host playback">
    <div>
      <h3 className="font-display text-xl sm:text-2xl font-bold text-amber-200">Host playback</h3>
      <p className="text-sm text-white/75 mt-2">Play the locked recording yourself in your authorized music player. Start the timer when the song is audible, and return here after the excerpt.</p>
      {watch&&<a href={watch} target="_blank" rel="noreferrer noopener" className="glass-btn inline-block border border-white/30 px-4 py-3 mt-3 font-bold text-white">Open on YouTube ↗</a>}
    </div>
    <HostClock deadline={progress.manualDeadline} remaining={progress.remaining} onStart={onStart} onReset={onReset} onConfirm={onConfirm}/>
    <div className="flex flex-wrap justify-center gap-3 text-sm">
      <button onClick={onReturn} className="text-lime-200 underline">Return to playback options</button>
      <button onClick={onSkip} className="text-white/55 underline">Continue without preview</button>
    </div>
  </section>

  if(!hasSong)return <div className="space-y-4 py-4">
    <p className="text-white/70">No song was selected in this round.</p>
    <button onClick={onSkip} className="glass-btn px-5 py-3 bg-lime-300 text-black font-bold">Continue without preview →</button>
  </div>

  return <section className="rounded-2xl border border-white/15 bg-white/[.035] p-4 sm:p-6 space-y-4 text-left" aria-label="Playback recovery">
    {failure ? <div role="alert">
      <h3 className="font-display text-xl font-bold text-amber-200">{reasons[failure.reason].title}</h3>
      <p className="text-sm text-white/70 mt-2">{reasons[failure.reason].detail}</p>
    </div>:<div><h3 className="font-display text-xl font-bold text-white">No video linked to this pick</h3><p className="text-sm text-white/70 mt-2">You can search for an available upload of this song, or use a host-controlled preview. Your locked song stays the same.</p></div>}
    <div className="flex flex-wrap gap-2">
      {failure&&canRetryPlayback(failure)&&<button onClick={onRetry} className="glass-btn border border-white/25 px-4 py-3 font-bold">Retry preview</button>}
      <button onClick={find} disabled={loading} className="glass-btn bg-lime-300 px-4 py-3 font-bold text-black disabled:opacity-50">{loading?'Searching…':'Find another version'}</button>
      <button onClick={onExternal} className="glass-btn border border-amber-300/40 text-amber-200 px-4 py-3 font-bold">Play externally</button>
    </div>
    {searched&&<div className="space-y-3">
      <p className="text-xs text-white/65">Choose only the same recording by the same artist. Not a new song or cover. Choosing another upload preserves listening time; the judge and locked pick stay unchanged.</p>
      {results.length ? <div className="space-y-2">{results.map(candidate=><div key={candidate.videoId} className="rounded-xl border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold break-words text-white">{candidate.title}</div>
          {candidate.artist&&<div className="text-xs text-white/65 break-words">{candidate.artist}</div>}
          <p className={`text-xs mt-1 ${candidate.embeddability==='eligible'?'text-lime-200':'text-amber-200'}`}>{songEmbeddingLabel(candidate)}</p>
          {songMatchLabel(candidate)&&<p className="text-xs text-white/60 mt-1">{songMatchLabel(candidate)}</p>}
        </div>
        <button type="button" onClick={()=>onAlternate(candidate)} className="glass-btn px-3 py-2 border border-white/20 text-sm font-bold shrink-0" aria-label={`Use this version: ${candidate.title}`}>Use this same recording</button>
      </div>)}</div>:<p className="text-sm text-white/65">No other candidates found. You can still play externally or skip the preview.</p>}
    </div>}
    <button onClick={onSkip} className="text-sm text-white/60 underline">Continue without preview →</button>
  </section>
}
