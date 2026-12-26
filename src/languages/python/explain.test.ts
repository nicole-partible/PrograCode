import { describe, expect, it } from 'vitest'
import { conceptsByLine, flatten, type Meaning } from '../../lib/meaning'
import { explain } from './explain'

const say = (meaning: Meaning) => meaning.text.map((seg) => (typeof seg === 'string' ? seg : `\`${seg.code}\``)).join('')
const sayAll = (source: string) => flatten(explain(source)).map(say)

describe('explaining single lines', () => {
  it.each([
    ['total = 0', 'Make a box called `total` and put `0` in it.'],
    ['x = 1\nx = 2', 'Replace what’s in `x` with `2`.'],
    ['total = 0\ntotal = total + 5', 'Work out `total + 5`, then put the answer back in `total`.'],
    ['total += n', 'Add `n` to `total`.'],
    ['x, y = 1, 2', 'Put `1, 2` in `x`, `y`, in that order.'],
    ['nums = [1, 2, 3]', 'Make a box called `nums` and put a list of 3 things in it.'],
    ['ages = {"Ana": 9}', 'Make a box called `ages` and put a lookup table with 1 entry in it.'],
    ['ages["Ben"] = 7', 'Set `ages["Ben"]` to `7`.'],
    ['name = input("Your name? ")', 'Ask `"Your name? "` and keep the answer in `name`.'],
    ['age = int(input("Age? "))', 'Ask `"Age? "` and keep the answer in `age`, as a whole number.'],
    ['print("Hi", name)', 'Show `"Hi"`, then `name`.'],
    ['print()', 'Show an empty line.'],
    ['print(x, end="")', 'Show `x`.'],
    ['nums.append(4)', 'Add `4` to the end of `nums`.'],
    ['from random import randint', 'Bring in `randint` from `random`.'],
    ['size = len(nums)', 'Make a box called `size` and put the length of `nums` in it.'],
    ['1 + 2', 'Work out `1 + 2`, but do nothing with the answer.'],
  ])('%s', (source, expected) => {
    expect(sayAll(source).at(-1)).toBe(expected)
  })
})

describe('explaining blocks', () => {
  it('reads an if chain in order', () => {
    const chain = explain('if score >= 90 and not late:\n    print("A")\nelif score % 2 == 0:\n    print("even")\nelse:\n    print("B")')
    expect(chain.map(say)).toEqual([
      'If `score` is at least `90` and it’s not true that `late` is true or has something in it, do this:',
      'Otherwise, if what’s left over from `score ÷ 2` is equal to `0`, do this:',
      'If nothing above was true, do this:',
    ])
    expect(chain.map((part) => [part.line, part.endLine])).toEqual([[1, 2], [3, 4], [5, 6]])
    expect(chain[0]!.children.map(say)).toEqual(['Show `"A"`.'])
  })

  it('counts a range and previews its numbers', () => {
    const [loop] = explain('for i in range(1, 5):\n    print(i)')
    expect(say(loop!)).toBe('Repeat 4 times. Each round, `i` is the next number.')
    expect(loop!.preview).toEqual(['1', '2', '3', '4'])
  })

  it('shortens a long preview and handles counting down', () => {
    expect(explain('for i in range(100):\n    pass')[0]!.preview).toHaveLength(13)
    expect(explain('for i in range(3, 0, -1):\n    pass')[0]!.preview).toEqual(['3', '2', '1'])
  })

  it('explains loops over lists, words and unknown ranges', () => {
    expect(say(explain('for n in nums:\n    pass')[0]!)).toBe('Go through `nums` one at a time. Each round, `n` holds the next one.')
    expect(say(explain('for c in "cat":\n    pass')[0]!)).toBe('Go through `"cat"` one letter at a time. `c` holds the letter.')
    expect(say(explain('for i in range(n):\n    pass')[0]!)).toBe('Repeat `n` times. `i` counts up from `0`.')
  })

  it('explains functions', () => {
    expect(sayAll('def add(a, b=2):\n    return a + b\n')).toEqual([
      'Teach Python a new command called `add`, which is given `a` and `b`. It waits until it’s called.',
      'Hand back `a + b` and leave the function.',
    ])
  })
})

describe('half-typed code', () => {
  it.each([
    ['print("hi", i', ['Show `"hi"`, then `i`.']],
    ['print("hi', ['Show `"hi"`.']],
    ['if x > 2', ['If `x` is more than `2`, do this:']],
    ['print("hi", 1\nx = 2', ['Show `"hi"`, then `1`.', 'Make a box called `x` and put `2` in it.']],
  ])('reads %j as if it were finished', (source, expected) => {
    expect(sayAll(source)).toEqual(expected)
  })

  it('only marks letters that are really there', () => {
    const source = 'for i in range(3'
    const [loop] = explain(source)
    expect(loop!.marks.map(({ from, to }) => source.slice(from, to))).toEqual(['for', 'in'])
  })

  it('does not make up a meaning for a line it can’t read', () => {
    expect(explain('x = 5 5')[0]).toMatchObject({ incomplete: true })
    expect(explain('pritn("hi" i) = 2')[0]).toMatchObject({ incomplete: true })
  })

  it.each(['for', 'for i', 'for i in', 'if', 'if x', 'while', 'def', 'def f', 'x =', 'x +=', 'import', 'from x', 'print(', 'try', 'class', 'return', 'if x:\n', '"abc', 'else:', '[', 'a.'])(
    'never throws on %j',
    (source) => {
      expect(() => explain(source)).not.toThrow()
    },
  )

  it('marks an unfinished loop but keeps its colour', () => {
    const [loop] = explain('for i')
    expect(loop).toMatchObject({ concept: 'repeat', incomplete: true })
  })

  it('never throws on any prefix of a real program', () => {
    const program = 'def f(a):\n    if a > 1:\n        return [a, {"k": a}]\n    else:\n        return None\nfor x in range(3):\n    print(f"{x}!", f(x))\n'
    for (let end = 0; end <= program.length; end++) expect(() => explain(program.slice(0, end))).not.toThrow()
  })
})

it('knows which idea each line is about', () => {
  const concepts = conceptsByLine(explain('n = 3\nwhile n > 0:\n    print(n)\n    n -= 1\nname = input()'))
  expect([...concepts]).toEqual([[1, 'store'], [2, 'repeat'], [3, 'show'], [4, 'store'], [5, 'ask']])
})
