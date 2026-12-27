/** Lines the way a hand draws them: a little bent, and never quite meeting where they should. */
export type Point = readonly [x: number, y: number]

/** Between -1 and 1, and always the same for the same seed, so a drawing never jitters. */
function wobble(seed: number) {
  const value = Math.sin(seed * 12.9898 + 4.1) * 43758.5453
  return (value - Math.floor(value)) * 2 - 1
}

const n = (value: number) => Math.round(value * 10) / 10

/** Straight sides through some points. */
export function sketch(points: Point[], { closed = true, seed = 1 } = {}): string {
  const at = points.map(([x, y], index): Point => [x + wobble(seed + index * 7.3) * 0.9, y + wobble(seed + index * 3.1 + 50) * 0.9])
  let path = `M${n(at[0]![0])} ${n(at[0]![1])}`
  for (let side = 0; side < (closed ? at.length : at.length - 1); side++) {
    const [x1, y1] = at[side]!
    const [x2, y2] = at[(side + 1) % at.length]!
    const length = Math.hypot(x2 - x1, y2 - y1) || 1
    const bend = wobble(seed + side * 5.7 + 99) * Math.min(2.6, 0.5 + length / 70)
    const [sideways, down] = [(-(y2 - y1) / length) * bend, ((x2 - x1) / length) * bend]
    path += `C${n(x1 + (x2 - x1) * 0.35 + sideways)} ${n(y1 + (y2 - y1) * 0.35 + down)} ${n(x1 + (x2 - x1) * 0.7 + sideways * 0.6)} ${n(y1 + (y2 - y1) * 0.7 + down * 0.6)} ${n(x2)} ${n(y2)}`
  }
  return closed ? `${path}Z` : path
}

export const rect = (x: number, y: number, width: number, height: number, seed = 1) =>
  sketch([[x, y], [x + width, y], [x + width, y + height], [x, y + height]], { seed })

/** A circle that isn’t quite one. */
export function ring(x: number, y: number, radius: number, seed = 1): string {
  const [right, bottom, left, top] = [0, 1, 2, 3].map((side) => radius * (1 + wobble(seed + side * 3.7) * 0.05)) as [number, number, number, number]
  const k = 0.5523
  return (
    `M${n(x + right)} ${n(y)}` +
    `C${n(x + right)} ${n(y + bottom * k)} ${n(x + right * k)} ${n(y + bottom)} ${n(x)} ${n(y + bottom)}` +
    `C${n(x - left * k)} ${n(y + bottom)} ${n(x - left)} ${n(y + bottom * k)} ${n(x - left)} ${n(y)}` +
    `C${n(x - left)} ${n(y - top * k)} ${n(x - left * k)} ${n(y - top)} ${n(x)} ${n(y - top)}` +
    `C${n(x + right * k)} ${n(y - top)} ${n(x + right)} ${n(y - top * k)} ${n(x + right)} ${n(y)}Z`
  )
}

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
  return sketch(points, { seed: 2 })
}
