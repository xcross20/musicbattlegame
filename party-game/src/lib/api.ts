import type { SongPick } from '../types'
import { isAiVerdict, matchesJudgeProfile, type AiVerdict } from '../judgeTypes'

export interface SongResult {
  videoId: string
  title: string
  artist: string
  thumbnail: string
  year?: number
  embeddability?: 'eligible' | 'unknown'
  durationSeconds?: number
  matchQuality?: 'close' | 'variant' | 'other'
}

export const normalizeSongQuery = (query: string) => query.trim().replace(/\s+/g, ' ')
export const songEmbeddingLabel = (song: Pick<SongResult, 'embeddability'>) =>
  song.embeddability === 'eligible' ? 'Metadata eligible · playback unverified' : 'Playback not checked'

// Prefer relevant recordings first, then metadata eligibility; keep server
// order for ties. Older responses without quality still rank eligibility.
const qualityRank = (song: SongResult) => song.matchQuality === 'close' ? 0 : song.matchQuality === 'variant' ? 1 : song.matchQuality === 'other' ? 2 : 0
export const rankSongResults = (results: SongResult[]): SongResult[] => [...results].sort((a,b) =>
  qualityRank(a) - qualityRank(b) ||
  Number(a.durationSeconds !== undefined && a.durationSeconds < 30) - Number(b.durationSeconds !== undefined && b.durationSeconds < 30) ||
  Number(b.embeddability === 'eligible') - Number(a.embeddability === 'eligible'))

export const songMatchLabel = (song: SongResult) => song.matchQuality === 'close' ? 'Strong search match' :
  song.matchQuality === 'variant' ? 'Different version — check recording' :
  song.matchQuality === 'other' ? 'Check title and artist' : ''

// This is a tab-local cooldown, not a global ban on the video. Only actual
// permanent errors from the standard iframe player should populate it.
const REJECTED_KEY = 'song-battle-rejected-uploads'
const MAX_EXCLUSIONS = 32
const TTL_MS = 6 * 60 * 60 * 1000
const validId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id)
function rejectedUploads(): {id:string;expires:number}[] {
  try {
    const parsed:unknown = JSON.parse(sessionStorage.getItem(REJECTED_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(row=>row && validId(row.id) && Number.isFinite(row.expires) && row.expires > Date.now()).slice(-MAX_EXCLUSIONS)
  } catch { return [] }
}
export function rememberRejectedUpload(id: string) {
  if (!validId(id)) return
  try {
    const kept=rejectedUploads()
    if(kept.some(row=>row.id===id))return
    sessionStorage.setItem(REJECTED_KEY, JSON.stringify([...kept,{id,expires:Date.now()+TTL_MS}].slice(-MAX_EXCLUSIONS)))
  } catch { /* storage unavailable; per-preview state still tracks failures */ }
}
export function playbackExclusions(extra: string[] = []): string[] {
  return [...new Set([...rejectedUploads().map(row=>row.id), ...extra.filter(validId)])].slice(-MAX_EXCLUSIONS)
}

export async function searchSongs(query: string, signal?: AbortSignal, options?: { alternatives?: boolean; exclude?: string[] }): Promise<SongResult[]> {
  const clean = normalizeSongQuery(query)
  if (clean.length < 2 || clean.length > 160) return []
  const excluded=playbackExclusions(options?.exclude)
  const params=new URLSearchParams({q:clean})
  if(options?.alternatives)params.set('alternatives','1')
  if(excluded.length)params.set('exclude',excluded.join(','))
  const res = await fetch('/api/search?'+params.toString(), { signal })
  if (!res.ok) throw new Error(res.status === 429 ? 'Search is temporarily busy' : 'Song search is unavailable')
  const data: unknown = await res.json()
  if (!Array.isArray(data)) throw new Error('Invalid search response')
  const seen = new Set<string>()
  return data.flatMap((item): SongResult[] => {
    if (!item || typeof item !== 'object' || typeof item.videoId !== 'string' ||
        !/^[A-Za-z0-9_-]{11}$/.test(item.videoId) || seen.has(item.videoId) || excluded.includes(item.videoId) ||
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
      ...(item.matchQuality === 'close' || item.matchQuality === 'variant' || item.matchQuality === 'other' ? { matchQuality: item.matchQuality } : {}),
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
  // A dynamic response is self-validating AND must apply the requested category.
  // Legacy responses can still arrive during a rolling deploy or on review.
  const requestedKind = !['era','genre','mood','situation','general'].includes(payload.promptKind) && payload.yearFrom !== undefined && payload.yearTo !== undefined ? 'era' : payload.promptKind
  if (!matchesJudgeProfile(data,requestedKind)) throw new Error('Judge returned the wrong scoring profile')
  return data
  } finally { clearTimeout(timer) }
}

export function pickLabel(pick: SongPick | null): string {
  if (!pick) return '(no pick)'
  return pick.artist ? `${pick.title} — ${pick.artist}` : pick.title
}
