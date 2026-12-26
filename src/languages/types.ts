import type { Extension } from '@codemirror/state'
import type { Concept } from '../lib/concepts'
import type { Meaning } from '../lib/meaning'
import type { Problem } from '../lib/problems'
import type { Shape } from '../lib/shapes'
import type { ProgramError } from '../runner/types'

export type LanguageId = 'python' | 'javascript' | 'java' | 'c' | 'cpp' | 'csharp'

export interface Example {
  id: string
  title: string
  code: string
  /** Answers used when the examples are tested. */
  answers?: string[]
}

/** A button that begins a line, with part of the text selected or the cursor placed inside it. */
export interface Starter {
  concept: Concept
  label: string
  text: string
  select: [number, number]
}

export interface FriendlyError {
  title: string
  detail: string
}

/** Everything the app needs to know about one programming language. */
export interface Language {
  id: LanguageId
  name: string
  /** Said before the first run, if this language isn't run by its usual tools. */
  note?: string
  examples: Example[]
  shapes: Shape[]
  /** What a note to yourself starts with. */
  comment: '#' | '//'
  starters: Starter[]
  /** How the language spells true and false. */
  truth: { yes: string; no: string }
  /** Words that are part of the language, so they're never offered as the learner's own names. */
  keywords: Set<string>
  editor: Extension
  explain: (source: string) => Meaning[]
  check: (source: string) => Problem[]
  detectShape: (lines: string[], index: number) => Shape | null
  explainError: (error: ProgramError) => FriendlyError
  /** Starts the background worker that runs programs. */
  startWorker: () => Worker
}
