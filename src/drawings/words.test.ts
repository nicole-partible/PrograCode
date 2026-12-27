import { describe, expect, it } from 'vitest'
import { closed, fit, isName, isNumber, isText, split } from './words'

it('shortens only what would run off the drawing', () => {
  expect(fit('score')).toBe('score')
  expect(fit('elevenchars')).toBe('elevenchars')
  expect(fit('twelve chars')).toBe('twelve cha…')
  expect(fit('🍎🍌🍇🍓🍎', 4)).toBe('🍎🍌🍇…')
})

describe('splitting at commas', () => {
  it.each([
    ['1, 2, 3', ['1', '2', '3']],
    ['"a, b", c', ['"a, b"', 'c']],
    ['f(1, 2), [3, 4], {5, 6}', ['f(1, 2)', '[3, 4]', '{5, 6}']],
    ['"it\\"s, fine", 2', ['"it\\"s, fine"', '2']],
    ['', []],
    [', ,', []],
    ['"open, 2', ['"open, 2']],
    ['), 2', ['), 2']],
  ])('%s', (text, parts) => {
    expect(split(text)).toEqual(parts)
  })

  it('can split at another mark', () => {
    expect(split('"a << b" << name << endl', '<<')).toEqual(['"a << b"', 'name', 'endl'])
  })
})

describe('finishing what’s still being typed', () => {
  it.each([
    ['"Hel', '"Hel"'],
    ['"Hello"', '"Hello"'],
    ['[1, 2', '[1, 2]'],
    ['f(g("a', 'f(g("a"))'],
    ['"it’s \\', '"it’s "'],
    ['`Hi ${name', '`Hi ${name`'],
    ['', ''],
    ['a) + (b', 'a) + (b)'],
  ])('%s becomes %s', (text, expected) => {
    expect(closed(text)).toBe(expected)
  })
})

it('tells text, numbers and names apart', () => {
  expect(['"hi"', "'hi'", '`hi`', 'f"hi {name}"', '$"hi"', '"say \\"hi\\""'].every(isText)).toBe(true)
  expect(['hi', '"hi', '"a" + "b"', '5', '""" '].some(isText)).toBe(false)
  expect(['5', '-5', '2.50'].every(isNumber)).toBe(true)
  expect(['', '5a', '1 + 1', '.', '"5"'].some(isNumber)).toBe(false)
  expect(['score', '_a1', '$x', 'dog.name'].every(isName)).toBe(true)
  expect(['', '1a', 'True', 'null', 'a b', 'f()'].some(isName)).toBe(false)
})
