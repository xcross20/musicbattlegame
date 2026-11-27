export type Phase = 'setup' | 'prompt' | 'pick' | 'reveal' | 'winner'
export type JudgeMode = 'ai' | 'human' | 'crowd'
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
}

export interface PlayerState {
  name: string
  points: number
}

export interface LifelineFlags {
  timeOut: Record<PlayerKey, boolean>
  songSwap: Record<PlayerKey, boolean>
  doubleDown: Record<PlayerKey, boolean>
}

export interface AiVerdict {
  song1Score: number
  song2Score: number
  winner: 'song1' | 'song2' | 'tie'
  reason: string
}

export const PICK_SECONDS = 30
export const DEFEND_SECONDS = 15
export const TIME_OUT_BONUS = 15
