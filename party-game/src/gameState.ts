import { isUsedPrompt } from './lib/categoryLibrary'
import type { AiVerdict, JudgeMode, LifelineFlags, Phase, PlayerKey, PlayerState, Prompt, RoundWinner, SongPick } from './types'
import { DEFEND_SECONDS, PICK_SECONDS, TIME_OUT_BONUS } from './types'

export interface Draft { query: string; selected: SongPick | null }
export interface SoloProgress { remaining: number; position: number; skipped: boolean }
export interface RevealProgress {
  stage: 'reveal' | 'defend' | 'judge'
  solo: PlayerKey
  playback: Record<PlayerKey, SoloProgress>
  defendDeadline: number | null
  verdict: AiVerdict | null
  judgeError: string | null
  crowdVotes: Record<PlayerKey, number>
}
export interface GameState {
  gameId: string | null
  phase: Phase
  player1: PlayerState
  player2: PlayerState
  judgeMode: JudgeMode
  targetPoints: number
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
  defenseEnabled: boolean
}
const placeholder: Prompt = { id: 'none', text: 'Pick a category', kind: 'mood' }
export const STORAGE_KEY = 'song-battle-v2'
const blank = (): Draft => ({ query: '', selected: null })
export const firstReveal = (round: number): PlayerKey => round % 2 === 1 ? 'p1' : 'p2'
export const other = (key: PlayerKey): PlayerKey => key === 'p1' ? 'p2' : 'p1'
const solo = (): SoloProgress => ({ remaining: 30, position: 0, skipped: false })
const newReveal = (round: number): RevealProgress => ({
  stage: 'reveal', solo: firstReveal(round), playback: { p1: solo(), p2: solo() },
  defendDeadline: null, verdict: null, judgeError: null, crowdVotes: { p1: 0, p2: 0 },
})
export function freshGame(): GameState {
  return {
    gameId: null, phase: 'setup', player1: { name: 'Player 1', points: 0 },
    player2: { name: 'Player 2', points: 0 }, judgeMode: 'ai', targetPoints: 2,
    defenseEnabled: true, round: 1, prompt: placeholder, promptSelected: false,
    categoryLocked: false, usedPromptIds: [], picks: { p1: null, p2: null },
    locked: { p1: false, p2: false }, drafts: { p1: blank(), p2: blank() }, pickDeadline: null,
    lifelines: { timeOut: { p1: true, p2: true }, songSwap: { p1: true, p2: true }, doubleDown: { p1: true, p2: true } },
    doubled: { p1: false, p2: false }, reveal: newReveal(1), roundWinner: null, champion: null,
  }
}
export function makeGame(config: GameConfig): GameState {
  return { ...freshGame(), gameId: globalThis.crypto?.randomUUID?.() ?? String(Date.now()),
    phase: 'prompt', player1: { name: config.player1Name, points: 0 }, player2: { name: config.player2Name, points: 0 },
    judgeMode: config.judgeMode, targetPoints: config.targetPoints, defenseEnabled: config.defenseEnabled }
}
export const phases: Phase[] = ['setup','prompt','pick','reveal','winner']
export function furthest(s: GameState): Phase {
  if (!s.gameId) return 'setup'
  if (s.roundWinner !== null) return 'winner'
  if (s.locked.p1 && s.locked.p2) return 'reveal'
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
      gameId: legacy && (saved.phase !== 'setup' || saved.promptSelected || saved.round > 1) ? 'migrated-' + Date.now() : saved.gameId ?? null,
      categoryLocked: saved.categoryLocked ?? (saved.phase === 'pick' || saved.locked.p1 || saved.locked.p2),
      reveal: { ...newReveal(saved.round), ...saved.reveal },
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
  return { ...s, phase: key === 'p2' && s.phase === 'pick' ? 'reveal' : s.phase,
    picks: { ...s.picks, [key]: pick }, locked: { ...s.locked, [key]: true }, pickDeadline: null }
}
export function consumeLifeline(s: GameState, key: PlayerKey, kind: keyof LifelineFlags, now = Date.now()): GameState {
  if (s.phase !== 'pick' || s.locked[key] || activePlayer(s) !== key || s.pickDeadline === null || s.pickDeadline <= now || !s.lifelines[kind][key]) return s
  return { ...s, lifelines: { ...s.lifelines, [kind]: { ...s.lifelines[kind], [key]: false } },
    pickDeadline: kind === 'timeOut' ? s.pickDeadline + TIME_OUT_BONUS * 1000 : s.pickDeadline,
    doubled: kind === 'doubleDown' ? { ...s.doubled, [key]: true } : s.doubled,
    drafts: kind === 'songSwap' ? { ...s.drafts, [key]: blank() } : s.drafts }
}
export const roundToken = (s: GameState) => `${s.gameId}:${s.round}`
export function updatePlayback(s: GameState, key: PlayerKey, remaining: number, position: number): GameState {
  if (s.reveal.stage !== 'reveal' || s.reveal.solo !== key || s.roundWinner !== null || !Number.isFinite(remaining) || !Number.isFinite(position)) return s
  const previous = s.reveal.playback[key]
  const next = { remaining: Math.max(0, Math.min(previous.remaining, remaining)), position: Math.max(0, position), skipped: false }
  return { ...s, reveal: { ...s.reveal, playback: { ...s.reveal.playback, [key]: next } } }
}
export function advanceReveal(s: GameState, key: PlayerKey, skipped = false, now = Date.now()): GameState {
  if (s.phase !== 'reveal' || s.roundWinner !== null || s.reveal.stage !== 'reveal' || s.reveal.solo !== key) return s
  if (!skipped && s.reveal.playback[key].remaining > 0.01) return s
  const reveal = { ...s.reveal, playback: { ...s.reveal.playback, [key]: { ...s.reveal.playback[key], skipped } } }
  if (key === firstReveal(s.round)) reveal.solo = other(key)
  else {
    reveal.stage = s.defenseEnabled ? 'defend' : 'judge'
    reveal.defendDeadline = s.defenseEnabled ? now + DEFEND_SECONDS * 1000 : null
  }
  return { ...s, reveal }
}
export function closeDefense(s: GameState): GameState {
  return s.reveal.stage === 'defend' ? { ...s, reveal: { ...s.reveal, stage: 'judge' } } : s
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
  return { ...s, phase: 'prompt', round: s.round + 1, prompt: fresh.prompt, promptSelected: false, categoryLocked: false,
    picks: fresh.picks, locked: fresh.locked, drafts: fresh.drafts, pickDeadline: null,
    doubled: fresh.doubled, reveal: newReveal(s.round + 1), roundWinner: null, champion: null }
}
