import { pythonLanguage } from '@codemirror/lang-python'
import type { Language } from '../types'
import { check } from './checks'
import { friendlyError } from './errors'
import { examples } from './examples'
import { explain } from './explain'
import { detectAt, shapes } from './shapes'

export const python: Language = {
  id: 'python',
  name: 'Python',
  examples,
  shapes,
  comment: '#',
  starters: [
    { concept: 'store', label: 'Store a value', text: 'box = ', select: [0, 3] },
    { concept: 'show', label: 'Show something', text: 'print()', select: [6, 6] },
    { concept: 'ask', label: 'Ask a question', text: 'answer = input()', select: [15, 15] },
    { concept: 'decide', label: 'Decide', text: 'if ', select: [3, 3] },
    { concept: 'repeat', label: 'Repeat', text: 'for ', select: [4, 4] },
    { concept: 'function', label: 'Make a command', text: 'def ', select: [4, 4] },
  ],
  truth: { yes: 'True', no: 'False' },
  keywords: new Set(
    'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '),
  ),
  editor: pythonLanguage,
  explain,
  check,
  detectShape: detectAt,
  explainError: friendlyError,
  startWorker: () =>
    new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
      // The worker reads this to find the Python files, wherever the app is hosted.
      name: new URL('pyodide/', document.baseURI).href,
    }),
}
