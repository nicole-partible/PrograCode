import type { CSSProperties, ReactNode } from 'react'
import type { Page } from './page'
import { cog, type Point, rect, ring, sketch } from './pen'
import { fit } from './words'

/** The paper every drawing is made on. */
export const WIDTH = 400
export const HEIGHT = 240

/** `pen` is the idea’s own colour, `soft` is grey, and `none` leaves the paper bare. */
export type Tone = 'pen' | 'soft' | 'none'

/** How wide a letter of code is, compared to its size. This is Consolas. */
const LETTER = 0.55

/** How wide a piece of code is at the size drawings use. */
export const widthOf = (text: string, size = 17) => [...text].length * size * LETTER

/** Moves what’s inside to wherever it’s told to be next. */
export function Move({ x = 0, y = 0, scale = 1, turn = 0, hidden = false, after = 0, lingers = false, toss = false, children }: {
  x?: number
  y?: number
  scale?: number
  turn?: number
  hidden?: boolean
  /** Waits this many milliseconds first, so things can follow each other. */
  after?: number
  /** When it hides, it gets where it’s going first. */
  lingers?: boolean
  /** Goes up and over, like something thrown. */
  toss?: boolean
  children: ReactNode
}) {
  const wait: CSSProperties = after || (lingers && hidden) ? { transitionDelay: `${after}ms, ${after + (lingers && hidden ? 500 : 0)}ms` } : {}
  const rest = `${scale === 1 ? '' : ` scale(${scale})`}${turn ? ` rotate(${turn}deg)` : ''}`
  const opacity = hidden ? 0 : 1
  if (!toss) {
    return (
      <g className="move" style={{ transform: `translate(${x}px, ${y}px)${rest}`, opacity, ...wait }}>
        {children}
      </g>
    )
  }
  return (
    <g className="toss-across" style={{ transform: `translateX(${x}px)`, opacity, ...wait }}>
      <g className="toss-down" style={{ transform: `translateY(${y}px)${rest}`, ...wait }}>
        {children}
      </g>
    </g>
  )
}

/** Highlighter laid down a little off the pen line, like notes made in a hurry. */
export function Drawn({ d, tone = 'none', off = 3.5 }: { d: string; tone?: Tone; off?: number }) {
  return (
    <>
      <path className="pen-paper" d={d} />
      <path className="pen-wash" data-tone={tone} d={d} transform={`translate(${off} ${off})`} />
      <path className="pen-line" d={d} />
    </>
  )
}

/** A computer without Consolas uses another font. `textLength` keeps the words just as wide, so they still fit. */
export function Code({ children, x = 0, y = 0, size = 17, start = false, soft = false }: { children: string; x?: number; y?: number; size?: number; start?: boolean; soft?: boolean }) {
  return (
    <text className="pen-code" x={x} y={y} dy="0.35em" fontSize={size} textAnchor={start ? 'start' : 'middle'} textLength={widthOf(children, size) || undefined} lengthAdjust="spacingAndGlyphs" data-soft={soft || undefined}>
      {children}
    </text>
  )
}

/** Some rows of code. The left end of the first one is 0, 0. */
export const Rows = ({ page, gap }: { page: Page; gap: number }) =>
  page.rows.flatMap((bits, row) =>
    bits.map(({ text, x }) => (
      <Code key={`${row} ${x}`} x={x} y={row * gap} size={page.size} start>
        {text}
      </Code>
    )),
  )

export function Note({ children, x = 0, y = 0, start = false }: { children: string; x?: number; y?: number; start?: boolean }) {
  return (
    <text className="pen-note" x={x} y={y} dy="0.35em" textAnchor={start ? 'start' : 'middle'}>
      {children}
    </text>
  )
}

export const cardWidth = (text: string, most = 11) => Math.max(38, widthOf(fit(text, most)) + 20)

/** How wide a box has to be for each of these to fit in it. */
export const roomFor = (...texts: string[]) => Math.max(104, ...texts.map((text) => cardWidth(text) + 32))

/** A value, on a card that can be picked up and put somewhere. Its middle is 0, 0. */
export function Card({ text, tone = 'none', most = 11 }: { text: string; tone?: Tone; most?: number }) {
  const label = fit(text, most)
  const width = cardWidth(text, most)
  return (
    <>
      <Drawn d={rect(-width / 2, -17, width, 34, label.length + 2)} tone={tone} />
      <Code>{label}</Code>
    </>
  )
}

