import type { LanguageId } from '../languages/types'
import type { Seg } from '../lib/meaning'
import { type Line, listed, plain, say } from './line'
import { type Point, rect, road } from './pen'
import type { Beat, Scene, Sketch } from './scene'
import { ABOVE_QUESTION, besideQuestion, Card, cardWidth, Code, Crate, Cross, Door, Drawn, Lines, Marble, Move, Note, Person, type Place, placeWidth, Question, Road, roomFor, Row, Tag, widthOf } from './things'
import { anOrA, fit, isName, isNumber, split, unquoted } from './words'

/* Lines that change where the program goes next, and a drawing for any other line */

/* Out of a loop, or on to its next round */

/** The question at the top of a loop. It’s grey, because the line isn’t about it. */
const LoopTop = () => (
  <g transform="translate(176 40)">
    <Question text="…" tone="soft" />
  </g>
)

export const breakOut: Sketch = () => {
  const out = road([176, -14], [176, 41 - ABOVE_QUESTION], [176, 132], [340, 132], [340, 256])
  return {
    still: 1,
    beats: [
      { on: [0], say: say`${'break'} is a way out of a loop, from the middle of it.` },
      { on: [0], say: ['The program jumps straight out, and carries on below the loop.'] },
      { on: [0], say: ['It doesn’t finish the lines inside, and it doesn’t go round again.'] },
    ],
    draw: (beat) => (
      <>
        <Road d="M176 -14V206H50V40H176" />
        <Road d="M176 132H340V256" />
        <LoopTop />
        <g transform="translate(176 132)">
          <Lines tone={beat === 0 ? 'pen' : 'none'} width={132} height={74} />
        </g>
        <Move x={beat < 0 ? 250 : 300} y={98} hidden={beat < 0}>
          <Card text="break" tone="pen" />
        </Move>
        <Move x={50} y={124} hidden={beat < 2}>
          <Cross />
        </Move>
        <Marble road={out.d} at={beat < 0 ? out.at[1]! : beat < 1 ? out.at[2]! : 100} time={1500} />
      </>
    ),
  }
}

export const nextRound: Sketch = () => {
  // It waits above the card, or it would cover the word.
  const way = road([176, -14], [176, 41 - ABOVE_QUESTION], [176, 76], [176, 104], [50, 104], [50, 40], [176 - besideQuestion('…'), 40])
  return {
    beats: [
      { on: [0], say: say`${'continue'} is for skipping the rest of this round.` },
      { on: [0], say: ['The lines below it, inside the loop, don’t run this time.'] },
      { on: [0], say: ['The program goes back up, for the next round.'] },
    ],
    draw: (beat) => (
      <>
        <Road d="M176 -14V224H50V40H176" />
        <Road d="M176 104H50" />
        <LoopTop />
        <g transform="translate(176 104)">
          <Card text="continue" tone={beat === 0 ? 'pen' : 'none'} />
        </g>
        <g transform="translate(176 170)">
          <Lines tone="soft" height={58} rows={2} />
        </g>
        <Move x={176} y={170} hidden={beat < 1}>
          <Cross />
        </Move>
        <Marble road={way.d} at={beat < 0 ? way.at[1]! : beat < 2 ? way.at[2]! : way.at[6]!} time={beat < 2 ? 1100 : 1700} />
      </>
    ),
  }
}

/* A loop that asks after each round */

/** The lines come first, and the question after them. */
function askAfter(condition: string, beats: (at: number[]) => { beat: Beat; marble: number; lit?: 'lines' | 'question' }[], from: (at: number[]) => number): Scene {
  const round: Point[] = [[176, 66], [176, 176 - ABOVE_QUESTION], [176, 176], [50, 176], [50, 14], [176, 14]]
  const way = road([176, -14], ...round, ...round.slice(0, 3), [340, 176], [340, 256])
  const steps = beats(way.at)
  return {
    still: 1,
    beats: steps.map(({ beat }) => beat),
    draw: (beat) => (
      <>
        <Road d="M176 -14V176H50V14H176" />
        <Road d="M176 176H340V256" />
        <Note x={72} y={160}>yes</Note>
        <Note x={318} y={160}>no</Note>
        <g transform="translate(176 66)">
          <Lines tone={steps[beat]?.lit === 'lines' ? 'pen' : 'none'} width={132} height={74} />
        </g>
        <g transform="translate(176 176)">
          <Question text={condition} tone={steps[beat]?.lit === 'question' ? 'pen' : 'none'} />
        </g>
        <Marble road={way.d} at={steps[beat]?.marble ?? from(way.at)} time={beat < 1 ? 1100 : 1900} />
      </>
    ),
  }
}

