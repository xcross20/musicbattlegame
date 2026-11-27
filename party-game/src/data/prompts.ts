import type { Prompt } from '../types'

/**
 * The MVP prompt bank. Situational prompts carry the drama, era prompts are the
 * only factual ones (they get a release-year rule check from the judge), and
 * mood/genre prompts are judged on fit.
 */
export const SITUATION_PROMPTS: Prompt[] = [
  { id: 'sit-dumped', text: 'You just got dumped. What song are you playing first?', kind: 'situation' },
  { id: 'sit-rain', text: 'Your car breaks down in the rain. What song is on the radio?', kind: 'situation' },
  { id: 'sit-2am', text: "It's 2 AM and you're driving home alone. What song plays?", kind: 'situation' },
  { id: 'sit-firstday', text: 'Your first day at a new job. What song is your walk-in music?', kind: 'situation' },
  { id: 'sit-dance', text: 'Someone asks you to dance. What song makes you move?', kind: 'situation' },
  { id: 'sit-money', text: 'You just won $1,000. What song are you playing on the way to the bank?', kind: 'situation' },
  { id: 'sit-secret', text: 'Your best friend told a secret they should not have. What song are you listening to?', kind: 'situation' },
  { id: 'sit-interview', text: "You're about to walk into a job interview. What's playing in your head?", kind: 'situation' },
  { id: 'sit-battery', text: 'Your phone is at 3% and the charger is across the room. What song saves you?', kind: 'situation' },
  { id: 'sit-flight', text: 'Your flight is cancelled and you are stuck in the airport overnight. What song?', kind: 'situation' },
  { id: 'sit-birthday', text: 'It is your birthday and nobody remembered. What song are you playing alone?', kind: 'situation' },
  { id: 'sit-moving', text: "You are moving out of your parents' house. What song is on the drive?", kind: 'situation' },
  { id: 'sit-deadparty', text: 'The party just started and it is dead silent. What song do you play to fix it?', kind: 'situation' },
  { id: 'sit-fight', text: 'You are in a fight with your partner. What song is playing in your head?', kind: 'situation' },
  { id: 'sit-exam', text: 'You just aced the exam. What song do you play in the shower?', kind: 'situation' },
  { id: 'sit-firstflat', text: 'It is your first night living alone. What song plays on repeat?', kind: 'situation' },
  { id: 'sit-crying', text: 'The person next to you on the plane is crying. What song would you give them?', kind: 'situation' },
  { id: 'sit-3am-text', text: "It is 3 AM and a text says 'we need to talk'. What song do you play?", kind: 'situation' },
  { id: 'sit-quit', text: 'You just quit your job on the sidewalk. What song plays while you walk away?', kind: 'situation' },
  { id: 'sit-wedding', text: 'Your grandmother is dancing at a wedding. What song makes the whole floor move?', kind: 'situation' },
  { id: 'sit-traffic', text: 'You are stuck in traffic and it is already late. What song keeps you awake?', kind: 'situation' },
  { id: 'sit-opening', text: 'You just opened a restaurant. What song plays on opening night?', kind: 'situation' },
  { id: 'sit-sunrise', text: 'You are watching the sunrise after an all-nighter. What song?', kind: 'situation' },
  { id: 'sit-locker', text: 'Your team just lost in the finals. What song do you play in the locker room?', kind: 'situation' },
  { id: 'sit-propose', text: 'Someone is about to propose. What song would make them say yes?', kind: 'situation' },
  { id: 'sit-late', text: 'You are the last one at the party. What song are you playing alone?', kind: 'situation' },
  { id: 'sit-rainy-drive', text: 'It is raining and you have nowhere to be. What song?', kind: 'situation' },
  { id: 'sit-newjob-scared', text: 'First week at a new city and you know nobody. What song?', kind: 'situation' },
  { id: 'sit-crypto', text: 'You checked your portfolio and it is up 300%. What song?', kind: 'situation' },
  { id: 'sit-roast', text: 'You are about to roast your best friend. What song sets the mood?', kind: 'situation' },
]

