import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import SceneBackground from './SceneBackground'
import Countdown from './Countdown'
import GameNav from './GameNav'
import { judgeWithAi } from '../lib/api'
import type { GameState } from '../App'
import type { AiVerdict, Phase, PlayerKey, RoundWinner, SongPick } from '../types'
import { DEFEND_SECONDS } from '../types'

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
}: {
  state: GameState
  onAward: (winner: RoundWinner) => void
  onJump: (phase: Phase) => void
}) {
  const [stage, setStage] = useState<'reveal' | 'defend' | 'judge'>(state.roundWinner!==null?'judge':'reveal')
  const [solo,setSolo]=useState<PlayerKey>('p1')
  const [seconds,setSeconds]=useState(30)
  const [attempt,setAttempt]=useState(0)
  const soloPick=state.picks[solo]
  const advance=()=>{
    if(solo==='p1'){setSolo('p2');setSeconds(30);setAttempt(0)}
    else if(state.defenseEnabled){setDefendDeadline(Date.now()+DEFEND_SECONDS*1000);setStage('defend')}
    else setStage('judge')
  }
  useEffect(()=>{
    if(stage!=='reveal'||!soloPick?.videoId)return
    const id=setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000)
    return ()=>clearInterval(id)
  },[stage,solo,soloPick?.videoId,attempt])
  useEffect(()=>{if(stage==='reveal'&&seconds===0)advance()},[seconds,stage])
  const [defendDeadline, setDefendDeadline] = useState(() => Date.now() + DEFEND_SECONDS * 1000)
  const [verdict, setVerdict] = useState<AiVerdict | null>(null)
  const [judgeError, setJudgeError] = useState<string | null>(null)
  const [judging, setJudging] = useState(false)
  const [crowdVotes, setCrowdVotes] = useState<Record<PlayerKey, number>>({ p1: 0, p2: 0 })
  const requestedRef = useRef(false)

  const song1 = state.picks.p1
  const song2 = state.picks.p2

  /* AI judging starts as soon as the round is revealed so the verdict is
     ready by the time the players have defended their picks. */
  useEffect(() => {
    if (state.judgeMode !== 'ai' || requestedRef.current) return
    requestedRef.current = true
    setJudging(true)
    judgeWithAi({
      promptText: state.prompt.text,
      promptKind: state.prompt.kind,
      yearFrom: state.prompt.yearFrom,
      yearTo: state.prompt.yearTo,
      hint: state.prompt.hint,
      song1: display(song1),
      song2: display(song2),
      song1Year: song1?.year,
      song2Year: song2?.year,
      player1Name: state.player1.name,
      player2Name: state.player2.name,
    })
      .then(setVerdict)
      .catch(err => setJudgeError(err.message || 'AI judge failed'))
      .finally(() => setJudging(false))
  }, [state.judgeMode, state.prompt, song1, song2, state.player1.name, state.player2.name])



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

      <div className="relative z-10 w-full max-w-3xl mx-auto flex-1 flex flex-col justify-center gap-4 p-4 sm:p-6">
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
          <motion.section key={solo} initial={{opacity:0,scale:.9}} animate={{opacity:1,scale:1}} className="text-center p-4 sm:p-8 rounded-2xl border border-white/20 bg-black/30">
            <p className="text-lime-300 font-bold tracking-[.25em] text-xs">THE REVEAL / {solo==='p1'?'01':'02'}</p>
            <h2 className={`font-display text-3xl sm:text-5xl font-black italic mt-3 ${ACCENTS[solo].text}`}>{solo==='p1'?state.player1.name:state.player2.name}</h2>
            <h3 className="text-2xl sm:text-4xl font-black mt-4">{soloPick?.title||'No pick'}</h3><p className="text-white/60 mb-5">{soloPick?.artist}</p>
            {soloPick?.videoId ? <iframe key={solo+attempt} className="w-full max-w-xl mx-auto aspect-video rounded-xl" src={`https://www.youtube.com/embed/${soloPick.videoId}?autoplay=1&rel=0&playsinline=1&end=30`} title="Song preview" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen/>:<p className="py-8 text-white/60">No playable preview found for this pick.</p>}
            {soloPick?.videoId&&<><div className="text-4xl font-black tabular-nums mt-4">{seconds}s</div><div className="h-2 bg-white/10 rounded mt-3"><div className="h-full bg-lime-300 rounded transition-all" style={{width:seconds/30*100+'%'}}/></div><button onClick={()=>{setSeconds(30);setAttempt(a=>a+1)}} className="mt-3 text-sm underline">Restart preview</button><p className="text-xs text-white/50 mt-2">If autoplay is blocked, tap play in the video.</p></>}
            <button onClick={advance} className="mt-5 bg-lime-300 text-black font-black px-6 py-3 rounded-lg">{solo==='p1'?'Next song →':'Compare both songs →'}</button>
          </motion.section>
        )}

        {/* Songs */}
        <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${stage === 'reveal' ? 'hidden' : ''}`}>
          <SongCard
            pick={song1}
            name={state.player1.name}
            label="Song A"
            playerKey="p1"
            visible={stage !== 'reveal'}
            delay={0.1}
          />
          <SongCard
            pick={song2}
            name={state.player2.name}
            label="Song B"
            playerKey="p2"
            visible={stage !== 'reveal'}
            delay={0.25}
          />
        </div>

        {/* Defense */}
        {stage === 'defend' && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.2em] text-amber-300/60 mb-1">
                Defend your pick
              </div>
              <div className="text-sm text-white/60">
                {state.player1.name} and {state.player2.name}, make your case.
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Countdown
                deadline={defendDeadline}
                onEnd={() => setStage('judge')}
                label="Defend"
                tone="amber"
              />
              <button
                onClick={() => setStage('judge')}
                className="glass-btn px-3 py-2 text-xs bg-white/[0.04] border border-white/[0.08] text-white/50 hover:bg-white/[0.08] hover:text-white/80 shrink-0"
              >
                Skip
              </button>
            </div>
          </motion.div>
        )}

        {/* Judging */}
        {stage === 'judge' && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="glass-card-elevated p-4 sm:p-6"
          >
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
                onVote={key => setCrowdVotes(v => ({ ...v, [key]: v[key] + 1 }))}
                onAward={onAward}
              />
            )}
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
}: {
  pick: SongPick | null
  name: string
  label: string
  playerKey: PlayerKey
  visible: boolean
  delay: number
}) {
  const accent = ACCENTS[playerKey]
  const [embedKey, setEmbedKey] = useState(0)
  const [playing, setPlaying] = useState(false)

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, rotate: playerKey === 'p1' ? -1.5 : 1.5 }}
      animate={visible ? { opacity: 1, y: 0, rotate: 0 } : {}}
      transition={{ duration: 0.45, delay }}
      className="rounded-2xl overflow-hidden"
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
      </div>

      <div className="px-3 sm:px-4 pb-3">
        <div className="font-display text-sm sm:text-lg font-bold text-white/90 break-words leading-tight mb-2 min-h-[2.5rem]">
          {visible ? pick?.title || '(no pick)' : '???'}
        </div>
        {visible && pick?.artist && (
          <div className="text-[11px] text-white/45 truncate mb-2">{pick.artist}</div>
        )}

        <div className="relative rounded-lg overflow-hidden bg-black/40 aspect-video">
          {visible && pick?.videoId && playing ? (
            <iframe
              key={`${pick.videoId}-${embedKey}`}
              width="100%"
              height="100%"
              src={`https://www.youtube.com/embed/${pick.videoId}?autoplay=1&rel=0&playsinline=1`}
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
              {visible && pick?.videoId && (
                <button
                  onClick={() => {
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
        </div>
        {visible && pick?.videoId && (
          <a
            href={`https://www.youtube.com/watch?v=${pick.videoId}`}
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

/* ─── AI judge ──────────────────────────────────────────────────── */
function AiJudgePanel({
  judging,
  verdict,
  error,
  player1Name,
  player2Name,
  onAward,
}: {
  judging: boolean
  verdict: AiVerdict | null
  error: string | null
  player1Name: string
  player2Name: string
  onAward: (winner: RoundWinner) => void
}) {
  if (judging) {
    return (
      <div className="text-center py-8">
        <div className="w-9 h-9 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mx-auto mb-4" />
        <div className="text-sm text-white/50">AI Judge is weighing the two picks…</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="text-center py-6">
        <div className="text-sm text-red-300/80 mb-4">{error}</div>
        <p className="text-xs text-white/35">Pick a winner by hand.</p>
        <div className="grid grid-cols-2 gap-2 mt-4">
          <AwardButton label={player1Name} accent="p1" onClick={() => onAward('p1')} />
          <AwardButton label={player2Name} accent="p2" onClick={() => onAward('p2')} />
        </div>
      </div>
    )
  }

  if (!verdict) {
    return <div className="text-center py-8 text-sm text-white/40">Waiting for the verdict…</div>
  }

  const aiPick = verdict.winner === 'song1' ? 'p1' : verdict.winner === 'song2' ? 'p2' : null

  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.2em] text-white/30 text-center mb-3">
        AI Verdict
      </div>

      <div className="grid grid-cols-2 gap-3 mb-4">
        <ScoreBox
          name={player1Name}
          score={verdict.song1Score}
          accent="p1"
          isWinner={aiPick === 'p1'}
        />
        <ScoreBox
          name={player2Name}
          score={verdict.song2Score}
          accent="p2"
          isWinner={aiPick === 'p2'}
        />
      </div>

      {verdict.reason && (
        <div className="rounded-xl p-3.5 bg-white/[0.03] border border-white/[0.06] text-sm text-white/70 mb-4 leading-relaxed">
          {verdict.reason}
        </div>
      )}

      <div className="text-[10px] uppercase tracking-[0.15em] text-white/30 text-center mb-2">
        Award the round
      </div>
      <div className="grid grid-cols-2 gap-2">
        <AwardButton
          label="Song A"
          accent="p1"
          badge={aiPick === 'p1' ? 'AI PICK' : undefined}
          onClick={() => onAward('p1')}
        />
        <AwardButton
          label="Song B"
          accent="p2"
          badge={aiPick === 'p2' ? 'AI PICK' : undefined}
          onClick={() => onAward('p2')}
        />
      </div>
      {aiPick === null && (
        <button
          onClick={() => onAward('tie')}
          className="mt-2 w-full glass-btn py-3 text-sm bg-white/[0.04] border border-white/[0.08] text-white/50 hover:bg-white/[0.08]"
        >
          Tie — no points
        </button>
      )}
    </div>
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
        className="glass-btn w-full py-4 text-base bg-gradient-to-r from-emerald-600 to-teal-600 text-white disabled:from-gray-700 disabled:to-gray-700 disabled:shadow-none"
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
function ScoreBox({
  name,
  score,
  accent,
  isWinner,
}: {
  name: string
  score: number
  accent: PlayerKey
  isWinner: boolean
}) {
  const a = ACCENTS[accent]
  return (
    <div
      className={`rounded-xl p-4 text-center border ${a.soft} ${a.ring} ${
        isWinner ? 'ring-2 ring-amber-300/50' : ''
      }`}
    >
      <div className="text-[10px] uppercase tracking-[0.15em] text-white/40 mb-1 truncate">
        {name}
      </div>
      <div className={`font-display text-4xl font-bold ${a.text}`}>{score}</div>
      {isWinner && (
        <div className="text-[9px] uppercase tracking-[0.15em] text-amber-300 mt-1">AI pick</div>
      )}
    </div>
  )
}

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