export const doFirst: Sketch = (line) => {
  const end = line.pieces.length - 1
  return askAfter(
    '…',
    (at) => [
      { beat: { on: ['do'], say: ['The lines inside run first, before anything is asked.'] }, marble: at[1]!, lit: 'lines' },
      { beat: { on: ['do'], say: say`The question comes after them, next to ${'while'}.` }, marble: at[2]!, lit: 'question' },
      { beat: { on: [end], say: ['As long as the answer is yes, it goes back up and they run again.'] }, marble: at[7]!, lit: 'lines' },
    ],
    () => 0,
  )
}

export const askAgain: Sketch = (line) => {
  const condition = line.hole('condition')
  const end = line.pieces.length - 1
  return askAfter(
    condition,
    (at) => [
      { beat: { on: ['condition'], say: say`The lines above have run. Now it asks: is ${condition} true?` }, marble: at[2]!, lit: 'question' },
      { beat: { on: ['while'], say: ['If it is, it goes back up, and they run again.'] }, marble: at[7]!, lit: 'lines' },
      { beat: { on: [end], say: ['If it isn’t, the loop is over, and the program carries on below.'] }, marble: 100 },
    ],
    (at) => at[1]!,
  )
}

/* When something might go wrong */

const LEFT = 122
const RIGHT = 306
const catchWord = (language: LanguageId) => (language === 'python' ? 'except' : 'catch')

/** The lines being tried, the lines for when it goes wrong, and the roads between them. */
function Trying({ language, lit, isBroken, last }: { language: LanguageId; lit?: 'try' | 'catch' | 'last' | undefined; isBroken: boolean; last?: boolean }) {
  const joins = last ? 192 : 206
  return (
    <>
      <Road d={`M${LEFT} 56H${RIGHT}V${joins}H${LEFT}`} />
      <Road d={`M${LEFT} -14V256`} />
      <g transform={`translate(${LEFT} 56)`}>
        <Lines tone={lit === 'try' ? 'pen' : lit ? 'soft' : 'none'} />
      </g>
      <Code x={36} y={56} size={15} soft>try</Code>
      <g transform={`translate(${RIGHT} 124)`}>
        <Lines tone={lit === 'catch' ? 'pen' : 'soft'} height={56} />
      </g>
      <Code x={212} y={124} size={15} soft>{catchWord(language)}</Code>
      {last && (
        <>
          <g transform={`translate(${LEFT} ${joins})`}>
            <Lines tone={lit === 'last' ? 'pen' : 'none'} height={50} rows={2} />
          </g>
          {/* It’s a long word, so it goes above its lines instead of beside them. */}
          <Code x={40} y={152} size={13} soft>finally</Code>
        </>
      )}
      <Move x={LEFT} y={56} hidden={!isBroken}>
        <Cross />
      </Move>
    </>
  )
}

const smooth = road([LEFT, -14], [LEFT, 56], [LEFT, 192], [LEFT, 256])
const jump = (joins: number) => road([LEFT, 56], [RIGHT, 56], [RIGHT, 124], [RIGHT, joins], [LEFT, joins], [LEFT, 256])

export const tryIt: Sketch = (line) => {
  const end = line.pieces.length - 1
  const word = catchWord(line.language)
  const wrong = jump(206)
  return {
    beats: [
      { on: ['try'], say: ['The program tries the lines inside. Something in them might go wrong.'] },
      { on: [end], say: say`If nothing does, it skips the ${word} and carries on.` },
      { on: ['try'], say: say`If something does, it stops there and jumps to the lines under ${word}. It doesn’t crash.` },
    ],
    draw: (beat) => (
      <>
        <Trying language={line.language} lit={beat === 0 ? 'try' : beat === 2 ? 'catch' : undefined} isBroken={beat >= 2} />
        <Marble road={smooth.d} at={beat < 0 ? 0 : beat < 1 ? smooth.at[1]! : 100} hidden={beat > 1} />
        <Marble road={wrong.d} at={beat < 2 ? 0 : wrong.at[2]!} hidden={beat < 2} time={1400} />
      </>
    ),
  }
}

