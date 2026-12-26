import { StreamLanguage } from '@codemirror/language'
import { csharp as csharpMode } from '@codemirror/legacy-modes/mode/clike'
import { clikeLanguage } from '../clike/language'
import { examples } from './examples'

export const csharp = clikeLanguage('csharp', {
  realTools: 'the real .NET',
  examples,
  editor: StreamLanguage.define(csharpMode),
  starters: [
    { concept: 'store', label: 'Store a value', text: 'int box = ', select: [4, 7] },
    { concept: 'show', label: 'Show something', text: 'Console.WriteLine();', select: [18, 18] },
    { concept: 'ask', label: 'Ask a question', text: 'string answer = Console.ReadLine();', select: [7, 13] },
    { concept: 'decide', label: 'Decide', text: 'if (', select: [4, 4] },
    { concept: 'repeat', label: 'Repeat', text: 'for (', select: [5, 5] },
    { concept: 'function', label: 'Make a command', text: 'int Command(', select: [4, 11] },
  ],
})
