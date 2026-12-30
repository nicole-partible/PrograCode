/** The lines of a diagram: straight, exact, with slightly cut corners. */
export type Point = readonly [x: number, y: number]

const n = (value: number) => Math.round(value * 10) / 10

/** How far from a corner its curve starts. A short side has less room for it. */
const CORNER = 3

/** Straight sides through some points. */
export function outline(points: Point[], { closed = true, corner = CORNER } = {}): string {
  const towards = ([x, y]: Point, [toX, toY]: Point): Point => {
    const length = Math.hypot(toX - x, toY - y)
    const share = length ? Math.min(corner / length, 0.5) : 0
    return [x + (toX - x) * share, y + (toY - y) * share]
  }
  const at = ([x, y]: Point) => `${n(x)} ${n(y)}`
  const last = points.length - 1
  const path = points.map((point, index) => {
    if (!closed && (index === 0 || index === last)) return `${index ? 'L' : 'M'}${at(point)}`
    const before = towards(point, points[index ? index - 1 : last]!)
    const after = towards(point, points[index < last ? index + 1 : 0]!)
    return `${index ? 'L' : 'M'}${at(before)}Q${at(point)} ${at(after)}`
  })
  return `${path.join('')}${closed ? 'Z' : ''}`
}

export const rect = (x: number, y: number, width: number, height: number, corner = CORNER) => outline([[x, y], [x + width, y], [x + width, y + height], [x, y + height]], { corner })

export const ring = (x: number, y: number, radius: number) => `M${n(x - radius)} ${n(y)}a${radius} ${radius} 0 1 1 ${radius * 2} 0a${radius} ${radius} 0 1 1 ${-radius * 2} 0Z`

/** A road through some points, and how far along it each point is, from 0 to 100. */
export function road(...points: Point[]) {
  let length = 0
  const far = points.map(([x, y], index) => {
    const [fromX, fromY] = points[index - 1] ?? [x, y]
    length += Math.hypot(x - fromX, y - fromY)
    return length
  })
  return { d: `M${points.map(([x, y]) => `${x} ${y}`).join('L')}`, at: far.map((each) => (each / length) * 100) }
}

/** A cog, centred on 0, 0. */
export function cog(radius: number, teeth = 8): string {
  const points = Array.from({ length: teeth * 4 }, (_, index): Point => {
    const reach = index % 4 < 2 ? radius : radius * 0.74
    const angle = ((index + 0.5) / (teeth * 4)) * Math.PI * 2
    return [Math.cos(angle) * reach, Math.sin(angle) * reach]
  })
  return outline(points, { corner: 1 })
}
