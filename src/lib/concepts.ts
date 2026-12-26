/** The handful of ideas every beginner program is made of. Each has one colour, used everywhere. */
export type Concept = 'store' | 'show' | 'ask' | 'decide' | 'repeat' | 'function' | 'other'

export const conceptNames: Record<Concept, string> = {
  store: 'Store',
  show: 'Show',
  ask: 'Ask',
  decide: 'Decide',
  repeat: 'Repeat',
  function: 'Functions',
  other: 'Other',
}
