/* Which line of a program is being read, and how far into it. Lines are counted from 0. */

/** What there is to read. */
export interface Track {
  /** The lines that have something to show, from top to bottom. */
  lines: number[]
  /** How many steps a line takes. While it’s being typed, that can be different. */
  stepsOf: (line: number, isTyped: boolean) => number
  /** The line that a line is part of, which is often itself. `null` if it shows nothing. */
  ownerOf: (line: number) => number | null
}

/** Both ends are included. */
export interface Range {
  from: number
  to: number
}

export interface Reading {
  /** -1 when there’s nothing to read. */
  line: number
  /** -1 is the moment before anything has happened. */
  step: number
  /** The whole program, the line that’s being typed, or only what’s highlighted. */
  scope: 'all' | 'typed' | Range
  /** Goes up each time a drawing has to start afresh. */
  take: number
}

const isRange = (scope: Reading['scope']): scope is Range => typeof scope === 'object'
const linesIn = ({ lines }: Track, scope: Reading['scope']) => (isRange(scope) ? lines.filter((line) => line >= scope.from && line <= scope.to) : lines)

export function start(track: Track, scope: 'all' | Range = 'all', take = 0): Reading {
  return { line: linesIn(track, scope)[0] ?? -1, step: -1, scope, take }
}

/** What comes next, or `null` once everything has been read. */
export function onward(track: Track, reading: Reading): Reading | null {
  const { line, step, scope, take } = reading
  if (line < 0) return null
  if (step + 1 < track.stepsOf(line, scope === 'typed')) return { ...reading, step: step + 1 }
  const lines = linesIn(track, scope)
  // After the line that was being typed, the whole program gets its turn.
  const next = scope === 'typed' ? lines.find((other) => other !== line) : lines[lines.indexOf(line) + 1]
  return next === undefined ? null : { line: next, step: -1, scope: isRange(scope) ? scope : 'all', take: take + 1 }
}

export function back(track: Track, reading: Reading): Reading | null {
  const { line, step, scope, take } = reading
  if (step > 0) return { ...reading, step: step - 1 }
  const lines = linesIn(track, scope)
  const before = lines[lines.indexOf(line) - 1]
  return before === undefined ? null : { line: before, step: track.stepsOf(before, false) - 1, scope: isRange(scope) ? scope : 'all', take: take + 1 }
}

/** The learner put the cursor on a line, so it reads on from there. */
export function goTo(track: Track, reading: Reading, line: number): Reading {
  const owner = track.ownerOf(line)
  if (owner !== null && owner !== reading.line) return { line: owner, step: -1, scope: 'all', take: reading.take + 1 }
  return isRange(reading.scope) ? { ...reading, scope: 'all' } : reading
}

/** The learner highlighted something, so it reads only that. */
export function highlight(track: Track, reading: Reading, { from, to }: Range): Reading {
  const range = { from: track.ownerOf(from) ?? from, to }
  const lines = linesIn(track, range)
  if (!lines.length) return isRange(reading.scope) ? { ...reading, scope: 'all' } : reading
  const scope: 'all' | Range = lines.length > 1 && lines.length === track.lines.length ? 'all' : range
  // A highlight often grows bit by bit. It only starts again if its first line is another one.
  const isUnderWay = lines.includes(reading.line) && (isRange(reading.scope) ? linesIn(track, reading.scope)[0] === lines[0] : reading.line === lines[0] && reading.step <= 0)
  const here = { ...reading, scope }
  return isUnderWay && onward(track, here) ? here : start(track, scope, reading.take + 1)
}

/** The lines an edit touched, from `from` up to but not including `to`, and how far the ones below them moved. */
export function editBetween(before: string[], after: string[]): { from: number; to: number; moved: number } {
  const most = Math.min(before.length, after.length)
  let from = 0
  while (from < most && before[from] === after[from]) from++
  let same = 0
  while (same < most - from && before[before.length - 1 - same] === after[after.length - 1 - same]) same++
  return { from, to: after.length - same, moved: after.length - before.length }
}

/** The learner changed the code, so it goes where they are. `stepFor` knows which step is about what they just typed. */
export function follow(track: Track, reading: Reading, before: string[], after: string[], stepFor: (line: number) => number | null): Reading {
  const { from, to, moved } = editBetween(before, after)
  const { line, step, scope, take } = reading
  const touched = new Set<number>()
  for (let each = from; each < to; each++) {
    const owner = track.ownerOf(each)
    if (owner !== null) touched.add(owner)
  }
  const [first, second] = touched

  // Several lines at once were pasted in, or it’s a whole new program.
  if (first !== undefined && second !== undefined) return { line: to - from > after.length / 2 ? track.lines[0]! : first, step: -1, scope: 'all', take: take + 1 }

  const within = (next: Reading): Reading => ({ ...next, step: Math.min(next.step, track.stepsOf(next.line, next.scope === 'typed') - 1) })
  // The line it was on can have another number now.
  const here = line < from ? line : line >= to - moved ? line + moved : from

  if (first !== undefined) {
    if (line >= 0 && here === first) return within({ line: first, step: stepFor(first) ?? step, scope: 'typed', take })
    const isNew = moved > 0 || !before[from]?.trim()
    return { line: first, step: isNew ? -1 : (stepFor(first) ?? 0), scope: 'typed', take: take + 1 }
  }

  // Nothing to draw in what was typed: an empty line, or a note.
  if (line >= 0 && track.lines.includes(here)) return within({ line: here, step, scope: isRange(scope) ? 'all' : scope, take })
  // The line it was on is gone, so it falls back to the one above.
  const above = track.lines.findLast((each) => each < from)
  return above === undefined ? start(track, 'all', take + 1) : { line: above, step: track.stepsOf(above, true) - 1, scope: 'typed', take: take + 1 }
}