/** A box with a name on the front. What’s inside peeks out of the top. The middle of its rim is 0, 0. */
export function Crate({ name, tone = 'pen', least = 104, children }: { name: string; tone?: Tone; least?: number; children?: ReactNode }) {
  const label = fit(name)
  const half = Math.max(least, widthOf(label) + 26) / 2
  const mouth = sketch([[-half, 0], [-half + 13, -15], [half - 13, -15], [half, 0]], { seed: 3 })
  return (
    <>
      <path className="pen-inside" d={mouth} />
      <path className="pen-line" d={mouth} />
      {children}
      <Drawn d={sketch([[-half, 0], [-half + 13, -15], [-half - 6, -27], [-half - 20, -11]], { seed: 5 })} tone={tone} />
      <Drawn d={sketch([[half, 0], [half - 13, -15], [half + 6, -27], [half + 20, -11]], { seed: 6 })} tone={tone} />
      <Drawn d={rect(-half, 0, half * 2, 52, 7)} tone={tone} />
      <Code y={27}>{label}</Code>
    </>
  )
}

/** A name stuck onto something. Its left edge is 0. */
export function Tag({ text, tone = 'pen' }: { text: string; tone?: Tone }) {
  const label = fit(text, 14)
  const width = widthOf(label) + 20
  return (
    <>
      <Drawn d={rect(0, -15, width, 30, 4)} tone={tone} off={2.5} />
      <Code x={width / 2}>{label}</Code>
    </>
  )
}

export interface Place {
  text: string
  tone?: Tone
  /** The place itself isn’t there yet. */
  missing?: boolean
  /** Its content isn’t there yet, and comes from here when it does. */
  from?: Point
  /** Only a dashed outline: room for something later. */
  open?: boolean
  after?: number
}

/** Places side by side, counted from 0. The middle of the row is 0, 0. */
export function Row({ places, width, numbers = false }: { places: Place[]; width: number; numbers?: boolean }) {
  const left = (-(places.length - 1) * width) / 2
  return places.map(({ text, tone = 'none', missing = false, from, open = false, after = 0 }, index) => (
    <g key={index} transform={`translate(${left + index * width} 0)`}>
      <Move y={missing ? -14 : 0} hidden={missing} after={after}>
        {open ? <path className="pen-line pen-open" d={rect(-width / 2, -20, width, 40, index + 3)} /> : <Drawn d={rect(-width / 2, -20, width, 40, index + 3)} tone={tone} />}
      </Move>
      <Move toss x={from?.[0] ?? 0} y={from?.[1] ?? 0} hidden={!!from || missing} after={after}>
        <Code>{fit(text, 7)}</Code>
      </Move>
      <Move y={numbers && !missing ? 34 : 24} hidden={!numbers || missing} after={after / 2}>
        <Note>{String(index)}</Note>
      </Move>
    </g>
  ))
}

/** Wide enough for the longest thing in it. */
export const placeWidth = (items: string[], most = 86) => Math.min(most, Math.max(50, ...items.map((item) => widthOf(fit(item, 7)) + 16)))

/** The program’s screen. The top left corner of the glass is 0, 0. */
export function Screen({ width = 160, height = 96, children }: { width?: number; height?: number; children?: ReactNode }) {
  const middle = width / 2
  return (
    <>
      <Drawn d={sketch([[middle - 15, height + 9], [middle + 15, height + 9], [middle + 24, height + 28], [middle - 24, height + 28]], { seed: 8 })} tone="soft" />
      <Drawn d={rect(-10, -10, width + 20, height + 20, 11)} tone="pen" />
      <path className="pen-paper" d={rect(0, 0, width, height, 12)} />
      <path className="pen-line" d={rect(0, 0, width, height, 12)} />
      {children}
    </>
  )
}

/** The middle of the keys is 0, 0. */
export function Keyboard({ tone = 'soft' }: { tone?: Tone }) {
  return (
    <>
      <Drawn d={sketch([[-46, -17], [46, -17], [54, 17], [-54, 17]], { seed: 13 })} tone={tone} />
      <path className="pen-line pen-thin" d="M-36 -8H-28M-20 -8H-12M-4 -8H4M12 -8H20M28 -8H36M-40 0H-32M-24 0H-16M-8 0H0M8 0H16M24 0H38M-42 9H-34M-24 9H22M32 9H42" />
    </>
  )
}

/** Someone using the program. The middle of the face is 0, 0. */
export function Person({ talking = false }: { talking?: boolean }) {
  return (
    <>
      <Drawn d="M-34 56C-34 32 -18 25 0 25S34 32 34 56" tone="pen" />
      <Drawn d={ring(0, 0, 20, 3)} />
      <path className="pen-line" d="M-7 -4V-1M7 -4V-1" />
      <path className="pen-line" d={talking ? 'M-6 7C-4 13 4 13 6 7Z' : 'M-6 8C-3 11 3 11 6 8'} />
    </>
  )
}

