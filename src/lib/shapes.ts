import type { Concept } from './concepts'

/** One piece of a line: words that never change, or a hole the learner fills. */
export type Part = { fixed: string; optional?: boolean } | { slot: string; hint: string }

export interface Shape {
  id: string
  concept: Concept
  title: string
  parts: Part[]
  example: string
  /** Lines after this one go inside it. */
  opensBlock?: boolean
  /** Whether `select` is as good as `SELECT`. */
  anyCase?: boolean
}

export const fixed = (text: string): Part => ({ fixed: text })
/** A piece that’s good to have, but that the line works without. */
export const optional = (text: string): Part => ({ fixed: text, optional: true })
export const slot = (name: string, hint: string): Part => ({ slot: name, hint })

export type PartStatus = 'done' | 'active' | 'todo' | 'wrong'

export interface PartState {
  part: Part
  status: PartStatus
  /** What the learner has typed for this piece so far. */
  typed: string
}

export interface ShapeMatch {
  shape: Shape
  parts: PartState[]
  complete: boolean
  /** What is still to type, if the line is right so far. Holes are shown by name. */
  rest: { text: string; isSlot: boolean }[]
}

/** These may be left empty and still be right. */
const OPTIONAL_SLOTS = new Set(['inputs', 'items'])

/** Leaves out the note at the end of a line. A `#` inside quotes isn’t one. */
export function withoutNote(line: string, comment: string): string {
  let quote = ''
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = ''
    } else if ('"\'`'.includes(char)) quote = char
    else if (line.startsWith(comment, i) && !/\S/.test(line[i - 1] ?? ' ')) return line.slice(0, i).trimEnd()
  }
  return line
}

/** Lines a shape up against what has been typed, piece by piece. */
export function matchShape(shape: Shape, line: string, comment = '#'): ShapeMatch {
  const { anyCase = false } = shape
  const text = withoutNote(line.trimStart(), comment)
  const parts: PartState[] = []
  let position = 0
  let blocked = false

  shape.parts.forEach((part, index) => {
    if (blocked) {
      parts.push({ part, status: 'todo', typed: '' })
      return
    }
    while (text[position] === ' ') position++
    const remaining = text.slice(position)

    if ('fixed' in part) {
      const want = part.fixed.trim()
      const read = readFixed(remaining, want, anyCase)
      if (read.status === 'done') {
        parts.push({ part, status: 'done', typed: want })
        position += read.length
      } else {
        blocked = true
        parts.push({ part, status: read.status === 'partial' ? 'active' : 'wrong', typed: remaining.trimEnd() })
      }
      return
    }

    const next = nextFixed(shape.parts, index)
    const end = next === null ? remaining.length : findToken(remaining, next, anyCase)
    if (end >= 0) {
      const typed = remaining.slice(0, end).trim()
      position += end
      const empty = typed === '' && !OPTIONAL_SLOTS.has(part.slot)
      // An empty hole with its closing piece already there, as in print(), still needs filling.
      if (empty && next === null) blocked = true
      parts.push({ part, status: empty || (next === null && !balanced(typed)) ? 'active' : 'done', typed })
      return
    }

    const typed = remaining.trim()
    const last = shape.parts[index + 1]
    // Only a mark that may be left out comes after this, so it could be finished.
    if (anyCase && typed && index + 2 === shape.parts.length && last && 'fixed' in last && last.optional && balanced(typed)) {
      position = text.length
      parts.push({ part, status: 'done', typed })
      return
    }
    blocked = true
    parts.push({ part, status: 'active', typed })
  })

  const isOptional = (part: Part) => 'fixed' in part && !!part.optional
  const complete = parts.every((state) => state.status === 'done' || (isOptional(state.part) && state.typed === ''))
  return { shape, parts, complete, rest: parts.some((state) => state.status === 'wrong') ? [] : restOf(parts, text, anyCase) }
}

