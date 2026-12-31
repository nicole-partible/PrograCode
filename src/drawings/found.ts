import { editBetween } from '../lib/reading'
import type { Frame, Step, Value } from '../runner/types'
import { inputsIn, leadingTo, loopsBetween } from './blocks'
import { isNumber, isText, unquoted } from './words'

/* What was in the boxes when the program was tried out. Lines are counted from 0. */

/** What one try told about a program. */
export interface Found {
  /** The program as it was then. */
  lines: string[]
  /** Each line’s first step, and the one after it. */
  steps: Step[]
  /** What was typed at each line that asked, the first time. */
  typed: Map<number, string>
  /** The lines that couldn’t run, so they were left out. */
  skipped: Set<number>
  /** From this step on it isn’t the program itself, but likely calls of the commands that nothing runs yet. */
  madeUp: number
}

/** What was found out about one line, the first time the program got there. */
export interface Seen {
  /** The boxes just before the line ran, and just after. */
  before: Frame[]
  after: Frame[]
  /** Whether the line ran as it is, so every name in it stands for a box. */
  isRun: boolean
  /** Whether what went into the command is only an example. */
  isExample: boolean
  /** Loops above the line that never got to their end, so what they change isn’t known. */
  loops: string[]
  /** What the line itself put on the screen. */
  wrote: string | null
  /** What it sent back, if it’s a `return`. */
  gave: string
  typed: string
}

/** The boxes just before a step. */
const boxesAt = ({ steps }: Found, index: number): Frame[] => (index ? steps[index - 1]!.frames : [])
/** Which run of a command a step is part of. */
const runOf = (found: Found, index: number) => boxesAt(found, index).at(-1)?.id ?? 0

/** The next step in the same run of the same command. */
function nextOf(found: Found, index: number): number {
  const run = runOf(found, index)
  for (let next = index + 1; next < found.steps.length; next++) if (runOf(found, next) === run) return next
  return -1
}

function boxesAfter(found: Found, index: number): Frame[] {
  const next = nextOf(found, index)
  if (next >= 0) return boxesAt(found, next)
  const last = found.steps.at(-1)!.frames
  return (last.at(-1)?.id ?? 0) === runOf(found, index) ? last : []
}

/** The learner may have typed since. This is the line that a line was, if it was there already. */
export function lineThen({ lines: then }: Found, now: string[], line: number, { from, to, moved } = editBetween(then, now)): number {
  return line < from ? line : line >= to ? line - moved : Math.min(line, to - moved)
}

/** `null` if the program never got anywhere near the line. */
export function seenAt(found: Found, lines: string[], here: number): Seen | null {
  const { steps } = found
  const edit = editBetween(found.lines, lines)
  const then = (line: number) => lineThen(found, lines, line, edit)
  const first = (line: number, event: Step['event']) => steps.findIndex((step) => step.event === event && step.line - 1 === line)
  const old = then(here)
  const isSame = found.lines[old] === lines[here]

  // A line that makes a command is about what goes in, so what counts is the first call.
  const call = isSame ? first(old, 'call') : -1
  if (call >= 0) return { before: boxesAt(found, call), after: boxesAfter(found, call), isRun: true, isExample: call >= found.madeUp, loops: [], wrote: null, gave: '', typed: '' }

  const at = first(old, 'line')
  if (at < 0) {
    for (const index of leadingTo(lines, here)) {
      const before = then(index)
      const [passed, called] = [first(before, 'line'), first(before, 'call')]
      const boxes = called >= 0 ? boxesAt(found, called) : inputsIn(lines[index]!) !== null ? null : passed >= 0 ? boxesAfter(found, passed) : undefined
      if (boxes === null) return null
      if (boxes) return { before: boxes, after: [], isRun: false, isExample: Math.max(passed, called) >= found.madeUp, loops: loopsBetween(lines, index, here), wrote: null, gave: '', typed: '' }
    }
    return null
  }
  const isRun = isSame && !found.skipped.has(old)
  // One line can hold several steps: `if (isLate) console.log("Hurry!");`
  let wrote: string | null = null
  for (let index = at; steps[index]?.event === 'line' && steps[index]!.line - 1 === old && runOf(found, index) === runOf(found, at); index++) {
    const text = steps[index]!.wrote
    if (typeof text === 'string') wrote = (wrote ?? '') + text
  }
  const back = steps[nextOf(found, at)]
  return {
    before: boxesAt(found, at),
    after: isRun ? boxesAfter(found, at) : [],
    isRun,
    isExample: at >= found.madeUp,
    loops: [],
    wrote: isRun ? wrote : null,
    gave: isRun && back?.event === 'return' && /\breturn\b/.test(lines[here]!) ? (back.value ?? '') : '',
    typed: isRun ? (found.typed.get(old) ?? '') : '',
  }
}