/** What went wrong, and the name it gets: `ValueError as error`, `Exception e`, or only `error`. */
function problemOf(line: Line): { type: string; name: string } {
  const problem = line.hole('problem')
  if (line.language === 'python') return { type: problem.replace(/^\(|\)$/g, ''), name: line.hole('name') }
  const [, type = '', name = ''] = /^(?:(.*?)[\s*&]+)?([\w$]+)$/.exec(problem) ?? []
  // Java and C# can name only the type.
  return !type && line.language !== 'javascript' ? { type: name, name: '' } : { type: type.replace(/\bconst\b\s*/g, ''), name }
}

export const catchIt: Sketch = (line) => {
  const end = line.pieces.length - 1
  const { type, name } = problemOf(line)
  const wrong = jump(206)
  const about = line.hole('problem') ? 'problem' : end
  const after = name ? 3 : 2
  // `Exception` means anything at all, and `int` says nothing about the problem.
  const isAny = !/[A-Z]/.test(type) || /^(Base|Runtime)?Exception$|^Error$/.test(type)
  return {
    still: 1,
    beats: [
      { on: [0, catchWord(line.language)], say: say`This goes with the ${'try'} above it.` },
      { on: [about, end], say: isAny ? ['When something goes wrong up there, the program jumps here, and the lines inside run.'] : say`When ${plain(anOrA(type))} ${type} happens up there, the program jumps here, and the lines inside run.` },
      ...(name ? [{ on: [line.hole('name') ? 'name' : 'problem'], say: say`${name} holds what went wrong, so you can look at it.` }] : []),
      { on: [end], say: ['Then the program carries on below, instead of crashing.'] },
    ],
    draw: (beat) => (
      <>
        <Trying language={line.language} lit={beat === 0 ? 'try' : beat >= 1 && beat < after ? 'catch' : undefined} isBroken={beat >= 1} />
        {name && (
          <Move x={Math.min(RIGHT - 58, 372 - widthOf(fit(name, 14)))} y={beat < 2 ? 190 : 172} hidden={beat < 2}>
            <Tag text={name} />
          </Move>
        )}
        <Marble road={smooth.d} at={beat < 0 ? 0 : smooth.at[1]!} hidden={beat > 0} />
        <Marble road={wrong.d} at={beat < 1 ? 0 : beat < after ? wrong.at[2]! : 100} hidden={beat < 1} time={1500} />
      </>
    ),
  }
}

export const lastly: Sketch = (line) => {
  const end = line.pieces.length - 1
  const wrong = jump(192)
  return {
    beats: [
      { on: ['finally'], say: say`This goes with the ${'try'} above it.` },
      { on: [end], say: ['When all goes well, the lines inside run at the end.'] },
      { on: [end], say: ['When something goes wrong, they still run. That’s what it’s for.'] },
    ],
    draw: (beat) => (
      <>
        <Trying language={line.language} lit={beat === 0 ? 'try' : beat > 0 ? 'last' : undefined} isBroken={beat >= 2} last />
        <Marble road={smooth.d} at={beat < 0 ? 0 : beat < 1 ? smooth.at[1]! : smooth.at[2]!} hidden={beat > 1} />
        <Marble road={wrong.d} at={beat < 2 ? 0 : wrong.at[4]!} hidden={beat < 2} time={1900} />
      </>
    ),
  }
}

