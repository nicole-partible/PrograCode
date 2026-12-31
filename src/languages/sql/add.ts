import type { Edit } from '../../lib/problems'
import { parse } from './parse'

/** Adds a question that shows a whole table, below everything else. */
export function askAll(source: string, table: string): Edit[] {
  const last = parse(source).at(-1)
  const end = source.trimEnd().length
  return [
    ...(last && !last.isEnded ? [{ from: last.to, to: last.to, insert: ';' }] : []),
    { from: end, to: source.length, insert: `${end ? '\n\n' : ''}SELECT * FROM ${table};\n` },
  ]
}
