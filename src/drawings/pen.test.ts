import { expect, it } from 'vitest'
import { cog, rect, ring, road, sketch } from './pen'

const numbers = (path: string) => path.match(/-?\d+(\.\d+)?/g)!.map(Number)

it('says how far along a road each corner is', () => {
  expect(road([0, 0], [30, 0], [30, 40], [30, 100])).toEqual({ d: 'M0 0L30 0L30 40L30 100', at: [0, (30 / 130) * 100, (70 / 130) * 100, 100] })
})

it('draws the same line the same way every time', () => {
  expect(rect(10, 20, 100, 40)).toBe(rect(10, 20, 100, 40))
  expect(rect(10, 20, 100, 40, 1)).not.toBe(rect(10, 20, 100, 40, 2))
})

it('stays close to the shape it was asked for', () => {
  const points = numbers(rect(10, 20, 100, 40))
  const [across, down] = [points.filter((_, index) => index % 2 === 0), points.filter((_, index) => index % 2 === 1)]
  expect([Math.min(...across), Math.max(...across)].map((each, index) => Math.abs(each - [10, 110][index]!) < 4)).toEqual([true, true])
  expect([Math.min(...down), Math.max(...down)].map((each, index) => Math.abs(each - [20, 60][index]!) < 4)).toEqual([true, true])
  expect(numbers(ring(0, 0, 20)).every((each) => Math.abs(each) < 22)).toBe(true)
})

it('only closes a line that goes all the way round', () => {
  expect(sketch([[0, 0], [50, 0]], { closed: false })).not.toMatch(/Z$/)
  expect(cog(20)).toMatch(/Z$/)
})

it('copes with points on top of each other', () => {
  expect(sketch([[5, 5], [5, 5]])).not.toContain('NaN')
})
