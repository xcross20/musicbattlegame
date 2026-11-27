import type { Prompt, PromptKind } from '../types'

export interface Category {
  name: string
  color: string
  kind: PromptKind
  yearFrom?: number
  yearTo?: number
  hint?: string
}

export const categories: Category[] = [
  { name: 'Workout', color: '#ef4444', kind: 'mood', hint: 'High energy, high BPM, pump-up anthems.' },
  { name: 'Party', color: '#f97316', kind: 'mood', hint: 'Judge the energy, not the genre.' },
  { name: 'Motivation', color: '#eab308', kind: 'mood', hint: 'Inspirational, keep-pushing anthems.' },
  { name: 'Baby Making Songs', color: '#ec4899', kind: 'mood', hint: 'Sensual, intimate, unhurried.' },
  { name: 'Break Up', color: '#8b5cf6', kind: 'mood', hint: 'Heartbreak, recovery, emotional release.' },
  { name: 'Love', color: '#f43f5e', kind: 'mood', hint: 'Romantic love, any genre.' },
  { name: 'Cheating', color: '#dc2626', kind: 'mood', hint: 'Infidelity, from any point of view.' },
  { name: "I'm the Ish Songs", color: '#f59e0b', kind: 'mood', hint: 'Swagger and self-hype.' },
  { name: 'White Girl Rocks', color: '#06b6d4', kind: 'mood', hint: 'Songs that tear the party up.' },
  { name: 'Black Girl Bops', color: '#d946ef', kind: 'mood', hint: 'Anthems and bops.' },
  { name: "00's Country (2000-2010)", color: '#84cc16', kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Country. Release year 2000–2009.' },
  { name: "00's R&B (2000-2010)", color: '#a855f7', kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'R&B. Release year 2000–2009.' },
  { name: "00's Hip Hop (2000-2010)", color: '#f97316', kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Hip hop and rap. Release year 2000–2009.' },
  { name: "00's Rock (2000-2010)", color: '#ef4444', kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Rock. Release year 2000–2009.' },
  { name: "00's Pop (2000-2010)", color: '#3b82f6', kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Pop. Release year 2000–2009.' },
  { name: "90's Hits", color: '#14b8a6', kind: 'era', yearFrom: 1990, yearTo: 1999, hint: 'Any genre. Release year 1990–1999.' },
  { name: "80's Hits", color: '#f472b6', kind: 'era', yearFrom: 1980, yearTo: 1989, hint: 'Any genre. Release year 1980–1989.' },
  { name: "70's Hits", color: '#fbbf24', kind: 'era', yearFrom: 1970, yearTo: 1979, hint: 'Any genre. Release year 1970–1979.' },
  { name: "2010's Hits", color: '#6366f1', kind: 'era', yearFrom: 2010, yearTo: 2019, hint: 'Any genre. Release year 2010–2019.' },
  { name: 'Movie Songs', color: '#0ea5e9', kind: 'genre', hint: 'Featured prominently in a film soundtrack.' },
  { name: 'Broadway Songs', color: '#e879f9', kind: 'genre', hint: 'From a musical theater production.' },
  { name: 'Latin', color: '#f97316', kind: 'genre', hint: 'Reggaeton, salsa, bachata, Latin pop.' },
  { name: 'Country Pop', color: '#22c55e', kind: 'genre', hint: 'Country with pop crossover appeal.' },
  { name: 'Gangster Rap', color: '#374151', kind: 'genre', hint: 'Street life and hustling themes.' },
  { name: 'Emo Rap', color: '#6b21a8', kind: 'genre', hint: 'Emotional, introspective, melodic rap.' },
  { name: 'Dance Songs', color: '#06b6d4', kind: 'mood', hint: 'Songs people actually dance to.' },
  { name: 'Smoking Songs', color: '#78716c', kind: 'mood', hint: 'Laid-back, chill, low tempo.' },
  { name: 'Booty Clapping', color: '#ec4899', kind: 'mood', hint: 'Twerk, bounce, bass-heavy.' },
  { name: 'Group Songs', color: '#8b5cf6', kind: 'genre', hint: 'Performed by a group, band or duo, not a solo artist.' },
  { name: 'Pop Songs', color: '#3b82f6', kind: 'genre', hint: 'Pop, dance-pop, electropop.' },
  { name: 'Motown', color: '#eab308', kind: 'genre', hint: 'Motown era soul and pop.' },
  { name: 'Funk / Disco', color: '#f59e0b', kind: 'genre', hint: 'Funk and disco.' },
  { name: 'Jazz', color: '#0d9488', kind: 'genre', hint: 'Standards, fusion, smooth jazz.' },
  { name: 'Patriotic Songs', color: '#dc2626', kind: 'genre', hint: 'Patriotic themes.' },
  { name: 'Soul Ballads', color: '#a855f7', kind: 'genre', hint: 'Slow, soulful love songs.' },
  { name: 'Disco Classics', color: '#f472b6', kind: 'genre', hint: 'Classic disco.' },
  { name: 'Hype Myself Songs (Boss Energy)', color: '#eab308', kind: 'mood', hint: 'Self-confidence anthems.' },
  { name: 'East Coast Hip Hop', color: '#2563eb', kind: 'genre', hint: 'East Coast artists and sound.' },
  { name: 'West Coast Hip Hop', color: '#f97316', kind: 'genre', hint: 'West Coast artists and sound.' },
  { name: 'Atlanta Rap', color: '#dc2626', kind: 'genre', hint: 'Atlanta artists and sound.' },
  { name: 'Chicago Rap', color: '#1d4ed8', kind: 'genre', hint: 'Chicago artists and sound.' },
  { name: 'Afrobeats', color: '#16a34a', kind: 'genre', hint: 'West African pop.' },
  { name: 'Gospel', color: '#fbbf24', kind: 'genre', hint: 'Gospel and Christian music.' },
  { name: 'Worship', color: '#7c3aed', kind: 'genre', hint: 'Contemporary worship.' },
  { name: 'Christmas', color: '#22c55e', kind: 'genre', hint: 'Holiday and Christmas songs.' },
  { name: 'Summer', color: '#f59e0b', kind: 'mood', hint: 'Warm weather anthems.' },
]

export function categoryToPrompt(cat: Category): Prompt {
  return {
    id: `cat-${cat.name}`,
    text: cat.name,
    kind: cat.kind,
    yearFrom: cat.yearFrom,
    yearTo: cat.yearTo,
    hint: cat.hint,
  }
}

export function promptFromCategoryName(name: string): Prompt {
  const cat = categories.find(c => c.name === name)
  if (cat) return categoryToPrompt(cat)
  return { id: `cat-${name}`, text: name, kind: 'mood' }
}
