import { StreamLanguage } from '@codemirror/language'
import { sqlite } from '@codemirror/legacy-modes/mode/sql'
import type { Language } from '../types'
import { askAll } from './add'
import { check } from './checks'
import { friendlyError } from './errors'
import { examples } from './examples'
import { explain } from './explain'
import { keywords } from './keywords'
import { practice } from './practice'
import { detectShape, shapes } from './shapes'

export const sql: Language = {
  id: 'sql',
  name: 'SQL',
  note: 'This is SQLite, which speaks the same SQL as most databases. Every run starts afresh, so the practice tables are always as they were.',
  examples,
  shapes,
  comment: '--',
  starters: [
    { concept: 'show', label: 'Show a table', text: 'SELECT * FROM students;', select: [14, 22] },
    { concept: 'ask', label: 'Pick a table', text: 'FROM students', select: [5, 13] },
    { concept: 'decide', label: 'Keep some rows', text: 'WHERE ', select: [6, 6] },
    { concept: 'repeat', label: 'Make groups', text: 'GROUP BY ', select: [9, 9] },
    { concept: 'function', label: 'Count rows', text: 'SELECT COUNT(*)', select: [15, 15] },
    { concept: 'store', label: 'Make a table', text: 'CREATE TABLE things (', select: [13, 19] },
  ],
  truth: { yes: '1', no: '0' },
  keywords: new Set([...keywords].flatMap((word) => [word, word.toLowerCase()])),
  editor: StreamLanguage.define(sqlite),
  explain,
  check,
  detectShape,
  explainError: friendlyError,
  startWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  practice: { topics: practice, askAll },
}
