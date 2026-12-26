import type { Extension } from '@codemirror/state'
import type { Example, Language, Starter } from '../types'
import { checkWith } from './checks'
import { type Dialect, dialects } from './dialects'
import { explainWith } from './explain'
import { shapeKit } from './shapes'

interface Extras {
  /** What really runs this language, for the note about how PrograCode does it. */
  realTools: string
  examples: Example[]
  starters: Starter[]
  editor: Extension
}

/** Java, C, C++ and C# share one reader, one explainer and one engine. This puts one of them together. */
export function clikeLanguage(id: Dialect['id'], { realTools, examples, starters, editor }: Extras): Language {
  const dialect = dialects[id]
  return {
    id,
    name: dialect.name,
    note: `${dialect.name} runs on PrograCode’s own small engine, not ${realTools}. It knows the parts beginners use, and tells you when it meets something it doesn’t know.`,
    examples,
    ...shapeKit(dialect),
    comment: '//',
    starters,
    truth: { yes: 'true', no: 'false' },
    keywords: dialect.keywords,
    editor,
    explain: explainWith(dialect),
    check: checkWith(dialect),
    explainError: ({ type, message }) => ({ title: `The program stopped with ${type}`, detail: message }),
    startWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  }
}
