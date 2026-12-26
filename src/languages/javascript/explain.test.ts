import { describe, expect, it } from 'vitest'
import type { Meaning } from '../../lib/meaning'
import { examples } from './examples'
import { explain } from './explain'

const flatten = (meanings: Meaning[]): Meaning[] => meanings.flatMap((meaning) => [meaning, ...flatten(meaning.children ?? [])])
const said = (source: string) => flatten(explain(source)).map(({ text }) => text.map((part) => (typeof part === 'string' ? part : part.code)).join(''))

describe('retells the examples', () => {
  it.each(examples)('$title', ({ code }) => {
    expect(said(code)).toMatchSnapshot()
    expect(flatten(explain(code)).filter(({ incomplete }) => incomplete)).toEqual([])
  })
})

it.each(['for (let n', 'for (let n = 0; n', 'for ('])('doesn’t call a half-typed loop endless: %s', (line) => {
  expect(said(line).join()).not.toContain('forever')
})

it('knows a loop that really is endless', () => {
  expect(said('for (;;) {\n  break;\n}')[0]).toContain('Repeat forever')
})