function restOf(parts: PartState[], text: string, anyCase: boolean): ShapeMatch['rest'] {
  const rest: ShapeMatch['rest'] = []
  for (const { part, status, typed } of parts) {
    if (status === 'done') continue
    if ('slot' in part) {
      if (typed === '') rest.push({ text: part.slot, isSlot: true })
      continue
    }
    const typedAt = typed ? part.fixed.length - part.fixed.trimStart().length + readFixed(typed, part.fixed.trim(), anyCase).at : 0
    rest.push({ text: part.fixed.slice(typedAt), isSlot: false })
  }
  // Don't double a space the learner has already typed.
  const first = rest[0]
  if (first && !first.isSlot && /\s$/.test(text)) first.text = first.text.trimStart()
  // A piece like `for ` only needs its space once something follows it.
  const last = parts.findLast((state) => state.status === 'done')?.part
  if (first?.isSlot && last && 'fixed' in last && /\s$/.test(last.fixed) && !/\s$/.test(text)) rest.unshift({ text: ' ', isSlot: false })
  return rest.filter((piece) => piece.text !== '')
}

/** The text one press of Tab should add: everything up to the next hole. */
export function nextPiece(match: ShapeMatch): string {
  let piece = ''
  for (const part of match.rest) {
    if (part.isSlot) break
    piece += part.text
  }
  return piece
}

function nextFixed(parts: Part[], index: number): string | null {
  for (const part of parts.slice(index + 1)) if ('fixed' in part) return part.fixed.trim()
  return null
}

const isWord = (char: string | undefined) => char !== undefined && /\w/.test(char)

/** Reads a fixed piece from the start of some text. Spaces only matter between two words, so `for(` is as good as `for (`. */
function readFixed(text: string, want: string, anyCase = false): { status: 'done' | 'partial' | 'wrong'; at: number; length: number } {
  let [at, length] = [0, 0]
  const skip = () => {
    while (text[length] === ' ') length++
  }
  while (at < want.length) {
    if (want[at] === ' ') {
      if (isWord(want[at - 1]) && isWord(want[at + 1]) && length < text.length && text[length] !== ' ') return { status: 'wrong', at, length }
      skip()
      if (length >= text.length) return { status: 'partial', at: text.endsWith(' ') ? at + 1 : at, length }
      at++
      continue
    }
    if (at > 0 && !(isWord(want[at - 1]) && isWord(want[at]))) skip()
    if (length >= text.length) return { status: 'partial', at, length }
    if (anyCase ? text[length]!.toLowerCase() !== want[at]!.toLowerCase() : text[length] !== want[at]) return { status: 'wrong', at, length }
    at++
    length++
  }
  return { status: isWord(want.at(-1)) && isWord(text[length]) ? 'wrong' : 'done', at, length }
}

/** Finds a fixed piece outside any brackets or quotes. At the very end it may be half typed, as in `for item i`. */
function findToken(text: string, token: string, anyCase = false): number {
  let depth = 0
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = ''
      continue
    }
    const isStart = anyCase ? char.toLowerCase() === token[0]!.toLowerCase() && !/,\s*$/.test(text.slice(0, i)) : char === token[0]
    const { status } = depth === 0 && isStart && !(isWord(char) && isWord(text[i - 1])) ? readFixed(text.slice(i), token, anyCase) : { status: 'wrong' }
    if (status === 'done' || (status === 'partial' && (!isWord(char) || text.slice(0, i).trim()))) {
      if (token !== '=' || (text[i + 1] !== '=' && !'=!<>'.includes(text[i - 1] ?? ' '))) return i
    }
    if (char === '"' || char === "'") quote = char
    else if ('([{'.includes(char)) depth++
    else if (')]}'.includes(char)) depth--
  }
  return -1
}

function balanced(text: string) {
  let depth = 0
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = ''
    } else if (char === '"' || char === "'") quote = char
    else if ('([{'.includes(char)) depth++
    else if (')]}'.includes(char)) depth--
  }
  return depth === 0 && quote === ''
}
