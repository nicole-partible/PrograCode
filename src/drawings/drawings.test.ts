import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { languages } from '../languages'
import type { Language } from '../languages/types'
import { matchShape, type Shape } from '../lib/shapes'
import { sceneFor } from '.'
import { draw, stuck } from './checks'
import { factsAt } from './facts'
import { exampleOf, type Line, readLine } from './line'

/** A line the learner typed, read the way the panel reads it. */
function read(language: Language, lines: string[], index = 0): Line | null {
  const shape = language.detectShape(lines, index)
  return shape && readLine(language, shape, { parts: matchShape(shape, lines[index]!, language.comment).parts, facts: factsAt(lines, index) })
}

// Drawing everything takes a while on a slow computer.
vi.setConfig({ testTimeout: 30_000 })

const log = vi.spyOn(console, 'error')
beforeEach(() => void log.mockClear())
afterEach(() => expect(log).not.toHaveBeenCalled())

for (const language of languages) {
  describe(`${language.name} drawings`, () => {
    it.each(language.shapes.map((shape): [string, Shape] => [shape.id, shape]))('%s', (_, shape) => {
      const line = readLine(language, shape)
      const pictures = draw(line)
      expect(pictures.length).toBeGreaterThan(2)
      expect(stuck(pictures)).toEqual([])
      const scene = sceneFor(line)!
      expect(renderToStaticMarkup(createElement(Fragment, null, scene.draw(scene.still ?? 0))).slice(0, 1)).toBe('<')
    })

    it('fits every example to its shape', () => {
      expect(language.shapes.filter((shape) => exampleOf(language, shape).parts.some(({ status }) => status !== 'done')).map(({ id }) => id)).toEqual([])
    })

    it('keeps drawing while an example is being typed', () => {
      const seen = new Set<string>()
      for (const { example } of language.shapes) {
        for (let end = 1; end <= example.length; end++) {
          const line = read(language, [example.slice(0, end)])
          // Many keys don’t change what’s drawn, so each drawing is only looked at once.
          const key = JSON.stringify([line?.kind, line?.pieces])
          if (line && !seen.has(key)) draw(line)
          seen.add(key)
        }
      }
    })

    it('copes with lines that make no sense', () => {
      for (const { example } of language.shapes) {
        const middle = Math.floor(example.length / 2)
        for (const odd of ['"', '(', '}', '=', '#', '\\', '🍎']) {
          const line = read(language, [example.slice(0, middle) + odd + example.slice(middle)])
          if (line) draw(line)
        }
      }
    })
  })
}