/** What each language calls the two halves of an entry in a table. */
const HALVES: Record<string, string> = { first: 'key', Key: 'key', second: 'value', Value: 'value' }

/** What’s at a place in a list or a text, or under a key in a table. */
function under(value: Value, key: string): Value | undefined {
  if (value.kind === 'grid') return undefined
  if ('entries' in value) return value.entries.find(([each]) => unquoted(each) === unquoted(key))?.[1]
  if (!/^-?\d+$/.test(key)) return undefined
  const place = Number(key)
  if (value.kind === 'list') return value.items[place < 0 && !value.more ? value.items.length + place : place]
  const letter = isText(value.text) ? [...unquoted(value.text)].at(place) : undefined
  return letter === undefined ? undefined : { ...value, text: `"${letter}"` }
}

/**
 * Finds what’s in a box by its name, or by the way to it: `age`, `rex.name`, `ages["Ana"]`, or a plain `name` that belongs to the thing itself.
 * A command inside another one can see the other’s boxes. If the line ran, that’s where the rest of its names are.
 */
export function look(frames: Frame[], way: string, isRun = true): Value | undefined {
  const dotted = /^[\w$]+(?:(?:\.|->)[\w$]+)*/.exec(way)?.[0] ?? ''
  for (const frame of isRun ? [...frames].reverse() : [frames.at(-1), frames[0]]) {
    const box = (key: string) => frame?.vars.findLast(([each]) => each === key)?.[1]
    for (let name = dotted; name; name = name.replace(/(?:^|\.|->)[\w$]+$/, '')) {
      let value = box(name) ?? box(`this.${name}`) ?? box(`this->${name}`)
      let rest = way.slice(name.length)
      while (value && rest) {
        const [part, field, place] = /^(?:(?:\.|->)([\w$]+)|\[\s*([^[\]]+?)\s*\])/.exec(rest) ?? []
        if (!part) return undefined
        const key: string = field ?? (isNumber(place!) || isText(place!) ? place! : [look(frames, place!, isRun)].map((each) => (each ? textOf(each) : ''))[0]!)
        value = under(value, key) ?? (field && HALVES[field] ? under(value, HALVES[field]) : undefined)
        rest = rest.slice(part.length)
      }
      if (value) return value
    }
  }
  return undefined
}

/** Python writes text with single quotes. Most people type the double ones. */
const quoted = (text: string) => (/^'[^"]*'?$/.test(text) ? `"${text.replace(/^'|'$/g, '').replace(/\\'/g, "'")}"` : text)

/** A value, the way it’s written in code. */
export function textOf(value: Value): string {
  if (value.kind === 'atom') return value.type === 'str' ? quoted(value.text) : value.text
  if (value.kind === 'grid') return `${value.total} rows`
  const rest = value.more ? ['…'] : []
  if (value.kind === 'object' && value.type === 'entry') return value.entries.map(([, half]) => textOf(half)).join(': ')
  if (value.kind !== 'list') return value.kind === 'object' && value.type !== 'object' ? value.type : `{${[...value.entries.map(([key, item]) => `${quoted(key)}: ${textOf(item)}`), ...rest].join(', ')}}`
  const letters = lettersIn(value.items)
  if (letters !== null) return letters
  const items = [...value.items.map(textOf), ...rest].join(', ')
  if (value.type === 'tuple') return value.items.length === 1 ? `(${items},)` : `(${items})`
  return /set$/i.test(value.type) ? `{${items}}` : `[${items}]`
}

/** In C, text is a row of letters, up to a mark that shows where it ends. */
function lettersIn(items: Value[]): string | null {
  const letters = items.map((item) => (item.kind === 'atom' && item.type === 'char' ? item.text.slice(1, -1) : null))
  const end = letters.indexOf('\\0')
  return end < 0 || letters.slice(0, end).includes(null) ? null : `"${letters.slice(0, end).join('')}"`
}

/** The things in a list. `null` if it isn’t one. */
export function itemsIn(value: Value): string[] | null {
  if (value.kind !== 'list' || lettersIn(value.items) !== null) return null
  return [...value.items.map(textOf), ...(value.more ? ['…'] : [])]
}
