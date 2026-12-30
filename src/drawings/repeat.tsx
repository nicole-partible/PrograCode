import type { Seg } from '../lib/meaning'
import { insideOf, type Line, listed as codes, plain, type Pointer, say } from './line'
import { type Point, road } from './pen'
import type { Beat, Scene, Sketch } from './scene'
import { ABOVE_QUESTION, besideQuestion, Card, cardWidth, Crate, Lines, Marble, Move, Note, type Place, placeWidth, Question, Road, roomFor, Row, Tally } from './things'
import { fit, isNumber, isText, split, unquoted } from './words'

/* Going round and round */

/** Goes through things one by one. The value for each round drops into the box, then the lines run. */
function goThrough({ line, item, at, values, isKnown, holds = 'holds', intro, first, outro }: { line: Line; item: string; at: Pointer; values: string[]; isKnown: boolean; holds?: string; intro: Beat; first: Seg[]; outro: Seg[] }): Scene {
  const count = values.length
  const { lines, run, again } = insideOf(line)
  if (!count) {
    return {
      beats: [intro, { on: [0], say: [`There’s nothing to go through, so ${lines} never ${run}.`] }],
      draw: () => <Rounds item={item} row={[]} values={[]} places={[]} round={-1} isOver />,
    }
  }
  // All of the places if they fit, otherwise the start and the end.
  const row = count > 4 ? [values[0]!, values[1]!, '…', values.at(-1)!] : values
  const places = count > 3 ? [0, 1, row.length - 1] : row.map((_, place) => place)
  const last = values.at(-1)!
  const rounds: Beat[] = places.map((place, round) => {
    if (round === 0) return { on: [at], say: first }
    if (!isKnown) return { on: [at], say: round === places.length - 1 ? ['And so on, until the last one.'] : [`Then it ${holds} the next one, and ${again}.`] }
    if (row[place] === '…') return { on: [at], say: ['And so on, one round for each.'] }
    if (count > 3 && round === places.length - 1) return { on: [at], say: say`And so on, up to ${last}.` }
    return { on: [at], say: say`Then ${item} ${plain(holds)} ${row[place]!}, and ${plain(again)}.` }
  })
  return {
    still: 1,
    beats: [intro, ...rounds, { on: [0], say: outro }],
    draw: (beat) => <Rounds item={item} row={row} values={places.map((place) => row[place]!)} places={places} round={Math.min(beat - 1, places.length - 1)} isOver={beat > places.length} isStarted={beat >= 0} />,
  }
}

function Rounds({ item, row, values, places, round, isOver, isStarted = true }: { item: string; row: string[]; values: string[]; places: number[]; round: number; isOver: boolean; isStarted?: boolean }) {
  const loop: Point[] = [[214, 106], [318, 106], [318, 206], [214, 206]]
  const way = road(...(values.length ? values : ['']).flatMap(() => loop), [214, 256])
  const width = placeWidth(row, 82)
  const placeAt = (place: number) => 200 + (place - (row.length - 1) / 2) * width
  return (
    <>
      <Road d={`M${loop.map((point) => point.join(' ')).join('L')}Z`} />
      <Road d="M214 206V256" />
      <g transform="translate(200 38)">
        <Row width={width} places={row.map((text, place): Place => ({ text, missing: !isStarted, after: round < 0 ? place * 100 : 0, tone: !isOver && place === places[round] ? 'pen' : 'none' }))} />
      </g>
      <g transform="translate(318 156)">
        <Lines tone={round >= 0 && !isOver ? 'pen' : 'none'} height={62} />
      </g>
      <g transform="translate(98 142)">
        <Crate name={item} least={Math.min(140, roomFor(...values))}>
          {values.map((value, index) => (
            <Move key={index} toss x={index > round ? placeAt(places[index]!) - 98 : 0} y={index > round ? -104 : -14} hidden={index !== round || isOver}>
              <Card text={value} tone="pen" most={8} />
            </Move>
          ))}
        </Crate>
      </g>
      <g transform="translate(48 220)">
        <Tally count={round + 1} most={values.length} />
      </g>
      <Marble road={way.d} at={isOver ? 100 : round < 0 ? 0 : way.at[round * 4 + 3]!} after={isOver || round < 0 ? 0 : 500} time={round > 0 ? 1500 : 1100} />
    </>
  )
}