export const ERA_PROMPTS: Prompt[] = [
  { id: 'era-70s', text: "70's Hits", kind: 'era', yearFrom: 1970, yearTo: 1979, hint: 'Any genre. Release year must fall between 1970 and 1979.' },
  { id: 'era-80s', text: "80's Hits", kind: 'era', yearFrom: 1980, yearTo: 1989, hint: 'Any genre. Release year must fall between 1980 and 1989.' },
  { id: 'era-90s', text: "90's Hits", kind: 'era', yearFrom: 1990, yearTo: 1999, hint: 'Any genre. Release year must fall between 1990 and 1999.' },
  { id: 'era-00s', text: "00's Hits", kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Any genre. Release year must fall between 2000 and 2009.' },
  { id: 'era-10s', text: "2010's Hits", kind: 'era', yearFrom: 2010, yearTo: 2019, hint: 'Any genre. Release year must fall between 2010 and 2019.' },
  { id: 'era-00s-rnb', text: "00's R&B (2000-2009)", kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'R&B, neo-soul, contemporary R&B. Release year must fall between 2000 and 2009.' },
  { id: 'era-00s-hiphop', text: "00's Hip Hop (2000-2009)", kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Hip hop and rap. Release year must fall between 2000 and 2009.' },
  { id: 'era-00s-rock', text: "00's Rock (2000-2009)", kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Rock and its sub-genres. Release year must fall between 2000 and 2009.' },
  { id: 'era-00s-pop', text: "00's Pop (2000-2009)", kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Pop. Release year must fall between 2000 and 2009.' },
  { id: 'era-00s-country', text: "00's Country (2000-2010)", kind: 'era', yearFrom: 2000, yearTo: 2009, hint: 'Country. Release year must fall between 2000 and 2009.' },
]

export const MOOD_PROMPTS: Prompt[] = [
  { id: 'mood-party', text: 'Party Anthems', kind: 'mood', hint: 'Judge the energy, not the genre. A country song can be a party song.' },
  { id: 'mood-workout', text: 'Workout Fuel', kind: 'mood', hint: 'High energy, high BPM, pump-up anthems.' },
  { id: 'mood-breakup', text: 'Moving On After a Breakup', kind: 'mood', hint: 'Heartbreak, recovery, emotional release.' },
  { id: 'mood-love', text: 'Falling in Love', kind: 'mood', hint: 'Romantic love, any genre.' },
  { id: 'mood-motivation', text: 'Keep Going', kind: 'mood', hint: 'Inspirational, keep-pushing anthems.' },
  { id: 'mood-hype', text: 'Boss Energy', kind: 'mood', hint: 'Self-confidence anthems.' },
  { id: 'mood-chill', text: 'Late Night Smoke Session', kind: 'mood', hint: 'Laid-back, chill, low tempo.' },
  { id: 'mood-summer', text: 'Peak Summer', kind: 'mood', hint: 'Warm weather anthems.' },
  { id: 'mood-cheating', text: 'Caught Cheating', kind: 'mood', hint: 'Infidelity, from any point of view.' },
  { id: 'mood-slowjam', text: 'Slow Jam', kind: 'mood', hint: 'Sensual, intimate, unhurried.' },
  { id: 'mood-roadtrip', text: 'Road Trip', kind: 'mood', hint: 'Windows down, moving fast, feeling free.' },
  { id: 'mood-heartbreak-disco', text: 'Sad but Dancable', kind: 'mood', hint: 'Heartbreak you can dance to.' },
]

export const GENRE_PROMPTS: Prompt[] = [
  { id: 'gen-gangster', text: 'Gangster Rap', kind: 'genre', hint: 'Street life and hustling themes.' },
  { id: 'gen-emo', text: 'Emo Rap', kind: 'genre', hint: 'Emotional, introspective, melodic rap.' },
  { id: 'gen-latin', text: 'Latin', kind: 'genre', hint: 'Reggaeton, salsa, bachata, Latin pop.' },
  { id: 'gen-afrobeats', text: 'Afrobeats', kind: 'genre', hint: 'West African pop.' },
  { id: 'gen-gospel', text: 'Gospel', kind: 'genre', hint: 'Gospel and Christian music.' },
  { id: 'gen-worship', text: 'Worship', kind: 'genre', hint: 'Contemporary worship.' },
  { id: 'gen-jazz', text: 'Jazz', kind: 'genre', hint: 'Standards, fusion, smooth jazz.' },
  { id: 'gen-motown', text: 'Motown', kind: 'genre', hint: 'Motown era soul and pop.' },
  { id: 'gen-funk', text: 'Funk / Disco', kind: 'genre', hint: 'Funk and disco.' },
  { id: 'gen-soul', text: 'Soul Ballads', kind: 'genre', hint: 'Slow, soulful love songs.' },
  { id: 'gen-countrypop', text: 'Country Pop', kind: 'genre', hint: 'Country with pop crossover appeal.' },
  { id: 'gen-movie', text: 'Movie Songs', kind: 'genre', hint: 'Featured prominently in a film soundtrack.' },
  { id: 'gen-broadway', text: 'Broadway Songs', kind: 'genre', hint: 'From a musical theater production.' },
  { id: 'gen-christmas', text: 'Christmas Songs', kind: 'genre', hint: 'Holiday and Christmas songs.' },
  { id: 'gen-patriotic', text: 'Patriotic Songs', kind: 'genre', hint: 'Patriotic themes.' },
  { id: 'gen-group', text: 'Group Songs', kind: 'genre', hint: 'Performed by a group, band or duo, not a solo artist.' },
  { id: 'gen-rnb', text: 'R&B', kind: 'genre', hint: 'R&B, neo-soul, contemporary R&B.' },
  { id: 'gen-rock', text: 'Rock', kind: 'genre', hint: 'Rock and its sub-genres.' },
  { id: 'gen-pop', text: 'Pop', kind: 'genre', hint: 'Pop, dance-pop, electropop.' },
  { id: 'gen-hiphop', text: 'Hip Hop', kind: 'genre', hint: 'Hip hop and rap.' },
]

export const ALL_PROMPTS: Prompt[] = [
  ...SITUATION_PROMPTS,
  ...ERA_PROMPTS,
  ...MOOD_PROMPTS,
  ...GENRE_PROMPTS,
]

export const KIND_LABEL: Record<Prompt['kind'], string> = {
  situation: 'Situation',
  era: 'Era',
  mood: 'Mood',
  genre: 'Genre',
}

/** Picks a random prompt that has not been used yet in this game. */
export function drawPrompt(usedIds: string[]): Prompt {
  const pool = ALL_PROMPTS.filter(p => !usedIds.includes(p.id))
  const source = pool.length > 0 ? pool : ALL_PROMPTS
  return source[Math.floor(Math.random() * source.length)]
}
