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
  return Array.isArray(data) ? data.filter((item): item is SongResult =>
    !!item && /^[A-Za-z0-9_-]{11}$/.test(item.videoId) && typeof item.title === 'string' &&
    typeof item.artist === 'string' && typeof item.thumbnail === 'string').slice(0, 8) : []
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
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 35000)
  try {
  const res = await fetch('/api/ai-judge', {
    method: 'POST',
    signal: controller.signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.error || 'AI judge is unavailable')
  }
  const validScore = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
  if (!data || !validScore(data.song1Score) || !validScore(data.song2Score) ||
      !['song1','song2','tie'].includes(data.winner) || typeof data.reason !== 'string') {
    throw new Error('Invalid judging response')
  }
  return data as AiVerdict
  } finally { clearTimeout(timer) }
}

export function pickLabel(pick: SongPick | null): string {
  if (!pick) return '(no pick)'
  return pick.artist ? `${pick.title} — ${pick.artist}` : pick.title
}