/** `for fruit in fruits`, and the same thing in every other language. */
export const each: Sketch = (line) => {
  const [item, list] = [line.hole('item'), line.hole('list')]
  const text = isText(list) ? list : line.value(list)
  const quote = /^(python|javascript)$/.test(line.language) ? '"' : "'"
  const letters = isText(text) ? [...unquoted(text)].map((letter) => `${quote}${letter}${quote}`) : null
  // JavaScript’s `for … in` goes through the names, and `for … of` through the things.
  const isNames = line.kind === 'each-name'
  const known = line.goes ?? (isNames ? null : (letters ?? line.items(list)))
  // Whatever it goes through, the first one is there once the loop has started.
  const first = split(item).map(line.becomes)
  const start = known ? known[0] : first.every(Boolean) ? first.join(', ') : ''
  const values = known ?? [start || '…', '…', '…']
  const count = known && !known.includes('…') ? known.length : 0
  const { lines, run } = insideOf(line)
  // C++’s `auto&` isn’t a copy.
  const isCopy = !line.pieces.some(({ slot, text }) => slot === null && text.endsWith('&'))
  const [holds, holdsFirst] = isCopy ? ['holds', 'holds a copy of'] : ['stands for', 'stands for']
  return goThrough({
    line,
    item,
    holds,
    at: 'item',
    values,
    isKnown: !!known,
    intro: {
      on: ['list'],
      say: isNames ? say`The loop goes through the names of the things in ${fit(list, 24)}, one at a time.` : letters ? (text === list ? ['The loop goes through the letters, one at a time.'] : say`The loop goes through the letters in ${list}, one at a time.`) : count ? say`${fit(list, 24)} has ${plain(String(count))} ${plain(count === 1 ? 'thing' : 'things')} in it. The loop takes them one at a time.` : say`The loop goes through ${fit(list, 24)}, one thing at a time.`,
    },
    first: start ? say`First, ${item} ${plain(holdsFirst)} ${fit(start, 24)}, and ${plain(lines)} ${plain(run)}.` : say`First, ${item} ${plain(holdsFirst)} the first one, and ${plain(lines)} ${plain(run)}.`,
    outro: ['There’s nothing left to take, so the program carries on below.'],
  })
}

/** Python’s `for i in range(3)`. */
export const range: Sketch = (line) => {
  const [item, inside] = [line.hole(0), line.hole('times')]
  const known = line.goes ?? (inside === '3' ? ['0', '1', '2'] : null)
  const values = known ?? ['0', '1', '…']
  const limits = split(inside)
  const stop = limits[1] ?? limits[0] ?? ''
  const command = `range(${inside})`
  const isCut = values.length > 4 || values.includes('…')
  const { lines, run } = insideOf(line)
  return goThrough({
    line,
    item,
    at: 'i',
    values,
    isKnown: true,
    intro: {
      on: ['range(', 'times'],
      say: !known ? say`${command} counts up, and stops before ${stop}.` : values.length ? [{ code: command }, ' counts ', ...(isCut ? [...codes(values.slice(0, 2)), ' and so on'] : codes(values)), ...say`. It stops before ${stop}.`] : say`${command} has nothing to count.`,
    },
    first: say`First, ${item} holds ${values[0] ?? ''}, and ${plain(lines)} ${plain(run)}.`,
    outro: known && !isCut ? say`That was ${plain(String(values.length))} ${plain(values.length === 1 ? 'round' : 'rounds')}, so the program carries on below.` : ['The counting is done, so the program carries on below.'],
  })
}

/** What `i++` and friends do, in words, and by how much. */
function stepOf(step: string): { words: string; by: number } {
  const [, sign, amount] = /([-+])=\s*(\d+)$/.exec(step) ?? []
  if (/\+\+/.test(step)) return { words: 'adds 1', by: 1 }
  if (/--/.test(step)) return { words: 'takes 1 away', by: -1 }
  return sign && amount ? { words: sign === '+' ? `adds ${amount}` : `takes ${amount} away`, by: Number(`${sign}${amount}`) } : { words: 'changes it', by: 0 }
}

