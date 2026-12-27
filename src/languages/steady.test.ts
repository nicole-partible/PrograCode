import { expect, it, vi } from 'vitest'
import { python } from './python'
import { steady } from './steady'

it('goes without an explanation when the code can’t be read, and logs why', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const surprise = () => {
    throw new Error('surprise')
  }
  const language = steady({ ...python, explain: surprise, check: surprise, detectShape: surprise })
  expect(language.explain('#')).toEqual([])
  expect(language.check('#')).toEqual([])
  expect(language.detectShape(['#'], 0)).toBeNull()
  expect(log).toHaveBeenCalledTimes(3)
  log.mockRestore()
})

it('changes nothing when the code can be read', () => {
  const language = steady(python)
  expect(language.explain('total = 0')).toEqual(python.explain('total = 0'))
  expect(language.check('if x = 1:')).toEqual(python.check('if x = 1:'))
  expect(language.detectShape(['for i'], 0)).toBe(python.detectShape(['for i'], 0))
})
