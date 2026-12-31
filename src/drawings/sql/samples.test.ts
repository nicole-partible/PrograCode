import initSqlJs from 'sql.js'
import { expect, it } from 'vitest'
import { sql } from '../../languages/sql'
import { parse } from '../../languages/sql/parse'
import { runProgram } from '../../languages/sql/run'
import { programOf, samples } from './samples'

const SQL = await initSqlJs()

/** What a sample does, without the steps that have nothing to do with its line. */
function record(kind: string) {
  const { lines, at } = programOf(kind)
  const source = lines.join('\n')
  const { steps, error } = runProgram(SQL, source, { once: true })
  expect({ kind, error }).toEqual({ kind, error: null })
  const { from, to } = parse(source).find(({ line, endLine }) => line <= at + 1 && endLine >= at + 1)!
  const isInside = steps.map(({ at = -1 }) => at >= from && at <= to)
  const [first, last] = [isInside.indexOf(true), isInside.lastIndexOf(true)]
  return steps.slice(Math.max(0, first - 1), last + 1)
}

it('has a sample for every syntax, with the same line as the guide', () => {
  for (const { id, example } of sql.shapes) {
    const { lines, at } = programOf(id.replace('sql:', ''))
    expect(lines[at]!.replace(/;$/, '')).toBe(example.replace(/;$/, ''))
  }
  // One more is for a table that’s made on a single line.
  expect(Object.keys(samples)).toHaveLength(sql.shapes.length + 1)
})

it('has a record of what each sample does', async () => {
  const all = Object.keys(samples).map((kind) => `  ${JSON.stringify(kind)}: [\n${record(kind).map((step) => `    ${JSON.stringify(step)}`).join(',\n')}\n  ]`)
  await expect(`{\n${all.join(',\n')}\n}\n`).toMatchFileSnapshot('./samples.json')
})
