import { isValidElement, type ReactNode } from 'react'
import { expect } from 'vitest'
import { sceneFor } from '.'
import { type Line, piecesAt } from './line'

/* What the tests look for in a drawing. */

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

/** What’s said about a line, step by step. */
export const words = (line: Line) => sceneFor(line)!.beats.map(({ say }) => say.map((seg) => (typeof seg === 'string' ? seg : seg.code)).join(''))

/** Draws every moment of a line, from just before the start, and looks for what a learner should never see. */
export function draw(line: Line): string[] {
  const scene = sceneFor(line)!
  const pictures = [-1, ...scene.beats.keys()].map((beat) => markup(scene.draw(beat)))
  const told = words(line)
  // The learner’s own code can say `null`, and that’s also what some empty boxes say.
  const slips = ['undefined', 'NaN', '[object', 'Infinity', 'null'].filter((slip) => !line.code.includes(slip) && !(line.kind === 'empty' && slip === 'undefined'))
  for (const text of [...pictures, ...told]) if (slips.some((slip) => text.includes(slip))) expect.fail(`${line.kind}: ${text}`)
  scene.beats.forEach(({ on }, index) => {
    expect(told[index]).toMatch(/[.?…]$/)
    // Each step lights up the pieces it’s about, so each of those has to be there.
    const lost = on.filter((pointer) => !piecesAt(line, [pointer]).length)
    expect({ kind: line.kind, step: index + 1, lost }).toEqual({ kind: line.kind, step: index + 1, lost: [] })
  })
  return pictures
}

/** The steps that look just like the one before them, so nothing seems to happen. */
export const stuck = ([, ...pictures]: string[]) => pictures.flatMap((picture, index) => (picture === pictures[index - 1] ? [`step ${index + 1} looks like the one before`] : []))
