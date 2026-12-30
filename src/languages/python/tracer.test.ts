import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import { friendlyError } from './errors'
import type { Limits } from '../../runner/recorder'
import type { RunResult, Step, Value } from '../../runner/types'

let trace: (source: string, inputs: string, seed: number, limits?: string) => string

beforeAll(async () => {
  const python = await loadPyodide()
  const space = python.globals.get('dict')()
  python.runPython(readFileSync(fileURLToPath(new URL('./tracer.py', import.meta.url)), 'utf8'), { globals: space })
  trace = space.get('run')
}, 60_000)

const run = (source: string, inputs: string[] = [], limits: Limits = {}): RunResult =>
  JSON.parse(trace(source, JSON.stringify(inputs), 1, JSON.stringify(limits))) as RunResult

const text = (value: Value | undefined): string | undefined =>
  value?.kind === 'atom' ? value.text : value?.kind === 'list' ? `[${value.items.map(text).join(', ')}]` : undefined
const variable = (step: Step, name: string) => text(step.frames.at(-1)!.vars.find(([key]) => key === name)?.[1])
const lines = (result: RunResult) => result.steps.map((step) => step.line)

describe('recording steps', () => {
  it('shows each variable just after its line runs', () => {
    const result = run('a = 1\nb = a + 2\na = b')
    expect(result.status).toBe('done')
    expect(result.steps.map((step) => [step.line, variable(step, 'a'), variable(step, 'b')])).toEqual([
      [1, '1', undefined],
      [2, '1', '3'],
      [3, '3', '3'],
    ])
    expect(result.steps[1]).toMatchObject({ expr: 'a + 2', filled: '1 + 2', value: '3' })
  })

  it('follows a loop, counts its rounds and knows when it ends', () => {
    const result = run('total = 0\nfor n in [3, 4]:\n    total += n\nprint(total)')
    expect(lines(result)).toEqual([1, 2, 3, 2, 3, 2, 4])
    const loop = result.steps.filter((step) => step.line === 2)
    expect(loop.map((step) => [step.outcome, step.round, step.value])).toEqual([[true, 1, '3'], [true, 2, '4'], [false, 2, '4']])
    expect(result.steps[4]).toMatchObject({ expr: 'total + n', filled: '3 + 4', value: '7' })
    expect(result.output).toBe('7\n')
  })

  it('restarts the count for an inner loop, and after a break', () => {
    const result = run('for a in range(2):\n    for b in range(5):\n        if b == 1:\n            break')
    const inner = result.steps.filter((step) => step.line === 2)
    expect(inner.map((step) => step.round)).toEqual([1, 2, 1, 2])
  })

  it('knows which way an if chain went', () => {
    const result = run('x = 5\nif x > 9:\n    y = 1\nelif x > 3:\n    y = 2\nelse:\n    y = 3')
    expect(lines(result)).toEqual([1, 2, 4, 5])
    expect(result.steps.slice(1, 3).map((step) => [step.filled, step.outcome])).toEqual([['5 > 9', false], ['5 > 3', true]])
  })

  it('knows an if was false when it is the last line', () => {
    expect(run('x = 1\nif x > 3:\n    x = 2').steps.at(-1)!.outcome).toBe(false)
    expect(run('def f(x):\n    if x:\n        return 1\nf(0)').steps.find((step) => step.line === 2)!.outcome).toBe(false)
  })

  it('steps into a function and back out', () => {
    const result = run('def double(n):\n    return n * 2\nx = double(4)\nprint(x)')
    expect(result.steps.map((step) => [step.event, step.line])).toEqual([['line', 1], ['line', 3], ['call', 1], ['line', 2], ['return', 2], ['line', 4]])
    expect(result.steps[2]!.frames.map((frame) => frame.name)).toEqual([null, 'double'])
    expect(variable(result.steps[2]!, 'n')).toBe('4')
    expect(result.steps[4]).toMatchObject({ value: '8' })
    expect(variable(result.steps[4]!, 'x')).toBe('8')
  })

  it('treats comprehensions and multi-line statements as one step', () => {
    expect(lines(run('xs = [n * n for n in range(5)]\nprint(xs)'))).toEqual([1, 2])
    expect(lines(run('xs = [\n    1,\n    2,\n]\nprint(\n    xs,\n    len(xs),\n)'))).toEqual([1, 5])
    expect(run('xs = [n for n in range(3)]\nx = 1').steps.at(-1)!.frames[0]!.vars.map(([name]) => name)).toEqual(['xs', 'x'])
  })

  it('shows lists, lookups and objects, and when two names share one', () => {
    const [frame] = run('a = [1, [2]]\nb = a\nd = {"k": a}\nclass Dog:\n    def __init__(self):\n        self.name = "Rex"\nr = Dog()').steps.at(-1)!.frames
    const vars = Object.fromEntries(frame!.vars) as Record<string, Extract<Value, { id: number }>>
    expect(Object.keys(vars)).toEqual(['a', 'b', 'd', 'r'])
    expect(vars.a!.id).toBe(vars.b!.id)
    expect(vars.d).toMatchObject({ kind: 'dict', entries: [["'k'", { kind: 'list' }]] })
    expect(vars.r).toMatchObject({ kind: 'object', type: 'Dog', entries: [['name', { text: "'Rex'" }]] })
  })

  it('keeps output in step', () => {
    const result = run('print("a")\nprint("b")')
    expect(result.steps.map((step) => result.output.slice(0, step.out))).toEqual(['a\n', 'a\nb\n'])
  })
})

