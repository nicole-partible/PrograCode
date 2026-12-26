/**
 * Remembers how often each shape has been typed, so help can fade as the learner gets it.
 * Seeing the whole shape first, then part of it, then nothing, is what moves it into memory.
 */
export type HelpLevel = 'full' | 'part' | 'none'
export type HelpMode = 'fade' | 'always' | 'off'
export type Memory = Record<string, number>

export const TIMES_PER_LEVEL = 3
const REMEMBERED = TIMES_PER_LEVEL * 3
const KEY = 'progracode.memory'

export function levelOf(memory: Memory, shapeId: string, mode: HelpMode = 'fade'): HelpLevel {
  if (mode === 'always') return 'full'
  if (mode === 'off') return 'none'
  const count = memory[shapeId] ?? 0
  if (count < TIMES_PER_LEVEL) return 'full'
  return count < TIMES_PER_LEVEL * 2 ? 'part' : 'none'
}

export const isRemembered = (memory: Memory, shapeId: string) => (memory[shapeId] ?? 0) >= REMEMBERED

/** 0 to 1: how far along the learner is with this shape. */
export const progressOf = (memory: Memory, shapeId: string) => Math.min(1, (memory[shapeId] ?? 0) / REMEMBERED)

export function typedShape(memory: Memory, shapeId: string): Memory {
  return { ...memory, [shapeId]: Math.min(REMEMBERED, (memory[shapeId] ?? 0) + 1) }
}

/** Peeking means it hasn't stuck yet, so the help comes back for a while. */
export function peekedAt(memory: Memory, shapeId: string): Memory {
  const count = memory[shapeId] ?? 0
  return { ...memory, [shapeId]: Math.max(0, count - 2) }
}

export function loadMemory(): Memory {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (!saved || typeof saved !== 'object') return {}
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, number] => Number.isFinite(entry[1])))
  } catch {
    return {}
  }
}

export function saveMemory(memory: Memory) {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // Private browsing can refuse storage. The guide still works, it just starts fresh next time.
  }
}