/** `for (int i = 0; i < 3; i++)`. */
export const counting: Sketch = (line) => {
  const counter = line.hole(0)
  const holes = line.pieces.filter((piece) => piece.slot !== null)
  const start = line.hole(1)
  const condition = holes[2]?.own ? line.hole(2) : `${counter} < 3`
  const step = holes[3]?.own ? line.hole(3) : `${counter}++`
  const { words, by } = stepOf(step)
  const known = line.goes ?? (start === '0' && condition === `${counter} < 3` && by === 1 ? ['0', '1', '2'] : null)
  const isEndless = !known
  const isCut = !!known?.includes('…')
  const next = isNumber(start) && by ? String(Number(start) + by) : '…'
  const over = known?.length && !isCut && isNumber(known.at(-1)!) && by ? String(Number(known.at(-1)) + by) : '…'
  const rounds = known ? Math.max(1, Math.min(known.length, 3)) : 2

  // It waits beside the question and beside the step, so it never covers their words.
  const enter: Point[] = [[84, -14], [84, 40], [264 - besideQuestion(condition), 40]]
  const loop: Point[] = [[264, 40], [264, 120], [264, 190], [264 - cardWidth(step, 8) / 2 - 13, 190], [174, 190], [174, 40]]
  const exit: Point[] = [[378, 40], [378, 256]]
  const way = road(...enter, ...Array.from({ length: rounds }, () => loop).flat(), ...exit)
  const never = known?.length === 0
  const straight = road(...enter, ...exit)
  const end = line.pieces.length - 1
  const { lines, run, them } = insideOf(line)
  return {
    still: 2,
    beats: [
      { on: [2, 3, 4], say: say`This part happens once: ${counter} starts at ${start}.` },
      { on: [6], say: say`Before each round it asks: is ${condition} true?` },
      ...(never
        ? [{ on: [6], say: [`It isn’t, so ${lines} never ${run}.`] }]
        : [
            { on: [0, end], say: [`If it is, ${lines} ${run}.`] },
            { on: [8], say: say`After ${plain(them)}, ${step} ${plain(words)}, and the program asks again.` },
            {
              on: [6],
              say:
                isEndless || isCut || known.length > 4
                  ? ['Round it goes, until the answer is no. Then the loop is over.']
                  : [...(known.length === 1 ? say`It only goes round for ${known[0]!}. ` : (['It goes round for ', ...codes(known), '. '] satisfies Seg[])), ...say`When ${counter} is ${over}, the answer is no, and the loop is over.`],
            },
          ]),
    ],
    draw: (beat) => {
      const holding = beat < 3 ? 0 : beat < 4 ? 1 : 2
      const isOut = never ? beat >= 2 : beat >= 4
      return (
        <>
          <Road d="M84 -14V40H378V256" />
          <Road d="M264 40V190H174V40" />
          <Note x={282} y={72}>yes</Note>
          <Note x={364} y={22}>no</Note>
          <g transform="translate(264 40)">
            <Question text={condition} tone={beat === 1 || isOut ? 'pen' : 'none'} />
          </g>
          <g transform="translate(264 122)">
            <Lines tone={beat === 2 && !never ? 'pen' : 'none'} height={54} rows={2} />
          </g>
          <g transform="translate(264 190)">
            <Card text={step} tone={beat === 3 ? 'pen' : 'none'} most={8} />
          </g>
          <g transform="translate(84 130)">
            <Crate name={counter} least={92}>
              {[start, next, over].map((value, index) => (
                <Move key={index} toss x={beat < 0 ? 0 : index > holding ? 120 : 0} y={beat < 0 ? -90 : index > holding ? 40 : -14} hidden={beat < 0 || (never ? index > 0 : index !== holding)}>
                  <Card text={value} tone="pen" most={7} />
                </Move>
              ))}
            </Crate>
          </g>
          <g transform="translate(44 212)">
            <Tally count={never || beat < 2 ? 0 : beat < 4 ? 1 : isEndless || isCut ? rounds : known.length} most={isEndless || isCut ? rounds : known.length} />
          </g>
          {never ? (
            <Marble road={straight.d} at={beat < 0 ? 0 : beat < 1 ? straight.at[1]! : beat < 2 ? straight.at[2]! : 100} />
          ) : (
            <Marble road={way.d} at={beat < 0 ? 0 : beat < 4 ? way.at[[1, 2, 4, 6][beat]!]! : 100} time={beat < 4 ? 1000 : 1400 + rounds * 900} />
          )}
        </>
      )
    },
  }
}

