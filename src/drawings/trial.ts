import type { Language } from '../languages/types'
import type { Meaning } from '../lib/meaning'
import type { Limits } from '../runner/recorder'
import type { ProgramError, RunResult } from '../runner/types'
import { callsFor, type Extra } from './calls'
import type { Found } from './found'
import { likelyAnswers } from './likely'
import { readProgram } from './program'
import { trySql } from './sql/program'
import { isName, isNumber } from './words'

/* Runs the learner’s program quietly, to find out what each name holds. Someone who’s still typing has lines that can’t run, and nobody answers its questions. */

/** `null` when it’s no use any more, because the code has changed. */
export type Run = (source: string, limits: Limits) => Promise<RunResult | null>

const LIMITS = { steps: 400, seconds: 0.8, once: true }
/** How many lines can be left out or answered, before it settles for what it knows. */
const MOST_TRIES = 24

/** What comes in place of a line that can’t run. The first one still counts as a step, so what’s in the boxes there is known. */
function insteadOf(line: string, index: number, { id }: Language): string[] {
  const indent = /^\s*/.exec(line)![0]
  if (id === 'python') return [`${indent}${/:\s*(#.*)?$/.test(line) ? 'if True:' : 'pass'}`, '']
  const braces = line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/.*$/g, '').replace(/[^{}]/g, '')
  const [closing] = /^\}*/.exec(braces)!
  const nothing = id === 'javascript' ? '0;' : `int left_out_${index} = 0;`
  return [`${indent}${closing}${nothing}${braces.slice(closing.length)}`, indent + braces, '']
}

/** Closes every `{` that’s still open, as it is while someone types from top to bottom. */
function closersFor(lines: string[], { id }: Language): string[] {
  if (id === 'python') return []
  const PAIRS: Record<string, string> = { '{': '}', '(': ')', '[': ']' }
  const bare = lines.join('\n').replace(/\/\*[^]*?(?:\*\/|$)|\/\/.*|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?/g, (text) => text.replace(/[^\n]/g, ' ')).split('\n')
  const open: { bracket: string; line: number }[] = []
  bare.forEach((text, line) => {
    for (const bracket of text.match(/[(){}[\]]/g) ?? []) {
      if (PAIRS[bracket]) open.push({ bracket, line })
      else if (PAIRS[open.at(-1)?.bracket ?? ''] === bracket) open.pop()
    }
    // `if (age >` is a line that isn’t finished. `pets.forEach((pet) => {` is.
    while (open.at(-1)?.line === line && open.at(-1)!.bracket !== '{') open.pop()
  })
  const starts = [...new Set(open.map(({ line }) => line))].reverse()
  return starts.map((start) => {
    const closing = open.filter(({ line }) => line === start).reverse().map(({ bracket }) => PAIRS[bracket]).join('')
    return `${/^\s*/.exec(lines[start]!)![0]}${closing}${/^c/.test(id) && /^\s*(?:class|struct)\b/.test(lines[start]!) ? ';' : ''}`
  })
}

/** Python says which line has nothing inside it yet: `if ready:`. */
const emptyBlock = ({ message }: ProgramError) => Number(/expected an indented block after .* on line (\d+)/.exec(message)?.[1] ?? 0)

const VALUE = `(?:"([^"\\n]{1,20})"|'([^'\\n]{1,20})'|(\\d+))`
const valuesIn = (source: string, before: string) => [...source.matchAll(new RegExp(before + VALUE, 'g'))].map(([, a, b, c]) => a ?? b ?? c!)

/** Words and numbers that the program itself compares with. One of them may be what a loop is waiting for. */
const comparedIn = (source: string) => valuesIn(source, '[!=]==?\\s*')

/** What the program hopes that a name holds: `if choice == 1:`, `if (answer.equals("yes"))`, or the first case of a `switch`. */
function hopedFor(source: string, name: string): string[] {
  if (!isName(name)) return []
  const word = `(?<![\\w$.])${name.replace(/[$.]/g, '\\$&')}(?![\\w$])`
  return valuesIn(source, `(?:${word}(?:\\.\\w+\\(\\))*\\s*===?\\s*|${word}\\.(?:equals|equalsIgnoreCase|Equals)\\(\\s*|\\bstrcmp\\(\\s*${word}\\s*,\\s*|\\b(?:switch|match)\\b\\W*${word}[^]{0,40}?\\bcase\\s+)`)
}

