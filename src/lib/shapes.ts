import type { Concept } from './concepts'

/** One piece of a line: words that never change, or a hole the learner fills. */
export type Part = { fixed: string } | { slot: string; hint: string }

export interface Shape {
  id: string
  concept: Concept
  title: string
  parts: Part[]
  example: string
  /** Lines after this one move in. */
  opensBlock?: boolean
}

const fixed = (text: string): Part => ({ fixed: text })
const slot = (name: string, hint: string): Part => ({ slot: name, hint })

// Fixed text carries its own spaces, so joining every part gives a well-spaced line.
export const shapes: Shape[] = [
  {
    id: 'store',
    concept: 'store',
    title: 'Store a value',
    parts: [slot('name', 'a name you choose'), fixed(' = '), slot('value', 'what goes in the box')],
    example: 'score = 10',
  },
  {
    id: 'change',
    concept: 'store',
    title: 'Add to a value',
    parts: [slot('name', 'a box you already made'), fixed(' += '), slot('amount', 'how much to add')],
    example: 'score += 1',
  },
  {
    id: 'list',
    concept: 'store',
    title: 'Make a list',
    parts: [slot('name', 'a name you choose'), fixed(' = '), fixed('['), slot('items', 'things, with commas between'), fixed(']')],
    example: 'fruits = ["apple", "mango"]',
  },
  {
    id: 'lookup',
    concept: 'store',
    title: 'Make a lookup table',
    parts: [
      slot('name', 'a name you choose'),
      fixed(' = '),
      fixed('{'),
      slot('key', 'what you look up'),
      fixed(': '),
      slot('value', 'what you find'),
      fixed('}'),
    ],
    example: 'ages = {"Ana": 9}',
  },
  {
    id: 'append',
    concept: 'store',
    title: 'Add to a list',
    parts: [slot('list', 'a list you already made'), fixed('.append('), slot('item', 'the thing to add'), fixed(')')],
    example: 'fruits.append("kiwi")',
  },
  {
    id: 'print',
    concept: 'show',
    title: 'Show something',
    parts: [fixed('print('), slot('value', 'what to show'), fixed(')')],
    example: 'print("Hello")',
  },
  {
    id: 'input',
    concept: 'ask',
    title: 'Ask a question',
    parts: [slot('name', 'where the answer goes'), fixed(' = '), fixed('input('), slot('question', 'what to ask, in quotes'), fixed(')')],
    example: 'name = input("Your name? ")',
  },
  {
    id: 'if',
    concept: 'decide',
    title: 'Do it only if',
    parts: [fixed('if '), slot('condition', 'something true or false'), fixed(':')],
    example: 'if score > 5:',
    opensBlock: true,
  },
  {
    id: 'elif',
    concept: 'decide',
    title: 'Otherwise, if',
    parts: [fixed('elif '), slot('condition', 'another thing to test'), fixed(':')],
    example: 'elif score > 2:',
    opensBlock: true,
  },
  {
    id: 'else',
    concept: 'decide',
    title: 'Otherwise',
    parts: [fixed('else'), fixed(':')],
    example: 'else:',
    opensBlock: true,
  },
  {
    id: 'for',
    concept: 'repeat',
    title: 'Repeat for each thing',
    parts: [fixed('for '), slot('item', 'a name for the current one'), fixed(' in '), slot('list', 'what to go through'), fixed(':')],
    example: 'for fruit in fruits:',
    opensBlock: true,
  },
  {
    id: 'for-range',
    concept: 'repeat',
    title: 'Repeat a number of times',
    parts: [
      fixed('for '),
      slot('i', 'a name for the counter'),
      fixed(' in '),
      fixed('range('),
      slot('times', 'how many rounds'),
      fixed(')'),
      fixed(':'),
    ],
    example: 'for i in range(3):',
    opensBlock: true,
  },
  {
    id: 'while',
    concept: 'repeat',
    title: 'Repeat while true',
    parts: [fixed('while '), slot('condition', 'keep going while this is true'), fixed(':')],
    example: 'while lives > 0:',
    opensBlock: true,
  },
  {
    id: 'def',
    concept: 'function',
    title: 'Teach a new command',
    parts: [fixed('def '), slot('name', 'what to call it'), fixed('('), slot('inputs', 'what it’s given, or nothing'), fixed(')'), fixed(':')],
    example: 'def double(number):',
    opensBlock: true,
  },
  {
    id: 'return',
    concept: 'function',
    title: 'Hand back an answer',
    parts: [fixed('return '), slot('value', 'the answer')],
    example: 'return number * 2',
  },
  {
    id: 'import',
    concept: 'function',
    title: 'Bring in a toolkit',
    parts: [fixed('import '), slot('toolkit', 'its name, like random')],
    example: 'import random',
  },
]

const byId = new Map(shapes.map((shape) => [shape.id, shape]))
export const shapeById = (id: string) => byId.get(id)!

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

