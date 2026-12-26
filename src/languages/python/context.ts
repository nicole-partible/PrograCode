const indentOf = (line: string) => /^[ \t]*/.exec(line)![0].length

/** What surrounds a line, which decides whether `else` or `return` make sense on it. */
export function contextAt(lines: string[], index: number): { inFunction: boolean; afterIf: boolean } {
  const indent = indentOf(lines[index] ?? '')
  let limit = indent
  let inFunction = false
  let afterIf: boolean | null = null
  for (let i = index - 1; i >= 0; i--) {
    const line = lines[i]!
    if (!line.trim()) continue
    const depth = indentOf(line)
    // The nearest line at the same depth decides whether an if chain is still open.
    if (afterIf === null && depth <= indent) afterIf = depth === indent && /^\s*(el)?if\b/.test(line)
    if (depth < limit) {
      limit = depth
      if (/^\s*def\b/.test(line)) inFunction = true
    }
  }
  return { inFunction, afterIf: afterIf ?? false }
}