/** The program as it was tried: the learner’s lines, with some calls of our own in between. Lines are counted from 1 there, and from 0 here. */
function sourceOf(lines: string[], { at, calls, main: [start, end] }: Extra) {
  const ours = calls.length ? [start, ...calls, end] : []
  return {
    text: [...lines.slice(0, at), ...ours, ...lines.slice(at)].join('\n'),
    /** Which of the learner’s lines it is. `NaN` if it’s one of ours. */
    lineOf: (number: number) => (number <= at ? number - 1 : number > at + ours.length ? number - 1 - ours.length : NaN),
    numberOf: (line: number) => line + 1 + (line < at ? 0 : ours.length),
    callOf: (number: number) => (number > at + 1 && number < at + ours.length ? number - at - 2 : -1),
  }
}

export async function tryOut(language: Language, typed: string[], meanings: Meaning[], run: Run): Promise<Found | null> {
  if (language.id === 'sql') return trySql(typed, run)
  if (!typed.some((line) => line.trim())) return null
  const program = readProgram(language, typed, meanings)
  const lines = [...typed, ...closersFor(typed, language)]
  const code = lines.join('\n')
  const patched = [...lines]
  const tried = new Map<number, number>()
  const typing = new Map<number, string[]>()
  let extra: Extra = { at: lines.length, calls: [], main: ['', ''] }
  /** The lines that the program gets to by itself. It’s `null` until that’s known. */
  let reached: Set<number> | null = null
  let best: Pick<Found, 'steps' | 'madeUp'> | null = null

  /** Says what to type at a line, the same as its drawing does. */
  const answer = (line: number, question: string) => {
    const owner = program.ownerOf(line)
    const likely = owner === null ? ['hello'] : likelyAnswers(program.draw(owner, false).line, question, (name) => hopedFor(code, name))
    typing.set(line, [...likely, ...comparedIn(code).filter((each) => isNumber(each) === isNumber(likely[0]!))])
  }
  const leaveOut = (line: number, empty: number): boolean => {
    if (patched[empty]?.trimEnd().endsWith(':')) {
      patched[empty] = `${patched[empty]!.trimEnd()} pass`
      return true
    }
    const next = lines[line] === undefined ? undefined : insteadOf(lines[line], line, language)[tried.get(line) ?? 0]
    if (next === undefined) return false
    tried.set(line, (tried.get(line) ?? 0) + 1)
    patched[line] = next
    return true
  }

  for (let tries = 0; tries < MOST_TRIES; tries++) {
    const { text, lineOf, numberOf, callOf } = sourceOf(patched, extra)
    const latest = await run(text, { ...LIMITS, typing: Object.fromEntries([...typing].map(([line, answers]) => [numberOf(line), answers])) })
    if (!latest) return null
    const { status, steps, asks, error, question } = latest
    const own = steps.flatMap(({ line }, index) => (callOf(line) < 0 ? [] : [index]))
    if (steps.length) best = { steps: steps.map((step) => ({ ...step, line: lineOf(step.line) + 1 || 0 })), madeUp: own[0] ?? steps.length }

    if (status === 'input') {
      if (!asks || typing.has(lineOf(asks))) break
      answer(lineOf(asks), question)
    } else if (error && (error.line || reached)) {
      const number = error.line ?? 0
      const busy = callOf(number) >= 0 ? callOf(number) : own.length ? callOf(steps[own.at(-1)!]!.line) : -1
      // A line that was fine until now isn’t what’s wrong. The call is.
      const isCall = callOf(number) >= 0 || (busy >= 0 && reached?.has(lineOf(number)))
      if (!isCall && leaveOut(lineOf(number), lineOf(emptyBlock(error)))) continue
      if (busy < 0 || extra.calls.length < 2) break
      extra = { ...extra, calls: extra.calls.filter((_, index) => index !== busy) }
    } else {
      // An error without a line means that there’s no `main` yet, so nothing has run.
      if (reached || status === 'stopped') break
      reached = new Set(steps.filter(({ event }) => event === 'line').map(({ line }) => line - 1))
      const called = new Set(steps.filter(({ event }) => event === 'call').map(({ line }) => line - 1))
      const more = callsFor(lines, language.id, (line) => called.has(line))
      if (!more) break
      extra = more
    }
  }
  return best && { lines: typed, ...best, typed: new Map([...typing].map(([line, answers]) => [line, answers[0]!])), skipped: new Set(tried.keys()) }
}
