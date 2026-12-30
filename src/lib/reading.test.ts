import { describe, expect, it } from 'vitest'
import { back, editBetween, follow, goTo, highlight, onward, type Reading, start, type Track } from './reading'

/** Every line with words on it can be read, in two steps. Lines that start with a dot carry on from the one above. */
function track(text: string[]): Track {
  const ownerOf = (line: number): number | null => {
    if (!text[line]?.trim() || text[line].startsWith('#')) return null
    return text[line].startsWith('.') ? ownerOf(line - 1) : line
  }
  return { lines: text.flatMap((_, line) => (ownerOf(line) === line ? [line] : [])), stepsOf: () => 2, ownerOf }
}

const program = ['a', '', 'b', '# note', 'c']
const at = (line: number, step = 0, scope: Reading['scope'] = 'all'): Reading => ({ line, step, scope, take: 5 })

/** Lets it play to the end, and lists every moment it stops at. */
function play(on: Track, from: Reading | null) {
  const seen: string[] = []
  for (let now = from; now && seen.length < 40; now = onward(on, now)) seen.push(`${now.line}:${now.step}`)
  return seen.join(' ')
}

describe('reading a program', () => {
  it('reads every line from top to bottom, then stops', () => {
    expect(play(track(program), start(track(program)))).toBe('0:-1 0:0 0:1 2:-1 2:0 2:1 4:-1 4:0 4:1')
  })

  it('reads only what’s highlighted', () => {
    const on = track(program)
    expect(play(on, highlight(on, at(0), { from: 2, to: 2 }))).toBe('2:-1 2:0 2:1')
    expect(play(on, highlight(on, at(0), { from: 1, to: 4 }))).toBe('2:-1 2:0 2:1 4:-1 4:0 4:1')
  })

  it('has nothing to read in an empty program', () => {
    const reading = start(track(['']))
    expect(reading.line).toBe(-1)
    expect(onward(track(['']), reading)).toBeNull()
    expect(back(track(['']), reading)).toBeNull()
  })

  it('goes back a step at a time, into the end of the line above', () => {
    const on = track(program)
    expect(back(on, at(2, 1))).toEqual(at(2, 0))
    expect(back(on, at(2, 0))).toEqual({ ...at(0, 1), take: 6 })
    expect(back(on, at(0, 0))).toBeNull()
    expect(back(on, at(2, 0, { from: 2, to: 4 }))).toBeNull()
  })
})

describe('putting the cursor somewhere', () => {
  const on = track(program)

  it('reads on from that line', () => {
    expect(play(on, goTo(on, at(0, 1), 2))).toBe('2:-1 2:0 2:1 4:-1 4:0 4:1')
  })

  it('carries on if it’s already there, or if there’s nothing on that line', () => {
    const reading = at(2, 1)
    expect(goTo(on, reading, 2)).toBe(reading)
    expect(goTo(on, reading, 1)).toBe(reading)
  })

  it('goes back to the whole program after a highlight', () => {
    expect(goTo(on, at(2, 1, { from: 2, to: 2 }), 2)).toEqual(at(2, 1))
    expect(goTo(on, at(2, 1, { from: 2, to: 2 }), 1)).toEqual(at(2, 1))
  })
})

describe('highlighting', () => {
  const on = track(program)

  it('doesn’t start again while the highlight grows', () => {
    expect(highlight(on, at(2, 0), { from: 2, to: 2 })).toEqual(at(2, 0, { from: 2, to: 2 }))
    expect(highlight(on, at(2, 1, { from: 2, to: 2 }), { from: 2, to: 4 })).toEqual(at(2, 1, { from: 2, to: 4 }))
  })

  it('starts again if the line is further along, or already over', () => {
    expect(highlight(on, at(2, 1), { from: 2, to: 2 })).toMatchObject({ line: 2, step: -1, take: 6 })
    expect(highlight(on, at(2, 1, { from: 2, to: 2 }), { from: 2, to: 2 })).toMatchObject({ line: 2, step: -1, take: 6 })
  })

  it('takes everything as the whole program', () => {
    expect(highlight(on, at(2, 1), { from: 0, to: 4 })).toMatchObject({ line: 0, scope: 'all' })
  })

  it('ignores lines with nothing to show', () => {
    const reading = at(2, 1)
    expect(highlight(on, reading, { from: 3, to: 3 })).toBe(reading)
    expect(highlight(on, at(2, 1, { from: 2, to: 2 }), { from: 3, to: 3 })).toEqual(reading)
  })

  it('finds the start of something that goes over several lines', () => {
    const long = track(['a', 'b', '. more', '. more', 'c'])
    expect(play(long, highlight(long, at(0), { from: 2, to: 3 }))).toBe('1:-1 1:0 1:1')
  })
})

