export type Phase = 'home' | 'setup' | 'prompt' | 'pick' | 'reveal' | 'winner'
export type JudgeMode = 'ai' | 'human' | 'crowd'
export type CategoryMode = 'single' | 'rotation'
export type PlayerKey = 'p1' | 'p2'
export type PromptKind = 'situation' | 'era' | 'mood' | 'genre'
export type RoundWinner = 'p1' | 'p2' | 'tie'

export interface Prompt {
  id: string
  text: string
  kind: PromptKind
  /** Inclusive release-year window. Only set for factual "era" prompts. */
  yearFrom?: number
  yearTo?: number
  /** One line of guidance for the judge. Optional. */
  hint?: string
}

export interface SongPick {
  title: string
  artist: string
  videoId: string
  thumbnail: string
  year?: number
  embeddability?: 'eligible' | 'unknown'
  durationSeconds?: number
}

export type PlaybackFailureReason = 'restricted' | 'not-found' | 'client-identity' | 'invalid' | 'player' | 'network' | 'stalled'
export interface PlaybackFailure { reason: PlaybackFailureReason; code?: number }
export interface PlayerState {
  name: string
  points: number
}

export interface LifelineFlags {
  timeOut: Record<PlayerKey, boolean>
  songSwap: Record<PlayerKey, boolean>
  doubleDown: Record<PlayerKey, boolean>
  phoneFriend: Record<PlayerKey, boolean>
  categoryVeto: Record<PlayerKey, boolean>
  crowdHype: Record<PlayerKey, boolean>
  judgesClue: Record<PlayerKey, boolean>
}

export type { AiVerdict } from './judgeTypes'

export const PICK_SECONDS = 30
export const DEFEND_SECONDS = 30
export const TIME_OUT_BONUS = 30
