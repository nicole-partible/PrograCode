import type { Language } from '../languages/types'
import { flatten, type Meaning, type Seg } from '../lib/meaning'
import type { Track } from '../lib/reading'
import { matchShape, type Part, type PartState, type Shape, withoutNote } from '../lib/shapes'
import { sceneFor } from '.'
import { factsAt } from './facts'
import type { Found } from './found'
import { exampleOf, type Line, readLine, say } from './line'
import { anyBox, aNote, kindOf, shapeToDraw, wordsOnly } from './others'
import type { Scene } from './scene'

/* A whole program, cut into the lines that have something to show. Lines are counted from 0. */

export interface DrawnLine {
  shape: Shape
  parts: PartState[]
  line: Line
  scene: Scene
}

export interface Program extends Track {
  /** The drawing of one line. It’s only made when it’s needed, and then kept. */
  draw: (line: number, isTyped: boolean) => DrawnLine
}

/** One statement, which can go on for several lines. Both ends are included. */
interface Statement {
  from: number
  to: number
  /** All of it on one line, without the notes beside it. */
  code: string
  meaning?: Meaning | undefined
  /** Whether it’s all a note for people. */
  isNote?: boolean
}

/** Which brackets are still open, and which quote is. */
function stillOpen(code: string): { brackets: string[]; quote: string } {
  const brackets: string[] = []
  let quote = ''
  for (let at = 0; at < code.length; at++) {
    const char = code[at]!
    if (quote) {
      if (char === '\\') at++
      else if (code.startsWith(quote, at)) {
        at += quote.length - 1
        quote = ''
      }
    } else if ('"\'`'.includes(char)) {
      quote = code.startsWith(char.repeat(3), at) && char !== '`' ? char.repeat(3) : char
      at += quote.length - 1
    } else if ('([{'.includes(char)) brackets.push(char)
    else if (')]}'.includes(char)) brackets.pop()
  }
  return { brackets, quote }
}

/** Whether something that was opened never closes. The brace of a block closes further down. */
function isCut(code: string): boolean {
  const { brackets, quote } = stillOpen(code)
  return !!quote || brackets.length > (code.endsWith('{') ? 1 : 0)
}

/** What’s missing from a line like that. */
function whatsOpen(code: string): Seg[] {
  const { brackets, quote } = stillOpen(code)
  if (quote) return say`The ${quote} isn’t closed yet, so the text doesn’t end.`
  const open = brackets.at(code.endsWith('{') ? -2 : -1)!
  return say`The ${open} isn’t closed yet. It needs a ${{ '(': ')', '[': ']', '{': '}' }[open]!}.`
}

/** Whether a line ends by opening a block, and not a list or a table. */
const opensBlock = (code: string, isPython: boolean) =>
  isPython ? /:$/.test(code) && !stillOpen(code).brackets.length : /\{$/.test(code) && (/=>\s*\{$/.test(code) || !/([=([,:{?\]>]|\breturn|\bnew\s+[\w<>, ]+|\benum\s[\w ]+)\s*\{$/.test(code))

/** Whether a statement carries on below. */
function goesOn(code: string, next: string, isPython: boolean): boolean {
  if (opensBlock(code, isPython)) return false
  const { brackets, quote } = stillOpen(code)
  // A plain quote can’t go on to the next line, so it’s only a mistake.
  if (quote.length === 3 || quote === '`' || (!quote && brackets.length)) return true
  if (quote) return false
  if (isPython) return /\\$/.test(code)
  return /(?:[^+\-/*]|^)[=+\-*/,&|?<]$/.test(code) || /^(\.(?!\.)|\?|:(?!:)|&&|\|\||<<|>>|\+(?!\+))/.test(next)
}

/** Puts the next line after what’s there already. */
function join(code: string, next: string): string {
  const before = code.replace(/\s*\\$/, '')
  if (/^[)\]}]/.test(next)) return `${before.replace(/,$/, '')}${next.startsWith('}') ? ' ' : ''}${next}`
  return `${before}${/[([]$/.test(before) || /^[.;,]/.test(next) ? '' : ' '}${next}`
}

const isNoteMeaning = ({ text }: Meaning) => typeof text[0] === 'string' && text[0].startsWith('A note for people')

/** Takes the shared spaces off the front of some lines, so they can be read on their own. */
function dedent(lines: string[]): string[] {
  const least = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)))
  return lines.map((line) => line.slice(Number.isFinite(least) ? least : 0))
}

