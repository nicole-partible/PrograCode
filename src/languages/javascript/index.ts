import { javascriptLanguage } from '@codemirror/lang-javascript'
import type { Language } from '../types'
import { check } from './checks'
import { friendlyError } from './errors'
import { examples } from './examples'
import { explain } from './explain'
import { detectShape, shapes } from './shapes'

export const javascript: Language = {
  id: 'javascript',
  name: 'JavaScript',
  note: 'This is JavaScript on its own, without a web page, so document and buttons aren’t here.',
  examples,
  shapes,
  comment: '//',
  starters: [
    { concept: 'store', label: 'Store a value', text: 'let box = ', select: [4, 7] },
    { concept: 'show', label: 'Show something', text: 'console.log();', select: [12, 12] },
    { concept: 'ask', label: 'Ask a question', text: 'let answer = prompt();', select: [20, 20] },
    { concept: 'decide', label: 'Decide', text: 'if (', select: [4, 4] },
    { concept: 'repeat', label: 'Repeat', text: 'for (', select: [5, 5] },
    { concept: 'function', label: 'Make a command', text: 'function ', select: [9, 9] },
  ],
  truth: { yes: 'true', no: 'false' },
  keywords: new Set(
    'async await break case catch class const continue debugger default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while with yield'.split(' '),
  ),
  editor: javascriptLanguage,
  explain,
  check,
  detectShape,
  explainError: friendlyError,
  startWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
}