describe('what an edit touched', () => {
  it.each([
    ['nothing', ['a', 'b'], ['a', 'b'], { from: 2, to: 2, moved: 0 }],
    ['a letter', ['a', 'b', 'c'], ['a', 'bb', 'c'], { from: 1, to: 2, moved: 0 }],
    ['a new line', ['a', 'c'], ['a', 'b', 'c'], { from: 1, to: 2, moved: 1 }],
    ['a line taken out', ['a', 'b', 'c'], ['a', 'c'], { from: 1, to: 1, moved: -1 }],
    ['one more of the same', ['a', 'a'], ['a', 'a', 'a'], { from: 2, to: 3, moved: 1 }],
    ['two lines joined', ['a', 'b', 'c'], ['ab', 'c'], { from: 0, to: 1, moved: -1 }],
  ])('%s', (_, before, after, edit) => {
    expect(editBetween(before, after)).toEqual(edit)
  })
})

describe('following what’s typed', () => {
  const type = (reading: Reading, before: string[], after: string[], step: number | null = null) => follow(track(after), reading, before, after, () => step)

  it('stays with the line, on the step that’s about what was typed', () => {
    expect(type(at(2, 0, 'typed'), program, ['a', '', 'bb', '# note', 'c'], 1)).toEqual(at(2, 1, 'typed'))
    // Nothing about it changed, such as a space at the end.
    expect(type(at(2, 1, 'typed'), program, ['a', '', 'b ', '# note', 'c'])).toEqual(at(2, 1, 'typed'))
  })

  it('goes to the line that’s being typed, from wherever it was', () => {
    expect(type(at(0, 1), program, ['a', '', 'b', '# note', 'cc'], 1)).toEqual({ line: 4, step: 1, scope: 'typed', take: 6 })
  })

  it('starts a new line from the beginning', () => {
    expect(type(at(0, 1), program, ['a', 'x', 'b', '# note', 'c'], 1)).toEqual({ line: 1, step: -1, scope: 'typed', take: 6 })
    expect(type(at(4, 1), program, [...program, 'x'], 1)).toEqual({ line: 5, step: -1, scope: 'typed', take: 6 })
    expect(type(start(track([''])), [''], ['x'])).toMatchObject({ line: 0, step: -1, scope: 'typed' })
  })

  it('reads the whole program once the typing is over', () => {
    const on = track(program)
    expect(play(on, at(2, 1, 'typed'))).toBe('2:1 0:-1 0:0 0:1 2:-1 2:0 2:1 4:-1 4:0 4:1')
    // It has only just read the first line, so it goes on with the second.
    expect(play(on, at(0, 1, 'typed'))).toBe('0:1 2:-1 2:0 2:1 4:-1 4:0 4:1')
    expect(play(track(['a']), at(0, 1, 'typed'))).toBe('0:1')
  })

  it('stays where it is while an empty line or a note is typed', () => {
    expect(type(at(2, 1, 'typed'), program, ['a', '', 'b', '', '# note', 'c'])).toEqual(at(2, 1, 'typed'))
    expect(type(at(2, 1, 'typed'), program, ['a', '', 'b', '# notes', 'c'])).toEqual(at(2, 1, 'typed'))
    // The line has moved down.
    expect(type(at(2, 1), program, ['a', '', '', 'b', '# note', 'c'])).toEqual(at(3, 1))
    expect(type(at(2, 1), program, ['', 'b', '# note', 'c'])).toEqual(at(1, 1))
  })

  it('forgets the highlight', () => {
    expect(type(at(2, 1, { from: 2, to: 2 }), program, ['a', '', 'b', '# notes', 'c'])).toEqual(at(2, 1))
  })

  it('falls back to the line above when the line is cleared', () => {
    expect(type(at(2, 0, 'typed'), program, ['a', '', '', '# note', 'c'])).toEqual({ line: 0, step: 1, scope: 'typed', take: 6 })
    expect(type(at(0, 0, 'typed'), program, ['', '', 'b', '# note', 'c'])).toEqual({ line: 2, step: -1, scope: 'all', take: 6 })
    expect(type(at(0, 0, 'typed'), ['a'], [''])).toMatchObject({ line: -1 })
  })

  it('reads on from several lines that are pasted in', () => {
    expect(type(at(4, 1, 'typed'), program, ['a', 'x', 'y', 'b', '# note', 'c'])).toEqual({ line: 1, step: -1, scope: 'all', take: 6 })
  })

  it('starts at the top of a whole new program, even if it begins the same way', () => {
    expect(type(at(4, 1, 'typed'), program, ['a', 'x', 'y', 'z'])).toEqual({ line: 0, step: -1, scope: 'all', take: 6 })
  })

  it('follows a change further down in something that goes over several lines', () => {
    const before = ['a', 'b', '. more', 'c']
    expect(type(at(1, 0, 'typed'), before, ['a', 'b', '. more x', 'c'], 1)).toEqual(at(1, 1, 'typed'))
    expect(type(at(3, 0), before, ['a', 'b', '. more x', 'c'], 1)).toEqual({ line: 1, step: 1, scope: 'typed', take: 6 })
  })

  it('never goes past the last step', () => {
    expect(type(at(2, 7, 'typed'), program, ['a', '', 'b!', '# note', 'c']).step).toBe(1)
  })
})
