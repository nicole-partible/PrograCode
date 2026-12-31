import type { Language, LanguageId } from '../languages/types'
import type { Seg } from '../lib/meaning'
import { matchShape, type PartState, type Shape } from '../lib/shapes'
import { type Facts, guideFacts } from './facts'
import type { Stage } from './sql/stage'
import { closed } from './words'

export interface Piece {
  text: string
  /** The hole’s name, or null for a solid piece. */
  slot: string | null
  /** False when the learner hasn’t filled this hole yet, so its text is the example’s. */
  own: boolean
}

/** One line of code, ready to be drawn. */
export interface Line extends Facts {
  language: LanguageId
  /** Which syntax it is, without the language in front: `store` or `else-if`. */
  kind: string
  pieces: Piece[]
  /** What’s in a hole, by its name or its position. Empty if there’s no such hole. */
  hole: (which: string | number) => string
  /** The first solid piece, such as `int` or `let`. Empty if the line starts with a hole. */
  lead: string
  /** What a loop goes through, when that’s known without running it. */
  goes: string[] | null
  /** The whole line, as it’s written. */
  code: string
  /** What the line means, sentence by sentence. */
  says: Seg[][]
  /** Whether there’s more to type before it means anything. */
  isUnfinished: boolean
  /** What a line of SQL did to its table, step by step. Without it, the guide’s own example is used. */
  stages?: Stage[]
}

/** What the learner has typed, and what’s known about it. */
export interface Typed {
  parts: PartState[]
  goes?: string[] | undefined
  code?: string
  says?: Seg[][]
  isUnfinished?: boolean
  facts: Facts
}

/** `std::cout` is `cout`, with its first name in front. */
export const plainName = (code: string) => code.replace(/\bstd::(?=\w)/g, '')

/** A shape’s own example, taken apart. */
export function exampleOf(language: Language, wanted: Shape): { shape: Shape; parts: PartState[] } {
  const { id } = wanted
  // A few shapes are understood without being in the guide, such as `int nums[10];` in C++.
  const guide = language.shapes.find((each) => each.id === id) ?? wanted
  // The guide says `new List<Type>()`, but its example needs the piece to be `new List<string>()`.
  const fitting = language.detectShape([guide.example], 0)
  const shape = fitting?.id === id && !guide.anyCase ? fitting : guide
  return { shape, parts: matchShape(shape, guide.example, language.comment).parts }
}

/** Gets a line ready to draw: the learner’s own, or the shape’s example. */
export function readLine(language: Language, wanted: Shape, typed?: Typed): Line {
  const example = exampleOf(language, wanted)
  const shape = typed ? wanted : example.shape
  const parts = typed?.parts ?? example.parts
  const borrowed = example.parts.filter(({ part }) => 'slot' in part)
  let position = 0
  const pieces = shape.parts.map((part, index): Piece => {
    if ('fixed' in part) return { text: plainName(part.fixed.trim()), slot: null, own: true }
    const spare = borrowed[position++]?.typed ?? ''
    const { status, typed: text } = parts[index]!
    const own = status === 'done' || !!text
    return { text: own ? plainName(closed(text)) : spare, slot: part.slot, own }
  })
  const holes = pieces.filter((piece) => piece.slot !== null)
  return {
    language: language.id,
    kind: shape.id.replace(/^\w+:/, ''),
    pieces,
    hole: (which) => (typeof which === 'number' ? holes[which] : holes.find((piece) => piece.slot === which))?.text ?? '',
    lead: pieces[0]?.slot === null ? pieces[0].text : '',
    goes: typed?.goes ?? null,
    code: typed?.code ?? shape.example,
    says: typed?.says ?? [],
    isUnfinished: typed?.isUnfinished ?? false,
    ...(typed?.facts ?? guideFacts),
  }
}

/** Goes in front of what some boxes hold, when that’s only an example, or changes each time round. */
export const upFront = (line: Line, names: string[]) => (names.some(line.isExample) ? 'Say ' : names.some(line.varies) ? 'The first time round, ' : '')

/** What a block does when it’s all on one line, as in `if (x) return;`. Empty when its lines are below. */
export const doneInline = ({ hole }: Line) => hole('then').replace(/\s*\}$/, '').replace(/;$/, '').trim()

/** How to talk about what’s inside a block, which can also be the rest of the line. */
export const insideOf = (line: Line) =>
  doneInline(line) ? { lines: 'the rest of this line', run: 'runs', again: 'it runs again', them: 'it' } : { lines: 'the lines inside', run: 'run', again: 'they run again', them: 'them' }

/** Points at pieces of the line: a hole’s name, some solid text, or a position. */
export type Pointer = string | number

export function piecesAt({ pieces }: Line, pointers: Pointer[]): number[] {
  return pointers.flatMap((pointer) => {
    if (typeof pointer === 'number') return pieces[pointer] ? [pointer] : []
    const holes = pieces.flatMap((piece, index) => (piece.slot === pointer ? [index] : []))
    if (holes.length) return holes
    const solid = pieces.findIndex((piece) => piece.slot === null && piece.text.includes(pointer))
    return solid < 0 ? [] : [solid]
  })
}

/** Several bits of code in one sentence: `a`, `b` and `c`. */
export const listed = (codes: string[], last = ' and '): Seg[] => codes.flatMap((code, index): Seg[] => [...(index ? [index === codes.length - 1 ? last : ', '] : []), { code }])

/** Everyday words inside `say`, where anything filled in would otherwise be code. */
export const plain = (words: string) => ({ words })

/** A sentence where everything filled in is code: say`${'='} puts ${value} inside.` */
export const say = (words: TemplateStringsArray, ...filled: (string | number | { words: string })[]): Seg[] =>
  words.flatMap((text, index): Seg[] => {
    const next = filled[index]
    return [...(text ? [text] : []), ...(next === undefined ? [] : [typeof next === 'object' ? next.words : { code: String(next) }])]
  })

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
