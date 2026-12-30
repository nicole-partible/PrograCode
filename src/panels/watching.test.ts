import { describe, expect, it } from 'vitest'
import type { Found } from '../drawings/found'
import { exampleProgram, readProgram } from '../drawings/program'
import { languageById } from '../languages'
import { onward, type Reading } from '../lib/reading'
import { caughtUp, type Mode, opened, type Own, type Place, type Watching } from './watching'

const code = 'pets = ["cat", "dog"]\n\nfor pet in pets:\n    print(pet)\nprint("bye")'

/** Someone writing code with the Animation tab open. Lines are counted from 1 here, as in the editor. */
function learner(text: string, { place = null, isCalm = false }: { place?: Place | null; isCalm?: boolean } = {}) {
  const language = languageById('python')
  const first = exampleProgram(language, language.shapes[0]!)
  const own = (next: string, at: Place | null): Own => ({ lines: next.split('\n'), program: readProgram(language, next.split('\n'), language.explain(next)), place: at })
  let now = opened(own(text, place), first, isCalm)
  const put = (at: Place) => (now = caughtUp(now, { ...now.own, place: at }, first, isCalm))
  return {
    first,
    /** What’s on the page: which line, what it says there, and how it goes on. */
    get sees() {
      const { example, reading, mode, own: mine } = now
      const { scene } = (example ?? mine.program).draw(reading.line, reading.scope === 'typed')
      const says = scene.beats[Math.max(reading.step, 0)]!.say.map((seg) => (typeof seg === 'string' ? seg : seg.code)).join('')
      return { line: example ? 'example' : reading.line + 1, step: reading.step, says, mode }
    },
    get now() {
      return now
    },
    set: (change: Partial<Watching>) => (now = { ...now, ...change }),
    /** Goes on to a moment, as it does by itself. */
    see: (reading: Partial<Reading>, mode: Mode = 'play') => (now = { ...now, reading: { ...now.reading, ...reading }, mode }),
    write: (next: string) => (now = caughtUp(now, own(next, null), first, isCalm)),
    /** The program has been tried out, so there’s more to tell about the same lines. */
    learn: (found: Found) => (now = caughtUp(now, { ...now.own, program: readProgram(language, now.own.lines, language.explain(now.own.lines.join('\n')), found) }, first, isCalm)),
    click: (line: number) => put({ from: line - 1, to: line - 1, isHighlighted: false }),
    highlight: (from: number, to = from) => put({ from: from - 1, to: to - 1, isHighlighted: true }),
    pick: () => (now = { ...now, example: exampleProgram(language, language.shapes[3]!), reading: { line: 0, step: 1, scope: 'all', take: 9 } }),
    /** The lines it still goes through when it’s left alone. */
    get goesOnWith() {
      const lines: number[] = []
      for (let next: Reading | null = now.reading; next && lines.length < 50; next = onward(now.own.program, next)) if (lines.at(-1) !== next.line + 1) lines.push(next.line + 1)
      return lines
    },
  }
}

describe('left alone', () => {
  it('reads the whole program, from the first line to the last', () => {
    const ana = learner(code)
    expect(ana.sees).toMatchObject({ line: 1, step: -1, mode: 'play' })
    expect(ana.goesOnWith).toEqual([1, 3, 4, 5])
  })

  it('starts with what’s highlighted already', () => {
    expect(learner(code, { place: { from: 4, to: 4, isHighlighted: true } }).goesOnWith).toEqual([5])
    // The cursor is always somewhere, so that doesn’t say anything.
    expect(learner(code, { place: { from: 4, to: 4, isHighlighted: false } }).goesOnWith).toEqual([1, 3, 4, 5])
  })

  it('shows an example while there’s nothing to read', () => {
    expect(learner('').sees.line).toBe('example')
    expect(learner('', { place: { from: 0, to: 0, isHighlighted: true } }).sees.line).toBe('example')
  })

  it('stays as it is while nothing changes', () => {
    const ana = learner(code)
    const { now } = ana
    expect(caughtUp(now, { ...now.own }, ana.first, false)).toBe(now)
  })
})

describe('while the learner writes', () => {
  it('goes along with every key, to the step that’s about it', () => {
    const ana = learner('')
    const seen = [...'print("hi")'].map((_, index) => {
      ana.write('print("hi")'.slice(0, index + 1))
      return ana.sees.line
    })
    expect(new Set(seen)).toEqual(new Set([1]))
    ana.write('print("hi yo")')
    expect(ana.sees.says).toBe('The quotes mark where the words start and end.')
  })

  it('leaves whatever it was reading for the line that’s being written', () => {
    const ana = learner(code)
    ana.see({ line: 4, step: 2 })
    ana.write(code.replace('"cat"', '"cats"'))
    expect(ana.sees).toMatchObject({ line: 1, says: 'Each thing gets a place of its own, in the order you write them.' })
  })

  it('finishes that line first, and then reads the whole program', () => {
    const ana = learner(code)
    ana.write(`${code}\nx = 5`)
    expect(ana.goesOnWith).toEqual([6, 1, 3, 4, 5, 6])
  })

  it('doesn’t go anywhere for an empty line', () => {
    const ana = learner(code)
    ana.see({ line: 2, step: 1 })
    ana.write(code.replace('pets:', 'pets:\n'))
    expect(ana.sees).toMatchObject({ line: 3, step: 1 })
  })

  it('starts at the top of a new program', () => {
    const ana = learner(code)
    ana.see({ line: 4, step: 1 })
    ana.write('a = 1\nb = 2\nprint(a + b)')
    expect(ana.goesOnWith).toEqual([1, 2, 3])
  })

  it('shows an example once everything is gone, and comes back', () => {
    const ana = learner('x = 5')
    ana.write('')
    expect(ana.sees.line).toBe('example')
    ana.write('y')
    expect(ana.sees.line).toBe(1)
  })
})

