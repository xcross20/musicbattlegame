import { useEffect, useRef, useState } from 'react'

type Player = { destroy():void; playVideo():void; getPlayerState():number; getCurrentTime():number }
type YTApi = { Player: new (node:HTMLElement, options:object)=>Player }
let loading:Promise<YTApi>|undefined
function load():Promise<YTApi>{
 const w=window as Window & {YT?:YTApi;onYouTubeIframeAPIReady?:()=>void}
 if(w.YT?.Player)return Promise.resolve(w.YT)
 if(!loading)loading=new Promise((resolve,reject)=>{
  const prior=w.onYouTubeIframeAPIReady
  const timeout=setTimeout(()=>{loading=undefined;reject(new Error('Player unavailable'))},15000)
  w.onYouTubeIframeAPIReady=()=>{prior?.();clearTimeout(timeout);if(w.YT?.Player)resolve(w.YT);else reject(new Error('Player unavailable'))}
  const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';script.onerror=()=>{clearTimeout(timeout);loading=undefined;reject(new Error('Player unavailable'))};document.head.appendChild(script)
 })
 return loading
}
export default function PreviewPlayer({videoId,seconds,onProgress,onDone}:{videoId:string;seconds:number;onProgress:(n:number)=>void;onDone:()=>void}){
 const host=useRef<HTMLDivElement>(null), player=useRef<Player|null>(null)
 const callbacks=useRef({onProgress,onDone});callbacks.current={onProgress,onDone}
 const remaining=useRef(seconds);remaining.current=seconds
 const [status,setStatus]=useState('Loading preview…')
 useEffect(()=>{
  let disposed=false, last:number|null=null, elapsed=30-remaining.current, finished=false
  const node=document.createElement('div');host.current?.appendChild(node)
  load().then(api=>{if(disposed)return;player.current=new api.Player(node,{videoId, width:'100%',height:'100%',playerVars:{autoplay:1,playsinline:1,rel:0,start:Math.floor(elapsed)},events:{onReady:()=>setStatus('Tap play if autoplay is blocked'),onError:()=>setStatus('Preview unavailable — skip or open on YouTube'),onStateChange:(e:{data:number})=>{if(e.data===1)setStatus('Now playing');else if(e.data===0&&!finished){finished=true;callbacks.current.onDone()}else setStatus('Paused or buffering')}}})}).catch(()=>{if(!disposed)setStatus('Preview unavailable — skip or open on YouTube')})
  const interval=setInterval(()=>{const p=player.current;if(!p||finished)return;try{if(p.getPlayerState()!==1){last=null;return}const now=p.getCurrentTime();if(last!==null)elapsed+=Math.max(0,Math.min(now-last,.5));last=now;callbacks.current.onProgress(Math.max(0,Math.ceil(30-elapsed)));if(elapsed>=30){finished=true;callbacks.current.onDone()}}catch{/* player not ready */}},250)
  return()=>{disposed=true;clearInterval(interval);player.current?.destroy();player.current=null;node.remove()}
 },[videoId])
 return <><div ref={host} className="w-full max-w-xl mx-auto aspect-video rounded-xl overflow-hidden bg-black"/><p className="text-sm text-white/70 mt-2">{status}</p><button className="underline text-sm mt-2" onClick={()=>player.current?.playVideo()}>Play / resume</button></>
}
