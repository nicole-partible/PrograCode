import { describe, expect, it } from 'vitest'
import { factsAt } from './facts'

const value = (code: string, name: string) => {
  const lines = code.split('\n')
  return factsAt(lines, lines.length - 1).value(name)
}
const items = (code: string, name: string) => {
  const lines = code.split('\n')
  return factsAt(lines, lines.length - 1).items(name)
}

describe('what a name holds', () => {
  it.each([
    ['score = 7\nprint(score)', '7'],
    ['int score = 7;\nprintf("%d", score);', '7'],
    ['let name = "Ana"; // the learner\nconsole.log(name);', '"Ana"'],
    ['char city[] = "Manila";\nprintf("%s", city);', '"Manila"'],
    ['final double PRICE = 9.99;\nSystem.out.println(PRICE);', '9.99'],
    ['ready = True\nprint(ready)', 'True'],
  ])('is known when it’s given once: %s', (code, expected) => {
    const name = /(\w+)(?:\[\])? = /.exec(code)![1]!
    expect(value(code, name)).toBe(expected)
  })

  it.each([
    ['given twice', 'score = 7\nscore = 8\nprint(score)'],
    ['added to', 'score = 7\nscore += 1\nprint(score)'],
    ['counted up', 'int score = 7;\nscore++;\nprintf("%d", score);'],
    ['worked out', 'score = 3 + 4\nprint(score)'],
    ['typed in', 'score = int(input())\nprint(score)'],
    ['read into', 'int score = 7;\nscanf("%d", &score);\nprintf("%d", score);'],
    ['used by a loop', 'score = 7\nfor score in range(3):\nprint(score)'],
    ['handed to a function', 'score = 7\ndef show(score):\nprint(score)'],
    ['never given', 'print(score)'],
  ])('isn’t guessed when it’s %s', (_, code) => {
    expect(value(code, 'score')).toBe('')
  })

  it('isn’t known before the line that gives it', () => {
    expect(factsAt(['print(score)', 'score = 7'], 0).value('score')).toBe('')
  })

  it('isn’t confused by a longer name', () => {
    expect(value('high_score = 7\nscore = 2\nprint(score)', 'score')).toBe('2')
  })

  it.each(['', '7', '"score"', 'a + b', '(', '\\', '$', '.*', 'a.b('])('copes with something that isn’t a name: %s', (name) => {
    expect(value('score = 7\nprint(score)', name)).toBe('')
  })
})

describe('what’s in a list', () => {
  it.each([
    ['nums = [4, 7, 1]\nprint(nums)', ['4', '7', '1']],
    ['int nums[] = {4, 7, 1};\nprintf("%d", nums[0]);', ['4', '7', '1']],
    ['List<int> nums = new List<int> { 4, 7 };\nConsole.WriteLine(nums[0]);', ['4', '7']],
    ['nums = ["a, b", [1, 2]]\nprint(nums)', ['"a, b"', '[1, 2]']],
    ['nums = []\nnums.append(4)', null],
    ['nums = [1]\nnums.append(2)\nprint(nums)', null],
    ['nums = [1, 2]\nnums[0] = 5\nprint(nums)', null],
    ['nums = {"a": 1}\nprint(nums)', null],
  ])('%s', (code, expected) => {
    // An empty list that’s about to get its first thing is known to be empty.
    expect(items(code, 'nums')).toEqual(code.startsWith('nums = []') ? [] : expected)
  })
})

it('finds the cases of a switch, without those of one inside it', () => {
  const lines = ['switch (day) {', '  case 1:', '    switch (hour) {', '      case 9:', '        break;', '    }', '    break;', '  case 2:', '    break;', '}', 'switch (other) {', '  case 3:', '}']
  expect(factsAt(lines, 0).cases).toEqual(['1', '2'])
  expect(factsAt(['switch (day) {'], 0).cases).toEqual([])
})