describe('highlighting', () => {
  it('reads only those lines', () => {
    const ana = learner(code)
    ana.highlight(4)
    expect(ana.goesOnWith).toEqual([4])
    ana.highlight(3, 4)
    expect(ana.goesOnWith).toEqual([3, 4])
  })

  it('ends when the learner clicks somewhere else, or writes', () => {
    const ana = learner(code)
    ana.highlight(1)
    ana.click(4)
    expect(ana.goesOnWith).toEqual([4, 5])
    ana.highlight(1)
    ana.write(`${code}!`)
    expect(ana.goesOnWith).toEqual([5, 1, 3, 4, 5])
  })

  it('always plays, because it was asked for', () => {
    const ana = learner(code)
    ana.see({}, 'pause')
    ana.highlight(4)
    expect(ana.sees).toMatchObject({ line: 4, mode: 'play' })
  })

  it('doesn’t change anything on a line with nothing to show', () => {
    const ana = learner(code)
    ana.see({ line: 3, step: 1 })
    ana.highlight(2)
    expect(ana.sees).toMatchObject({ line: 4, step: 1 })
    expect(ana.goesOnWith).toEqual([4, 5])
  })
})

describe('clicking on a line', () => {
  it('reads on from there', () => {
    const ana = learner(code)
    ana.click(4)
    expect(ana.goesOnWith).toEqual([4, 5])
  })

  it('stays paused until Play, but not after a single step', () => {
    const ana = learner(code)
    ana.see({}, 'pause')
    ana.click(4)
    expect(ana.sees).toMatchObject({ line: 4, mode: 'pause' })
    ana.write(code.replace('bye', 'by'))
    expect(ana.sees).toMatchObject({ line: 5, mode: 'pause' })
    ana.see({}, 'step')
    ana.click(4)
    expect(ana.sees.mode).toBe('play')
  })
})

describe('once the program has been tried out', () => {
  const asking = 'name = input()\nprint("Hi", name)'
  const ana = { kind: 'atom', type: 'str', text: "'Ana'" } as const
  const step = (line: number, wrote: string | null) => ({ event: 'line' as const, line, func: null, frames: [{ id: 0, name: null, vars: [['name', ana]] as [string, typeof ana][] }], hidden: 0, out: 0, expr: null, filled: null, value: null, wrote })
  const found: Found = { lines: asking.split('\n'), steps: [step(1, null), step(2, 'Hi Ana\n')], typed: new Map([[0, 'Ana']]), skipped: new Set(), madeUp: 2 }

  it('stays where it was, and tells more', () => {
    const ben = learner(asking)
    ben.see({ line: 1, step: 1 }, 'pause')
    ben.learn(found)
    expect(ben.sees).toEqual({ line: 2, step: 1, says: 'There’s a box called name. It holds "Ana".', mode: 'pause' })
    expect(ben.now.reading.take).toBe(0)
  })

  it('never ends up past the last step', () => {
    const ben = learner(asking)
    ben.see({ line: 1, step: 99 })
    ben.learn(found)
    expect(ben.sees.step).toBe(ben.now.own.program.stepsOf(1, false) - 1)
  })

  it('leaves an example alone', () => {
    const ben = learner(asking)
    ben.pick()
    ben.learn(found)
    expect(ben.sees).toMatchObject({ line: 'example', step: 1 })
  })
})

describe('a drawing from the list', () => {
  it('stays until the learner goes on in their own code', () => {
    const ana = learner(code)
    ana.pick()
    ana.click(2)
    expect(ana.sees.line).toBe('example')
    ana.click(5)
    expect(ana.goesOnWith).toEqual([5])
    ana.pick()
    ana.highlight(1)
    expect(ana.goesOnWith).toEqual([1])
    ana.pick()
    ana.write(`${code} `)
    expect(ana.sees.line).toBe(5)
  })

  it('stays with an empty program', () => {
    const ana = learner('')
    ana.pick()
    ana.write('\n')
    expect(ana.now.example).not.toBe(ana.first)
    expect(ana.sees).toMatchObject({ line: 'example', step: 1 })
  })
})

it('never moves by itself for someone who wants less movement', () => {
  const ana = learner(code, { isCalm: true })
  expect(ana.sees).toMatchObject({ line: 1, step: 0, mode: 'pause' })
  ana.highlight(4)
  expect(ana.sees).toMatchObject({ line: 4, step: 0, mode: 'pause' })
  ana.write(`${code}\nx`)
  expect(ana.sees).toMatchObject({ line: 6, step: 0, mode: 'pause' })
  // Unless they ask for it.
  ana.see({}, 'play')
  ana.click(1)
  expect(ana.sees).toMatchObject({ line: 1, step: 0, mode: 'play' })
})