export const during: Sketch = (line) => {
  const condition = line.hole('condition')
  const end = line.pieces.length - 1
  const { lines, run } = insideOf(line)
  if (/^(true|1)$/i.test(condition)) return forever(line, condition, end)
  const loop: Point[] = [[176, 40], [176, 128], [176, 206], [50, 206], [50, 40], [176 - besideQuestion(condition), 40]]
  const way = road([176, -14], [176, 41 - ABOVE_QUESTION], ...loop, ...loop, ...loop, [340, 40], [340, 256])
  return {
    still: 1,
    beats: [
      { on: ['condition'], say: say`First it asks: is ${condition} true?` },
      { on: [0, end], say: [`If it is, ${lines} ${run}.`] },
      { on: ['condition'], say: ['Then it goes back up and asks again.'] },
      { on: ['condition'], say: ['It keeps going round until the answer is no. Then the program carries on below.'] },
      { on: [end], say: ['So something inside has to change the answer. If nothing does, the loop never stops.'] },
    ],
    draw: (beat) => (
      <>
        <Road d="M176 -14V206H50V40H340V256" />
        <Note x={196} y={76}>yes</Note>
        <Note x={312} y={24}>no</Note>
        <g transform="translate(176 40)">
          <Question text={condition} tone={beat === 0 || beat === 2 || beat === 3 ? 'pen' : 'none'} />
        </g>
        <g transform="translate(176 132)">
          <Lines tone={beat === 1 || beat === 4 ? 'pen' : 'none'} width={132} height={74} />
          <Move x={beat < 4 ? 30 : 0} y={18.5} hidden={beat < 4}>
            <path className="pen-line pen-circled" d="M-58 1C-56 -13 20 -15 24 -1S-54 16 -58 1Z" />
          </Move>
        </g>
        <g transform="translate(222 206)">
          <Tally count={beat < 1 ? 0 : beat < 3 ? 1 : 3} most={3} />
        </g>
        <Marble road={way.d} at={beat < 0 ? 0 : beat < 1 ? way.at[1]! : beat < 2 ? way.at[3]! : beat < 3 ? way.at[7]! : 100} time={beat === 3 ? 3600 : 1300} />
      </>
    ),
  }
}


/** `while True`, whose question always has the same answer. */
function forever(line: Line, condition: string, end: number): Scene {
  const { lines, run } = insideOf(line)
  const loop: Point[] = [[176, 40], [176, 132], [176, 206], [50, 206], [50, 40], [176 - besideQuestion(condition), 40]]
  const way = road([176, -14], [176, 41 - ABOVE_QUESTION], ...loop, ...loop, ...loop, [176, 40], [176, 132], [340, 132], [340, 256])
  return {
    still: 1,
    beats: [
      { on: ['condition'], say: say`${condition} is always true, so the answer here is always yes.` },
      { on: [0, end], say: [`${lines[0]!.toUpperCase()}${lines.slice(1)} ${run}, and it goes round again. And again.`] },
      { on: [end], say: say`Only a ${'break'} inside can stop it.` },
    ],
    draw: (beat) => (
      <>
        <Road d="M176 -14V206H50V40H176" />
        <Road d="M176 132H340V256" />
        <Note x={196} y={76}>yes</Note>
        <g transform="translate(176 40)">
          <Question text={condition} tone={beat === 0 ? 'pen' : 'none'} />
        </g>
        <g transform="translate(176 132)">
          <Lines tone={beat >= 1 ? 'pen' : 'none'} width={132} height={74} />
        </g>
        <Move x={beat < 2 ? 250 : 300} y={98} hidden={beat < 2}>
          <Card text="break" tone="pen" />
        </Move>
        <g transform="translate(222 212)">
          <Tally count={beat < 1 ? 0 : 3} most={3} />
        </g>
        <Marble road={way.d} at={beat < 0 ? 0 : beat < 1 ? way.at[1]! : beat < 2 ? way.at[15]! : 97} time={beat === 1 ? 3600 : 1300} />
      </>
    ),
  }
}
