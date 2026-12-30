import { doneInline, insideOf, plain, say } from './line'
import { road } from './pen'
import type { Sketch } from './scene'
import { ABOVE_QUESTION, Card, Crate, Door, Lines, Marble, Move, Note, Question, Road, Tag } from './things'
import { fit, isName } from './words'

/* Questions, and where the program goes from there */

const LEFT = 122
const RIGHT = 306

export const onlyIf: Sketch = (line) => {
  const condition = line.hole('condition')
  const end = line.pieces.length - 1
  const rest = doneInline(line)
  const yes = road([LEFT, -14], [LEFT, 48 - ABOVE_QUESTION], [LEFT, 48], [RIGHT, 48], [RIGHT, 130], [RIGHT, 212], [LEFT, 212], [LEFT, 256])
  const no = road([LEFT, -14], [LEFT, 48 - ABOVE_QUESTION], [LEFT, 172], [LEFT, 256])
  return {
    still: 1,
    beats: [
      { on: ['condition'], say: say`The program gets to a question: is ${condition} true?` },
      { on: [0, end], say: rest ? say`If it is, the program does what comes next: ${rest}.` : ['If it is, the program goes into the lines inside and runs them.'] },
      { on: [end], say: [`If it isn’t, it goes straight past ${rest ? 'that' : 'them'}.`] },
    ],
    draw: (beat) => (
      <>
        <Road d={yes.d} />
        <Road d={no.d} />
        <Note x={256} y={32}>yes</Note>
        <Note x={LEFT + 22} y={106}>no</Note>
        <g transform={`translate(${LEFT} 48)`}>
          <Question text={condition} tone={beat === 0 ? 'pen' : 'none'} />
        </g>
        <g transform={`translate(${RIGHT} 130)`}>
          <Lines tone={beat === 1 ? 'pen' : 'none'} height={74} />
        </g>
        <Marble road={yes.d} at={beat < 0 ? 0 : beat < 1 ? yes.at[1]! : yes.at[4]!} hidden={beat > 1} />
        <Marble road={no.d} at={beat < 2 ? no.at[1]! : no.at[2]!} hidden={beat < 2} />
      </>
    ),
  }
}

/** The question above this one, and the lines it leads to. They’re grey, because this line isn’t about them. */
function Above({ x, y }: { x: number; y: number }) {
  return (
    <>
      <g transform={`translate(${x} ${y})`}>
        <Question text="…" tone="soft" />
      </g>
      <g transform={`translate(${RIGHT} ${y})`}>
        <Lines height={44} rows={2} tone="soft" />
      </g>
    </>
  )
}

export const elseIf: Sketch = (line) => {
  const condition = line.hole('condition')
  const end = line.pieces.length - 1
  const { lines, run } = insideOf(line)
  const past = road([LEFT, 42], [RIGHT, 42], [386, 42], [386, 222], [LEFT, 222])
  const yes = road([LEFT, -14], [LEFT, 42 - ABOVE_QUESTION], [LEFT, 118 - ABOVE_QUESTION], [LEFT, 118], [RIGHT, 118], [RIGHT, 160], [RIGHT, 222], [LEFT, 222], [LEFT, 256])
  const no = road([LEFT, 118], [LEFT, 256])
  return {
    beats: [
      { on: ['el'], say: ['This question only gets asked when the answer above it was no.'] },
      { on: ['condition'], say: say`Now it asks: is ${condition} true?` },
      { on: ['el', end], say: [`If it is, ${lines} ${run}. If it isn’t, the program tries whatever comes next.`] },
    ],
    draw: (beat) => (
      <>
        <Road d={past.d} />
        <Road d={yes.d} />
        <Road d={no.d} />
        <Note x={214} y={26}>yes</Note>
        <Note x={LEFT + 22} y={79}>no</Note>
        <Note x={254} y={102}>yes</Note>
        <Note x={LEFT + 22} y={168}>no</Note>
        <Above x={LEFT} y={42} />
        <g transform={`translate(${LEFT} 118)`}>
          <Question text={condition} tone={beat === 1 ? 'pen' : 'none'} />
        </g>
        <g transform={`translate(${RIGHT} 164)`}>
          <Lines tone={beat === 2 ? 'pen' : 'none'} height={56} rows={2} />
        </g>
        <Marble road={yes.d} at={beat < 0 ? yes.at[1]! : beat < 2 ? yes.at[2]! : yes.at[5]!} />
      </>
    ),
  }
}

export const otherwise: Sketch = (line) => {
  const end = line.pieces.length - 1
  const { lines, run, them } = insideOf(line)
  const no = road([LEFT, -14], [LEFT, 41 - ABOVE_QUESTION], [LEFT, 142], [LEFT, 256])
  const yes = road([LEFT, 41 - ABOVE_QUESTION], [LEFT, 41], [RIGHT, 41], [RIGHT, 160], [RIGHT, 222], [LEFT, 222])
  return {
    still: 1,
    beats: [
      { on: ['else'], say: say`${'else'} has no question of its own. It goes with the ${'if'} above it.` },
      { on: [end], say: [`When every answer above was no, ${lines} ${run}.`] },
      { on: [end], say: [them === 'it' ? 'When one of them was yes, the program skips it.' : 'When one of them was yes, the program skips these lines.'] },
    ],
    draw: (beat) => (
      <>
        <Road d={yes.d} />
        <Road d={no.d} />
        <Note x={214} y={24}>yes</Note>
        <Note x={LEFT + 22} y={82}>no</Note>
        <Above x={LEFT} y={41} />
        <g transform={`translate(${LEFT} 142)`}>
          <Lines width={136} height={74} tone={beat === 1 ? 'pen' : 'none'} />
        </g>
        <Marble road={no.d} at={beat < 0 ? 0 : beat < 1 ? no.at[1]! : no.at[2]!} hidden={beat > 1} />
        <Marble road={yes.d} at={beat < 2 ? 0 : yes.at[3]!} hidden={beat < 2} />
      </>
    ),
  }
}

