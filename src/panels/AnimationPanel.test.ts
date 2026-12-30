import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { languageById, languages } from '../languages'
import { AnimationPanel } from './AnimationPanel'
import type { Place } from './watching'

// Drawing everything takes a while on a slow computer.
vi.setConfig({ testTimeout: 30_000 })

const log = vi.spyOn(console, 'error')
beforeEach(() => void log.mockClear())
afterEach(() => expect(log).not.toHaveBeenCalled())

function open(id: string, code: string, place: Place | null = null) {
  const language = languageById(id)
  const props = { language, lines: code.split('\n'), meanings: language.explain(code), found: null, place, onReading: () => {}, onWhole: () => {} }
  const page = renderToStaticMarkup(createElement(AnimationPanel, props)).replaceAll('&quot;', '"').replaceAll('&#x27;', "'")
  const [stage = '', gallery = ''] = page.split('<section class="gallery">')
  const words = (html: string) => html.replace(/<[^>]+>/g, '')
  return {
    about: words(/<p class="stage-about">(.*?)<\/p>/.exec(stage)![1]!),
    title: /<h3>(.*?)<\/h3>/.exec(stage)![1]!,
    where: /<\/h3><p>(.*?)<\/p>/.exec(stage)![1]!,
    steps: [.../<div class="caption".*?<\/div>/.exec(stage)![0].matchAll(/<p\b[^>]*>(.*?)<\/p>/g)].map(([, text]) => words(text!)),
    gallery,
  }
}
const only = (line: number, last = line): Place => ({ from: line - 1, to: last - 1, isHighlighted: true })

describe('the animation tab', () => {
  it('starts at the top of the whole program', () => {
    const { about, title, where } = open('python', '# A game\nlives = 3\n\nprint(lives)')
    expect(about).toBe('Reading every line. To watch just one, highlight it or click its number.')
    expect([title, where]).toEqual(['Leave a note', 'Line 1'])
  })

  it('draws only what’s highlighted, with the learner’s own names and values', () => {
    const { about, title, where, steps } = open('python', 'lives = 3\nprint(lives)', only(2))
    expect(about).toBe('Reading only line 2.Read every line')
    expect([title, where]).toEqual(['Show something', 'Line 2'])
    expect(steps[1]).toBe('lives has no quotes, so it’s the name of a box. It holds 3.')
    expect(open('python', 'a = 1\n\nb = 2\nc = 3\n', only(2, 5)).about).toBe('Reading only lines 3 and 4.Read every line')
    expect(open('python', 'a = 1\n\nb = 2\nc = 3\nd = 4', only(1, 4)).about).toBe('Reading only lines 1 to 4.Read every line')
    // All of it is the same as every line.
    expect(open('python', 'a = 1\n\nb = 2\nc = 3\nd = 4', only(1, 5)).about).toBe('Reading every line. To watch just one, highlight it or click its number.')
  })

  it('goes round a loop with the things that are really in the list', () => {
    const { steps } = open('python', 'pets = ["cat", "dog"]\nfor pet in pets:', only(2))
    expect(steps).toEqual([
      'pets has 2 things in it. The loop takes them one at a time.',
      'First, pet holds a copy of "cat", and the lines inside run.',
      'Then pet holds "dog", and they run again.',
      'There’s nothing left to take, so the program carries on below.',
    ])
  })

  it('says how much room C text really has', () => {
    expect(open('c', 'char name[] = "Ana";').steps.at(-1)).toBe('[] makes the box just long enough, with one hidden mark to show where the text ends.')
    expect(open('c', 'char name[20] = "Ana";').steps.at(-1)).toBe('[20] makes room for 20 letters. One of them is a hidden mark that shows where the text ends.')
  })

  it('shows an example before anything has been written', () => {
    expect(open('python', '')).toMatchObject({ about: 'This is an example. Write some code, and it draws your lines instead.', title: 'Store a value', where: 'Example' })
  })

  it('draws a syntax that isn’t in the guide', () => {
    expect(open('cpp', 'int nums[').where).toBe('Line 1')
  })
})

it.each(languages.map((language) => [language.name, language] as const))('lists every %s syntax with a drawing', (name, language) => {
  const { gallery } = open(language.id, '')
  const small = gallery.match(/<button.*?<\/button>/g)!
  expect(gallery).toContain(`Every ${name} syntax, drawn`)
  expect(small).toHaveLength(language.shapes.length)
  expect(small.filter((each) => !/<svg[^>]*><(g|path)/.test(each))).toEqual([])
})
