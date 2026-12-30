import type { ReactNode } from 'react'
import type { Seg } from '../lib/meaning'
import { likelyInput } from './likely'
import { type Line, say, upFront } from './line'
import { type Box, missingIn, namesIn } from './names'
import { type Bit, codePage, type Page, pageOf, type Room } from './page'
import { type Point, rect } from './pen'
import type { Beat, Scene, Sketch } from './scene'
import { onScreen } from './sums'
import { Arrow, Code, Crate, Cross, Drawn, Move, Rows, Screen, type Tone, widthOf } from './things'
import { fit, isName, isNumber, isText, split } from './words'

/* Showing something on the screen */

const GLASS = { x: 212, y: 46, width: 160, height: 100 }
const EDGE = GLASS.x + 14
/** Longer text gets smaller letters. `first` is how far down its first row is, and `gap` is how far apart the rows are. */
const onScreenRooms: (Room & { first: number; gap: number })[] = [
  { size: 17, width: 134, rows: 2, first: 28, gap: 28 },
  { size: 14, width: 139, rows: 3, first: 22, gap: 21 },
  { size: 12, width: 139, rows: 4, first: 17, gap: 18 },
]

/** Whether what’s shown next starts on a new line, and which piece makes that happen. */
function ending(line: Line, command: string, words: string): { mark: string; beat: Beat } {
  const isNew = say`so whatever you show next starts on a new one.`
  const own = command === 'print' ? split(line.hole(0)).find((each) => /^end\s*=/.test(each)) : undefined
  if (own && !/\\n/.test(own)) return { mark: '', beat: { on: [1], say: /(""|'')$/.test(own) ? say`${own} means the line isn’t over, so whatever you show next lands right beside it.` : say`${own} puts that at the end, and the line isn’t over yet.` } }
  if (/\\n["'`]?$/.test(words)) return { mark: '\\n', beat: { on: [1], say: [...say`${'\\n'} ends the line, `, ...isNew] } }
  const hasEndl = line.pieces.some(({ slot, text }) => slot === null && text.includes('endl'))
  if (hasEndl || /<<\s*endl$/.test(words)) return { mark: 'endl', beat: { on: hasEndl ? ['endl'] : [1], say: [...say`${'endl'} ends the line, `, ...isNew] } }
  if (/^(print|console\.\w+|System\.out\.println|Console\.WriteLine)$/.test(command)) return { mark: 'line', beat: { on: [0], say: say`${command} ends the line too, so whatever you show next starts on a new one.` } }
  return { mark: '', beat: { on: [0], say: ['It doesn’t end the line, so whatever you show next lands right beside it.'] } }
}

/** What the line really showed when it was tried, or else what the code says it will. */
const shownBy = (line: Line, code: string) => (line.shown ?? onScreen(line, code)).replace(/\n$/, '')

/** The screen, with some text that comes from somewhere and lands on it at the third step. */
function OnGlass({ beat, text, from, after = 0, mark, children }: { beat: number; text: string; from: Point; after?: number; mark: string; children: ReactNode }) {
  const page = pageOf(text, onScreenRooms)
  const { first, gap } = onScreenRooms.find(({ size }) => size === page.size)!
  const last = page.rows.length - 1
  const end = page.rows[last]!.at(-1)
  const [hasLanded, isNewLine] = [beat >= 2, !!mark && beat >= 3]
  const wait = beat === 2 ? after : 0
  return (
    <>
      <g transform={`translate(${GLASS.x} ${GLASS.y})`}>
        <Screen width={GLASS.width} height={GLASS.height} />
      </g>
      {children}
      <Move toss x={hasLanded ? EDGE : from[0] - page.width / 2} y={hasLanded ? GLASS.y + first : from[1] - (last * gap) / 2} hidden={!hasLanded} after={wait}>
        <Rows page={page} gap={gap} />
      </Move>
      <Move x={hasLanded && !isNewLine && end ? EDGE + end.x + end.width + 4 : EDGE} y={GLASS.y + first + (hasLanded ? last + Number(isNewLine) : 0) * gap} scale={page.size / 17} after={beat === 2 ? wait + 600 : 0}>
        <path className="pen-line pen-caret" d="M0 -10V10" />
      </Move>
    </>
  )
}

/* Values on cards, and in boxes */

const slipWidth = (page: Page) => Math.max(38, page.width + 20)
const slipHeight = ({ rows, size }: Page) => (rows.length === 1 ? 34 : rows.length * (size + 5) + 12)
/** Something in a box peeks out of the top, however tall it is. */
const slipTop = (page: Page) => 3 - slipHeight(page)

/** A card with more than one row on it, if that’s what it takes. The middle is 0, 0. */
function Slip({ page, tone = 'none' }: { page: Page; tone?: Tone }) {
  const [width, height, gap] = [slipWidth(page), slipHeight(page), page.size + 5]
  return (
    <>
      <Drawn d={rect(-width / 2, -height / 2, width, height, page.rows.length + 5)} tone={tone} />
      <g transform={`translate(${-page.width / 2} ${(-(page.rows.length - 1) * gap) / 2})`}>
        <Rows page={page} gap={gap} />
      </g>
    </>
  )
}

/** Code on a card, with a place for each value. The middle is 0, 0. */
function CodeCard({ page, tone, isFilled = false }: { page: Page; tone: Tone; isFilled?: boolean }) {
  const gap = page.size + 11
  const height = page.rows.length * gap
  return (
    <>
      <Drawn d={rect(-page.width / 2 - 12, -height / 2 - 4, page.width + 24, height + 8, 4)} tone={tone} />
      {page.rows.flatMap((bits, row) =>
        bits.map(({ text, value, x, width }) => (
          <g key={`${row} ${x}`} transform={`translate(${x - page.width / 2 + width / 2} ${(row + 0.5) * gap - height / 2})`}>
            {value !== undefined && <path className="pen-line pen-open" d={rect(-width / 2 + 2, -gap / 2 + 1, width - 4, gap - 2, 8)} />}
            <Move hidden={value !== undefined && isFilled} after={isFilled ? 350 : 0}>
              <Code size={page.size}>{text}</Code>
            </Move>
          </g>
        )),
      )}
    </>
  )
}

/** The letters that fit on a code card with this much room above and below it. */
const cardRooms = (height: number): Room[] => [17, 15, 13].map((size, index) => ({ size, width: 166, rows: Math.max(1, Math.min(index + 2, Math.floor((height - 20) / (size + 11)))) }))

/** What’s in a box, and the box. Its middle is `x`, and its rim is `y`. */
interface Stand {
  page: Page
  width: number
  x: number
  y: number
  scale: number
}

const alone: Room[] = [{ size: 17, width: 131, rows: 1 }, { size: 13, width: 131, rows: 2 }]
const together: Room[] = [{ size: 17, width: 85, rows: 1 }, { size: 13, width: 94, rows: 2 }]

/** Puts boxes side by side. If that makes them too small, some go in a row above. */
function standing(boxes: Box[]): Stand[] {
  const all = boxes.map(({ name, holds }) => {
    const page = pageOf(holds, boxes.length > 1 ? together : alone)
    const width = name ? Math.max(boxes.length > 1 ? 64 : 104, slipWidth(page) + 32, widthOf(fit(name)) + 26) : slipWidth(page)
    // The flaps stick out.
    return { page, width, room: width + (name ? 46 : 12) }
  })
  const roomOf = (row: typeof all) => row.reduce((sum, { room }) => sum + room, 0)
  const ways = all.map((_, index) => {
    const rows = [all.slice(0, index), all.slice(index)].filter((row) => row.length)
    return { rows, scale: Math.min(rows.length > 1 ? 0.7 : 1, ...rows.map((row) => 194 / roomOf(row))) }
  })
  const { rows, scale } = ways[0]!.scale >= 0.58 ? ways[0]! : ways.reduce((best, way) => (way.scale > best.scale ? way : best))
  return rows.flatMap((row, index) => {
    let x = 100 - (roomOf(row) * scale) / 2
    return row.map(({ page, width, room }) => {
      x += room * scale
      return { page, width, x: x - (room * scale) / 2, y: 230 - 52 * scale - (rows.length - 1 - index) * 62, scale }
    })
  })
}

/** A box with a name, or just a card if the value never had one. */
function Holding({ box: { name }, stand: { page, width } }: { box: Box; stand: Stand }) {
  if (!name) return <Slip page={page} tone="pen" />
  return (
    <Crate name={name} tone="soft" least={width}>
      <g transform={`translate(0 ${slipTop(page) + slipHeight(page) / 2})`}>
        <Slip page={page} tone="pen" />
      </g>
    </Crate>
  )
}

/** Code at the top and boxes below it. A copy of what each box holds goes where its name was, and then it’s all shown. */
function FromBoxes({ beat, bits, boxes, shows, fills, text, mark }: { beat: number; bits: Bit[]; boxes: Box[]; shows: number; fills: number; text: string; mark: string }) {
  const stands = standing(boxes)
  const top = Math.min(...stands.map(({ page, y, scale }) => y + slipTop(page) * scale))
  const card = codePage(bits, cardRooms(top))
  const middle = Math.min(72, (top - 4) / 2)
  const [isShown, isFilled] = [beat >= shows, beat >= fills]
  const gap = card.size + 11
  return (
    <OnGlass beat={beat} text={text} from={[100, middle]} after={fills === 2 ? 750 : 0} mark={mark}>
      <Move x={100} y={isShown ? middle : middle + 40} hidden={!isShown}>
        <CodeCard page={card} tone={beat < 2 ? 'pen' : 'none'} isFilled={isFilled} />
      </Move>
      {boxes.map((box, index) => (
        <Move key={index} x={stands[index]!.x} y={stands[index]!.y + (isShown ? 0 : 40)} scale={stands[index]!.scale} hidden={!isShown} after={beat === shows ? 250 + index * 150 : 0}>
          <Holding box={box} stand={stands[index]!} />
        </Move>
      ))}
      {card.rows.flatMap((bits, row) =>
        bits.map(({ value, box = 0, x, width }) => {
          if (value === undefined) return null
          const { page, scale, ...stand } = stands[box]!
          const place = { x: 100 - card.width / 2 + x + width / 2, y: middle + (row + 0.5 - card.rows.length / 2) * gap }
          const peeking = { x: stand.x, y: stand.y + (boxes[box]!.name ? slipTop(page) + slipHeight(page) / 2 : 0) * scale }
          return (
            <Move toss key={`${row} ${x}`} {...(isFilled ? place : peeking)} scale={isFilled ? card.size / 17 : (scale * page.size) / 17} hidden={!isFilled}>
              <Code>{value}</Code>
            </Move>
          )
        }),
      )}
    </OnGlass>
  )
}

/** Says what each box holds: `a` holds 12, and `b` holds 5. */
function whatTheyHold(line: Line, boxes: Box[]): Seg[] {
  const named = boxes.filter(({ name }) => name)
  const start = upFront(line, named.map(({ name }) => name))
  const [only, second] = named
  if (only && !second && !start) return say`There’s a box called ${only.name}. It holds ${fit(only.holds, 24)}.`
  return [
    ...(start ? [start] : []),
    ...named.flatMap(({ name, holds }, index): Seg[] => [...(index ? [index === named.length - 1 ? ', and ' : ', '] : []), { code: name }, ' holds ', { code: fit(holds, 24) }]),
    '.',
  ]
}

const places = ['first', 'second', 'third', 'fourth']

/** What happens to the values once they’re in the code. */
function whatNext(line: Line, value: string, filled: string, isOne: boolean): Seg[] {
  const parts = split(value, line.language === 'cpp' ? '<<' : ',')
  if (parts.length > 1) {
    if (line.language === 'cpp') return say`Each ${'<<'} adds one more thing to the line.`
    const between = split(line.hole(0)).map((each) => /^sep\s*=\s*(.+)$/.exec(each)?.[1]).find(Boolean)
    return between ? say`It takes each thing in turn, and puts ${between} between them.` : ['It takes each thing in turn, and puts a space between them.']
  }
  const [spread] = /^(\*|\.{3})/.exec(value) ?? []
  if (spread) return say`${spread} takes everything out of the list, so it’s all shown.`
  if (isText(value)) return [isOne ? 'A copy of what’s in the box fills the gap.' : 'A copy of what’s in each box fills its gap.']
  const [, list, place] = /^([\w$.]+)\[(.+)\]$/.exec(value) ?? []
  if (list && place && !place.includes('[')) {
    const at = isNumber(place) ? place : line.value(place)
    if (line.isTable(list)) return say`${value} looks up ${at || place}, and finds ${filled}.`
    const nth = places[Number(at || NaN)]
    if (nth && line.items(list)) return say`Places are counted from 0, so ${value} is the ${{ words: nth }} thing.`
  }
  if (split(value, '+').length > 1 && split(filled, '+').some(isText)) return say`${'+'} joins them into one piece of text.`
  return [...filled].length > 26 ? ['It works that out, and shows the answer.'] : say`It works out ${filled}, and shows the answer.`
}

/* The drawings */

export const show: Sketch = (line) => {
  const command = /[\w.]+/.exec(line.lead)?.[0] ?? 'print'
  // `end=""` isn’t shown. It only says how the line ends.
  const value = command === 'print' ? split(line.hole(0)).filter((each) => !/^(end|sep)\s*=/.test(each)).join(', ') || line.hole(0) : line.hole(0)
  const [format = '', ...values] = split(value)
  if (command === 'System.out.printf' || (line.language === 'csharp' && isText(format) && values.length)) return withGaps(line, command, format, values, [1])

  const { mark, beat: last } = ending(line, command, value)
  const missing = missingIn(line, value)
  if (missing) return noBox(line, command, value, missing)
  const intro: Beat = { on: [0], say: say`${command} shows something on the screen.` }
  const parts = { line, value, mark, text: shownBy(line, value), intro, last }
  const { boxes, bits, filled } = namesIn(line, value)
  if (isName(value) && (!boxes.length || bits.length === 1)) return oneBox(parts, boxes[0])
  if (boxes.length) {
    return {
      still: 2,
      beats: [intro, { on: [1], say: whatTheyHold(line, boxes) }, { on: [1], say: whatNext(line, value, filled, boxes.length === 1) }, last],
      draw: (beat) => <FromBoxes beat={beat} bits={bits} boxes={boxes} shows={1} fills={2} text={parts.text} mark={mark} />,
    }
  }
  const hasGaps = /^(f|rf|fr|\$)["']/i.test(value) ? /\{/.test(value) : value.startsWith('`') && value.includes('${')
  return isText(value) && !hasGaps ? onlyWords(parts) : workedOut(parts, hasGaps)
}

interface Parts {
  line: Line
  value: string
  text: string
  mark: string
  intro: Beat
  last: Beat
}

/** `print(name)` */
function oneBox({ line, value, text, mark, intro, last }: Parts, known?: Box): Scene {
  const box = known ?? { name: value, holds: '…' }
  const [stand] = standing([box])
  const { scale, page } = stand!
  const isUsual = !line.isExample(value) && !line.varies(value)
  return {
    still: 2,
    beats: [
      intro,
      { on: [1], say: !known ? say`${value} has no quotes, so it’s the name of a box. It looks inside.` : isUsual ? say`${value} has no quotes, so it’s the name of a box. It holds ${fit(known.holds, 24)}.` : whatTheyHold(line, [known]) },
      { on: [1], say: say`A copy lands on the screen. ${value} still holds it.` },
      last,
    ],
    draw: (beat) => (
      <OnGlass beat={beat} text={text} from={[100, 136 + (slipTop(page) + slipHeight(page) / 2) * scale]} mark={mark}>
        <Move x={100} y={beat < 1 ? 176 : 136} scale={scale} hidden={beat < 1}>
          <Holding box={box} stand={stand!} />
        </Move>
      </OnGlass>
    ),
  }
}

/** A line that makes a box, the way each language writes it. */
function making({ language }: Line, name: string): string {
  const value = likelyInput({ name, type: '' }, 0, '') || '5'
  if (language === 'python') return `${name} = ${value}`
  if (language === 'javascript') return `let ${name} = ${value};`
  const type = isNumber(value) ? 'int ' : { c: 'char ', java: 'String ' }[language as string] ?? 'string '
  return `${type}${name}${type === 'char ' ? '[]' : ''} = ${value};`
}

/** `print(nobody)`, when no line has made a box called that */
function noBox(line: Line, command: string, value: string, name: string): Scene {
  const card = codePage([{ text: value }], cardRooms(120))
  const half = Math.max(104, widthOf(fit(name)) + 26) / 2
  return {
    still: 1,
    beats: [
      { on: [0], say: say`${command} shows something on the screen.` },
      { on: [1], say: say`There’s no box called ${name} yet, so there’s nothing to show.` },
      { on: [1], say: say`Put ${making(line, name)} on a line above this one. Then this line can show what’s in it.` },
    ],
    draw: (beat) => (
      <OnGlass beat={Math.min(beat, 1)} text="" from={[100, 72]} mark="">
        <Move x={100} y={beat < 1 ? 112 : 72} hidden={beat < 1}>
          <CodeCard page={card} tone={beat < 2 ? 'pen' : 'none'} />
        </Move>
        <Move x={100} y={beat < 1 ? 218 : 168} hidden={beat !== 1} after={beat === 1 ? 250 : 0}>
          <path className="pen-line pen-open" d={rect(-half, 0, half * 2, 52, 7)} />
          <Code y={27} soft>{fit(name)}</Code>
          <Cross />
        </Move>
        <Move x={100} y={168} hidden={beat < 2}>
          <Crate name={name} least={half * 2} tone="pen">
            <Move y={beat < 2 ? 8 : -14} hidden={beat < 2} after={300}>
              <path className="pen-line pen-open" d={rect(-24, -16, 48, 32, 4)} />
            </Move>
          </Crate>
        </Move>
      </OnGlass>
    ),
  }
}

const inQuotes: Room[] = [{ size: 17, width: 150, rows: 1 }, { size: 15, width: 150, rows: 2 }, { size: 13, width: 150, rows: 4 }]

/** `print("Hello")` */
function onlyWords({ text, mark, intro, last }: Parts): Scene {
  const page = pageOf(text, inQuotes)
  const gap = page.size + 7
  const [half, height, end] = [page.width / 2, page.rows.length * gap + 12, page.rows.at(-1)!.at(-1)]
  const top = -((page.rows.length - 1) * gap) / 2
  return {
    still: 2,
    beats: [intro, { on: [1], say: ['The quotes mark where the words start and end.'] }, { on: [1], say: ['The words land on the screen. The quotes stay behind.'] }, last],
    draw: (beat) => (
      <OnGlass beat={beat} text={text} from={[100, 96]} mark={mark}>
        <Move x={100} y={beat < 1 ? 140 : 96} hidden={beat < 1}>
          <Drawn d={rect(-half - 20, -height / 2, page.width + 40, height, 4)} tone={beat < 2 ? 'pen' : 'none'} />
          <Code x={-half - 9} y={top}>"</Code>
          <Code x={(end ? end.x + end.width : 0) - half + 9} y={-top}>"</Code>
          <g transform={`translate(${-half} ${top})`}>
            <Move hidden={beat >= 2}>
              <Rows page={page} gap={gap} />
            </Move>
          </g>
        </Move>
        <Move x={110 + half} y={96 + height / 2 + (beat < 1 ? 58 : 18)} hidden={beat < 1 || mark !== '\\n' || beat >= 3}>
          <Code size={14} soft>{mark}</Code>
        </Move>
      </OnGlass>
    ),
  }
}

/** `print(3 * 4)`, and anything else that has no box to look in */
function workedOut({ line, value, text, mark, intro, last }: Parts, hasGaps: boolean): Scene {
  const isPlain = isNumber(value)
  const isCpp = line.language === 'cpp'
  const about: Seg[] = isPlain
    ? say`${value} is a number, so it doesn’t need quotes.`
    : hasGaps
      ? say`Each ${'{ }'} is a gap. It gets filled with what’s in that box.`
      : split(value, isCpp ? '<<' : ',').length > 1
        ? isCpp ? say`Each ${'<<'} adds one more thing to the line.` : ['It takes each thing in turn, and puts a space between them.']
        : say`It works out ${value} first.`
  const card = codePage([{ text: value }], cardRooms(110))
  const answer = pageOf(text, [{ size: 17, width: 122, rows: 1 }, { size: 13, width: 150, rows: 2 }])
  const bottom = 90 + (card.rows.length * (card.size + 11)) / 2
  return {
    still: 2,
    beats: [intro, { on: [1], say: about }, { on: [1], say: ['That’s what lands on the screen.'] }, last],
    draw: (beat) => (
      <OnGlass beat={beat} text={text} from={[100, isPlain ? 90 : 180]} mark={mark}>
        <Move x={100} y={beat < 1 ? 130 : 86} hidden={beat < 1}>
          <CodeCard page={card} tone={beat < 2 ? 'pen' : 'none'} />
        </Move>
        <Arrow d={`M100 ${bottom + 8}C97 ${bottom + 16} 103 ${(bottom + 168) / 2} 100 ${bottom + 28}`} tip={[100, bottom + 32]} turn={90} drawn={beat >= 1 && !isPlain} after={500} />
        <Move x={100} y={180} hidden={beat < 1 || isPlain} after={900}>
          <Slip page={answer} tone={beat < 2 ? 'none' : 'pen'} />
        </Move>
      </OnGlass>
    ),
  }
}

/** `print()`, or `cout << endl`: nothing to read, but the line still ends. */
export const blank: Sketch = (line) => {
  const mark = /endl|\\n/.exec(line.lead)?.[0]
  return {
    beats: [
      { on: [0], say: mark ? say`There are no words here, only ${mark}.` : ['There’s nothing in the brackets, so there are no words to show.'] },
      { on: [0], say: mark ? say`${mark} ends the line, so whatever you show next starts on a new one.` : ['It still ends the line, so it leaves an empty one.'] },
    ],
    draw: (beat) => {
      const row = (mark ? 0 : 1) + (beat < 1 ? 0 : 1)
      return (
        <>
          <g transform="translate(100 34)">
            <Screen width={200} height={130} />
          </g>
          <path className="pen-scribble" data-lit d="M116 62H206" />
          <Move y={beat < 1 ? 0 : 6} hidden={!!mark || beat < 1}>
            <path className="pen-line pen-open" d={rect(114, 80, 172, 28, 5)} />
          </Move>
          <Move x={row === 0 ? 218 : 118} y={62 + row * 36}>
            <path className="pen-line pen-caret" d="M0 -10V10" />
          </Move>
        </>
      )
    },
  }
}

const gapWords: Record<string, string> = { d: 'a whole number', i: 'a whole number', f: 'a number with a decimal point', s: 'some text', c: 'one letter' }

/** A name, or the way to something inside it. */
const isWay = (code: string) => /^[A-Za-z_$][\w$]*(?:(?:\.|->)[\w$]+|\[[^[\]]*\])*$/.test(code) && (isName(code) || /[[>]/.test(code))

/** `%.2f` and `{0:F2}` show two digits after the point. */
function fillGap(mark: string, value: string) {
  const digits = /\.(\d)|:F(\d)/.exec(mark)
  return digits && isNumber(value) ? Number(value).toFixed(Number(digits[1] ?? digits[2])) : value
}

/** What the gaps were filled with, going by what the line showed. */
function filledIn(shown: string, words: string, gaps: RegExp): string[] | null {
  const between = words.split(gaps).map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`^${between.join('(.*?)')}$`, 's').exec(shown)?.slice(1) ?? null
}

/** `printf`, whose words have gaps like `%d` in them. In C# they look like `{0}`. */
function withGaps(line: Line, command: string, format: string, values: string[], at: Beat['on']): Scene {
  const missing = missingIn(line, values.join(', '))
  if (missing) return noBox(line, command, [format, ...values].join(', '), missing)
  const isSharp = line.language === 'csharp'
  const gaps = isSharp ? /\{\d+[^{}]*\}/g : /%[-+ 0#.\d]*l*[a-zA-Z]/g
  const words = onScreen(line, isText(format) ? format : `"${format}"`).replaceAll('%n', '\n').replace(/\n$/, '')
  const marks = words.match(gaps) ?? []
  const orders = marks.map((mark, index) => (isSharp ? Number(/\d+/.exec(mark)![0]) : index))
  const { beat: last, mark: end } = ending(line, command, format.replace(/%n(?="?$)/, '\\n'))
  const shown = line.shown?.replace(/\n$/, '')
  const known = shown === undefined ? null : filledIn(shown, words, gaps)
  const filled = marks.map((mark, index) => known?.[index] ?? fillGap(mark, values[orders[index]!] ? onScreen(line, values[orders[index]!]!) : '…'))
  let next = 0
  const text = shown ?? words.replace(gaps, () => filled[next++] ?? '…')
  const [mark = isSharp ? '{0}' : '%d'] = marks
  const on: Beat['on'] = values.length && line.hole('value') ? ['value'] : at

  // In `printf("%d", room + garden)`, the boxes matter more than the gap.
  const code = [format, ...values].join(', ')
  const used = namesIn(line, code)
  if (used.boxes.length && values.some((value) => !isWay(value) && !isNumber(value) && !isText(value))) {
    const { boxes, bits, filled } = used
    return {
      still: 2,
      beats: [
        { on: [0], say: say`${command} shows something on the screen.` },
        { on, say: whatTheyHold(line, boxes) },
        { on, say: values.length > 1 ? say`What comes after the comma fills the gaps, in order.` : say`It works out ${split(filled).slice(1).join(', ')}. The answer goes where the ${mark} is.` },
        last,
      ],
      draw: (beat) => <FromBoxes beat={beat} bits={bits} boxes={boxes} shows={1} fills={2} text={text} mark={end} />,
    }
  }

  const boxes: Box[] = []
  const boxOf = values.map((value) => {
    const name = isWay(value) ? value.replace(/\[.*$/, '') : ''
    const same = boxes.findIndex((box) => name && box.name === name)
    return same < 0 ? boxes.push({ name, holds: name ? line.inside(name) || '…' : value }) - 1 : same
  })
  if (!boxes.length) boxes.push({ name: '', holds: '…' })
  const parts = words.split(gaps)
  const bits = parts.flatMap((part, index): Bit[] => [
    ...(part ? [{ text: part }] : []),
    ...(index < marks.length ? [{ text: marks[index]!, value: fit(filled[index]!, 12), box: boxOf[orders[index]!] ?? 0 }] : []),
  ])
  const [first = '', second] = values
  const holding = boxes.filter(({ name, holds }) => name && holds !== '…')
  return {
    still: 1,
    beats: [
      { on: at, say: gapWords[mark.at(-1)!] ? [...say`${mark} is a gap in the words. It’s for ${{ words: gapWords[mark.at(-1)!]! }}.`] : say`${mark} is a gap in the words.` },
      {
        on,
        say: holding.length
          ? [`What comes after the comma fills the ${values.length > 1 ? 'gaps, in order' : 'gap'}. `, ...whatTheyHold(line, holding)]
          : second ? say`What comes after the comma fills the gaps, in order: first ${first}, then ${second}.` : say`What comes after the comma fills the gap: ${first}.`,
      },
      { on: at, say: marks.length > 1 ? ['So the screen shows the values. Nobody sees the gaps.'] : say`So the screen shows the value. Nobody sees the ${mark}.` },
      last,
    ],
    draw: (beat) => <FromBoxes beat={beat} bits={bits} boxes={boxes} shows={0} fills={1} text={text} mark={end} />,
  }
}

export const showValue: Sketch = (line) => withGaps(line, 'printf', line.hole(0), split(line.hole('value')), [1])
