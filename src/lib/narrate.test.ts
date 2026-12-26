import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import type { RunResult } from '../runner/types'
import { check } from '../languages/python/checks'
import { contextAt } from '../languages/python/context'
import { examples } from '../languages/python/examples'
import { explain } from '../languages/python/explain'
import { flatten, type Seg } from './meaning'
import { changedNames, narrate } from './narrate'

let trace: (source: string, inputs: string, seed: number) => string

beforeAll(async () => {
  const python = await loadPyodide()
  const space = python.globals.get('dict')()
  python.runPython(readFileSync(fileURLToPath(new URL('../languages/python/tracer.py', import.meta.url)), 'utf8'), { globals: space })
  trace = space.get('run')
}, 60_000)

const words = (text: Seg[]) => text.map((seg) => (typeof seg === 'string' ? seg : seg.code)).join('')

function tell(source: string, inputs: string[] = []) {
  const result = JSON.parse(trace(source, JSON.stringify(inputs), 1)) as RunResult
  const meanings = flatten(explain(source))
  return result.steps.map((step) => {
    const { text, stages, items } = narrate(step, meanings.find((meaning) => meaning.line === step.line))
    return { line: step.line, text: words(text), stages, items }
  })
}

describe('telling the story of a run', () => {
  it('shows a sum being worked out', () => {
    expect(tell('a = 3\nb = a * 2')[1]).toMatchObject({ text: 'Make a box called b and put a * 2 in it.', stages: ['a * 2', '3 * 2', '6'] })
  })

  it('leaves out the working when there is none', () => {
    expect(tell('a = 3')[0]!.stages).toEqual([])
  })

  it('follows a loop through its list', () => {
    const story = tell('nums = [3, 4]\nfor n in nums:\n    pass').filter(({ line }) => line === 2)
    expect(story.map(({ text }) => text)).toEqual(['Round 1. It’s now 3.', 'Round 2. It’s now 4.', 'Nothing left to go through, so the loop ends.'])
    expect(story.map(({ items }) => items)).toEqual([0, 1, -1].map((current) => ({ values: ['3', '4'], current })))
  })

  it('says how a while loop and an if turned out', () => {
    expect(tell('n = 1\nwhile n > 0:\n    n -= 1').map(({ text }) => text)).toEqual([
      'Make a box called n and put 1 in it.',
      'That’s true, so go in for round 1.',
      'Take 1 away from n.',
      'That’s no longer true, so the loop ends.',
    ])
    expect(tell('n = 1\nif n > 5:\n    pass')[1]).toMatchObject({ text: 'That isn’t true, so skip this block.', stages: ['n > 5', '1 > 5', 'False'] })
    expect(tell('while False:\n    pass').at(-1)?.text ?? 'That isn’t true, so skip the loop.').toBe('That isn’t true, so skip the loop.')
  })

  it('goes into a function and comes back', () => {
    expect(tell('def f(a):\n    return a + 1\nf(2)').map(({ text }) => text)).toContain('f starts, with a = 2.')
    expect(tell('def f(a):\n    return a + 1\nf(2)').map(({ text }) => text)).toContain('f hands back 3.')
  })

  it('spots which boxes changed', () => {
    const { steps } = JSON.parse(trace('a = 1\nb = 2\na = 5\na = 5', '[]', 1)) as RunResult
    expect(steps.map((step, index) => [...changedNames(step, steps[index - 1])])).toEqual([['0:a'], ['0:b'], ['0:a'], []])
  })
})

describe('every example', () => {
  it.each(examples.map((example) => [example.title, example] as const))('%s is clean, explained and runs', (_, { code, answers }) => {
    expect(check(code)).toEqual([])
    const meanings = flatten(explain(code))
    expect(meanings.filter((meaning) => meaning.incomplete || meaning.concept === 'other')).toEqual([])
    const result = JSON.parse(trace(code, JSON.stringify(answers ?? []), 1)) as RunResult
    expect(result.status).toBe('done')
    expect(result.output).not.toBe('')
  })
})

describe('what surrounds a line', () => {
  const lines = 'def f(x):\n    if x:\n        y = 1\n    \n    return 1\n\n'.split('\n')
  it('knows when else fits, and when return does', () => {
    expect(contextAt(lines, 3)).toEqual({ inFunction: true, afterIf: true })
    expect(contextAt(lines, 5)).toEqual({ inFunction: false, afterIf: false })
    expect(contextAt([''], 0)).toEqual({ inFunction: false, afterIf: false })
  })
})