export const stopWith: Sketch = (line) => {
  const problem = line.hole('problem').replace(/^new\s+/, '')
  const word = line.lead || line.pieces[0]!.text
  const way = road([LEFT, -14], [LEFT, 33], [LEFT, 62], [RIGHT, 62], [RIGHT, 142])
  return {
    beats: [
      { on: [problem ? 'problem' : 0], say: problem ? say`${word} stops the program here, and says what’s wrong: ${problem}.` : say`${word} on its own passes on the problem that just happened.` },
      { on: [0], say: ['The lines below it don’t run.'] },
      { on: [0], say: say`The program jumps to the nearest ${catchWord(line.language)} around it. If there isn’t one, it crashes.` },
    ],
    draw: (beat) => (
      <>
        <Road d={way.d} />
        <Road d={`M${LEFT} 62V256`} />
        <g transform={`translate(${LEFT} 62)`}>
          <Card text={word} tone={beat >= 0 && beat < 2 ? 'pen' : 'none'} />
        </g>
        <g transform={`translate(${LEFT} 148)`}>
          <Lines tone="soft" height={74} />
        </g>
        <Move x={LEFT} y={148} hidden={beat < 1}>
          <Cross />
        </Move>
        <g transform={`translate(${RIGHT} 142)`}>
          <Lines tone={beat === 2 ? 'pen' : 'soft'} />
        </g>
        <Code x={RIGHT} y={192} size={15} soft>{catchWord(line.language)}</Code>
        {problem && (
          <Move x={beat < 0 ? 180 : beat < 2 ? 236 : 310} y={beat < 2 ? 28 : 96} hidden={beat < 0}>
            <Card text={problem} tone="pen" />
          </Move>
        )}
        <Marble road={way.d} at={beat < 0 ? 0 : beat < 2 ? way.at[1]! : way.at[4]!} time={1400} />
      </>
    ),
  }
}

/* At the end of a case */

export const leaveSwitch: Sketch = ({ language }) => {
  const way = road([LEFT, -14], [LEFT, 50], [LEFT, 85], [LEFT, 112], [330, 112], [330, 256])
  return {
    still: 1,
    beats: [
      { on: [0], say: say`${'break'} is the end of this case.` },
      { on: [0], say: ['The program leaves the switch, and carries on below it.'] },
      { on: [0], say: language === 'csharp' ? say`So the next case doesn’t run. In C#, every case needs an end like this.` : say`So the next case doesn’t run. Without ${'break'}, it would.` },
    ],
    draw: (beat) => (
      <>
        <Road d={`M${LEFT} -14V256`} />
        <Road d={`M${LEFT} 112H330V256`} />
        <Code x={36} y={48} size={15} soft>case</Code>
        <g transform={`translate(${LEFT} 48)`}>
          <Lines height={54} rows={2} />
        </g>
        <g transform={`translate(${LEFT} 112)`}>
          <Card text="break" tone={beat === 0 ? 'pen' : 'none'} />
        </g>
        <Code x={36} y={184} size={15} soft>case</Code>
        <g transform={`translate(${LEFT} 184)`}>
          <Lines height={54} rows={2} tone="soft" />
        </g>
        <Move x={LEFT} y={184} hidden={beat < 2}>
          <Cross />
        </Move>
        <Marble road={way.d} at={beat < 0 ? way.at[1]! : beat < 1 ? way.at[2]! : 100} time={beat < 1 ? 900 : 1600} />
      </>
    ),
  }
}

/* Several boxes in one line */

/** `a, b = 1, 2`, `int a = 1, b = 2;`, `x = y = 0` and `const [a, b] = pair;`, as names and what goes in them. */
function boxesOf(line: Line): { names: string[]; values: string[]; from?: string; isNamed?: boolean } {
  const boxes = line.hole('boxes')
  if (boxes) {
    const each = split(boxes).map((box) => /^([^=]*?)\s*(?:=\s*(.*))?$/.exec(box)!)
    return { names: each.map(([, name = '']) => name.replace(/^[*&]/, '')), values: each.map(([, , value = '']) => value) }
  }
  const [left, right] = [line.hole('names'), line.hole('values')]
  const chain = split(right, '=')
  // `x = y = 0`, but not `a, b = x == y`.
  if (chain.length > 1 && !right.includes('==')) return { names: [left, ...chain.slice(0, -1)], values: Array.from(chain, () => chain.at(-1)!) }
  const names = split(left.replace(/^[[{(]|[\]})]$/g, '')).map((name) => name.replace(/^.*:\s*|\s*=.*$/g, ''))
  const isNamed = left.startsWith('{')
  const values = split(right.replace(/^[[(]|[\])]$/g, ''))
  if (!isNamed && values.length === names.length) return { names, values }
  return { names, values: (isNamed ? null : line.items(right))?.slice(0, names.length) ?? names.map(() => ''), from: right, isNamed }
}