/** Works out which shape a line is heading towards. `null` means there is nothing useful to say. */
export function detectShape(line: string, context: { inFunction?: boolean; afterIf?: boolean } = {}): Shape | null {
  const text = line.trimStart()
  if (!text || text.startsWith('#')) return null
  const word = /^[A-Za-z_]\w*/.exec(text)?.[0]
  if (!word) return null
  const after = text.slice(word.length)

  if (after === '' || /^\s/.test(after) || '(:'.includes(after[0]!)) {
    const keyword = keywordShape(word, after === '', context)
    if (keyword === 'for') return shapeById(/^for\s+.+?\s+in\s+ra(n(g(e|$)|$)|$)/.test(text) ? 'for-range' : 'for')
    if (keyword) return shapeById(keyword)
  }

  if (/^\.\s*a(p(p(e(n(d\b.*)?)?)?)?)?$/.test(after) || /^\.append\(/.test(after)) return shapeById('append')

  const target = /^[A-Za-z_][\w.]*(\[[^\]]*\])?/.exec(text)![0]
  const rest = text.slice(target.length)
  if (/^\s*\+=?/.test(rest) && !/^\s*\+[^=]/.test(rest)) return shapeById('change')
  const assigned = /^\s*=(?!=)\s*(.*)$/.exec(rest)
  if (assigned) {
    const value = assigned[1]!
    if (/^inp(u(t(\s*\(|$)|$)|$)/.test(value)) return shapeById('input')
    if (value.startsWith('[') && !/\bfor\b/.test(value)) return shapeById('list')
    if (value.startsWith('{') && !/\bfor\b/.test(value)) return shapeById('lookup')
    return shapeById('store')
  }
  // Just a name so far, most likely about to be given a value.
  return /^\s*$/.test(rest) && target === word ? shapeById('store') : null
}

function keywordShape(word: string, stillTyping: boolean, context: { inFunction?: boolean; afterIf?: boolean }): string | null {
  const keywords = ['print', 'if', 'for', 'while', 'def', 'import', ...(context.afterIf ? ['elif', 'else'] : []), ...(context.inFunction ? ['return'] : [])]
  if (word === 'elif' || word === 'else' || word === 'return') return word
  if (!stillTyping) return keywords.includes(word) ? word : null
  // One letter could be the start of anything.
  if (word.length < 2) return null
  return keywords.find((keyword) => keyword.startsWith(word)) ?? null
}

/** Lines a shape up against what has been typed, piece by piece. */
export function matchShape(shape: Shape, line: string): ShapeMatch {
  const text = line.trimStart().replace(/\s+#.*$/, '')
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
      if (startsWithToken(remaining, want)) {
        parts.push({ part, status: 'done', typed: want })
        position += want.length
      } else {
        const partial = remaining.trimEnd()
        blocked = true
        const onTrack = want.startsWith(partial)
        parts.push({ part, status: onTrack ? 'active' : 'wrong', typed: partial })
      }
      return
    }

    const next = nextFixed(shape.parts, index)
    const end = next === null ? remaining.length : findToken(remaining, next)
    if (end >= 0) {
      const typed = remaining.slice(0, end).trim()
      position += end
      const empty = typed === '' && !OPTIONAL_SLOTS.has(part.slot)
      // An empty hole with its closing piece already there, as in print(), still needs filling.
      if (empty && next === null) blocked = true
      parts.push({ part, status: empty || (next === null && !balanced(typed)) ? 'active' : 'done', typed })
      return
    }

    // The next fixed word may be half typed, as in `for item i`.
    const half = next && /^\w/.test(next) ? /^(.*\S)\s+(\w+)$/.exec(remaining) : null
    if (half && next!.startsWith(half[2]!) && balanced(half[1]!)) {
      parts.push({ part, status: 'done', typed: half[1]! })
      position += remaining.length - half[2]!.length
      return
    }
    blocked = true
    parts.push({ part, status: 'active', typed: remaining.trim() })
  })

  const complete = parts.every((state) => state.status === 'done')
  return { shape, parts, complete, rest: parts.some((state) => state.status === 'wrong') ? [] : restOf(parts, text) }
}

function restOf(parts: PartState[], text: string): ShapeMatch['rest'] {
  const rest: ShapeMatch['rest'] = []
  for (const { part, status, typed } of parts) {
    if (status === 'done') continue
    if ('slot' in part) {
      if (typed === '') rest.push({ text: part.slot, isSlot: true })
      continue
    }
    const typedAt = typed ? part.fixed.indexOf(typed) + typed.length : 0
    rest.push({ text: part.fixed.slice(typedAt), isSlot: false })
  }
  // Don't double a space the learner has already typed.
  const first = rest[0]
  if (first && !first.isSlot && /\s$/.test(text)) first.text = first.text.trimStart()
  // `for` and `if` only need their space once something follows them.
  if (first?.isSlot && text && /\w$/.test(text)) rest.unshift({ text: ' ', isSlot: false })
  if (first?.isSlot && /[=:]$/.test(text)) rest.unshift({ text: ' ', isSlot: false })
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

function startsWithToken(text: string, token: string) {
  return text.startsWith(token) && !(/\w$/.test(token) && /^\w/.test(text.slice(token.length)))
}

/** Finds a fixed piece outside any brackets or quotes. */
function findToken(text: string, token: string): number {
  let depth = 0
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = ''
      continue
    }
    if (depth === 0 && startsWithToken(text.slice(i), token) && !(/^\w/.test(token) && /\w/.test(text[i - 1] ?? ' '))) {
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