/** A note can be longer than a line. Its first words are enough. */
function noteAt(lines: string[], from: number, to: number): Statement {
  const first = lines[from]!.trim()
  if (from === to) return { from, to, code: first, isNote: true }
  const words = lines.slice(from, to + 1).map((line) => line.trim().replace(/^(?:#+|\/\/+|\/?\*+\/?|"""|'''|["'])\s*|\s*(?:\*\/|"""|'''|["'])$/g, ''))
  const [mark = ''] = /^(?:#|\/\/|\/\*|"""|'''|["'])/.exec(first) ?? []
  return { from, to, code: `${mark} ${words.find(Boolean) ?? ''}…`, isNote: true }
}

/** Lines with nothing but brackets show nothing. */
const isBare = (text: string) => /^[{}()[\];,]*$/.test(text) || /^(public|private|protected)\s*:$/.test(text)

function statementsOf(language: Language, lines: string[], meanings: Meaning[]): Statement[] {
  const isPython = language.id === 'python'
  const found: Statement[] = []
  let isInNote = false
  const texts = lines.map((line) => {
    if (isPython) return withoutNote(line, '#').trim()
    if (isInNote) {
      if (!line.includes('*/')) return ''
      isInNote = false
      return line.slice(line.indexOf('*/') + 2).trim()
    }
    const text = withoutNote(line, '//').replace(/\/\*.*?\*\//g, '').trim()
    if (!text.startsWith('/*')) return text
    isInNote = true
    return ''
  })
  const isNote = (line: number) => !texts[line] && !!lines[line]?.trim()

  const read = (first: number, last: number, meaningsHere: Meaning[], depth: number) => {
    const starts = new Map<number, Meaning>()
    for (const meaning of flatten(meaningsHere)) if (!starts.has(meaning.line - 1)) starts.set(meaning.line - 1, meaning)
    let at = first
    while (at <= last) {
      const text = texts[at] ?? ''
      const meaning = starts.get(at)
      if (isNote(at) || (meaning && isNoteMeaning(meaning))) {
        let to = Math.max(at, (meaning?.endLine ?? 0) - 1)
        while (to < last && isNote(at) && isNote(to + 1)) to++
        found.push(noteAt(lines, at, to))
        at = to + 1
        continue
      }
      if (isBare(text)) {
        at++
        continue
      }
      // The end of a block or a list belongs to where it started.
      if (!meaning && /^[})\]]/.test(text) && !shapeToDraw({ language, lines, index: at, text, isTyped: false })) {
        at++
        continue
      }
      const end = Math.min(last, (meaning?.endLine ?? at + 1) - 1)
      let [to, code] = [at, text]
      const nextFull = (from: number) => {
        let next = from + 1
        while (next <= end && !texts[next]) next++
        return next
      }
      for (let next = nextFull(at); next <= end && goesOn(code, texts[next]!, isPython); next = nextFull(next)) {
        to = next
        code = join(code, texts[next]!)
      }
      // A bracket that never closes is a slip of the hand. The lines below it aren’t part of it.
      const isOpen = goesOn(code, '', isPython)
      if (isOpen) [to, code] = [at, text]
      found.push({ from: at, to, code, meaning })
      if (meaning && !meaning.children.length && end > to && depth < 6) {
        // The block below was taken in whole, so it’s read again on its own.
        const last = /^[)\]}]/.test(texts[end] ?? '') && !isPython ? end - 1 : end
        const inside = dedent(lines.slice(to + 1, last + 1))
        read(to + 1, last, language.explain('\n'.repeat(to + 1) + inside.join('\n')), depth + 1)
        at = end + 1
      } else at = to + 1
    }
  }
  read(0, lines.length - 1, meanings, 0)
  return found
}

/** An example from the guide, as a program of one line. */
export function exampleProgram(language: Language, wanted: Shape): Program {
  const { shape, parts } = exampleOf(language, wanted)
  const line = readLine(language, shape)
  const scene = sceneFor(line)!
  return { lines: [0], ownerOf: () => 0, stepsOf: () => scene.beats.length, draw: () => ({ shape, parts, line, scene }) }
}

/** Takes a meaning apart into sentences. Dots inside code don’t count. */
export function sentencesOf(text: Seg[]): Seg[][] {
  const all: Seg[][] = [[]]
  for (const seg of text) {
    if (typeof seg !== 'string') {
      all.at(-1)!.push(seg)
      continue
    }
    const [first = '', ...more] = seg.split(/(?<=[.?!…])\s+/)
    if (first) all.at(-1)!.push(first)
    for (const each of more) all.push(each ? [each] : [])
  }
  return all.filter((sentence) => sentence.length).map((sentence) => {
    const last = sentence.at(-1)!
    if (typeof last !== 'string') return [...sentence, '.']
    const end = last.replace(/\s*[:,;]?\s*$/, '')
    return [...sentence.slice(0, -1), /[.?!…]$/.test(end) ? end : `${end}.`]
  })
}

const isFixed = (part: Part | undefined, text: string) => !!part && 'fixed' in part && part.fixed.trim() === text