/** The lines inside a block. The middle is 0, 0. */
export function Lines({ width = 116, height = 60, rows = 3, tone = 'none' }: { width?: number; height?: number; rows?: number; tone?: Tone }) {
  const gap = height / (rows + 1)
  const long = [0.62, 0.86, 0.48, 0.74, 0.55]
  return (
    <>
      <Drawn d={rect(-width / 2, -height / 2, width, height, 15)} tone={tone} />
      <path
        className="pen-scribble"
        data-lit={tone === 'pen' || undefined}
        d={Array.from({ length: rows }, (_, row) => `M${-width / 2 + 16} ${-height / 2 + gap * (row + 1)}h${(width - 34) * long[row % long.length]!}`).join('')}
      />
    </>
  )
}

const halfQuestion = (text: string) => Math.max(56, widthOf(fit(text, 13)) + 8) / 2
/** How far from its middle something has to stop, to wait beside a question or on top of it. */
export const besideQuestion = (text: string) => halfQuestion(text) + 25
export const ABOVE_QUESTION = 29

/** A question the program has to answer before it goes on. The middle is 0, 0. */
export function Question({ text, tone = 'none' }: { text: string; tone?: Tone }) {
  const label = fit(text, 13)
  const half = halfQuestion(text)
  return (
    <>
      <Drawn d={sketch([[-half, -19], [half, -19], [half + 13, 0], [half, 19], [-half, 19], [-half - 13, 0]], { seed: 9 })} tone={tone} />
      <Code>{label}</Code>
      <g transform={`translate(${half + 4} -20)`}>
        <Drawn d={ring(0, 0, 11, 2)} tone="pen" off={2} />
        <Code size={15}>?</Code>
      </g>
    </>
  )
}

export const Road = ({ d }: { d: string }) => <path className="road" d={d} />

/** Where the program is up to. It rolls along a road, from 0 to 100. */
export function Marble({ road, at, hidden = false, after = 0, time = 1100 }: { road: string; at: number; hidden?: boolean; after?: number; time?: number }) {
  return (
    <g className="marble" style={{ offsetPath: `path("${road}")`, offsetDistance: `${at}%`, opacity: hidden ? 0 : 1, transitionDuration: `${time}ms, 250ms`, transitionDelay: `${after}ms` }}>
      <Drawn d={ring(0, 0, 9.5, 4)} tone="pen" off={0} />
      <path className="pen-line pen-thin" d="M-4 -3C-3 -5 -1 -6 1 -6" />
    </g>
  )
}

/** One mark for each time round. The left end is 0. */
export function Tally({ count, most }: { count: number; most: number }) {
  return Array.from({ length: Math.min(most, 10) }, (_, index) => {
    const [group, place] = [Math.floor(index / 5), index % 5]
    const x = group * 52 + place * 9
    return <path key={index} className="pen-line pen-stroke" pathLength={1} data-drawn={index < count || undefined} style={{ transitionDelay: `${place * 60}ms` }} d={place === 4 ? `M${x - 41} 9L${x - 2} -9` : `M${x + 1} -12L${x} 12`} />
  })
}

export function Arrow({ d, tip, turn = 0, drawn = true, after = 0 }: { d: string; tip: Point; turn?: number; drawn?: boolean; after?: number }) {
  return (
    <>
      <path className="pen-line pen-stroke" pathLength={1} data-drawn={drawn || undefined} style={{ transitionDelay: `${after}ms` }} d={d} />
      <g transform={`translate(${tip[0]} ${tip[1]}) rotate(${turn})`}>
        <path className="pen-line pen-stroke" pathLength={1} data-drawn={drawn || undefined} style={{ transitionDelay: `${after + 350}ms` }} d="M-10 -7L0 0L-10 7" />
      </g>
    </>
  )
}

/** Something you can put things into that gives something back. The middle is 0, 0. */
export function Machine({ name, inputs, turn, working = false, open = true }: { name: string; inputs: string[]; turn: number; working?: boolean; open?: boolean }) {
  const label = fit(name, 12)
  const half = Math.max(156, widthOf(label) + 30, inputs.length * 72) / 2
  const gap = (half * 2) / (inputs.length || 1)
  return (
    <>
      {inputs.map((input, index) => {
        const x = -half + gap * (index + 0.5)
        return (
          <Move key={index} x={x} y={open ? -48 : -30} hidden={!open}>
            <Drawn d={sketch([[-28, -20], [28, -20], [14, 4], [-14, 4]], { seed: 21 + index })} tone="soft" />
            <Code size={14} y={-32}>{fit(input, inputs.length > 2 ? 7 : 9)}</Code>
          </Move>
        )
      })}
      <Drawn d={rect(half - 2, -2, 26, 26, 18)} tone="soft" />
      <Drawn d={rect(-half, -44, half * 2, 92, 17)} tone="pen" />
      <Move turn={turn} y={-14}>
        <Drawn d={cog(22)} tone={working ? 'pen' : 'none'} off={0} />
        <path className="pen-line" d={ring(0, 0, 7, 6)} />
      </Move>
      <Drawn d={rect(-half + 12, 18, half * 2 - 24, 24, 19)} off={0} />
      <Code size={16} y={30}>{label}</Code>
    </>
  )
}

