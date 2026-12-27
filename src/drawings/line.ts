import type { Language, LanguageId } from '../languages/types'
import type { Seg } from '../lib/meaning'
import { matchShape, type PartState, type Shape } from '../lib/shapes'
import { type Facts, guideFacts } from './facts'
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
}

/** What the learner has typed, and what’s known about it. */
export interface Typed {
  parts: PartState[]
  goes?: string[] | undefined
  facts: Facts
}

/** A shape’s own example, taken apart. */
export function exampleOf(language: Language, wanted: Shape): { shape: Shape; parts: PartState[] } {
  const { id } = wanted
  // A few shapes are understood without being in the guide, such as `int nums[10];` in C++.
  const guide = language.shapes.find((each) => each.id === id) ?? wanted
  // The guide says `new List<Type>()`, but its example needs the piece to be `new List<string>()`.
  const fitting = language.detectShape([guide.example], 0)
  const shape = fitting?.id === id ? fitting : guide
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
    if ('fixed' in part) return { text: part.fixed.trim(), slot: null, own: true }
    const spare = borrowed[position++]?.typed ?? ''
    const { status, typed: text } = parts[index]!
    const own = status === 'done' || !!text
    return { text: own ? closed(text) : spare, slot: part.slot, own }
  })
  const holes = pieces.filter((piece) => piece.slot !== null)
  return {
    language: language.id,
    kind: shape.id.replace(/^\w+:/, ''),
    pieces,
    hole: (which) => (typeof which === 'number' ? holes[which] : holes.find((piece) => piece.slot === which))?.text ?? '',
    lead: pieces[0]?.slot === null ? pieces[0].text : '',
    goes: typed?.goes ?? null,
    ...(typed?.facts ?? guideFacts),
  }
}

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

/** Everyday words inside `say`, where anything filled in would otherwise be code. */
export const plain = (words: string) => ({ words })

/** A sentence where everything filled in is code: say`${'='} puts ${value} inside.` */
export const say = (words: TemplateStringsArray, ...filled: (string | number | { words: string })[]): Seg[] =>
  words.flatMap((text, index): Seg[] => {
    const next = filled[index]
    return [...(text ? [text] : []), ...(next === undefined ? [] : [typeof next === 'object' ? next.words : { code: String(next) }])]
  })
