import type { SongPick } from '../types'
import { isAiVerdict, type AiVerdict } from '../judgeTypes'

export interface SongResult {
  videoId: string
  title: string
  artist: string
  thumbnail: string
  year?: number
  embeddability?: 'eligible' | 'unknown'
  durationSeconds?: number
}

export const normalizeSongQuery = (query: string) => query.trim().replace(/\s+/g, ' ')
export const songEmbeddingLabel = (song: Pick<SongResult, 'embeddability'>) =>
  song.embeddability === 'eligible' ? 'Embedding allowed' : 'Playback not checked'

// Prefer metadata-eligible versions; within each group preserve provider rank.
export const rankSongResults = (results: SongResult[]): SongResult[] => [
  ...results.filter(song => song.embeddability === 'eligible'),
  ...results.filter(song => song.embeddability !== 'eligible'),
]

export async function searchSongs(query: string, signal?: AbortSignal, options?: { alternatives?: boolean }): Promise<SongResult[]> {
  const clean = normalizeSongQuery(query)
  if (clean.length < 2 || clean.length > 160) return []
  const res = await fetch(`/api/search?q=${encodeURIComponent(clean)}${options?.alternatives ? '&alternatives=1' : ''}`, { signal })
  if (!res.ok) throw new Error(res.status === 429 ? 'Search is temporarily busy' : 'Song search is unavailable')
  const data: unknown = await res.json()
  if (!Array.isArray(data)) throw new Error('Invalid search response')
  const seen = new Set<string>()
  return data.flatMap((item): SongResult[] => {
    if (!item || typeof item !== 'object' || typeof item.videoId !== 'string' ||
        !/^[A-Za-z0-9_-]{11}$/.test(item.videoId) || seen.has(item.videoId) ||
        typeof item.title !== 'string' || !item.title.trim() ||
        typeof item.artist !== 'string' || typeof item.thumbnail !== 'string') return []
    seen.add(item.videoId)
    return [{
      videoId: item.videoId,
      title: item.title.slice(0, 240),
      artist: item.artist.slice(0, 240),
      thumbnail: item.thumbnail,
      ...(Number.isInteger(item.year) && item.year >= 1000 && item.year <= 2100 ? { year: item.year } : {}),
      embeddability: item.embeddability === 'eligible' ? 'eligible' : 'unknown',
      ...(typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0
        ? { durationSeconds: Math.round(item.durationSeconds) } : {}),
    }]
  }).slice(0, 8)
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
  if (!isAiVerdict(data)) throw new Error('Invalid judging response')
  return data
  } finally { clearTimeout(timer) }
}

export function pickLabel(pick: SongPick | null): string {
  if (!pick) return '(no pick)'
  return pick.artist ? `${pick.title} — ${pick.artist}` : pick.title
}
