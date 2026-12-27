import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { languageById, languages } from '../languages'
import { meaningFinder } from '../lib/meaning'
import { AnimationPanel } from './AnimationPanel'

// Drawing everything takes a while on a slow computer.
vi.setConfig({ testTimeout: 30_000 })

const log = vi.spyOn(console, 'error')
beforeEach(() => void log.mockClear())
afterEach(() => expect(log).not.toHaveBeenCalled())

function open(id: string, code: string, cursorLine = code.split('\n').length) {
  const language = languageById(id)
  const props = { language, lines: code.split('\n'), cursorLine, meaningOf: meaningFinder(language.explain(code)) }
  const page = renderToStaticMarkup(createElement(AnimationPanel, props)).replaceAll('&quot;', '"').replaceAll('&#x27;', "'")
  const [stage = '', gallery = ''] = page.split('<section class="gallery">')
  const words = (html: string) => html.replace(/<[^>]+>/g, '')
  return {
    title: /<h3>(.*?)<\/h3>/.exec(stage)![1]!,
    where: /<\/h3><p>(.*?)<\/p>/.exec(stage)![1]!,
    steps: [.../<div class="caption".*?<\/div>/.exec(stage)![0].matchAll(/<p\b[^>]*>(.*?)<\/p>/g)].map(([, text]) => words(text!)),
    gallery,
  }
}

describe('the animation tab', () => {
  it('draws the line the cursor is on, with the learner’s own names and values', () => {
    const { title, where, steps } = open('python', 'lives = 3\nprint(lives)')
    expect([title, where]).toEqual(['Show something', 'Line 2'])
    expect(steps[1]).toBe('lives has no quotes, so it’s the name of a box. It looks inside.')
  })

  it('goes round a loop with the things that are really in the list', () => {
    const { steps } = open('python', 'pets = ["cat", "dog"]\nfor pet in pets:')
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

  it('stays with the line above on a line with nothing to draw', () => {
    expect(open('java', 'int score = 7;\n\n}').where).toBe('Line 1')
  })

  it('shows an example before anything has been written', () => {
    expect(open('python', '')).toMatchObject({ title: 'Store a value', where: 'Example' })
  })

  it('copes with a cursor that’s past the end', () => {
    expect(open('python', 'score = 7', 9).where).toBe('Line 1')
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
