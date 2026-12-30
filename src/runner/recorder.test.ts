import { describe, expect, it } from 'vitest'
import { dialects } from '../languages/clike/dialects'
import { runProgram as runCLike } from '../languages/clike/run'
import { runProgram as runJavaScript } from '../languages/javascript/run'
import type { Limits } from './recorder'

const js = (source: string, limits: Limits = {}, answers: string[] = []) => runJavaScript(source, answers, 1, limits)
const lines = ({ steps }: { steps: { line: number }[] }) => steps.map(({ line }) => line)

describe('what a line itself shows', () => {
  it('is kept with its step, without what the commands it runs show', async () => {
    const { steps } = await js('function two() {\n  console.log("in")\n  return 2\n}\nconsole.log(two())\nlet n = 1')
    const wrote = (line: number) => steps.find((step) => step.event === 'line' && step.line === line)?.wrote
    expect([wrote(2), wrote(5), wrote(6)]).toEqual(['in\n', '2\n', undefined])
  })
})

describe('writing each line down once', () => {
  it('leaves out the other rounds of a loop, but not what comes after it', async () => {
    const code = 'let total = 0\nfor (let i = 0; i < 1000; i++) {\n  total += i\n}\nconsole.log(total)'
    const { steps, status, output } = await js(code, { once: true, steps: 20 })
    expect([status, output]).toEqual(['done', '499500\n'])
    expect(steps.length).toBeLessThan(8)
    expect(new Set(lines({ steps }))).toEqual(new Set([1, 2, 3, 5]))
    // Without it, the loop fills up all the steps there are.
    expect(new Set(lines(await js(code, { steps: 20 })))).not.toContain(5)
  })
})

describe('typing by itself', () => {
  const asks = 'const a = prompt("A?")\nconst b = prompt("B?")\nconsole.log(a, b)'

  it('says which line is waiting for an answer', async () => {
    expect(await js(asks)).toMatchObject({ status: 'input', asks: 1, question: 'A? ' })
    expect(await js(asks, { typing: { 1: ['one'] } })).toMatchObject({ status: 'input', asks: 2 })
    expect((await js(asks, { typing: { 1: ['one'], 2: ['two'] } })).output).toMatch(/one two\n$/)
  })

  it('gives the next answer when a line asks again, and ends when it never stops asking', async () => {
    const loop = 'let word = ""\nwhile (word !== "stop") {\n  word = prompt("Word?")\n}'
    expect((await js(loop, { typing: { 3: ['go', 'stop'] } })).status).toBe('done')
    expect(await js(loop, { typing: { 3: ['go'] } })).toMatchObject({ status: 'input', asks: 3 })
  })

  it('works the same in the other languages', () => {
    const result = runCLike('string name = Console.ReadLine();\nConsole.WriteLine(name);', dialects.csharp, [], 1, { typing: { 1: ['Ana'] } })
    expect(result).toMatchObject({ status: 'done', output: 'Ana\nAna\n' })
  })
})
