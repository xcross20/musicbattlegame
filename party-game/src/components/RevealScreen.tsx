import { useMemo, useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import Countdown from './Countdown'
import PreviewPlayer from './PreviewPlayer'
import { useSmartPlaybackEngine } from './SmartPlaybackEngine'
import { rememberSuccessfulUpload, nextEligibleSource } from '../lib/smartPlayback'
import PlaybackRecovery from './PlaybackRecovery'
import AiJudgePanel from './AiJudgePanel'
import GameNav from './GameNav'
import { advanceReveal, beginDefense, closeDefense, firstReveal, updatePlayback, playbackPick, markPlaybackFailure, retryPlayback, replacePlaybackVersion, chooseExternalPlayback, returnToEmbed, startManualTimer, resetManualTimer, confirmExternalPlayback } from '../gameState'
import type { GameState } from '../App'
import { rememberRejectedUpload } from '../lib/api'
import type { Phase, PlayerKey, RoundWinner, SongPick } from '../types'


const ACCENTS: Record<PlayerKey, { text: string; ring: string; soft: string; border: string }> = {
  p1: { text: 'text-blue-400', ring: 'border-blue-400/30', soft: 'bg-blue-500/10', border: 'rgba(96,165,250,0.2)' },
  p2: { text: 'text-pink-400', ring: 'border-pink-400/30', soft: 'bg-pink-500/10', border: 'rgba(244,114,182,0.2)' },
}

function display(pick: SongPick | null): string {
  if (!pick) return '(no pick)'
  return pick.artist ? `${pick.title} — ${pick.artist}` : pick.title
}

export default function RevealScreen({
  state,
  onAward,
  onJump,
  setState,
}: {
  state: GameState
  setState: React.Dispatch<React.SetStateAction<GameState>>
  onAward: (winner: RoundWinner) => void
  onJump: (phase: Phase) => void
}) {
  const { stage, solo, defender, defended, defendDeadline, verdict, judgeError, crowdVotes } = state.reveal
  const first = firstReveal(state.round)
  const progress = state.reveal.playback[solo]
  const soloPick = state.picks[solo]
  const currentVideo=playbackPick(state,solo)
  const recovering = useSmartPlaybackEngine(state,setState)
  const rememberedAttempt=useRef('')
  const song1 = playbackPick(state,'p1')
  const song2 = playbackPick(state,'p2')
  const judging = state.judgeMode === 'ai' && !verdict && !judgeError
  const advance = (skipped = false) => setState(s => advanceReveal(s, solo, skipped,Date.now(),progress.attempt))
  const endDefense = () => setState(s=>closeDefense(s, defender, defendDeadline))
  const speaker = defender==='p1'?state.player1.name:state.player2.name

  const crowdLeader = useMemo(() => {
    if (crowdVotes.p1 === crowdVotes.p2) return null
    return crowdVotes.p1 > crowdVotes.p2 ? 'p1' : 'p2'
  }, [crowdVotes])

  return (
    <div className="relative min-h-screen flex flex-col">
      <SceneBackground />
      <GameNav
        phase="reveal"
        onBack={() => onJump('pick')}
        onJump={onJump}
        p1Name={state.player1.name}
        p2Name={state.player2.name}
        p1Points={state.player1.points}
        p2Points={state.player2.points}
        round={state.round}
      />

      <div className="relative z-10 w-full max-w-5xl mx-auto flex-1 flex flex-col justify-center gap-4 p-4 sm:p-6">
        {/* Prompt strip */}
        <div className="glass-card px-4 sm:px-6 py-3">
          <div className="text-[10px] uppercase tracking-[0.2em] text-white/30 mb-1">
            Prompt · Round {state.round}
          </div>
          <div className="font-display text-sm sm:text-base font-bold text-white truncate">
            {state.prompt.text}
          </div>
        </div>

        {stage === 'reveal' && (
          <motion.section key={solo} initial={{opacity:0,scale:.96}} animate={{opacity:1,scale:1}} className="text-center p-4 sm:p-8 rounded-2xl border border-white/20 bg-black/40 shadow-2xl">
            <p className="text-lime-300 font-bold tracking-[.25em] text-xs">THE REVEAL / {solo===first?'01':'02'}</p>
            <h2 className={`font-display text-3xl sm:text-5xl font-black italic mt-3 ${ACCENTS[solo].text}`}>{solo==='p1'?state.player1.name:state.player2.name}</h2>
            <h3 className="text-2xl sm:text-4xl font-black mt-4 break-words">{soloPick?.title || 'No pick'}</h3>
            <p className="text-white/60 mb-5">{soloPick?.artist}</p>
            {currentVideo?.videoId && !progress.failure && progress.mode==='embed' ? <>
              <PreviewPlayer key={`${solo}-${progress.attempt}-${currentVideo.videoId}`} videoId={currentVideo.videoId} smoothRecovery recoverEarlyEnd={!!soloPick&&!!nextEligibleSource(soloPick,progress.sources,progress.failedVideoIds,currentVideo.videoId,progress.remaining)} seconds={progress.remaining} position={progress.position}
                onProgress={(remaining,position)=>{const cacheKey=solo+':'+progress.attempt+':'+currentVideo.videoId;if(remaining<progress.remaining&&rememberedAttempt.current!==cacheKey){rememberedAttempt.current=cacheKey;rememberSuccessfulUpload(currentVideo.videoId)};setState(s=>updatePlayback(s,solo,remaining,position,progress.attempt))}}
                onFailure={(reason,code)=>{
                  if(['restricted','not-found','invalid'].includes(reason))rememberRejectedUpload(currentVideo.videoId)
                  setState(s=>markPlaybackFailure(s,solo,progress.attempt,reason,code))
                }}
                onDone={()=>advance()} onSkip={()=>advance(true)} />
              {progress.videoId&&<p className="text-xs text-lime-200/80 mt-2">Alternate video for the same locked song.</p>}
              <div className="text-4xl font-black tabular-nums mt-4" aria-live="off">{Math.ceil(progress.remaining)}s</div>
              <div className="text-xs text-white/50">Verified playback remaining</div>
              <div role="progressbar" aria-label="Preview playback" aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.floor(30-progress.remaining)} className="h-2 bg-white/10 rounded mt-3">
                <div className="h-full bg-lime-300 rounded transition-all" style={{width:(30-progress.remaining)/30*100+'%'}}/>
              </div>
              <p className="text-xs text-white/50 mt-2">Preview starts at 1:30 when the track is long enough. The clock counts player-reported media progression, not buffering.</p>
              <button onClick={()=>setState(s=>chooseExternalPlayback(s,solo,progress.attempt))} className="mt-3 text-sm text-amber-200 underline">Play externally instead</button>
              {progress.remaining <= 0.01 && <button onClick={()=>advance()} className="mt-5 bg-lime-300 text-black font-black px-6 py-3 rounded-lg">Continue →</button>}
            </>:recovering?<section aria-live="polite" className="rounded-xl border border-white/15 p-8">
              <div className="text-4xl font-black tabular-nums">{Math.ceil(progress.remaining)}s</div>
              <p className="mt-4 text-lime-200 font-bold">Finding the best playback source…</p>
              <p className="mt-2 text-sm text-white/60">Your timer is paused. Your locked song and progress are preserved.</p>
              <button className="mt-4 underline text-amber-200" onClick={()=>setState(s=>chooseExternalPlayback(s,solo,progress.attempt))}>Play externally instead</button>
              <button className="block mx-auto mt-3 text-sm underline" onClick={()=>advance(true)}>Continue without preview</button>
              </section>:<PlaybackRecovery key={`${solo}-${progress.attempt}-${progress.mode}`} original={soloPick} current={currentVideo} progress={progress}
              onRetry={()=>setState(s=>retryPlayback(s,solo,progress.attempt))}
              onAlternate={candidate=>setState(s=>replacePlaybackVersion(s,solo,progress.attempt,candidate))}
              onExternal={()=>setState(s=>chooseExternalPlayback(s,solo,progress.attempt))}
              onReturn={()=>setState(s=>returnToEmbed(s,solo,progress.attempt))}
              onStart={()=>setState(s=>startManualTimer(s,solo,progress.attempt))}
              onReset={()=>setState(s=>resetManualTimer(s,solo,progress.attempt))}
              onConfirm={()=>setState(s=>confirmExternalPlayback(s,solo,progress.attempt))}
              onSkip={()=>advance(true)} />}
          </motion.section>
        )}

        {/* Songs */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 ${stage === 'reveal' ? 'hidden' : ''}`}>
          <SongCard
            key={'p1-'+stage}
            pick={song1}
            name={state.player1.name}
            label="Song A"
            playerKey="p1"
            visible={stage !== 'reveal'}
            delay={0.1}
            spotlight={stage==='defend' ? defender==='p1' : undefined}
            allowPlayback={stage==='judge'||stage==='matchup'}
            previewStart={state.reveal.playback.p1.startPosition}
            hostConfirmed={state.reveal.playback.p1.manualConfirmed}
            allowEmbed={!state.reveal.playback.p1.failure && !state.reveal.playback.p1.manualConfirmed}
          />
          <SongCard
            key={'p2-'+stage}
            pick={song2}
            name={state.player2.name}
            label="Song B"
            playerKey="p2"
            visible={stage !== 'reveal'}
            delay={0.25}
            spotlight={stage==='defend' ? defender==='p2' : undefined}
            allowPlayback={stage==='judge'||stage==='matchup'}
            previewStart={state.reveal.playback.p2.startPosition}
            hostConfirmed={state.reveal.playback.p2.manualConfirmed}
            allowEmbed={!state.reveal.playback.p2.failure && !state.reveal.playback.p2.manualConfirmed}
          />
        </div>

        {/* Head-to-head and individual timed defenses */}
        {stage==='matchup' && (
          <section className="glass-card-elevated text-center p-5 sm:p-8">
            <p className="text-lime-300 font-bold tracking-widest text-xs uppercase">Head-to-head matchup</p>
            <h2 className="text-2xl sm:text-4xl font-display font-black italic mt-2">Make your case</h2>
            <p className="text-sm text-white/65 my-3">Each player gets their own 30-second defense. The other player listens without interruption.</p>
            <button onClick={()=>setState(s=>beginDefense(s))} className="glass-btn bg-lime-300 text-black font-black px-6 py-3 w-full sm:w-auto">Start defenses →</button>
          </section>
        )}
        {stage === 'defend' && (
          <motion.section key={defender}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className={`glass-card-elevated p-5 sm:p-8 text-center border-2 ${ACCENTS[defender].ring}`}
            aria-label={`${speaker} defense`}
          >
            <div className="text-xs uppercase tracking-[0.2em] text-amber-300 font-bold">Defend your pick · {defender===first?'1':'2'} / 2</div>
            <h2 className={`font-display text-4xl sm:text-6xl font-black italic break-words mt-3 ${ACCENTS[defender].text}`}>{speaker}</h2>
            <p className="text-sm text-white/70 mt-2">You have the floor. Explain why your song owns this category.</p>
            <div className="grid grid-cols-2 gap-3 my-5">
              {(['p1','p2'] as PlayerKey[]).map(key=><div key={key} className={`rounded-lg border p-3 ${key===defender?ACCENTS[key].ring+' '+ACCENTS[key].soft:'border-white/10'}`}>
                <div className={`text-sm font-bold ${ACCENTS[key].text} break-words`}>{key==='p1'?state.player1.name:state.player2.name}</div>
                <p className="text-xs text-white/70">{defended[key]?'Complete':key===defender?'Speaking now':'Waiting'}</p>
              </div>)}
            </div>
            <div className="flex flex-wrap justify-center items-center gap-4">
              <Countdown deadline={defendDeadline ?? Date.now()} onEnd={endDefense} label="Your 30s defense" tone="amber" />
              <button onClick={endDefense} className="glass-btn px-5 py-3 bg-lime-300 text-black font-bold">Finish early →</button>
            </div>
            {state.judgeMode==='ai' && <p className="text-xs text-white/50 mt-4">The AI evaluates song metadata, not your spoken defense. No microphone is recording.</p>}
          </motion.section>
        )}

        {/* Judging */}
        {stage === 'judge' && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="glass-card-elevated p-4 sm:p-6"
          >
            {state.roundWinner !== null ? <div className="text-center"><p className="text-lime-300 font-bold text-sm uppercase tracking-widest">Round result final</p><p className="text-white/70 my-3">This round has already been scored.</p>{state.judgeMode==='ai'&&verdict&&<div className="text-left mb-4"><AiJudgePanel judging={false} verdict={verdict} error={null} player1Name={state.player1.name} player2Name={state.player2.name} onAward={()=>{}} readOnly /></div>}<button onClick={()=>onJump('winner')} className="glass-btn w-full bg-lime-300 text-black py-4 font-black">View result →</button></div> : <>
            {state.judgeMode === 'ai' && (
              <AiJudgePanel
                judging={judging}
                verdict={verdict}
                error={judgeError}
                player1Name={state.player1.name}
                player2Name={state.player2.name}
                onAward={onAward}
              />
            )}
            {state.judgeMode === 'human' && (
              <HumanJudgePanel
                player1Name={state.player1.name}
                player2Name={state.player2.name}
                onAward={onAward}
              />
            )}
            {state.judgeMode === 'crowd' && (
              <CrowdJudgePanel
                player1Name={state.player1.name}
                player2Name={state.player2.name}
                votes={crowdVotes}
                leader={crowdLeader}
                onVote={key => setState(s=>s.roundWinner!==null||s.reveal.stage!=='judge'?s:({...s,reveal:{...s.reveal,crowdVotes:{...s.reveal.crowdVotes,[key]:s.reveal.crowdVotes[key]+1}}}))}
                onAward={onAward}
              />
            )}
            </>}
          </motion.div>
        )}
      </div>
    </div>
  )
}

/* ─── Song card ─────────────────────────────────────────────────── */
function SongCard({
  pick,
  name,
  label,
  playerKey,
  visible,
  delay,
  spotlight,
  allowPlayback,
  previewStart,
  allowEmbed,
  hostConfirmed,
}: {
  pick: SongPick | null
  name: string
  label: string
  playerKey: PlayerKey
  visible: boolean
  delay: number
  spotlight?: boolean
  allowPlayback: boolean
  previewStart: number
  allowEmbed: boolean
  hostConfirmed: boolean
}) {
  const accent = ACCENTS[playerKey]
  const [embedKey, setEmbedKey] = useState(0)
  const [playing, setPlaying] = useState(false)
  useEffect(()=>{const stop=(e:Event)=>{if((e as CustomEvent).detail!==playerKey)setPlaying(false)};window.addEventListener('song-battle-replay',stop);return()=>window.removeEventListener('song-battle-replay',stop)},[playerKey])

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, rotate: playerKey === 'p1' ? -1.5 : 1.5 }}
      animate={visible ? { opacity: spotlight === false ? 0.55 : 1, y: 0, rotate: 0 } : {}}
      transition={{ duration: 0.45, delay }}
      className={`rounded-2xl overflow-hidden ${spotlight===true ? "ring-2 ring-lime-300/80 shadow-xl" : ""}`}
      style={{ background: 'rgba(255,255,255,0.04)', border: accent.border }}
    >
      <div className="px-3 sm:px-4 py-3 flex items-center gap-2">
        <div className={`w-6 h-6 rounded-full ${accent.soft} ${accent.ring} border flex items-center justify-center shrink-0`}>
          <span className={`text-[10px] font-bold ${accent.text}`}>
            {playerKey === 'p1' ? '1' : '2'}
          </span>
        </div>
        <div className="min-w-0">
          <div className="text-[9px] uppercase tracking-[0.15em] text-white/30">{label}</div>
          <div className={`text-xs font-bold ${accent.text} truncate`}>{name}</div>
        </div>
        {spotlight===true && <span className="ml-auto text-[10px] font-bold text-lime-300 uppercase">Speaking now</span>}
      </div>

      <div className="px-3 sm:px-4 pb-3">
        <div className="font-display text-sm sm:text-lg font-bold text-white/90 break-words leading-tight mb-2 min-h-[2.5rem]">
          {visible ? pick?.title || '(no pick)' : '???'}
        </div>
        {visible && pick?.artist && (
          <div className="text-[11px] text-white/45 truncate mb-2">{pick.artist}</div>
        )}

        {visible && (allowEmbed && (pick?.thumbnail || (pick?.videoId && allowPlayback))) ? <div className="relative rounded-lg overflow-hidden bg-black/40 aspect-video">
          {visible && pick?.videoId && playing && allowPlayback && allowEmbed ? (
            <iframe
              key={`${pick.videoId}-${embedKey}`}
              width="100%"
              height="100%"
              src={`https://www.youtube.com/embed/${pick.videoId}?autoplay=0&rel=0&playsinline=1&start=${Math.floor(previewStart)}`}
              title={`${name} pick`}
              frameBorder="0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="absolute inset-0"
            />
          ) : (
            <>
              {visible && pick?.thumbnail && (
                <img src={pick.thumbnail} alt="" className="absolute inset-0 w-full h-full object-cover opacity-70" />
              )}
              {visible && pick?.videoId && allowPlayback && allowEmbed && (
                <button
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('song-battle-replay',{detail:playerKey}))
                    setEmbedKey(k => k + 1)
                    setPlaying(true)
                  }}
                  className="absolute inset-0 flex items-center justify-center"
                  aria-label={`Play ${pick.title}`}
                >
                  <span className="w-11 h-11 rounded-full bg-white/90 text-black flex items-center justify-center text-sm pl-0.5">
                    ▶
                  </span>
                </button>
              )}
            </>
          )}
        </div> : visible && <p className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white/60"><span aria-hidden="true">♫</span>{!pick?.videoId ? 'No in-app video linked' : hostConfirmed ? 'External playback' : !allowEmbed ? 'Embedded playback unavailable' : 'Playback paused for defense'}</p>}
        {hostConfirmed && <p className="mt-2 text-xs text-amber-200/80">Host confirmed external preview; not game-verified.</p>}
        {visible && pick?.videoId && allowPlayback && (
          <a
            href={`https://www.youtube.com/watch?v=${pick.videoId}&t=${Math.floor(previewStart)}s`}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-[10px] uppercase tracking-[0.12em] text-white/35 hover:text-white/70"
          >
            Open on YouTube
          </a>
        )}
      </div>
    </motion.div>
  )
}

