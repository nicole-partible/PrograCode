import { createElement, Fragment, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { languages } from '../languages'
import type { Language } from '../languages/types'
import { matchShape, type Shape } from '../lib/shapes'
import { sceneFor } from '.'
import { factsAt } from './facts'
import { exampleOf, type Line, piecesAt, readLine } from './line'

const told = (value: unknown): string =>
  value && typeof value === 'object' ? Object.entries(value).flatMap(([name, each]) => (each === undefined ? [] : [`${name}:${told(each)}`])).join(';') : String(value)

/** Draws without React’s own renderer, which takes too long to do for every key of every example. */
function markup(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(markup).join('')
  if (!isValidElement<{ children?: ReactNode }>(node)) return node === null || node === undefined || typeof node === 'boolean' ? '' : String(node)
  const { type, props } = node
  if (typeof type === 'function') return markup((type as (props: object) => ReactNode)(props))
  if (typeof type !== 'string') return markup(props.children)
  const attributes = Object.entries(props).filter(([name, value]) => name !== 'children' && value !== undefined && value !== false)
  return `<${type}${attributes.map(([name, value]) => ` ${name}="${told(value)}"`).join('')}>${markup(props.children)}</${type}>`
}

const words = (line: Line) => sceneFor(line)!.beats.map(({ say }) => say.map((seg) => (typeof seg === 'string' ? seg : seg.code)).join(''))

/** Draws every moment of a line, from just before the start, and looks for what a learner should never see. */
function draw(line: Line) {
  const scene = sceneFor(line)!
  const pictures = [-1, ...scene.beats.keys()].map((beat) => markup(scene.draw(beat)))
  const told = words(line)
  for (const text of [...pictures, ...told]) if (/undefined|NaN|\[object|Infinity|\bnull\b/.test(text)) expect.fail(`${line.kind}: ${text}`)
  scene.beats.forEach(({ on }, index) => {
    expect(told[index]).toMatch(/[.?…]$/)
    // Each step lights up the pieces it’s about, so each of those has to be there.
    const lost = on.filter((pointer) => !piecesAt(line, [pointer]).length)
    expect({ kind: line.kind, step: index + 1, lost }).toEqual({ kind: line.kind, step: index + 1, lost: [] })
  })
  return pictures
}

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
      const [, ...pictures] = draw(line)
      expect(pictures.length).toBeGreaterThan(1)
      // Every step after the first changes the picture.
      expect(pictures.flatMap((picture, index) => (picture === pictures[index - 1] ? [`step ${index + 1} looks like the one before`] : []))).toEqual([])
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
