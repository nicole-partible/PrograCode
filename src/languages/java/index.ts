import { javaLanguage } from '@codemirror/lang-java'
import { clikeLanguage } from '../clike/language'
import { examples } from './examples'

export const java = clikeLanguage('java', {
  realTools: 'the real Java',
  examples,
  editor: javaLanguage,
  starters: [
    { concept: 'store', label: 'Store a value', text: 'int box = ', select: [4, 7] },
    { concept: 'show', label: 'Show something', text: 'System.out.println();', select: [19, 19] },
    { concept: 'ask', label: 'Get ready to ask', text: 'Scanner scanner = new Scanner(System.in);', select: [41, 41] },
    { concept: 'decide', label: 'Decide', text: 'if (', select: [4, 4] },
    { concept: 'repeat', label: 'Repeat', text: 'for (', select: [5, 5] },
    { concept: 'function', label: 'Make a command', text: 'static int ', select: [11, 11] },
  ],
})
