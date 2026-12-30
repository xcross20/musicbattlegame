import { useEffect } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { GameState } from '../gameState'
import type { PlayerKey, SongPick } from '../types'
import { playbackPick, replacePlaybackVersion } from '../gameState'
import { nextEligibleSource, preparePlaybackSources, preparedRecently } from '../lib/smartPlayback'

/** Metadata preparation owned by the locked pick, not a reveal or hidden player. */
export function usePlaybackPreparation(pick:SongPick|null, locked:boolean, preparedAt:number|undefined, round:string, refresh:boolean, onPrepared:(pick:SongPick,sources:Awaited<ReturnType<typeof preparePlaybackSources>>,retry:boolean)=>void){
  const fresh=preparedRecently(preparedAt)
  useEffect(()=>{
    if(!pick||!locked||(fresh&&!refresh))return
    const controller=new AbortController()
    let disposed=false
    const timeout=window.setTimeout(()=>controller.abort(),8000)
    preparePlaybackSources(pick,controller.signal).then(rows=>{if(!disposed)onPrepared(pick,rows,refresh)}).catch(()=>{if(!disposed)onPrepared(pick,[],refresh)}).finally(()=>clearTimeout(timeout))
    return ()=>{disposed=true;clearTimeout(timeout);controller.abort()}
  },[pick,locked,preparedAt,round,refresh,fresh,onPrepared])
}

/** Switch only within the screened metadata pool, one mount at a time. */
export function useSmartPlaybackEngine(state:GameState,setState:Dispatch<SetStateAction<GameState>>){
  const key:PlayerKey=state.reveal.solo
  const p=state.reveal.playback[key]
  const locked=state.picks[key]
  const current=playbackPick(state,key)
  const recoverable=state.phase==='reveal'&&state.reveal.stage==='reveal'&&p.mode==='embed'&&
    (!current?.videoId||!!p.failure&&!['network','client-identity'].includes(p.failure.reason))&&
    (p.autoSwitches??0)<5
  const candidate=recoverable&&locked&&preparedRecently(p.preparedAt)?nextEligibleSource(locked,p.sources,p.failedVideoIds,current?.videoId??'',p.remaining):undefined
  useEffect(()=>{
    if(!candidate)return
    setState(s=>replacePlaybackVersion(s,key,p.attempt,candidate,true))
  },[key,p.attempt,candidate?.videoId,setState])
  return !!candidate||!!(recoverable&&locked?.artist&&(!preparedRecently(p.preparedAt)||shouldRefreshPreparation(state,key)))
}

/** One additional metadata attempt if the initial preparation returned nothing. */
export function shouldRefreshPreparation(state:GameState,key:PlayerKey){
  const p=state.reveal.playback[key]
  return state.phase==='reveal'&&state.reveal.stage==='reveal'&&state.reveal.solo===key&&p.mode==='embed'&&
    !!state.picks[key]?.artist&&(!playbackPick(state,key)?.videoId||!!p.failure&&!['network','client-identity'].includes(p.failure.reason))&&
    preparedRecently(p.preparedAt)&&!(p.sources?.length)&&(p.preparationRetries??0)<1
}
