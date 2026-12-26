import type { Concept } from './concepts'

/** A piece of a sentence: plain words, or a bit of the learner's own code. */
export type Seg = string | { code: string }

export interface Meaning {
  concept: Concept
  /** 1-based lines this statement covers, including everything inside it. */
  line: number
  endLine: number
  text: Seg[]
  /** Values a loop will go through, when they can be known without running. */
  preview?: string[]
  /** Character ranges that show what kind of statement this is. */
  marks: { from: number; to: number }[]
  children: Meaning[]
  incomplete?: boolean
  /** For loops: going through things one by one, counting, or repeating while something is true. */
  loop?: 'each' | 'count' | 'while'
  /** Where the statement starts, to tell apart two that share a line. */
  at?: number
}

export const MAX_PREVIEW = 12

/** How a comparison sounds when it’s read out. */
export const compareWords: Record<string, string> = {
  '==': 'is equal to',
  '!=': 'is not equal to',
  '>': 'is more than',
  '<': 'is less than',
  '>=': 'is at least',
  '<=': 'is at most',
}

/** Every statement on every line, flattened, so a line number can be looked up. */
export function flatten(meanings: Meaning[]): Meaning[] {
  return meanings.flatMap((meaning) => [meaning, ...flatten(meaning.children)])
}

export function conceptsByLine(meanings: Meaning[]): Map<number, Concept> {
  const map = new Map<number, Concept>()
  for (const meaning of flatten(meanings)) if (!map.has(meaning.line)) map.set(meaning.line, meaning.concept)
  return map
}

/** Finds what a step of the running program is about. */
export function meaningFinder(meanings: Meaning[]): (step: { line: number; at?: number }) => Meaning | undefined {
  const byPlace = new Map<number, Meaning>()
  const byLine = new Map<number, Meaning>()
  for (const meaning of flatten(meanings)) {
    if (meaning.at !== undefined && !byPlace.has(meaning.at)) byPlace.set(meaning.at, meaning)
    if (!byLine.has(meaning.line)) byLine.set(meaning.line, meaning)
  }
  return ({ line, at }) => (at === undefined ? undefined : byPlace.get(at)) ?? byLine.get(line)
}

export function joinSegs(groups: Seg[][], separator = ', ', last = separator): Seg[] {
  return groups.flatMap((group, index) => (index === 0 ? group : [index === groups.length - 1 ? last : separator, ...group]))
}