export const several: Sketch = (line) => {
  const { names, values, from, isNamed } = boxesOf(line)
  const isNew = !!line.lead
  const count = Math.min(names.length, 3)
  const gap = count > 2 ? 128 : 184
  const at = (index: number) => 200 + (index - (count - 1) / 2) * gap
  const [longName, longValue] = count > 2 ? [5, 6] : [9, 10]
  const isFilled = !!from || values.some(Boolean)
  const slot = line.hole('boxes') ? ['boxes'] : ['names']
  const right = line.hole('boxes') ? ['boxes'] : ['values']
  // `a, b = b, a` only works because the right side comes first.
  const isSwap = !!line.hole('values') && !from && values.some((value) => names.includes(value))
  const steps: Beat[] = names.slice(0, count).map((name, index) => ({
    on: right,
    say: values[index] ? say`${values[index]} goes into ${name}.` : isNamed ? (isName(from!) ? say`${name} gets what’s in ${`${from}.${name}`}.` : say`${name} gets the one with the same name.`) : from ? say`${name} gets ${plain(index ? (index === 1 ? 'the second one' : 'the third one') : 'the first one')}.` : say`${name} stays empty for now.`,
  }))
  const intro: Beat = { on: slot, say: [`This ${isNew ? 'makes' : 'fills'} ${names.length} boxes in one go: `, ...(names.length > 4 ? [...listed(names.slice(0, 4), ', '), ' and so on.'] : [...listed(names), '.'])] }
  const before: Beat[] = from ? [{ on: right, say: say`${fit(from, 24)} has something for each of them.` }] : isSwap ? [{ on: right, say: ['The whole right side is worked out first, before anything moves.'] }] : []
  const first = 1 + before.length
  return {
    still: first + count - 1,
    beats: isFilled ? [intro, ...before, ...steps] : [intro, { on: slot, say: ['There’s nothing in them yet.'] }],
    draw: (beat) => (
      <>
        {from && (
          <Move x={200} y={beat < 1 ? 20 : 38} hidden={beat < 1}>
            <Card text={from} tone={beat === 1 ? 'pen' : 'none'} most={18} />
          </Move>
        )}
        {names.slice(0, count).map((name, index) => {
          const isIn = beat >= first + index
          const value = values[index] || (from ? '…' : '')
          return (
            <Move key={index} x={at(index)} y={beat < 0 ? 90 : 152} hidden={beat < 0} after={beat < 1 ? index * 180 : 0}>
              <Crate name={fit(name, longName)} least={count > 2 ? 84 : 104}>
                {value && (
                  <Move toss y={isIn ? -14 : from ? -84 : -104} hidden={beat < (before.length ? 1 : 0)} after={beat < first ? index * 180 + 300 : 0}>
                    <Card text={value} tone={beat === first + index || (isSwap && beat === 1) ? 'pen' : 'none'} most={longValue} />
                  </Move>
                )}
                {!isFilled && (
                  <Move y={beat < 1 ? 8 : -14} hidden={beat < 1} after={index * 150}>
                    <path className="pen-line pen-open" d={rect(-20, -15, 40, 30, 4 + index)} />
                  </Move>
                )}
              </Crate>
            </Move>
          )
        })}
      </>
    ),
  }
}

/* Taking something away */

