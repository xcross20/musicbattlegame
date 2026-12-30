import type { SongPick } from '../types'
import type { SongResult } from './api'
import { playbackExclusions } from './api'

const idPattern=/^[A-Za-z0-9_-]{11}$/
const normalize=(s:string)=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const presentationSuffix=/\s*[([-]\s*(?:official\s+(?:music\s+)?(?:audio|video)|official\s+visualizer|audio|music video|alternate upload)\s*[)\]]?\s*$/i
const titleKey=(s:string)=>normalize(s.replace(presentationSuffix,''))
export const sameRecording=(locked:SongPick,candidate:SongPick)=>!!normalize(locked.artist)&&
  !!titleKey(locked.title)&&titleKey(locked.title)===titleKey(candidate.title)&&normalize(locked.artist)===normalize(candidate.artist)
export const sameManualSelection=(locked:SongPick,candidate:SongPick)=>sameRecording(locked,candidate)||(!locked.artist.trim()&&!!titleKey(locked.title)&&titleKey(locked.title)===titleKey(candidate.title))
export const preparedRecently=(at:number|undefined)=>typeof at==='number'&&Number.isFinite(at)&&at<=Date.now()&&Date.now()-at<5*60*1000

export function safeSources(locked:SongPick, input:unknown):SongResult[]{
  if(!Array.isArray(input))return []
  const seen=new Set<string>()
  return input.flatMap((row):SongResult[]=>{
    if(!row||typeof row!=='object'||typeof row.title!=='string'||typeof row.artist!=='string'||typeof row.thumbnail!=='string'||
      typeof row.videoId!=='string'||!idPattern.test(row.videoId)||seen.has(row.videoId)||row.embeddability!=='eligible'||
      row.matchQuality!=='close'||!sameRecording(locked,row)||normalize(locked.title)!==normalize(row.title)||!Number.isFinite(row.durationSeconds)||row.durationSeconds<30||
      (typeof locked.durationSeconds==='number'&&Math.abs(row.durationSeconds-locked.durationSeconds)>Math.max(45,locked.durationSeconds*.30)))return []
    seen.add(row.videoId)
    return [{videoId:row.videoId,title:row.title.slice(0,240),artist:row.artist.slice(0,240),thumbnail:row.thumbnail,
      embeddability:'eligible',matchQuality:'close',durationSeconds:Math.round(row.durationSeconds)}]
  }).slice(0,5)
}

export async function preparePlaybackSources(locked:SongPick,signal:AbortSignal):Promise<SongResult[]>{
  if(!locked.artist.trim()||!locked.title.trim())return []
  const params=new URLSearchParams({title:locked.title.slice(0,160),artist:locked.artist.slice(0,160)})
  const exclusions=playbackExclusions(locked.videoId?[locked.videoId]:[])
  if(exclusions.length)params.set('exclude',exclusions.join(','))
  const response=await fetch('/api/playback-sources?'+params,{signal})
  if(!response.ok)return []
  return safeSources(locked,await response.json()).filter(c=>!exclusions.includes(c.videoId))
}

const key='song-battle-successful-uploads'
const ttl=6*60*60*1000
function successful():{id:string,expires:number}[]{
  try{
    const rows=JSON.parse(sessionStorage.getItem(key)||'[]')
    return Array.isArray(rows)?rows.filter(row=>row&&idPattern.test(row.id)&&Number.isFinite(row.expires)&&row.expires>Date.now()).slice(-32):[]
  }catch{return []}
}
export function rememberSuccessfulUpload(id:string){
  if(!idPattern.test(id))return
  try {sessionStorage.setItem(key,JSON.stringify([...successful().filter(r=>r.id!==id),{id,expires:Date.now()+ttl}].slice(-32)))}catch{/* unavailable */}
}
export function nextEligibleSource(locked:SongPick, sources:unknown, failed:string[], current:string,remaining:number):SongResult|undefined{
  const exclusions=playbackExclusions([...failed,current])
  const successes=new Set(successful().map(r=>r.id))
  return safeSources(locked,sources).filter(c=>!exclusions.includes(c.videoId)&&(c.durationSeconds??0)>=remaining)
    .sort((a,b)=>Number(successes.has(b.videoId))-Number(successes.has(a.videoId)))[0]
}
