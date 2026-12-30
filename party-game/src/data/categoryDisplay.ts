import type { Prompt } from '../types'

/** Short presentation labels only; judge and game state keep the original prompt, ID and hint. */
const SITUATION_LABELS: Record<string, string> = {
  'sit-dumped': 'Just got dumped',
  'sit-rain': 'Car breaks down',
  'sit-2am': 'Late-night drive',
  'sit-firstday': 'First day on the job',
  'sit-dance': 'Dance floor invitation',
  'sit-money': 'Won $1,000',
  'sit-secret': 'Betrayed by a friend',
  'sit-interview': 'Job interview',
  'sit-battery': 'Phone at 3%',
  'sit-flight': 'Airport overnight',
  'sit-birthday': 'Forgotten birthday',
  'sit-moving': 'Moving out',
  'sit-deadparty': 'Save the party',
  'sit-fight': 'Fight with your partner',
  'sit-exam': 'Aced the exam',
  'sit-firstflat': 'First night alone',
  'sit-crying': 'Comfort a stranger',
  'sit-3am-text': '3 AM text',
  'sit-quit': 'Quit your job',
  'sit-wedding': 'Wedding dance',
  'sit-traffic': 'Late-night traffic',
  'sit-opening': 'Opening night',
  'sit-sunrise': 'Sunrise after all-nighter',
  'sit-locker': 'Locker room loss',
  'sit-propose': 'The proposal',
  'sit-late': 'Last at the party',
  'sit-rainy-drive': 'Rainy drive',
  'sit-newjob-scared': 'New city, no friends',
  'sit-crypto': 'Portfolio up 300%',
  'sit-roast': 'Roast your best friend',
}
export function categoryTileLabel(prompt: Prompt): string {
  if (prompt.kind === 'situation') return SITUATION_LABELS[prompt.id] ?? prompt.text
  if (prompt.kind === 'era') return prompt.text.replace(/\s*\(\d{4}-\d{4}\)$/, '').replace(/(\d{2,4})'s/g, '$1s')
  return prompt.text
}
