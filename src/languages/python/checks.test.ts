import { describe, expect, it } from 'vitest'
import { applyEdits } from '../../lib/problems'
import { check } from './checks'

const titles = (source: string) => check(source).map((problem) => problem.title)

/** Applies the first suggested fix, again and again, until none is left. */
function fixAll(source: string) {
  for (let round = 0; round < 10; round++) {
    const fix = check(source).find((problem) => problem.fix)?.fix
    if (!fix) return source
    source = applyEdits(source, fix.edits)
  }
  throw new Error(`Still not fixed: ${source}`)
}

describe('finds a mistake and fixes it', () => {
  it.each([
    ['if x > 1\n    y = 1', 'x = 2\n', 'This if line needs a colon', 'if x > 1:\n    y = 1'],
    ['for i in range(3)\n    print(i)', '', 'This for line needs a colon', 'for i in range(3):\n    print(i)'],
    ['if x = 1:\n    pass', 'x = 2\n', 'Use == to compare', 'if x == 1:\n    pass'],
    ['if x:\nprint(x)', 'x = 2\n', 'This line needs to move in', 'if x:\n    print(x)'],
    ['  print(x)', 'x = 2\n', 'This line is too far in', 'print(x)'],
    ['if x:\n    pass\n  print(x)', 'x = 2\n', 'This line doesn’t line up', 'if x:\n    pass\nprint(x)'],
    ['if x:\n    pass\nelse if x:\n    pass', 'x = 2\n', 'Python writes this as elif', 'if x:\n    pass\nelif x:\n    pass'],
    ['if x:\n    pass\nelse x > 1:\n    pass', 'x = 2\n', 'else doesn’t take a condition', 'if x:\n    pass\nelif x > 1:\n    pass'],
    ['print("hello)', '', 'This text never ends', 'print("hello")'],
    ['name = "Ana', '', 'This text never ends', 'name = "Ana"'],
    ['print("hello"', '', 'This ( is never closed', 'print("hello")'],
    ['print(len("a")\nx = 1', '', 'This ( is never closed', 'print(len("a"))\nx = 1'],
    ['print("hi", x\nif x = 2\n    pass', 'x = 2\n', 'Use == to compare', 'print("hi", x)\nif x == 2:\n    pass'],
    ['print("hi", x\nif x > 2\n    pass', 'x = 2\n', 'This ( is never closed', 'print("hi", x)\nif x > 2:\n    pass'],
    ['if len("a" > 1:\n    pass', '', 'This ( is never closed', 'if len("a" > 1):\n    pass'],
    ['x = [1, 2)', '', 'This ) has no partner', 'x = [1, 2]'],
    ['print("a"))', '', 'This ) has no partner', 'print("a")'],
    ['print "hello"', '', 'print needs round brackets', 'print("hello")'],
    ['pritn("hello")', '', 'Did you mean print?', 'print("hello")'],
    ['Print("hello")', '', 'Did you mean print?', 'print("hello")'],
    ['print(totl)', 'total = 2\n', 'Did you mean total?', 'print(total)'],
    ['x = true', '', 'Python spells this True', 'x = True'],
    ['x = null', '', 'Python spells this None', 'x = None'],
    ['print(hello)', '', 'Python doesn’t know hello', 'print("hello")'],
    ['x++', 'x = 2\n', 'Python has no ++', 'x += 1'],
    ['if x && x:\n    pass', 'x = 2\n', 'Python writes this as and', 'if x and x:\n    pass'],
    ['if !x:\n    pass', 'x = 2\n', 'Python writes this as not', 'if not x:\n    pass'],
    ['x == 5', 'x = 2\n', 'This compares, but doesn’t store anything', 'x = 5'],
    ['print("Age " + 5)', '', 'Text and a number can’t be joined with +', 'print("Age " + str(5))'],
    ['print("Age " + age)', 'age = 9\n', 'Text and a number can’t be joined with +', 'print("Age " + str(age))'],
    ['a = input("Age? ")\nif a >= 18:\n    pass', '', 'a is text, not a number', 'a = int(input("Age? "))\nif a >= 18:\n    pass'],
  ])('%j', (broken, setup, title, fixed) => {
    expect(titles(setup + broken)).toContain(title)
    expect(fixAll(setup + broken)).toBe(setup + fixed)
  })
})

it('does not suggest a loop’s own name for the list it goes through', () => {
  expect(titles('for fruit in fruits:\n    print(fruit)')).toEqual(['Python doesn’t know fruits'])
})

describe('stays quiet about correct code', () => {
  it.each([
    'nums = [\n    1,\n    2,\n]\nprint(nums)',
    'x = [\n    n\n    for n in range(3)\n    if n\n]',
    'x = 3\ny = (\n    x\n    if x\n    else 2\n)\nprint([\n    n\n    for n in range(9)\n    if n > 2\n    if n < 5\n], y)',
    'print("if x = 1", "a == b # not a comment")  # else if',
    'text = """\nif this\n  is fine (\n"""\nprint(text)',
    'd = {"a": 1}\nfor key, value in d.items():\n    print(key, value)',
    'def f(a, b=2, *rest):\n    return a if a > b else rest\nprint(f(1, b=3))',
    'if True: print("one line")\nprint("after")',
    'from random import randint\nprint(randint(1, 6))',
    'try:\n    x = int("a")\nexcept ValueError as error:\n    print(error)\nfinally:\n    print("done")',
    'class Dog:\n    def __init__(self, name):\n        self.name = name\nprint(Dog("Rex").name)',
    'a = b = 1\nprint(a, b)',
    'print([a + b for a, b in [(1, 2)]])',
    'square = lambda n: n * n\nprint(square(3))',
    'print("don\'t", \'say "hi"\')',
    'print("-" * 10)',
    'x = {"a": 1,\n     "b": 2}\nif x["a"] != 2 and x["b"] <= 3:\n    print(x[0:1] if False else x)',
    'def f():\n    # just a comment\n    pass\n\n\nf()',
    'n = 1\nwhile (n := n + 1) < 5:\n    print(n)',
    'name = input()\nprint("Hi " + name)\nif name == "Ana":\n    print("Hello again")',
    'with open("f") as file:\n    print(file.read())',
    'matrix = [[1, 2], [3, 4]]\nfor row in matrix:\n    for cell in row:\n        print(cell, end=" ")\n    print()',
    'if (1 < 2 and\n        2 < 3):\n    print("ok")',
  ])('%j', (source) => {
    expect(check(source)).toEqual([])
  })
})

describe('knows an unfinished line from a wrong one', () => {
  it('lets a missing colon wait, but not a wrong =', () => {
    expect(check('if True')[0]!.unfinished).toBe(true)
    expect(check('if 1 = 1:\n    pass')[0]!.unfinished).toBe(false)
  })

  it('never throws on any prefix of a real program', () => {
    const program = 'def f(a):\n    if a > 1:\n        return [a, {"k": a}]\n    else:\n        return """x\n"""\nfor x in range(3):\n    print(f"{x}!", f(x))\n'
    for (let end = 0; end <= program.length; end++) expect(() => check(program.slice(0, end))).not.toThrow()
  })
})
