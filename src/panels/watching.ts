import { piecesAt } from '../drawings/line'
import type { Program } from '../drawings/program'
import { follow, goTo, highlight, type Range, type Reading, start } from '../lib/reading'

/* What the Animation tab is showing, and where it goes when the learner does something. */

/** Where the learner put the cursor. When something is highlighted, it covers all of those lines. */
export interface Place extends Range {
  isHighlighted: boolean
}

/** Whether it goes on by itself, stays until the next press, or stays until Play whatever else happens. */
export type Mode = 'play' | 'step' | 'pause'

/** The learner’s own code, and where they are in it. */
export interface Own {
  program: Program
  lines: string[]
  place: Place | null
}

export interface Watching {
  own: Own
  /** A drawing from the list, instead of the learner’s code. */
  example: Program | null
  reading: Reading
  mode: Mode
}

/** Someone who wants less movement never sees the moment before anything has happened. */
export const settled = (reading: Reading, isCalm: boolean): Reading => (isCalm && reading.step < 0 ? { ...reading, step: 0 } : reading)

/** Before there’s any code to read, it shows `first`, an example. */
export function opened(own: Own, first: Program, isCalm: boolean): Watching {
  const { program, place } = own
  const isEmpty = !program.lines.length
  const all = start(isEmpty ? first : program)
  const reading = place?.isHighlighted && !isEmpty ? highlight(program, all, place) : all
  return { own, example: isEmpty ? first : null, reading: settled(reading, isCalm), mode: isCalm ? 'pause' : 'play' }
}

/** Which step of a line is about what was just typed. `null` if none is. */
function stepAbout(before: Program, after: Program, line: number): number | null {
  const { shape, parts, line: drawn, scene } = after.draw(line, true)
  const old = before.lines.includes(line) ? before.draw(line, true) : null
  const changed = old?.shape.id === shape.id ? parts.findIndex(({ typed, status }, index) => typed !== old.parts[index]?.typed || status !== old.parts[index].status) : -1
  const piece = changed < 0 ? parts.findLastIndex(({ status }) => status !== 'todo') : changed
  if (piece <= 0) return 0
  const step = scene.beats.findIndex(({ on }) => piecesAt(drawn, on).includes(piece))
  return step < 0 ? null : step
}

/** The same step of the same line, once more is known about what’s in the boxes. Some lines have fewer steps then. */
const stillAt = (program: Program, reading: Reading): Reading => ({ ...reading, step: Math.min(reading.step, program.stepsOf(reading.line, reading.scope === 'typed') - 1) })

/** Goes along with whatever the learner did since the last time. */
export function caughtUp(watching: Watching, own: Own, first: Program, isCalm: boolean): Watching {
  const { own: seen, example, mode } = watching
  const { program, lines, place } = own
  const isEdited = lines !== seen.lines
  if (!isEdited && place === seen.place) return program === seen.program ? watching : { ...watching, own, reading: example ? watching.reading : stillAt(program, watching.reading) }

  if (!program.lines.length) return { ...watching, own, ...(example ? null : { example: first, reading: settled(start(first, 'all', watching.reading.take + 1), isCalm) }) }
  // An example stays until they move on in their own code.
  const from: Reading = example ? { line: -1, step: -1, scope: 'all', take: watching.reading.take } : watching.reading
  let reading = isEdited ? follow(program, from, seen.lines, lines, (line) => stepAbout(seen.program, program, line)) : from
  if (place && place !== seen.place) reading = place.isHighlighted ? highlight(program, reading, place) : goTo(program, reading, place.from)
  if (reading.line < 0) return { ...watching, own }

  const isAsked = !!place?.isHighlighted && place !== seen.place
  return { own, example: null, reading: settled(reading, isCalm), mode: !isCalm && (mode === 'step' || isAsked) ? 'play' : mode }
}
