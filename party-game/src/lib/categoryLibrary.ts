import { categories, categoryToPrompt } from '../assets/categories'
import { ALL_PROMPTS } from '../data/prompts'
import type { Prompt } from '../types'

const ALIASES: Record<string, string> = {
  'mood-party': 'cat-Party', 'mood-workout': 'cat-Workout',
  'mood-breakup': 'cat-Break Up', 'mood-love': 'cat-Love',
  'mood-motivation': 'cat-Motivation', 'mood-hype': 'cat-Hype Myself Songs (Boss Energy)',
  'mood-chill': 'cat-Smoking Songs', 'mood-summer': 'cat-Summer',
  'mood-cheating': 'cat-Cheating', 'mood-slowjam': 'cat-Baby Making Songs',
  'gen-christmas': 'cat-Christmas', 'gen-pop': 'cat-Pop Songs',
  'cat-I\'m the Ish Songs': 'cat-Hype Myself Songs (Boss Energy)',
  'cat-Disco Classics': 'cat-Funk / Disco',
}
export const normalizeCategoryText = (text: string) => text.toLowerCase().replace(/2000-2010/g, '2000-2009').replace(/[^a-z0-9]+/g, ' ').trim()
const source = [...categories.map(categoryToPrompt), ...ALL_PROMPTS]
export const canonicalPrompt = (prompt: Prompt) => ALIASES[prompt.id] || source.find(p => normalizeCategoryText(p.text) === normalizeCategoryText(prompt.text))?.id || prompt.id
export const categoryLibrary = [...new Map(source.map(p => {
  const id = canonicalPrompt(p)
  return [id, source.find(candidate => candidate.id === id) ?? p] as const
})).values()].map(p => ({ ...p, text: p.text.replace(/2000-2010/g, '2000-2009') }))
export const categorySearchableText = (p: Prompt) => source.filter(candidate => canonicalPrompt(candidate) === p.id).map(candidate => `${candidate.text} ${candidate.hint ?? ''}`).join(' ')

export const canonicalPromptId = (id: string) => {
  const p = source.find(candidate => candidate.id === id)
  return p ? canonicalPrompt(p) : id
}
export const isUsedPrompt = (usedIds: string[], prompt: Prompt) => usedIds.some(id => canonicalPromptId(id) === canonicalPrompt(prompt))
