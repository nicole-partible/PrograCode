import { cppLanguage } from '@codemirror/lang-cpp'
import { clikeLanguage } from '../clike/language'
import { examples } from './examples'

export const c = clikeLanguage('c', {
  realTools: 'a real C compiler',
  examples,
  editor: cppLanguage,
  starters: [
    { concept: 'store', label: 'Store a value', text: 'int box = ', select: [4, 7] },
    { concept: 'show', label: 'Show something', text: 'printf("");', select: [8, 8] },
    { concept: 'ask', label: 'Read an answer', text: 'scanf("%d", &);', select: [13, 13] },
    { concept: 'decide', label: 'Decide', text: 'if (', select: [4, 4] },
    { concept: 'repeat', label: 'Repeat', text: 'for (', select: [5, 5] },
    { concept: 'function', label: 'Make a command', text: 'int command(', select: [4, 11] },
  ],
})
