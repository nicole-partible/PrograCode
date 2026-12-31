import type { ProgramError } from '../../runner/types'
import type { FriendlyError } from '../types'
import { nearest } from '../../lib/problems'
import { practiceNames } from './practice'

type Rule = [RegExp, (...parts: string[]) => FriendlyError]

/** What SQLite says, first hit wins. */
const rules: Rule[] = [
  [/^missing ;$/, () => ({ title: 'This statement never ends', detail: 'Put a ; after its last word, so SQL knows that the next one starts.' })],
  [/^no such table: (?:main\.)?(.+)$/, (name) => {
    const close = nearest(name, practiceNames)
    return { title: `There’s no table called ${name}`, detail: close ? `Did you mean ${close}? It’s one of the practice tables.` : 'Make it with CREATE TABLE on a line above this one, check the spelling, or pick one from the Tables tab.' }
  }],
  [/^no such column: "(.+?)" - should this be a string literal/, (name) => ({ title: `${name} looks like text`, detail: `Text goes in single quotes: '${name}'. Double quotes are for the names of columns.` })],
  [/^no such column: (.+)$/, (name) => ({ title: `There’s no column called ${name} here`, detail: `Check the spelling, and that the table after FROM has it. If it’s meant to be text, put it in single quotes: '${name}'.` })],
  [/^table (.+) has no column named (.+)$/, (table, name) => ({ title: `${table} has no column called ${name}`, detail: 'Check the spelling against the columns in CREATE TABLE.' })],
  [/^ambiguous column name: (.+)$/, (name) => ({ title: `More than one table has a column called ${name}`, detail: `Say which one you mean by putting the table in front, like fruits.${name.replace(/^.*\./, '')}.` })],
  [/^no such function: (.+)$/, (name) => ({ title: `SQL doesn’t know a command called ${name}`, detail: 'Check the spelling. COUNT, SUM, AVG, MIN, MAX, UPPER and ROUND are some that it knows.' })],
  [/^wrong number of arguments to function (\w+)/, (name) => ({ title: `${name} needs something else in its brackets`, detail: 'It got too many things, or too few.' })],
  [/^(?:table|view) (.+) already exists$/, (name) => ({ title: `There’s something called ${name} already`, detail: 'Give this one another name, or take the old one away first with DROP TABLE.' })],
  [/^table (.+) has (\d+) columns but (\d+) values were supplied$/, (table, columns, values) => ({ title: `${table} has ${columns} columns, but this row has ${values}`, detail: `Give every column a value, or say which ones you’re filling: INSERT INTO ${table} (…).` })],
  [/^(\d+) values for (\d+) columns$/, (values, columns) => ({ title: `This row has ${values} values for ${columns} columns`, detail: 'It needs exactly one value for each column in the brackets above.' })],
  [/^all VALUES must have the same number of terms$/, () => ({ title: 'These rows aren’t all the same length', detail: 'Every row needs the same number of values.' })],
  [/^UNIQUE constraint failed: (.+)$/, (name) => ({ title: `Another row has the same ${name.replace(/^.*\./, '')} already`, detail: 'In this column every row needs a value of its own.' })],
  [/^NOT NULL constraint failed: (.+)$/, (name) => ({ title: `${name.replace(/^.*\./, '')} can’t be left empty`, detail: 'Its table says NOT NULL, so every row needs a value there.' })],
  [/^CHECK constraint failed: (.+)$/, (rule) => ({ title: 'This value isn’t allowed', detail: `The table has a rule that it breaks: ${rule}.` })],
  [/^FOREIGN KEY constraint failed/, () => ({ title: 'This row goes with one that isn’t there', detail: 'Add the row that it points to first.' })],
  [/^datatype mismatch$/, () => ({ title: 'This is the wrong kind of value', detail: 'An INTEGER PRIMARY KEY can only be a whole number.' })],
  [/^misuse of (?:aggregate|window)/, () => ({ title: 'COUNT, SUM and the others can’t be used here', detail: 'WHERE looks at one row at a time. To test a whole group, use HAVING after GROUP BY.' })],
  [/^a GROUP BY clause is required before HAVING|^HAVING clause on a non-aggregate query$/, () => ({ title: 'HAVING needs groups', detail: 'Put GROUP BY above it. To test single rows, use WHERE.' })],
  [/^SELECTs to the left and right of (\w+) do not have the same number/, (word) => ({ title: `Both sides of ${word} need the same number of columns`, detail: 'Their rows go below each other, so the columns have to line up.' })],
  [/^near "(.*?)": syntax error$/s, (word) => ({ title: `SQL didn’t expect ${word} here`, detail: 'Something just before it is missing or misspelled. Look for a comma, a closing bracket, or a word in the wrong place.' })],
  [/^incomplete input$/, () => ({ title: 'This statement isn’t finished', detail: 'Something is missing at the end. Check for a bracket that never closes.' })],
  [/^unrecognized token: "?(.*?)"?$/s, (token) => (/^['"]/.test(token) ? { title: 'This text never ends', detail: 'Close it with the same quote that it starts with.' } : { title: `SQL can’t read ${token}`, detail: 'Take it out, or put it in single quotes if it’s text.' })],
]

export function friendlyError({ message }: Pick<ProgramError, 'type' | 'message'>): FriendlyError {
  for (const [pattern, describe] of rules) {
    const match = pattern.exec(message)
    if (match) return describe(...match.slice(1))
  }
  return { title: 'SQL stopped here', detail: `It says: ${message}${/[.!?]$/.test(message) ? '' : '.'}` }
}