export const takeAway: Sketch = (line) => {
  const thing = line.hole('thing')
  const [, owner, inside] = /^(.+)(?:\[([^[\]]+)\]|\.[\w$]+)$/.exec(thing) ?? []
  const key = inside ?? /\.([\w$]+)$/.exec(thing)?.[1]
  if (owner && inside && isNumber(inside) && line.language === 'python' && !line.isTable(owner)) {
    const place = Number(inside)
    const items = line.items(owner)
    if (items?.at(place)) return fromList(owner, items, place, items.at(place)!)
    if (place >= -1 && place <= 3) return fromList(owner, ['…', '…', '…', '…'], place, '')
  }
  const name = owner && key ? owner : thing
  const isRoom = line.language === 'cpp' || line.language === 'c'
  const isRow = !!inside
  // It’s thrown to the left, but not off the paper.
  const thrown = Math.max(-150, cardWidth(key ?? '…') / 2 - 180)
  return {
    beats: [
      { on: ['thing'], say: owner && key ? (isRow ? say`${owner} has ${key} in it.` : say`${owner} has something called ${key} in it.`) : isRoom ? say`${name} points to something that was made with ${line.language === 'c' ? 'malloc' : 'new'}.` : say`${name} is a box you already have.` },
      { on: [0], say: owner && key ? say`This takes ${key} out, along with ${plain(isRow ? 'what you’d find there' : 'what it held')}.` : isRoom ? ['This gives back the room that it was using.'] : ['This takes the whole box away.'] },
      { on: ['thing'], say: owner && key ? say`The rest of ${owner} stays as it was.` : say`Using ${name} after this is a mistake.` },
    ],
    draw: (beat) => (
      <>
        <Move x={200} y={142} hidden={!(owner && key) && beat >= 1}>
          <Crate name={name} least={roomFor(key ?? '…')} tone={beat === 2 ? 'pen' : beat < 0 ? 'none' : 'soft'}>
            <Move toss x={beat < 1 ? 0 : thrown} y={beat < 1 ? -14 : -84} turn={beat < 1 ? 0 : -22} hidden={beat < 0 || beat > 1}>
              <Card text={owner && key ? key : '…'} tone="pen" />
            </Move>
          </Crate>
        </Move>
        {!(owner && key) && (
          <>
            <Move x={200} y={142} hidden={beat < 1}>
              <path className="pen-line pen-open" d={rect(-52, 0, 104, 52, 7)} />
            </Move>
            <Move x={200} y={168} hidden={beat < 2}>
              <Cross />
            </Move>
          </>
        )}
      </>
    ),
  }
}

function fromList(name: string, items: string[], position: number, gone: string): Scene {
  const place = position < 0 ? items.length + position : position
  const start = Math.max(0, Math.min(place - 1, items.length - 4))
  const drawn = items.slice(start, start + 4)
  const at = place - start
  const width = placeWidth(drawn)
  const x = (index: number) => 200 + (index - (drawn.length - 1) / 2) * width
  const isLast = place === items.length - 1
  return {
    beats: [
      { on: ['thing'], say: gone ? say`Place ${position} in ${name} holds ${gone}.` : position < 0 ? say`${position} is the last place in ${name}.` : say`Places are counted from 0, so this is about place ${position} in ${name}.` },
      { on: [0], say: gone ? say`This takes ${gone} out.` : ['This takes out what’s there.'] },
      { on: ['thing'], say: isLast ? say`Now ${name} is one shorter.` : ['Everything after it moves up one place.'] },
    ],
    draw: (beat) => (
      <>
        <Move x={x(0) - width / 2} y={78}>
          <Tag text={name} />
        </Move>
        {drawn.map((item, index) => {
          const isGone = index === at
          const hasMoved = index > at && beat >= 2
          return (
            <Move key={index} x={isGone && beat >= 1 ? x(index) - 30 : x(hasMoved ? index - 1 : index)} y={isGone && beat >= 1 ? 204 : 134} turn={isGone && beat >= 1 ? -18 : 0} hidden={isGone && beat >= 2}>
              <Row width={width} places={[{ text: item, tone: isGone && beat >= 0 ? 'pen' : 'none' } satisfies Place]} />
              <Move y={34} hidden={isGone && beat >= 1}>
                <Note>{String(start + (hasMoved ? index - 1 : index))}</Note>
              </Move>
            </Move>
          )
        })}
      </>
    ),
  }
}

/* Open, use, close */

export const openThen: Sketch = (line) => {
  const [thing, name] = [line.hole('thing'), split(line.hole('name'))[0]]
  const file = /^open\(\s*([^,)]+)/.exec(thing)?.[1]
  const label = file ? unquoted(file) : thing
  const end = line.pieces.length - 1
  const run = name ? 2 : 1
  const way = road([-14, 156], [92, 156], [234, 156], [420, 156])
  return {
    still: run,
    beats: [
      { on: ['thing'], say: file ? say`This opens the file ${file}.` : say`This gets ${thing} ready.` },
      ...(name ? [{ on: ['name'], say: say`Inside, you call it ${name}.` }] : []),
      { on: [end], say: ['The lines inside run, and use it.'] },
      { on: [0], say: ['After them it closes by itself, even if something went wrong.'] },
    ],
    draw: (beat) => (
      <>
        <Road d={way.d} />
        <g transform="translate(92 190)">
          <Door open={beat >= 0 && beat <= run} label={label} />
        </g>
        <g transform="translate(234 156)">
          <Lines tone={beat === run ? 'pen' : 'none'} height={74} />
        </g>
        {name && (
          <Move x={176} y={beat < 1 ? 84 : 98} hidden={beat < 1}>
            <Tag text={name} tone={beat === 1 ? 'pen' : 'soft'} />
          </Move>
        )}
        <Marble road={way.d} at={beat < 0 ? 0 : beat < run ? way.at[1]! : beat === run ? way.at[2]! : 100} />
      </>
    ),
  }
}