/** Lines a shape up with a whole line. What’s only missing at the end is left out of the shape. */
function fitted(shape: Shape, text: string, comment: string, isTyped: boolean): { shape: Shape; parts: PartState[]; complete: boolean } {
  const [only, second] = shape.parts
  // Words about a whole line go with any line.
  if (only && 'slot' in only && only.slot === 'line' && !second) return { shape, parts: [{ part: only, status: 'done', typed: text }], complete: true }
  const { parts, complete } = matchShape(shape, text, comment)
  const last = shape.parts.at(-1)
  const isMissing = parts.at(-1)?.typed === '' && (isFixed(last, ';') || (isFixed(last, '{') && !isTyped && !/[{;]$/.test(text)))
  if (complete || !isMissing || (isTyped && 'fixed' in last! && !last.optional)) return { shape, parts, complete }
  const shorter = { ...shape, parts: shape.parts.slice(0, -1) }
  const again = matchShape(shorter, text, comment)
  return again.complete ? { shape: shorter, parts: again.parts, complete: true } : { shape, parts, complete }
}

/** `found` is what trying the program told. Without it, only what the code itself says is known. */
export function readProgram(language: Language, lines: string[], meanings: Meaning[], found: Found | null = null): Program {
  const statements = statementsOf(language, lines, meanings)
  const byLine = new Map(statements.map((statement) => [statement.from, statement]))
  const owners = new Map<number, number>()
  for (const { from, to } of statements) for (let line = from; line <= to; line++) owners.set(line, from)
  // The end of a block can say more than a bracket: `}, 1000);`
  for (const { from, meaning } of statements) {
    const end = (meaning?.endLine ?? 0) - 1
    if (end > from && !owners.has(end) && lines[end]?.trim() && !isBare(withoutNote(lines[end], language.comment).trim())) owners.set(end, from)
  }
  const drawn = new Map<string, DrawnLine>()

  const make = ({ from, to, code, meaning, isNote }: Statement, isTyped: boolean): DrawnLine => {
    const next = lines.slice(to + 1).findIndex((line) => line.trim())
    const below = next < 0 ? '' : lines[to + 1 + next]!.trim()
    // Some people put the brace on a line of its own.
    const isBraceBelow = language.id !== 'python' && below === '{' && !/[{;]$/.test(code)
    const wholes = [isBraceBelow ? `${code} {` : code]
    const ending = lines[(meaning?.endLine ?? 0) - 1]?.trim()
    if (meaning && meaning.endLine - 1 > to && stillOpen(code).brackets.length > 1 && ending?.startsWith('}')) wholes.push(`${code}…${withoutNote(ending, language.comment)}`)

    const indent = /^\s*/.exec(lines[from]!)![0]
    const facts = factsAt(lines, from, found)
    // A line can be fine, even if nothing here knows what it means.
    const isUnknown = !!meaning?.incomplete && !isTyped && language.id !== 'python' && /[;{}]$/.test(code) && (!stillOpen(code).brackets.length || /\{$/.test(code))
    const isUnfinished = !!meaning?.incomplete && !isUnknown
    const finish = (wanted: Shape, text: string): DrawnLine | null => {
      const { shape, parts, complete } = fitted(wanted, text, language.comment, isTyped)
      const line = readLine(language, shape, {
        parts,
        goes: meaning?.preview,
        code: text,
        says: kindOf(shape) === 'line' && isCut(text) ? [whatsOpen(text)] : meaning && !isUnknown ? sentencesOf(meaning.text) : [],
        isUnfinished: !complete || (kindOf(shape) === 'line' && (isUnfinished || isCut(text))),
        facts,
      })
      const scene = sceneFor(line)
      return scene && { shape, parts, line, scene }
    }

    if (isNote) return finish(aNote, code)!
    for (const text of wholes) {
      const place = { language, lines: lines.map((line, index) => (index === from ? indent + text : line)), index: from, text, isTyped }
      let shape = shapeToDraw(place)
      if (!isTyped && (!shape || !fitted(shape, text, language.comment, false).complete)) shape = anyBox(place) ?? shape
      if (!shape) continue
      // The colour is the one that the words have in the editor.
      if (meaning && meaning.concept !== 'other') shape = { ...shape, concept: meaning.concept }
      const { complete } = fitted(shape, text, language.comment, isTyped)
      // If the line is right but doesn’t fit the shape, its own words are better.
      const isRight = complete || isTyped || isUnfinished
      const made = isRight && (complete || text === wholes.at(-1)) ? finish(shape, text) : null
      if (made) return made
    }
    const whole = wholes.at(-1)!
    return finish(wordsOnly(meaning, whole, isUnfinished || isCut(whole)), whole)!
  }

  const draw: Program['draw'] = (line, isTyped) => {
    const key = `${line} ${isTyped}`
    const known = drawn.get(key)
    if (known) return known
    const made = make(byLine.get(line)!, isTyped)
    drawn.set(key, made)
    return made
  }
  return {
    lines: statements.map(({ from }) => from),
    ownerOf: (line) => owners.get(line) ?? null,
    stepsOf: (line, isTyped) => draw(line, isTyped).scene.beats.length,
    draw,
  }
}
