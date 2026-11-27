import type { AiVerdict, SongPick } from '../types'

export interface SongResult {
  videoId: string
  title: string
  artist: string
  thumbnail: string
  year?: number
}

export async function searchSongs(query: string, signal?: AbortSignal): Promise<SongResult[]> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal })
  if (!res.ok) return []
  const data = await res.json()
  return Array.isArray(data) ? data : []
}

export interface JudgeRequest {
  promptText: string
  promptKind: string
  yearFrom?: number
  yearTo?: number
  hint?: string
  song1: string
  song2: string
  song1Year?: number
  song2Year?: number
  player1Name: string
  player2Name: string
}

export async function judgeWithAi(payload: JudgeRequest): Promise<AiVerdict> {
  const res = await fetch('/api/ai-judge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.error || 'AI judge is unavailable')
  }
  return data as AiVerdict
}

export function pickLabel(pick: SongPick | null): string {
  if (!pick) return '(no pick)'
  return pick.artist ? `${pick.title} — ${pick.artist}` : pick.title
}