describe('asking questions', () => {
  const source = 'name = input("Name? ")\nage = int(input("Age? "))\nprint(name, age + 1)'

  it('pauses for each answer in turn', () => {
    expect(run(source)).toMatchObject({ status: 'input', question: 'Name? ', output: 'Name? ' })
    expect(run(source, ['Ana'])).toMatchObject({ status: 'input', question: 'Age? ', output: 'Name? Ana\nAge? ' })
  })

  it('finishes once it has them all, and marks what was typed', () => {
    const result = run(source, ['Ana', '9'])
    expect(result).toMatchObject({ status: 'done', output: 'Name? Ana\nAge? 9\nAna 10\n' })
    expect(result.typed.map(([from, to]) => result.output.slice(from, to))).toEqual(['Ana', '9'])
  })

  it('gives the same random numbers each time it replays', () => {
    const dice = 'import random\nprint([random.randint(1, 99) for _ in range(5)])\nx = input()'
    expect(run(dice).output).toBe(run(dice, ['a']).output.replace('a\n', ''))
  })
})

describe('programs that go wrong', () => {
  it('stops an endless loop', () => {
    const result = run('while True:\n    x = 1', [], { steps: 50, seconds: 0.5 })
    expect(result).toMatchObject({ status: 'stopped', reason: 'time', truncated: true })
    expect(result.steps).toHaveLength(50)
  })

  it('counts a one-line loop body every time round', () => {
    expect(run('n = 0\nwhile True:\n    n += 1', [], { steps: 20, seconds: 0.5 }).steps.filter((step) => step.line === 3).length).toBeGreaterThan(8)
  })

  it('stops endless printing', () => {
    expect(run('while True:\n    print("hi" * 50)')).toMatchObject({ status: 'stopped', reason: 'output' })
  })

  it('finishes a long program but only keeps the first steps', () => {
    const result = run('t = 0\nfor i in range(5000):\n    t += i\nprint(t)', [], { steps: 100 })
    expect(result).toMatchObject({ status: 'done', truncated: true, output: '12497500\n' })
    expect(result.steps).toHaveLength(100)
  })

  it('does not wait for sleep', () => {
    expect(run('import time\nfor i in range(9):\n    time.sleep(1)\nprint("done")', [], { seconds: 2 }).output).toBe('done\n')
  })

  it('survives a function that calls itself forever, and still works afterwards', () => {
    const result = run('def f(n):\n    return f(n + 1)\nf(0)')
    expect(result.status).toBe('error')
    expect(result.error!.type).toBe('RecursionError')
    expect(run('print(1)').output).toBe('1\n')
  })

  it('lets try and except carry on', () => {
    const result = run('try:\n    x = 1 / 0\nexcept ZeroDivisionError:\n    x = 0\nprint(x)')
    expect(result).toMatchObject({ status: 'done', output: '0\n' })
  })

  it.each([
    ['print(totl)', 1, 'Python doesn’t know totl yet'],
    ['x = 1\nx + "a"', 2, '+ doesn’t work between a number and text'],
    ['print("a" + 1)', 1, 'Text and a number can’t be joined with +'],
    ['if "5" > 3:\n    pass', 1, '> can’t compare text with a number'],
    ['def f(a):\n    pass\nf()', 3, 'f needs more between its ( )'],
    ['def f(a):\n    pass\nf(1, 2)', 3, 'f was given too much'],
    ['x = 3\nx()', 2, '( ) can’t be used on a number'],
    ['x = 3\nx[0]', 2, '[ ] can’t be used on a number'],
    ['for i in 5:\n    pass', 1, 'A loop can’t go through a number'],
    ['int("cat")', 1, 'int() can’t turn \'cat\' into a whole number'],
    ['float("cat")', 1, 'float() can’t turn \'cat\' into a number'],
    ['[1][5]', 1, 'There’s no item at that position in the list'],
    ['{"a": 1}["b"]', 1, "'b' isn’t in the lookup table"],
    ['1 / 0', 1, 'A number can’t be divided by 0'],
    ['x = 5\nx.append(1)', 2, '.append doesn’t work on a number'],
    ['import nope', 1, 'There’s no toolkit called nope here'],
    ['def f():\n    print(n)\n    n = 1\nf()', 2, 'n has no value inside this function yet'],
    ['x = 1\n  y = 2', 2, 'The spaces at the start of this line don’t fit'],
    ['x = = 2', 1, 'Python can’t read this line'],
  ])('explains %j', (source, line, title) => {
    const { status, error } = run(source)
    expect(status).toBe('error')
    expect(error!.line).toBe(line)
    expect(friendlyError(error!).title).toBe(title)
  })
})

