import { explain } from '../../languages/sql/explain'
import type { Language } from '../../languages/types'
import type { Meaning } from '../../lib/meaning'
import { matchShape, type PartState, type Shape, slot, withoutNote } from '../../lib/shapes'
import type { Limits } from '../../runner/recorder'
import type { RunResult } from '../../runner/types'
import { guideFacts } from '../facts'
import { type Found, lineThen } from '../found'
import { readLine, sentencesOf } from '../line'
import { aNote } from '../others'
import type { DrawnLine, Program } from '../program'
import { sqlSketch } from '.'
import { stagesAt } from './stage'

/* A whole program of SQL, line by line. */

/** What a line is called when the guide has no shape for all of it. */
const titles: [RegExp, string][] = [
  [/^SELECT\b/i, 'Ask for some rows'],
  [/^(UNION|INTERSECT|EXCEPT)\b/i, 'Put two answers together'],
  [/^WITH\b/i, 'Give a question a name'],
  [/^CREATE\s.*\bVIEW\b/i, 'Save a question'],
  [/^CREATE\s.*\bINDEX\b/i, 'Find rows faster'],
  [/^(CROSS|NATURAL|.*\bJOIN)\b/i, 'Put tables side by side'],
  [/^(BEGIN|COMMIT|ROLLBACK)\b/i, 'Changes that go together'],
  [/^(FOREIGN|PRIMARY|UNIQUE|CHECK|CONSTRAINT)\b/i, 'A rule for the table'],
  [/^ON\s+CONFLICT\b/i, 'If the row is there already'],
  [/^RETURNING\b/i, 'Show what changed'],
  [/^VALUES\b/i, 'The rows to add'],
  [/^FROM\b/i, 'Pick the table'],
  [/^GROUP\s+BY\b/i, 'Put rows in groups'],
  [/^ORDER\s+BY\b/i, 'Put the rows in order'],
  [/^LIMIT\b/i, 'Only the first few'],
]

function wordsFor(text: string, meaning: Meaning | undefined, isUnfinished: boolean, known = ''): Shape {
  // `) ORDER BY price` also ends what’s above it.
  const title = known || titles.find(([pattern]) => pattern.test(text.replace(/^\)\s*/, '')))?.[1] || (meaning?.concept === 'show' ? 'Show one more column' : meaning?.concept === 'store' ? 'Store something' : 'One more line')
  return { id: 'sql:line', concept: meaning?.concept ?? 'other', title: isUnfinished ? 'Not finished yet' : title, parts: [slot('line', '')], example: text, anyCase: true }
}

/** Lines with only marks on them show nothing. */
const isBare = (text: string) => /^[();,\s]*$/.test(text)

export function readSql(language: Language, lines: string[], meanings: Meaning[], found: Found | null): Program {
  const texts = lines.map((line) => withoutNote(line, '--').trim())
  const byLine = new Map<number, Meaning[]>()
  for (const meaning of meanings) byLine.set(meaning.line - 1, [...(byLine.get(meaning.line - 1) ?? []), meaning])
  const owners = new Map<number, number>()
  const starts: number[] = []
  let isInNote = false
  lines.forEach((line, index) => {
    const isNote = isInNote || /^\s*(--|\/\*)/.test(line)
    const wasInNote = isInNote
    if (isNote) isInNote = (isInNote || line.includes('/*')) && !line.includes('*/')
    if (byLine.has(index) && !isBare(texts[index]!)) starts.push(index)
    else if (isNote && !wasInNote && !(starts.at(-1) === index - 1 && /^\s*--/.test(lines[index - 1]!))) starts.push(index)
    else {
      // A line that goes on from the one above belongs to it.
      const above = meanings.findLast((meaning) => meaning.line - 1 <= index && meaning.endLine - 1 >= index)
      if (above) owners.set(index, above.line - 1)
      else if (isNote && starts.length) owners.set(index, starts.at(-1)!)
    }
  })
  for (const start of starts) owners.set(start, start)

  const thenOf = (line: number) => (found ? lineThen(found, lines, line) : -1)
  const make = (index: number, isTyped: boolean): DrawnLine => {
    const own = byLine.get(index) ?? []
    const text = texts[index] || lines[index]!.trim()
    const isNote = !own.length
    const says = own.flatMap((meaning) => sentencesOf(meaning.text))
    const isUnfinished = own.some((meaning) => meaning.incomplete)
    const wanted = isNote ? aNote : language.detectShape(lines, index)
    const fits = wanted && (isNote || isTyped || matchShape(wanted, text, '--').complete)
    const shape = fits ? wanted : wordsFor(text, own[0], isUnfinished, wanted?.title)
    const parts: PartState[] = shape.parts.length === 1 && 'slot' in shape.parts[0]! && shape.parts[0]!.slot === 'line' ? [{ part: shape.parts[0]!, status: 'done', typed: text }] : matchShape(shape, text, '--').parts
    const then = thenOf(index)
    // While the line is changing, only what it was before it is still true.
    const isSame = !!found && found.lines[then] === lines[index]
    const stages = found && isSame && !isNote ? stagesAt({ found, line: then, saysFor: saysIn(found) }) : []
    const line = { ...readLine(language, shape, { parts, code: text, says, isUnfinished, facts: guideFacts }), stages }
    return { shape, parts, line, scene: sqlSketch(line) }
  }

  const drawn = new Map<string, DrawnLine>()
  const draw: Program['draw'] = (line, isTyped) => {
    const key = `${line} ${isTyped}`
    const made = drawn.get(key) ?? make(line, isTyped)
    drawn.set(key, made)
    return made
  }
  return { lines: starts, ownerOf: (line) => owners.get(line) ?? null, stepsOf: (line, isTyped) => draw(line, isTyped).scene.beats.length, draw }
}

const told = new WeakMap<Found, Map<number, Meaning>>()

/** What each part of the tried program means. */
function saysIn(found: Found) {
  const known = told.get(found) ?? new Map(explain(found.lines.join('\n')).map((meaning) => [meaning.at!, meaning]))
  told.set(found, known)
  return ({ from }: { from: number }) => sentencesOf(known.get(from)?.text ?? [])
}

/** Tries it out quietly. A part that can’t run yet is left out, so the rest still has something to show. */
export async function trySql(lines: string[], run: (source: string, limits: Limits) => Promise<RunResult | null>): Promise<Found | null> {
  if (!lines.some((line) => line.trim())) return null
  const result = await run(lines.join('\n'), { steps: 400, seconds: 0.8, once: true })
  return result && { lines, steps: result.steps, typed: new Map(), skipped: new Set(), madeUp: result.steps.length }
}
