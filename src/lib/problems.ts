export interface Edit {
  from: number
  to: number
  insert: string
}

export interface Problem {
  from: number
  to: number
  /** 1-based. */
  line: number
  severity: 'error' | 'warning'
  title: string
  detail: string
  fix?: { label: string; edits: Edit[] }
  /** True when the line may simply not be finished, so it can wait until the learner moves on. */
  unfinished: boolean
  /** The last line that could still put it right. Without one, that’s an empty line just below. */
  until?: number
}

/** Whether a mistake can wait, because the learner is still typing there. */
export function canWait({ unfinished, line, until }: Problem, cursorLine: number, isEmptyLine: boolean): boolean {
  if (!unfinished || cursorLine < line) return false
  if (cursorLine === line) return true
  return until === undefined ? cursorLine === line + 1 && isEmptyLine : cursorLine <= until
}

export function applyEdits(source: string, edits: Edit[]): string {
  return [...edits]
    .sort((a, b) => b.from - a.from)
    .reduce((text, edit) => text.slice(0, edit.from) + edit.insert + text.slice(edit.to), source)
}

/** Drops repeats of the same problem on the same line, and puts them in reading order. */
export function tidy(problems: Problem[]): Problem[] {
  const seen = new Set<string>()
  return [...problems]
    .sort((a, b) => a.from - b.from)
    .filter((problem) => {
      const key = `${problem.line}:${problem.title}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export function closerOf(char: string) {
  return { '(': ')', '[': ']', '{': '}' }[char]!
}

export function openerOf(char: string) {
  return { ')': '(', ']': '[', '}': '{' }[char]!
}

/** The candidate that looks like a slip of the keyboard away from `name`, if there is one. */
export function nearest(name: string, candidates: string[]): string | null {
  if (name.length < 3) return null
  const limit = name.length <= 5 ? 1 : 2
  let best: string | null = null
  let bestDistance = limit + 1
  for (const candidate of candidates) {
    if (candidate.length < 3) continue
    const distance = candidate.toLowerCase() === name.toLowerCase() ? 0.5 : editDistance(name, candidate)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }
  return best
}

/** Letters to add, remove, change or swap to get from one word to the other. */
function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1
      let cost = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + same)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, rows[i - 2]![j - 2]! + 1)
      rows[i]![j] = cost
    }
  }
  return rows[a.length]![b.length]!
}
