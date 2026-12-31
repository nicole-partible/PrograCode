import { describe, expect, it } from 'vitest'
import { check as checkPython } from '../languages/python/checks'
import { check as checkSql } from '../languages/sql/checks'
import { canWait, type Problem } from './problems'

/** What’s shown while the cursor is on a line. */
function shown(check: (source: string) => Problem[], source: string, cursorLine: number) {
  const isEmpty = !(source.split('\n')[cursorLine - 1] ?? '').trim()
  return check(source).filter((problem) => !canWait(problem, cursorLine, isEmpty)).map(({ title }) => title)
}

describe('mistakes that can wait', () => {
  it('waits for the line that’s being typed, and for a new line below it', () => {
    expect(shown(checkPython, 'if True', 1)).toEqual([])
    expect(shown(checkPython, 'if True\n', 2)).toEqual([])
    expect(shown(checkPython, 'x = 1\nif True\n', 1)).toHaveLength(1)
  })

  it('says that a table isn’t there as soon as its line is done', () => {
    const code = 'SELECT title FROM movie\n'
    expect(shown(checkSql, code, 1)).toEqual([])
    expect(shown(checkSql, code, 2)).toEqual(['There’s no table called movie'])
  })

  it('waits for the rest of a question', () => {
    const code = 'SELECT pets.name, owners.phone\nFROM pets\n'
    expect(shown(checkSql, code, 3)).toEqual([])
    expect(shown(checkSql, `${code}JO`, 3)).toEqual([])
    expect(shown(checkSql, `${code};\n`, 4)).toEqual(['owners isn’t in this question'])
    expect(shown(checkSql, 'SELECT kind, COUNT(*)\nFROM pets\n', 3)).toEqual([])
    expect(shown(checkSql, 'SELECT kind, COUNT(*)\nFROM pets;\n', 3)).toEqual(['kind needs a GROUP BY'])
  })

  it('says that a comma is missing once there’s a line below', () => {
    expect(shown(checkSql, 'CREATE TABLE fruits (\n  id INTEGER\n  name TEXT\n)', 3)).toEqual(['A comma is missing'])
  })
})