/* ─── Human judge ───────────────────────────────────────────────── */
function HumanJudgePanel({
  player1Name,
  player2Name,
  onAward,
}: {
  player1Name: string
  player2Name: string
  onAward: (winner: RoundWinner) => void
}) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.2em] text-white/30 text-center mb-3">
        Judge&apos;s Decision
      </div>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <AwardButton label={player1Name} accent="p1" onClick={() => onAward('p1')} large />
        <AwardButton label={player2Name} accent="p2" onClick={() => onAward('p2')} large />
      </div>
      <button
        onClick={() => onAward('tie')}
        className="w-full glass-btn py-3 text-sm bg-white/[0.04] border border-white/[0.08] text-white/50 hover:bg-white/[0.08]"
      >
        Tie — no points
      </button>
    </div>
  )
}

/* ─── Crowd judge ───────────────────────────────────────────────── */
function CrowdJudgePanel({
  player1Name,
  player2Name,
  votes,
  leader,
  onVote,
  onAward,
}: {
  player1Name: string
  player2Name: string
  votes: Record<PlayerKey, number>
  leader: PlayerKey | null
  onVote: (key: PlayerKey) => void
  onAward: (winner: RoundWinner) => void
}) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.2em] text-white/30 text-center mb-1">
        Crowd Vote
      </div>
      <p className="text-[11px] text-white/35 text-center mb-4">
        Tap a side for every vote. The host counts.
      </p>

      <div className="grid grid-cols-2 gap-3 mb-4">
        {(['p1', 'p2'] as PlayerKey[]).map(key => {
          const accent = ACCENTS[key]
          const count = votes[key]
          const isLeader = leader === key
          return (
            <motion.button
              key={key}
              whileTap={{ scale: 0.96 }}
              onClick={() => onVote(key)}
              className={`rounded-2xl p-4 text-center border transition-colors ${
                isLeader
                  ? `${accent.soft} ${accent.ring}`
                  : 'bg-white/[0.03] border border-white/[0.06]'
              }`}
            >
              <div className={`text-[10px] uppercase tracking-[0.15em] ${accent.text} mb-1`}>
                {key === 'p1' ? 'Song A' : 'Song B'}
              </div>
              <div className="text-[11px] text-white/40 mb-2 truncate">
                {key === 'p1' ? player1Name : player2Name}
              </div>
              <div className="font-display text-4xl font-bold text-white tabular-nums">{count}</div>
              <div className="text-[10px] text-white/30 mt-1">votes</div>
            </motion.button>
          )
        })}
      </div>

      <button
        onClick={() => leader && onAward(leader)}
        disabled={!leader}
        className="glass-btn w-full py-4 text-base bg-lime-300 text-[#10170c] font-black disabled:bg-gray-700 disabled:text-white disabled:shadow-none"
      >
        {leader ? `Award the crowd — ${leader === 'p1' ? player1Name : player2Name}` : 'Dead heat — no winner'}
      </button>
      <button
        onClick={() => onAward('tie')}
        className="mt-2 w-full glass-btn py-3 text-sm bg-white/[0.04] border border-white/[0.08] text-white/50 hover:bg-white/[0.08]"
      >
        Tie — no points
      </button>
    </div>
  )
}

/* ─── Shared bits ───────────────────────────────────────────────── */
function AwardButton({
  label,
  accent,
  badge,
  onClick,
  large,
}: {
  label: string
  accent: PlayerKey
  badge?: string
  onClick: () => void
  large?: boolean
}) {
  const a = ACCENTS[accent]
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      whileHover={{ scale: 1.01 }}
      onClick={onClick}
      className={`glass-btn py-4 ${large ? 'text-lg' : 'text-base'} font-bold ${a.text} ${
        accent === 'p1'
          ? 'bg-blue-500/15 border border-blue-500/25 hover:bg-blue-500/25'
          : 'bg-pink-500/15 border border-pink-500/25 hover:bg-pink-500/25'
      }`}
    >
      <span className="block truncate">{label}</span>
      {badge && (
        <span className="block text-[9px] uppercase tracking-[0.15em] text-amber-300 mt-1">
          {badge}
        </span>
      )}
    </motion.button>
  )
}
