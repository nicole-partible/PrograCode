import { describe, expect, it } from 'vitest'
import { languageById } from '../languages'
import type { LanguageId } from '../languages/types'
import { factsAt } from './facts'
import { type Line, readLine } from './line'
import { answerTo, onScreen, work } from './sums'

describe('small sums', () => {
  it.each<[LanguageId, string, string, string, string]>([
    ['python', '7', '+', '3', '10'],
    ['python', '7', '/', '2', '3.5'],
    ['python', '6', '/', '2', '3.0'],
    ['python', '1.5', '*', '2', '3.0'],
    ['javascript', '6', '/', '2', '3'],
    ['javascript', '7', '/', '2', '3.5'],
    ['java', '7', '/', '2', '3'],
    ['java', '1.5', '*', '2', '3.0'],
    ['c', '7', '%', '3', '1'],
    ['cpp', '1.5', '*', '2', '3'],
    ['csharp', '0.1', '+', '0.2', '0.3'],
  ])('%s: %s %s %s is %s', (language, left, sign, right, answer) => {
    expect(work(language, left, sign, right)).toBe(answer)
  })

  it('leaves alone what each language does differently, or can’t do', () => {
    expect(work('python', '-7', '%', '3')).toBe('')
    expect(work('c', '7', '/', '0')).toBe('')
    expect(work('python', '"a"', '+', '"b"')).toBe('')
    expect(work('python', '2', '^', '3')).toBe('')
  })
})

/** A line of a program, with what’s known about the lines above it. */
const after = (id: LanguageId, ...lines: string[]): Line => {
  const language = languageById(id)
  return { ...readLine(language, language.shapes[0]!), ...factsAt([...lines, ''], lines.length) }
}

describe('what shows up on the screen', () => {
  const python = after('python', 'score = 7', 'name = "Ana"')
  it.each([
    ['"Hello"', 'Hello'],
    ['score', '7'],
    ['name', 'Ana'],
    ['score + 3', '10'],
    ['"Hi " + name', 'Hi Ana'],
    ['"Score:", score', 'Score: 7'],
    ['f"{name} has {score}"', 'Ana has 7'],
    ['"a\\tb"', 'a b'],
    ['"say \\"hi\\""', 'say "hi"'],
    ['other', '…'],
    ['len(name)', '…'],
    ['"Hi", name, sep="-"', 'Hi Ana'],
  ])('python: %s', (code, shown) => {
    expect(onScreen(python, code)).toBe(shown)
  })

  it('joins what C++ sends to the screen', () => {
    expect(onScreen(after('cpp', 'int score = 7;'), '"Score: " << score << endl')).toBe('Score: 7')
  })

  it('fills the gaps in JavaScript and C# text', () => {
    expect(onScreen(after('javascript', 'let score = 7;'), '`Score: ${score}`')).toBe('Score: 7')
    expect(onScreen(after('csharp', 'int score = 7;'), '$"Score: {score}"')).toBe('Score: 7')
  })
})

it('works out what some code comes to, or says nothing', () => {
  const line = after('java', 'int score = 7;', 'double half = 0.5;')
  expect(['score', 'score * 2', 'half + 1', '"Hi"', 'true', 'missing', 'score * missing', 'f(2)', ''].map((code) => answerTo(line, code))).toEqual(['7', '14', '1.5', '"Hi"', 'true', '', '', '', ''])
})
