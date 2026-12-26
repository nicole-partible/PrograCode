import { describe, expect, it } from 'vitest'
import { check } from '../languages/python/checks'
import { explain } from '../languages/python/explain'
import { detectShape, shapes } from '../languages/python/shapes'
import { isRemembered, levelOf, peekedAt, progressOf, typedShape, type Memory } from './memory'
import { matchShape, nextPiece } from './shapes'

const context = { inFunction: true, afterIf: true }
const match = (line: string) => matchShape(detectShape(line, context)!, line)
const rest = (line: string) => match(line).rest.map((piece) => (piece.isSlot ? `<${piece.text}>` : piece.text)).join('')

describe('guessing the shape', () => {
  it.each([
    ['fo', 'for'],
    ['for x in nums', 'for'],
    ['for i in ra', 'for-range'],
    ['for i in range(3):', 'for-range'],
    ['for r in rainbow', 'for'],
    ['if', 'if'],
    ['whi', 'while'],
    ['pri', 'print'],
    ['    print(', 'print'],
    ['score', 'store'],
    ['score = ', 'store'],
    ['name = inp', 'input'],
    ['name = inputs', 'store'],
    ['xs = [', 'list'],
    ['d = {', 'lookup'],
    ['xs.app', 'append'],
    ['n +', 'change'],
    ['n += 1', 'change'],
    ['format = 3', 'store'],
    ['ret', 'return'],
    ['el', 'elif'],
  ])('%s', (line, id) => {
    expect(detectShape(line, context)?.id).toBe(id)
  })

  it.each(['', '   ', '# note', '42', 'x == 3', 'x.sort()', 'n + 1'])('says nothing for %j', (line) => {
    expect(detectShape(line, context)).toBeNull()
  })

  it('only offers return in a function, and else after an if', () => {
    expect(detectShape('ret')?.id).toBe('store')
    expect(detectShape('els')?.id).toBe('store')
  })
})

describe('what is left to type', () => {
  it.each([
    ['fo', 'r <item> in <list>:'],
    ['for', ' <item> in <list>:'],
    ['for ', '<item> in <list>:'],
    ['for n', ' in <list>:'],
    ['for n ', 'in <list>:'],
    ['for n i', 'n <list>:'],
    ['for n in', ' <list>:'],
    ['for n in nums', ':'],
    ['for n in nums:', ''],
    ['for i in range(', '<times>):'],
    ['for i in range(3', '):'],
    ['for i in range(len(x)', '):'],
    ['if x > (1', ':'],
    ['print', '(<value>)'],
    ['print(', '<value>)'],
    ['print("a)"', ')'],
    ['name', ' = <value>'],
    ['name =', ' <value>'],
    ['name = in', ''],
    ['name = inp', 'ut(<question>)'],
    ['def add', '(<inputs>):'],
    ['def add()', ':'],
    ['d = {"a"', ': <value>}'],
    ['else', ':'],
  ])('%j then %j', (line, expected) => {
    expect(rest(line)).toBe(expected)
  })

  it('goes quiet once the line goes a different way', () => {
    expect(matchShape(shapes.find((shape) => shape.id === 'else')!, 'else x').parts[1]!.status).toBe('wrong')
    expect(rest('else x')).toBe('')
  })

  it('tracks each piece', () => {
    expect(match('for n in ').parts.map((part) => part.status)).toEqual(['done', 'done', 'done', 'active', 'todo'])
    expect(match('print()').parts.map((part) => part.status)).toEqual(['done', 'active', 'done'])
    expect(match('print()').complete).toBe(false)
    expect(match('def go():').complete).toBe(true)
  })

  it('adds one piece at a time with Tab', () => {
    expect(nextPiece(match('for n'))).toBe(' in ')
    expect(nextPiece(match('fo'))).toBe('r ')
    expect(nextPiece(match('for i in range(3'))).toBe('):')
    expect(nextPiece(match('for '))).toBe('')
  })
})

describe('every shape’s own example', () => {
  it.each(shapes.map((shape) => [shape.id, shape] as const))('%s is detected, complete and explained', (_, shape) => {
    expect(detectShape(shape.example, context)?.id).toBe(shape.id)
    expect(matchShape(shape, shape.example).complete).toBe(true)
    if (shape.id === 'elif' || shape.id === 'else') return
    const source = shape.opensBlock ? `${shape.example}\n    pass` : shape.example
    expect(explain(source)[0]).toMatchObject({ concept: shape.concept })
    expect(explain(source)[0]!.incomplete).toBeUndefined()
    expect(check(source).filter((problem) => !problem.title.startsWith('Python doesn’t know'))).toEqual([])
  })

  it.each(shapes.map((shape) => [shape.id, shape] as const))('%s can be typed letter by letter without going wrong', (_, shape) => {
    for (let end = 1; end <= shape.example.length; end++) {
      const states = matchShape(shape, shape.example.slice(0, end)).parts.map((part) => part.status)
      expect(states).not.toContain('wrong')
    }
  })
})

describe('help that fades', () => {
  const after = (times: number) => {
    let memory: Memory = {}
    for (let i = 0; i < times; i++) memory = typedShape(memory, 'for')
    return memory
  }

  it('goes from full, to part, to none', () => {
    expect([0, 2, 3, 5, 6, 20].map((times) => levelOf(after(times), 'for'))).toEqual(['full', 'full', 'part', 'part', 'none', 'none'])
    expect(levelOf(after(6), 'if')).toBe('full')
    expect(isRemembered(after(9), 'for')).toBe(true)
    expect(progressOf(after(20), 'for')).toBe(1)
  })

  it('brings help back after a peek', () => {
    expect(levelOf(peekedAt(after(6), 'for'), 'for')).toBe('part')
    expect(peekedAt({}, 'for')).toEqual({ for: 0 })
  })

  it('can be kept on or turned off', () => {
    expect(levelOf(after(9), 'for', 'always')).toBe('full')
    expect(levelOf({}, 'for', 'off')).toBe('none')
  })
})