export const switchOn: Sketch = (line) => {
  const value = line.hole('value')
  // Python’s `match` has `case _` where others have `default`.
  const last = line.language === 'python' ? '_' : 'default'
  const end = line.pieces.length - 1
  const [first = '…', second = '…'] = line.cases
  const known = line.value(value)
  const match = known && known === second ? 1 : 0
  const looking = match ? second : first
  const doors = [first, second, last]
  const at = (door: number) => 214 + door * 74
  return {
    still: 1,
    beats: [
      { on: ['value'], say: say`It looks at what’s in ${value}.` },
      { on: [0, end], say: looking === '…' ? ['Then it goes to the case with the same value.'] : say`Say that’s ${looking}. Then it goes straight to ${`case ${looking}`}.` },
      { on: [end], say: say`If no case matches, it goes to ${last === '_' ? 'case _' : last}, if there is one.` },
    ],
    draw: (beat) => (
      <>
        {doors.map((label, door) => (
          <g key={door} transform={`translate(${at(door)} 190)`}>
            <Door open={beat === 1 ? door === match : beat === 2 && door === 2} label={label} />
          </g>
        ))}
        <Move x={88} y={148}>
          {/* The doors need room too. */}
          {isName(value) ? <Crate name={fit(value, 9)} tone="soft" least={96} /> : <Card text={value} tone="soft" />}
        </Move>
        <Move toss x={beat < 1 ? 88 : at(match)} y={beat < 0 ? 40 : beat < 1 ? 118 : 150} hidden={beat < 0 || beat > 1}>
          <Card text={looking} tone="pen" most={6} />
        </Move>
        <Move toss x={beat < 2 ? 88 : at(2)} y={beat < 2 ? 118 : 150} hidden={beat < 2}>
          <Card text="?" tone="pen" />
        </Move>
      </>
    ),
  }
}

const toLines = road([-14, 156], [92, 156], [234, 156], [372, 156], [420, 156])

export const oneCase: Sketch = (line) => {
  const value = line.hole('value')
  const end = line.pieces.length - 1
  const inline = doneInline(line)
  const isMatch = line.language === 'python'
  const way = toLines
  if (isMatch) {
    return {
      still: 1,
      beats: [
        { on: ['value'], say: say`The ${'match'} comes in here when what it’s looking at fits ${value}.` },
        { on: [end], say: [`Then ${insideOf(line).lines} ${insideOf(line).run}.`] },
        { on: [0], say: say`After that, the program leaves the ${'match'}. The other cases don’t run.` },
      ],
      draw: (beat) => <ThroughDoor beat={beat} label={value} />,
    }
  }
  return {
    still: 1,
    beats: [
      { on: ['value'], say: say`The ${'switch'} comes in here when what it’s looking at is ${value}.` },
      { on: [end], say: inline ? say`Then it does what comes next: ${inline}.` : ['Then the lines below this one run.'] },
      { on: [0], say: /^return\b|\bbreak$/.test(inline) ? ['Then it leaves the switch, so the next case doesn’t run.'] : line.language === 'csharp' ? say`End them with ${'break'}, to leave the switch.` : say`${'break'} leaves the switch. Without it, the next case runs too.` },
    ],
    draw: (beat) => (
      <>
        <Road d={way.d} />
        <g transform="translate(92 190)">
          <Door open={beat >= 0} label={value} />
        </g>
        <g transform="translate(234 156)">
          <Lines tone={beat === 1 ? 'pen' : 'none'} height={74} />
        </g>
        <Move x={beat < 2 ? 300 : 306} y={96} hidden={beat < 2}>
          <Tag text={/^return\b/.test(inline) ? 'return' : 'break'} />
        </Move>
        <Marble road={way.d} at={beat < 0 ? 0 : beat < 1 ? way.at[1]! : beat < 2 ? way.at[2]! : way.at[3]!} />
      </>
    ),
  }
}

/** Through one door, to the lines behind it. */
function ThroughDoor({ beat, label }: { beat: number; label: string }) {
  return (
    <>
      <Road d={toLines.d} />
      <g transform="translate(92 190)">
        <Door open={beat >= 0} label={label} />
      </g>
      <g transform="translate(234 156)">
        <Lines tone={beat === 1 ? 'pen' : 'none'} height={74} />
      </g>
      <Marble road={toLines.d} at={beat < 0 ? 0 : beat < 1 ? toLines.at[1]! : beat < 2 ? toLines.at[2]! : 100} />
    </>
  )
}

/** `default:`, or `case _:` in Python. */
export const lastCase: Sketch = (line) => {
  const end = line.pieces.length - 1
  const inline = doneInline(line)
  const isMatch = line.language === 'python'
  return {
    still: 1,
    beats: [
      { on: [0, 1], say: ['When none of the other cases match, the program comes in here.'] },
      { on: [end], say: inline ? say`Then it does what comes next: ${inline}.` : [`Then ${isMatch ? 'the lines inside' : 'the lines below this one'} run.`] },
      { on: [0, 1], say: say`After that, the ${plain(isMatch ? 'match' : 'switch')} is over.` },
    ],
    draw: (beat) => <ThroughDoor beat={beat} label={isMatch ? '_' : 'default'} />,
  }
}

