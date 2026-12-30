import { expect, it } from 'vitest'
import { cog, outline, rect, ring, road } from './pen'

const numbers = (path: string) => path.match(/-?\d+(\.\d+)?/g)!.map(Number)

it('says how far along a road each corner is', () => {
  expect(road([0, 0], [30, 0], [30, 40], [30, 100])).toEqual({ d: 'M0 0L30 0L30 40L30 100', at: [0, (30 / 130) * 100, (70 / 130) * 100, 100] })
})

it('draws exactly the shape it was asked for', () => {
  const points = numbers(rect(10, 20, 100, 40))
  const [across, down] = [points.filter((_, index) => index % 2 === 0), points.filter((_, index) => index % 2 === 1)]
  expect([Math.min(...across), Math.max(...across), Math.min(...down), Math.max(...down)]).toEqual([10, 110, 20, 60])
  expect(ring(5, 0, 20)).toMatch(/^M-15 0a20 20 0 1 1 40 0/)
})

it('only closes a line that goes all the way round', () => {
  expect(outline([[0, 0], [50, 0]], { closed: false })).not.toMatch(/Z$/)
  expect(cog(20)).toMatch(/Z$/)
})

it('copes with points on top of each other', () => {
  expect(outline([[5, 5], [5, 5]])).not.toContain('NaN')
})
