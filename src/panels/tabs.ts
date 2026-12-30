export type Tab = 'meaning' | 'animation' | 'run' | 'syntax'

/** The ways to see a program, and what the user guide says about each. */
export const tabs: { id: Tab; label: string; about: string }[] = [
  { id: 'meaning', label: 'What it means', about: 'Every line in plain words, as you type. Click a sentence to go to its line in the code.' },
  { id: 'animation', label: 'Animation', about: 'Every line as a moving diagram, with your own names and values in it.' },
  { id: 'run', label: 'What it does', about: 'Your program running, one step at a time, with what each name holds and what appears on the screen.' },
  { id: 'syntax', label: 'Syntax', about: 'The pattern of every kind of line, with an example to add to your code.' },
]