/* A note */

/** Breaks words into a few short rows. */
function rowsOf(text: string, most: number, longest: number): string[] {
  const rows = ['']
  for (const word of text.split(/\s+/)) {
    const longer = `${rows.at(-1)} ${word}`.trim()
    if (longer.length <= longest || !rows.at(-1)) rows[rows.length - 1] = fit(longer, longest)
    else rows.push(fit(word, longest))
  }
  return rows.length > most ? [...rows.slice(0, most - 1), fit(`${rows[most - 1]}…`, longest)] : rows
}

/** `# Remember this`, which the program goes straight past. */
export const noted: Sketch = (line) => {
  const [mark = '#'] = /^(?:#|\/\/|\/\*|"""|'''|["'])/.exec(line.code) ?? []
  const rows = rowsOf(line.code.slice(mark.length).replace(/^[#/*!\s]+|\s*(?:\*\/|"""|'''|["'])$/g, ''), 3, 20)
  return {
    still: 0,
    beats: [
      { on: [0], say: say`${mark} starts a note. It’s for people, so you can write anything you like.` },
      { on: [0], say: ['The program goes straight past it.'] },
    ],
    draw: (beat) => (
      <>
        <Road d="M52 -14V256" />
        <g transform="translate(196 118)">
          <Drawn d="M-90 -58H90V36L68 58H-90Z" tone={beat < 1 ? 'pen' : 'none'} />
          <path className="pen-line pen-thin" d="M90 36H68V58" />
          {rows.map((row, index) => (
            <Note key={index} y={(index - (rows.length - 1) / 2) * 25 - 2}>
              {row}
            </Note>
          ))}
        </g>
        <Move x={342} y={beat < 0 ? 270 : 128} hidden={beat < 0}>
          <Person />
        </Move>
        <Marble road="M52 -14V256" at={beat < 1 ? 13 : 87} time={1500} />
      </>
    ),
  }
}

/* Any other line */

/** Where the program goes after a line, when it isn’t simply on below. */
const goesOn: Record<string, Seg[]> = {
  assert: ['If it is, the program carries on below.'],
  yield: ['The one who asked gets it, and the program goes on over there.'],
  decorator: ['The command comes next.'],
  override: ['The command comes next.'],
  plan: ['The lines inside say what goes in it.'],
  goto: ['So the lines in between don’t run.'],
}

/** Sentences for lines whose meaning is only “Run …”. */
const ownWords: Record<string, (line: Line) => Seg[][]> = {
  pass: () => [['This does nothing at all.'], ['It holds the place, because a block can’t be empty in Python.']],
  'else-loop': () => [say`This ${'else'} goes with the loop above it.`, say`Its lines run once the loop is over, unless a ${'break'} ended it.`],
  super: () => [['This class is built on another one.'], ['This line sets up the part that comes from there.']],
  reference: (line) => [say`${line.hole('name')} is another name for the box ${line.hole('box')}.`, ['It isn’t a copy. Change one, and the other one changes too.']],
  enum: (line) => {
    const items = split(line.hole('items'))
    const all = items.slice(0, 4).map((item) => item.replace(/\s*=.*$/, ''))
    return [say`${line.hole('Name')} is a new kind of value, with names you choose.`, all.length ? ['It can only be one of these: ', ...(items.length > 4 ? [...listed(all, ', '), ' and so on.'] : [...listed(all, ' or '), '.'])] : ['It can only be one of the names between the braces.']]
  },
  promise: (line) => (/^interface\b|\binterface\s/.test(line.code) ? [say`${/interface\s+(\w+)/.exec(line.code)?.[1] ?? 'This'} is a list of commands.`, ['A class that uses this list promises to have every one of them.']] : [say`This only says that there’s a command called ${/(\w+)\s*\(/.exec(line.code)?.[1] ?? '…'}.`, ['What it does is written somewhere else.']]),
  plan: () => [['This is a plan for a kind of thing.'], ['Its name comes at the end, after the closing brace.']],
  'plan-name': (line) => [say`The plan above is called ${line.hole('name')}.`, say`Use that name to make one, as in ${`${line.hole('name')} mine;`}.`],
  group: (line) => {
    const name = /namespace\s+([\w.:]+)/.exec(line.code)?.[1]
    const what = line.code.endsWith(';') ? 'Everything in this file' : 'Everything between the braces'
    return [name ? say`${plain(what)} belongs to a group called ${name}.` : [`${what} belongs together.`], ['Two groups can use the same names without getting mixed up.']]
  },
  goto: (line) => [say`The program jumps to the line marked ${line.hole('place')}.`],
  global: (line) => [say`${line.hole('name')} means the box outside this function.`, ['Without this line, Python would make a new one that only lives in here.']],
  assert: (line) => [say`This makes sure that ${split(line.hole('check'))[0] ?? line.hole('check')} is true.`, ['If it isn’t, the program stops here with an error.']],
  yield: (line) => [say`This hands out ${line.hole('value')}, and stops here for now.`, ['It carries on from this spot when the next one is asked for.']],
  await: (line) => [say`This starts ${line.hole('thing')}, and waits here until it’s done.`],
  decorator: () => [['This adds something to the command right below it.']],
  override: (line) =>
    /^@Override\b/.test(line.code) ? [['The command below replaces one that this class got from another class.'], ['If there’s nothing to replace, Java tells you.']] : [['This is a note for Java about what comes right below it.']],
  define: (line) => {
    const [, name = '…', value = ''] = /^(\S+)\s*(.*)$/.exec(line.hole('name')) ?? []
    return [value ? say`From here on, ${name} means ${value}.` : say`From here on, ${name} is a word that C knows.`]
  },
  export: () => [['This lets your other files use it.']],
}

/** How many letters of the line fit on its card. */
const ROOM = 31

export const aLine: Sketch = (line) => {
  const own = ownWords[line.kind]?.(line) ?? line.says
  const told = own.length ? own.slice(0, 4) : [['The computer does what this line says.']]
  const code = fit(line.code, ROOM)
  const width = Math.max(120, widthOf(code, 15) + 28)
  const isBlock = /[{:]$/.test(line.code)
  const marks = told.length - 1
  const part = (width - 28) / (marks || 1)
  const after = told.length
  return {
    still: marks,
    beats: [
      ...told.map((sentence): Beat => ({ on: [0], say: sentence })),
      // Nobody knows where a half-written line goes next.
      ...(line.isUnfinished ? [] : [{ on: [line.pieces.length - 1], say: goesOn[line.kind] ?? [isBlock ? 'Then the program goes on to the lines inside.' : 'Then the program carries on below.'] }]),
    ],
    draw: (beat) => (
      <>
        <Road d="M34 -14V256" />
        <path className="pen-scribble" d="M66 48H236" />
        <path className="pen-scribble" data-lit={beat === after || undefined} d={isBlock ? 'M94 192H290' : 'M66 192H262'} />
        <g transform="translate(60 120)">
          {line.isUnfinished ? <path className="pen-line pen-open" d={rect(0, -21, width, 42, 6)} /> : <Drawn d={rect(0, -21, width, 42, 6)} tone={beat >= 0 && beat < after ? 'pen' : 'none'} />}
          <Code x={14} size={15} start>{code}</Code>
          {Array.from({ length: marks }, (_, index) => (
            <path key={index} className="pen-line pen-stroke" pathLength={1} data-drawn={beat > index || undefined} d={`M${14 + part * index + 3} 33C${14 + part * (index + 0.3)} 30 ${14 + part * (index + 0.7)} 36 ${14 + part * (index + 1) - 3} 32`} />
          ))}
        </g>
        <Marble road="M34 -14V256" at={((beat < 0 ? 48 : beat < after ? 120 : 192) + 14) / 2.7} />
      </>
    ),
  }
}
