import { cppLanguage } from '@codemirror/lang-cpp'
import { clikeLanguage } from '../clike/language'
import { examples } from './examples'

export const cpp = clikeLanguage('cpp', {
  realTools: 'a real C++ compiler',
  examples,
  editor: cppLanguage,
  starters: [
    { concept: 'store', label: 'Store a value', text: 'int box = ', select: [4, 7] },
    { concept: 'show', label: 'Show something', text: 'cout << ', select: [8, 8] },
    { concept: 'ask', label: 'Read an answer', text: 'cin >> ', select: [7, 7] },
    { concept: 'decide', label: 'Decide', text: 'if (', select: [4, 4] },
    { concept: 'repeat', label: 'Repeat', text: 'for (', select: [5, 5] },
    { concept: 'function', label: 'Make a command', text: 'int command(', select: [4, 11] },
  ],
})
