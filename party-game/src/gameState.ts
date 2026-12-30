import { categoryLibrary, isUsedPrompt } from './lib/categoryLibrary'
import { PREVIEW_START_SECONDS, previewStartForDuration } from './lib/playback'
import { sameManualSelection, sameRecording, safeSources, preparedRecently } from './lib/smartPlayback'
import type { SongResult } from './lib/api'
import { isAiVerdict, matchesJudgeProfile } from './judgeTypes'
import type { AiVerdict, JudgeMode, CategoryMode, LifelineFlags, Phase, PlayerKey, PlayerState, Prompt, RoundWinner, SongPick, PlaybackFailure, PlaybackFailureReason } from './types'
import { DEFEND_SECONDS, PICK_SECONDS, TIME_OUT_BONUS } from './types'

export interface Draft { query: string; selected: SongPick | null }
export interface SoloProgress {
  remaining: number
  position: number
  startPosition: number
  skipped: boolean
  // Playback recovery is distinct from the locked song identity and AI verdict.
  videoId?: string
  thumbnail?: string
  embeddability?: 'eligible' | 'unknown'
  durationSeconds?: number
  failure: PlaybackFailure | null
  failedVideoIds: string[]
  attempt: number
  mode: 'embed' | 'external'
  manualDeadline: number | null
  manualConfirmed: boolean
  sources?: SongResult[]
  preparedAt?: number
  preparationRetries?: number
  autoSwitches?: number
}
export interface RevealProgress {
  stage: 'reveal' | 'matchup' | 'defend' | 'judge'
  solo: PlayerKey
  playback: Record<PlayerKey, SoloProgress>
  defendDeadline: number | null
  defender: PlayerKey
  defended: Record<PlayerKey, boolean>
  verdict: AiVerdict | null
  judgeError: string | null
  crowdVotes: Record<PlayerKey, number>
}
export interface GameState {
  schemaVersion: 2
  gameId: string | null
  phase: Phase
  player1: PlayerState
  player2: PlayerState
  judgeMode: JudgeMode
  targetPoints: number
  categoryMode: CategoryMode
  defenseEnabled: boolean
  round: number
  prompt: Prompt
  promptSelected: boolean
  categoryLocked: boolean
  usedPromptIds: string[]
  picks: Record<PlayerKey, SongPick | null>
  locked: Record<PlayerKey, boolean>
  drafts: Record<PlayerKey, Draft>
  pickDeadline: number | null
  revealStarted: boolean
  lifelineNotes: Record<PlayerKey, string[]>
  lifelines: LifelineFlags
  doubled: Record<PlayerKey, boolean>
  reveal: RevealProgress
  roundWinner: RoundWinner | null
  champion: PlayerKey | null
}
export interface GameConfig {
  player1Name: string
  player2Name: string
  judgeMode: JudgeMode
  targetPoints: number
  categoryMode: CategoryMode
  defenseEnabled: boolean
}
const placeholder: Prompt = { id: 'none', text: 'Pick a category', kind: 'mood' }
export const STORAGE_KEY = 'song-battle-v2'
const blank = (): Draft => ({ query: '', selected: null })
export const firstReveal = (round: number): PlayerKey => round % 2 === 1 ? 'p1' : 'p2'
export const other = (key: PlayerKey): PlayerKey => key === 'p1' ? 'p2' : 'p1'
const solo = (): SoloProgress => ({
  remaining: 30, position: PREVIEW_START_SECONDS, startPosition: PREVIEW_START_SECONDS, skipped: false,
  failure: null, failedVideoIds: [], attempt: 0, mode: 'embed', manualDeadline: null, manualConfirmed: false
})
const newReveal = (round: number): RevealProgress => ({
  stage: 'reveal', solo: firstReveal(round), playback: { p1: solo(), p2: solo() },
  defendDeadline: null, defender: firstReveal(round), defended: { p1: false, p2: false }, verdict: null, judgeError: null, crowdVotes: { p1: 0, p2: 0 },
})
const both = (): Record<PlayerKey, boolean> => ({ p1: true, p2: true })
const freshLifelines = (): LifelineFlags => ({
  timeOut: both(), songSwap: both(), doubleDown: both(), phoneFriend: both(),
  categoryVeto: both(), crowdHype: both(), judgesClue: both(),
})
export function freshGame(): GameState {
  return {
    schemaVersion: 2, gameId: null, phase: 'home', player1: { name: 'Player 1', points: 0 },
    player2: { name: 'Player 2', points: 0 }, judgeMode: 'ai', targetPoints: 2, categoryMode: 'rotation',
    defenseEnabled: true, round: 1, prompt: placeholder, promptSelected: false,
    categoryLocked: false, usedPromptIds: [], picks: { p1: null, p2: null },
    locked: { p1: false, p2: false }, drafts: { p1: blank(), p2: blank() }, pickDeadline: null, revealStarted: false, lifelineNotes: { p1: [], p2: [] },
    lifelines: freshLifelines(),
    doubled: { p1: false, p2: false }, reveal: newReveal(1), roundWinner: null, champion: null,
  }
}
export function makeGame(config: GameConfig): GameState {
  return { ...freshGame(), gameId: globalThis.crypto?.randomUUID?.() ?? String(Date.now()),
    phase: 'prompt', player1: { name: config.player1Name, points: 0 }, player2: { name: config.player2Name, points: 0 },
    judgeMode: config.judgeMode, targetPoints: config.targetPoints, categoryMode: config.categoryMode === 'single' ? 'single' : 'rotation', defenseEnabled: config.defenseEnabled }
}
export const phases: Phase[] = ['home','setup','prompt','pick','reveal','winner']
export function furthest(s: GameState): Phase {
  if (!s.gameId) return 'setup'
  if (s.roundWinner !== null) return 'winner'
  if (s.locked.p1 && s.locked.p2 && s.revealStarted) return 'reveal'
  if (s.categoryLocked) return 'pick'
  return 'prompt'
}
export function canVisit(s: GameState, phase: unknown): phase is Phase {
  return phases.includes(phase as Phase) && phases.indexOf(phase as Phase) <= phases.indexOf(furthest(s))
}
export function navigate(s: GameState, phase: Phase): GameState {
  return canVisit(s, phase) && s.phase !== phase ? { ...s, phase } : s
}
export function restoreGame(raw: string | null): GameState {
  try {
    const saved = JSON.parse(raw || 'null')
    if (!saved || !phases.includes(saved.phase) || !saved.player1 || !saved.player2 ||
      !saved.prompt || !saved.locked || !saved.picks || !saved.lifelines ||
      !Number.isInteger(saved.round) || saved.round < 1) return freshGame()
    const base = freshGame()
    const legacy = !Object.prototype.hasOwnProperty.call(saved, 'gameId')
    const result: GameState = { ...base, ...saved,
      gameId: legacy && ((saved.phase !== 'setup' && saved.phase !== 'home') || saved.promptSelected || saved.round > 1) ? 'migrated-' + Date.now() : saved.gameId ?? null,
      categoryLocked: saved.categoryLocked ?? (saved.phase === 'pick' || saved.locked.p1 || saved.locked.p2),
      schemaVersion: 2,
      // V2.3 sessions default to their original rotating-category behavior.
      categoryMode: saved.categoryMode === 'single' ? 'single' : 'rotation',
      lifelines: { ...freshLifelines(), ...saved.lifelines },
      revealStarted: saved.revealStarted ?? (saved.locked.p1 && saved.locked.p2),
      reveal: { ...newReveal(saved.round), ...saved.reveal },
    }
    if (saved.schemaVersion !== 2) {
      // Preserve completed or partial previews from old sessions, but begin any
      // entirely unplayed selection at the new 1:30 offset.
      for (const key of ['p1', 'p2'] as PlayerKey[]) {
        const progress = result.reveal.playback[key]
        if (progress.remaining === 30 && progress.position === 0 && !progress.skipped)
          result.reveal.playback[key] = { ...progress, position: PREVIEW_START_SECONDS }
      }
      if (result.reveal.stage === 'judge') result.reveal.defended = {p1:true,p2:true}
    }
    for (const key of ['p1','p2'] as PlayerKey[]) {
      const progress = {...solo(), ...result.reveal.playback[key]}
      result.reveal.playback[key] = progress
      if (!Number.isFinite(saved.reveal?.playback?.[key]?.startPosition)) {
        const estimated = Math.max(0,progress.position-(30-progress.remaining))
        result.reveal.playback[key] = {...progress,startPosition: estimated}
      }
    }
    if (result.reveal.verdict != null && (!isAiVerdict(result.reveal.verdict) || !matchesJudgeProfile(result.reveal.verdict, result.prompt.kind))) {
      // Do not invent a scorecard from damaged or mismatched saved data.
      // Preserve the independently committed points, picks and round.
      result.reveal = { ...result.reveal, verdict: null, judgeError: 'Saved AI verdict could not be verified. The round and any awarded scores are preserved.' }
    }
    if (result.roundWinner !== null) result.reveal = { ...result.reveal, stage: 'judge' }
    if (!canVisit(result, result.phase)) result.phase = furthest(result)
    return result
  } catch { return freshGame() }
}
export function choosePrompt(s: GameState, prompt: Prompt): GameState {
  if (!s.gameId || s.phase !== 'prompt' || s.categoryLocked || isUsedPrompt(s.usedPromptIds, prompt)) return s
  return { ...s, prompt, promptSelected: true }
}
export function lockCategory(s: GameState): GameState {
  if (!s.gameId || !s.promptSelected) return s
  if (s.categoryLocked) return { ...s, phase: furthest(s) }
  return { ...s, phase: 'pick', categoryLocked: true, usedPromptIds: [...new Set([...s.usedPromptIds, s.prompt.id])] }
}
export const activePlayer = (s: GameState): PlayerKey => s.locked.p1 ? 'p2' : 'p1'
export function startTurn(s: GameState, key: PlayerKey, now = Date.now()): GameState {
  if (s.phase !== 'pick' || !s.categoryLocked || s.locked[key] || activePlayer(s) !== key || s.pickDeadline !== null) return s
  return { ...s, pickDeadline: now + PICK_SECONDS * 1000 }
}
export function changeDraft(s: GameState, key: PlayerKey, draft: Draft): GameState {
  if (s.phase !== 'pick' || s.locked[key] || activePlayer(s) !== key || s.pickDeadline === null) return s
  return { ...s, drafts: { ...s.drafts, [key]: draft } }
}
export function lockPick(s: GameState, key: PlayerKey): GameState {
  if (s.locked[key] || activePlayer(s) !== key || s.pickDeadline === null || s.roundWinner !== null) return s
  const draft = s.drafts[key]
  const pick: SongPick = draft.selected ?? { title: draft.query.trim() || '(no pick)', artist: '', videoId: '', thumbnail: '' }
  return { ...s,
    reveal: {...s.reveal, playback:{...s.reveal.playback,[key]:solo()}},
    picks: { ...s.picks, [key]: pick }, locked: { ...s.locked, [key]: true }, pickDeadline: null }
}
export function beginReveal(s: GameState): GameState {
  if (s.phase !== 'pick' || s.revealStarted || !s.locked.p1 || !s.locked.p2 || s.roundWinner !== null) return s
  return { ...s, phase: 'reveal', revealStarted: true }
}
function useFlag(s: GameState, key: PlayerKey, kind: keyof LifelineFlags, note: string): GameState {
  return { ...s, lifelines: { ...s.lifelines, [kind]: { ...s.lifelines[kind], [key]: false } },
    lifelineNotes: { ...s.lifelineNotes, [key]: [...s.lifelineNotes[key], note] } }
}
function clue(prompt: Prompt): string {
  if (prompt.kind === 'era') return `Check the original release date${prompt.yearFrom ? ` (${prompt.yearFrom}–${prompt.yearTo})` : ''}; a title that merely evokes the period isn't enough. ${prompt.hint ?? ''}`.trim()
  if (prompt.kind === 'genre') return `Prioritize a track genuinely recognized as this genre, not merely an artist associated with it. ${prompt.hint ?? ''}`.trim()
  if (prompt.kind === 'situation') return `Imagine the exact scene. Choose a track whose mood, theme and energy work as its soundtrack. ${prompt.hint ?? ''}`.trim()
  return `Choose for the specific feeling the prompt evokes, weighing the track's atmosphere and theme before fame. ${prompt.hint ?? ''}`.trim()
}
export function consumeLifeline(s: GameState, key: PlayerKey, kind: keyof LifelineFlags, now = Date.now()): GameState {
  if (s.phase !== 'pick' || s.revealStarted || s.locked[key] || activePlayer(s) !== key || s.pickDeadline === null || s.pickDeadline <= now || !s.lifelines[kind][key]) return s
  switch (kind) {
    case 'timeOut': return { ...useFlag(s,key,kind,'Time-Out: +30 seconds.'), pickDeadline: s.pickDeadline + TIME_OUT_BONUS * 1000 }
    case 'doubleDown': return { ...useFlag(s,key,kind,'Double Down: earn 2 points if you win.'), doubled: { ...s.doubled, [key]: true } }
    case 'phoneFriend': return useFlag(s,key,kind,'Phone-a-Friend: ask someone for a song suggestion now; your clock continues. No automatic call.')
    case 'crowdHype': return { ...useFlag(s,key,kind,'Crowd Hype: +15 seconds for audience support.'), pickDeadline: s.pickDeadline + 15000 }
    case 'judgesClue': return useFlag(s,key,kind,clue(s.prompt))
    case 'songSwap':
      if (!s.drafts[key].query.trim() && !s.drafts[key].selected) return s
      return { ...useFlag(s,key,kind,'Song Swap: replace your pick before revealing.'), drafts: { ...s.drafts, [key]: blank() }, pickDeadline: Math.max(s.pickDeadline,now + PICK_SECONDS*1000) }
    default: return s
  }
}
export function swapLockedPick(s: GameState, key: PlayerKey): GameState {
  if (s.phase !== 'pick' || s.revealStarted || !s.locked.p1 || !s.locked.p2 || !s.lifelines.songSwap[key]) return s
  const revised = useFlag(s,key,'songSwap','Song Swap: select a replacement in a fresh 30-second turn.')
  return { ...revised, picks: { ...s.picks, [key]: null }, locked: { ...s.locked, [key]: false },
    drafts: { ...s.drafts, [key]: blank() }, reveal:{...s.reveal,playback:{...s.reveal.playback,[key]:solo()}}, pickDeadline: null }
}
export function vetoCategory(s: GameState, key: PlayerKey, random = Math.random()): GameState {
  if (s.phase !== 'prompt' || s.categoryLocked || !s.promptSelected || !s.lifelines.categoryVeto[key]) return s
  const blocked = [...new Set([...s.usedPromptIds,s.prompt.id])]
  const eligible = categoryLibrary.filter(p=>!isUsedPrompt(blocked,p))
  if (!eligible.length) return s
  const next = eligible[Math.max(0,Math.min(eligible.length-1,Math.floor(random*eligible.length)))]
  const revised = useFlag(s,key,'categoryVeto','Category Veto: a new category was drawn.')
  return { ...revised, prompt: next, promptSelected: true, usedPromptIds: blocked }
}
export const roundToken = (s: GameState) => `${s.gameId}:${s.round}`
const videoPattern = /^[A-Za-z0-9_-]{11}$/
const permanentReasons = new Set<PlaybackFailureReason>(['restricted','not-found','invalid'])
export const canRetryPlayback = (failure: PlaybackFailure | null) => !failure || !permanentReasons.has(failure.reason)
export function playbackPick(s: GameState, key: PlayerKey): SongPick | null {
  const pick = s.picks[key]
  const progress = s.reveal.playback[key]
  if (!pick) return null
  return progress.videoId ? { ...pick, videoId: progress.videoId, thumbnail: progress.thumbnail ?? '',
    embeddability: progress.embeddability, durationSeconds: progress.durationSeconds } : pick
}
function activePreview(s: GameState, key: PlayerKey, attempt?: number): boolean {
  return s.phase === 'reveal' && s.reveal.stage === 'reveal' && s.reveal.solo === key && s.roundWinner === null &&
    (attempt === undefined || s.reveal.playback[key].attempt === attempt)
}
function editPlayback(s: GameState, key: PlayerKey, progress: SoloProgress): GameState {
  return {...s, reveal:{...s.reveal, playback:{...s.reveal.playback,[key]:progress}}}
}
export function updatePlayback(s: GameState, key: PlayerKey, remaining: number, position: number, attempt?: number): GameState {
  if (!activePreview(s,key,attempt) || !Number.isFinite(remaining) || !Number.isFinite(position)) return s
  const previous = s.reveal.playback[key]
  if (previous.mode!=='embed'||previous.failure) return s
  const next = {...previous, remaining: Math.max(0, Math.min(previous.remaining, remaining)), position: Math.max(0, position), startPosition: previous.remaining === 30 && remaining === 30 ? Math.max(0, position) : previous.startPosition, skipped: false }
  return editPlayback(s,key,next)
}
export function markPlaybackFailure(s: GameState, key: PlayerKey, attempt: number, reason: PlaybackFailureReason, code?: number): GameState {
  if (!activePreview(s,key,attempt)) return s
  const previous = s.reveal.playback[key]
  if(previous.failure||previous.mode!=='embed') return s
  const id=playbackPick(s,key)?.videoId
  const failedVideoIds=id&&videoPattern.test(id)?[...new Set([...previous.failedVideoIds,id])]:previous.failedVideoIds
  return editPlayback(s,key,{...previous, failure:{reason,...(code!==undefined?{code}:{})},failedVideoIds})
}
export function retryPlayback(s: GameState,key:PlayerKey, attempt:number):GameState {
  if(!activePreview(s,key,attempt))return s
  const previous=s.reveal.playback[key]
  if(!previous.failure||!canRetryPlayback(previous.failure)||previous.mode!=='embed')return s
  return editPlayback(s,key,{...previous,failure:null,attempt:previous.attempt+1})
}
export function storePlaybackSources(s:GameState,key:PlayerKey,pick:SongPick,sources:SongResult[],retry=false,now=Date.now()):GameState{
  if(!s.locked[key]||s.picks[key]!==pick||s.roundWinner!==null)return s
  return editPlayback(s,key,{...s.reveal.playback[key],sources:safeSources(pick,sources),preparedAt:now,preparationRetries:(s.reveal.playback[key].preparationRetries??0)+(retry?1:0)})
}
export function replacePlaybackVersion(s:GameState,key:PlayerKey,attempt:number,candidate:SongPick,automatic=false):GameState{
  if(!activePreview(s,key,attempt)||!videoPattern.test(candidate.videoId))return s
  const previous=s.reveal.playback[key]
  const lockedPick=s.picks[key]
  if(!lockedPick||!lockedPick.title.trim()||['(no pick)','no pick'].includes(lockedPick.title.trim().toLowerCase()))return s
  if(!sameManualSelection(lockedPick,candidate))return s
  if(automatic&&(!sameRecording(lockedPick,candidate)||previous.mode!=='embed'||(previous.autoSwitches??0)>=5||
    !preparedRecently(previous.preparedAt)||(!previous.failure&&!!playbackPick(s,key)?.videoId)||
    !!previous.failure&&['network','client-identity'].includes(previous.failure.reason)||
    !safeSources(lockedPick,previous.sources).some(c=>c.videoId===candidate.videoId)))return s
  const existing=playbackPick(s,key)?.videoId
  if(candidate.videoId===existing||previous.failedVideoIds.includes(candidate.videoId)) return s
  // An explicitly chosen alternate upload is playback-only. Never mutate the
  // locked song, its year, player identity, or the AI judgment already requested.
  const elapsed=30-previous.remaining
  const initial=previewStartForDuration(candidate.durationSeconds)
  const position=Math.max(0,Math.min(initial+elapsed,(candidate.durationSeconds??Infinity)-previous.remaining))
  return editPlayback(s,key,{...previous,videoId:candidate.videoId,thumbnail:candidate.thumbnail,
    embeddability:candidate.embeddability,durationSeconds:candidate.durationSeconds,position,startPosition:initial,
    failure:null,mode:'embed',manualDeadline:null,manualConfirmed:false,
    autoSwitches:(previous.autoSwitches??0)+(automatic?1:0),attempt:previous.attempt+1})
}
export function chooseExternalPlayback(s:GameState,key:PlayerKey,attempt:number):GameState{
  if(!activePreview(s,key,attempt))return s
  const prev=s.reveal.playback[key]
  if(prev.mode==='external')return s
  return editPlayback(s,key,{...prev,mode:'external',attempt:prev.attempt+1,manualDeadline:null,manualConfirmed:false})
}
export function returnToEmbed(s:GameState,key:PlayerKey,attempt:number):GameState{
  if(!activePreview(s,key,attempt))return s
  const prev=s.reveal.playback[key]
  if(prev.mode!=='external')return s
  return editPlayback(s,key,{...prev,mode:'embed',attempt:prev.attempt+1,manualDeadline:null,manualConfirmed:false})
}
export function startManualTimer(s:GameState,key:PlayerKey,attempt:number,now=Date.now()):GameState{
  if(!activePreview(s,key,attempt))return s
  const prev=s.reveal.playback[key]
  if(prev.mode!=='external'||prev.manualConfirmed||prev.manualDeadline!==null)return s
  // This is a host-controlled wall clock, not evidence of actual media playback.
  return editPlayback(s,key,{...prev,manualDeadline:now+Math.ceil(prev.remaining*1000)})
}
export function resetManualTimer(s:GameState,key:PlayerKey,attempt:number):GameState{
  if(!activePreview(s,key,attempt))return s
  const prev=s.reveal.playback[key]
  return prev.mode==='external'&&!prev.manualConfirmed?editPlayback(s,key,{...prev,manualDeadline:null}):s
}
export function confirmExternalPlayback(s:GameState,key:PlayerKey,attempt:number,now=Date.now()):GameState{
  if(!activePreview(s,key,attempt))return s
  const prev=s.reveal.playback[key]
  if(prev.mode!=='external'||prev.manualConfirmed||prev.manualDeadline===null||prev.manualDeadline>now)return s
  return advanceReveal(editPlayback(s,key,{...prev,manualConfirmed:true}),key,false,now,attempt)
}
export function advanceReveal(s: GameState, key: PlayerKey, skipped = false, now = Date.now(), attempt?: number): GameState {
  if (!activePreview(s,key,attempt)) return s
  if (!skipped && !s.reveal.playback[key].manualConfirmed && s.reveal.playback[key].remaining > 0.01) return s
  const reveal = { ...s.reveal, playback: { ...s.reveal.playback, [key]: { ...s.reveal.playback[key], skipped } } }
  if (key === firstReveal(s.round)) reveal.solo = other(key)
  else {
    reveal.stage = s.defenseEnabled ? 'matchup' : 'judge'
    reveal.defender = firstReveal(s.round)
    reveal.defendDeadline = null
  }
  return { ...s, reveal }
}
export function beginDefense(s: GameState, now = Date.now()): GameState {
  if (s.phase !== 'reveal' || s.reveal.stage !== 'matchup' || !s.defenseEnabled || s.roundWinner !== null) return s
  return { ...s, reveal: { ...s.reveal, stage: 'defend', defender: firstReveal(s.round), defendDeadline: now+DEFEND_SECONDS*1000 } }
}
export function closeDefense(s: GameState, key: PlayerKey, deadline: number | null, now = Date.now()): GameState {
  if (s.reveal.stage !== 'defend' || s.reveal.defender !== key || s.reveal.defendDeadline !== deadline || s.reveal.defended[key]) return s
  const defended = { ...s.reveal.defended, [key]: true }
  if (defended.p1 && defended.p2)
    return { ...s, reveal: { ...s.reveal, defended, stage: 'judge', defendDeadline: null } }
  return { ...s, reveal: { ...s.reveal, defended, defender: other(key), defendDeadline: now + DEFEND_SECONDS*1000 } }
}
export function recordAward(s: GameState, winner: RoundWinner, token: string): GameState {
  if (roundToken(s) !== token || s.phase !== 'reveal' || !s.locked.p1 || !s.locked.p2 || s.reveal.stage !== 'judge' || s.roundWinner !== null) return s
  const p1 = s.player1.points + (winner === 'p1' ? s.doubled.p1 ? 2 : 1 : 0)
  const p2 = s.player2.points + (winner === 'p2' ? s.doubled.p2 ? 2 : 1 : 0)
  return { ...s, phase: 'winner', roundWinner: winner,
    champion: p1 >= s.targetPoints ? 'p1' : p2 >= s.targetPoints ? 'p2' : null,
    player1: { ...s.player1, points: p1 }, player2: { ...s.player2, points: p2 } }
}
export function nextRound(s: GameState, token: string): GameState {
  if (roundToken(s) !== token || s.phase !== 'winner' || s.roundWinner === null || s.champion !== null) return s
  const fresh = freshGame()
  const single = s.categoryMode === 'single'
  // A fixed category stays locked for the entire match; skip the board after
  // round one. Per-category lifelines only replenish when a category changes.
  return { ...s, phase: single ? 'pick' : 'prompt', round: s.round + 1,
    prompt: single ? s.prompt : fresh.prompt, promptSelected: single, categoryLocked: single,
    picks: fresh.picks, locked: fresh.locked, drafts: fresh.drafts, pickDeadline: null, revealStarted: false,
    lifelineNotes: fresh.lifelineNotes, lifelines: single ? s.lifelines : { ...s.lifelines, timeOut: both(), crowdHype: both() },
    doubled: fresh.doubled, reveal: newReveal(s.round + 1), roundWinner: null, champion: null }
}