/** The middle is 0, 0. */
export function Lock() {
  return (
    <>
      <path className="pen-line" d="M-9 -8V-15C-9 -27 9 -27 9 -15V-8" />
      <Drawn d={rect(-14, -9, 28, 22, 14)} off={0} />
      <path className="pen-line" d="M0 -1V5" />
    </>
  )
}

/** Not allowed. */
export const Cross = () => <path className="pen-line pen-no" d="M-20 -15L20 15M20 -15L-20 15" />

/** The middle of the doorstep is 0, 0. */
export function Door({ label, open }: { label: string; open: boolean }) {
  const frame = rect(-28, -92, 56, 92, 31)
  return (
    <>
      <path className="pen-inside" d={frame} />
      <path className="pen-line" d={frame} />
      <g className="move" style={{ transform: `translateX(-28px) scaleX(${open ? 0.24 : 1}) skewY(${open ? 11 : 0}deg)` }}>
        <Drawn d={rect(0, -92, 56, 92, 32)} tone="pen" off={0} />
        <path className="pen-line" d="M46 -44V-38" />
      </g>
      <Code size={15} y={-108}>{fit(label, 7)}</Code>
    </>
  )
}

/** Where the pole meets the ground is 0, 0. */
export function Flag({ text }: { text: string }) {
  return (
    <>
      <Drawn d={sketch([[0, -46], [62, -40], [54, -28], [62, -14], [0, -16]], { seed: 41 })} tone="pen" />
      <Code x={29} y={-29} size={15}>{text}</Code>
      <path className="pen-line" d="M0 -48V4" />
    </>
  )
}

/** The middle of its front edge, where the lid sits, is 0, 0. */
export function Toolbox({ name, open, children }: { name: string; open: boolean; children: ReactNode }) {
  const label = fit(name, 14)
  const half = Math.max(152, widthOf(label) + 34) / 2
  const mouth = sketch([[-half, 0], [-half + 10, -14], [half - 10, -14], [half, 0]], { seed: 44 })
  return (
    <>
      <path className="pen-inside" d={mouth} />
      <path className="pen-line" d={mouth} />
      {/* The hinge is at the back, so an open lid stands up behind the box. */}
      <g className="move" style={{ transform: `translate(0, ${open ? -23 : -8}px) scaleY(${open ? 1.25 : 1})` }}>
        <path className="pen-line" d="M-20 -19C-20 -36 20 -36 20 -19" />
        <Drawn d={sketch([[-half + (open ? 10 : 0), 8], [-half + 6, -20], [half - 6, -20], [half - (open ? 10 : 0), 8]], { seed: 45 })} tone={open ? 'soft' : 'pen'} />
      </g>
      {children}
      <Drawn d={rect(-half, 0, half * 2, 70, 46)} tone="pen" />
      <Code y={37}>{label}</Code>
      <Drawn d={rect(-9, -5, 18, 15, 47)} off={0} />
    </>
  )
}

/** A plan for something that isn’t made yet: dashed lines on squared paper. The middle is 0, 0. */
export function Plan({ name, isFilled }: { name: string; isFilled: boolean }) {
  return (
    <>
      <Drawn d={rect(-86, -84, 172, 172, 51)} tone="soft" />
      <path className="pen-grid" d="M-57 -80V84M-28 -80V84M1 -80V84M30 -80V84M59 -80V84M-82 -55H82M-82 -26H82M-82 3H82M-82 32H82M-82 61H82" />
      <Drawn d={rect(-70, -70, widthOf(fit(name, 11)) + 20, 30, 52)} tone="pen" off={2} />
      <Code x={-60} y={-55} start>{fit(name, 11)}</Code>
      <path className="pen-line pen-open" d={rect(-58, -24, 116, 92, 53)} />
      <Move y={isFilled ? 0 : 12} hidden={!isFilled}>
        <path className="pen-line pen-open" d={`${rect(-42, -8, 38, 24, 54)}${rect(6, -8, 38, 24, 55)}`} />
        <path className="pen-scribble" data-lit d="M-40 34H26M-40 50H4" />
      </Move>
    </>
  )
}