describe('trying a program out', () => {
  it('writes each line down once, however long the loops are', () => {
    const code = 'total = 0\nfor n in range(1000):\n    total += n\nprint(total)'
    const result = run(code, [], { once: true, steps: 20 })
    expect([result.status, result.output]).toEqual(['done', '499500\n'])
    expect(new Set(lines(result))).toEqual(new Set([1, 2, 3, 4]))
    expect(result.steps.find((step) => step.line === 4)!.wrote).toBe('499500\n')
  })

  it('types by itself, and says which line is waiting when it can’t', () => {
    const code = 'name = input("Name? ")\nage = input("Age? ")\nprint(name, age)'
    expect(run(code, [], { typing: { 1: ['Ana'] } })).toMatchObject({ status: 'input', asks: 2 })
    expect(run(code, [], { typing: { 1: ['Ana'], 2: ['12'] } }).output).toMatch(/Ana 12\n$/)
  })

  it('leaves nothing behind, and can’t get out', () => {
    const write = 'with open("trial.txt", "w") as file:\n    file.write("hi")\nprint(open("trial.txt").read())'
    expect(run(write, [], { once: true }).output).toBe('hi\n')
    expect(run('print(open("trial.txt").read())').error?.type).toBe('FileNotFoundError')
    for (const name of ['js', 'pyodide_js', 'pyodide.http']) expect(run(`import ${name}`, [], { once: true }).error?.type).toBe('ModuleNotFoundError')
    // The learner’s own run still can.
    expect(run('import pyodide.http\nprint("ok")').output).toBe('ok\n')
  })
})
