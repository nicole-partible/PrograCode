import type { ReactNode } from 'react'
import { likelyAnswers } from './likely'
import { type Line, plain, say } from './line'
import { pageOf, type Room } from './page'
import { rect } from './pen'
import type { Beat, Scene, Sketch } from './scene'
import { onScreen } from './sums'
import { Arrow, Card, cardWidth, Code, Crate, Cross, Drawn, Keyboard, Move, Note, Person, roomFor, Rows, Screen, Tag, widthOf } from './things'
import { fit, isNumber } from './words'

/* Asking whoever is using the program */

/** An answer someone might give. If the program was tried with one, it’s the same, so the lines below go on with it. */
const answerAt = (line: Line) => line.typed || likelyAnswers(line)[0]!

/** What has happened by each beat. */
type Stage = 'asked' | 'typed' | 'turned' | 'kept'
const order: Stage[] = ['asked', 'typed', 'turned', 'kept']

interface Step extends Beat {
  stage: Stage
  /** A small picture under the keyboard, for something that can’t be seen in the big one. */
  aside?: ReactNode
}

/** One card that turns into another. */
function Becomes({ from, to }: { from: string; to: string }) {
  const [before, after] = [cardWidth(from), cardWidth(to)]
  const left = -(before + 38 + after) / 2
  return (
    <>
      <g transform={`translate(${left + before / 2} 0)`}>
        <Card text={from} />
      </g>
      <Arrow d={`M${left + before + 9} 0H${left + before + 29}`} tip={[left + before + 30, 0]} />
      <g transform={`translate(${left + before + 38 + after / 2} 0)`}>
        <Card text={to} tone="pen" />
      </g>
    </>
  )
}

/** The part that’s read, and the part that’s left behind. */
function OnlyFirst({ first, rest }: { first: string; rest: string }) {
  const gap = 12
  const left = -(cardWidth(first) + gap + cardWidth(rest)) / 2
  return (
    <>
      <g transform={`translate(${left + cardWidth(first) / 2} 0)`}>
        <Card text={first} tone="pen" />
      </g>
      <g transform={`translate(${left + cardWidth(first) + gap + cardWidth(rest) / 2} 0)`}>
        <Card text={rest} tone="soft" />
      </g>
    </>
  )
}

/** A longer question gets smaller letters, and then a second row. */
const questionRooms: Room[] = [{ size: 17, width: 148, rows: 1 }, { size: 15, width: 148, rows: 1 }, { size: 13, width: 148, rows: 2 }]

function asking({ question = '', name, answer, isText = true, steps }: { question?: string; name: string; answer: string; isText?: boolean; steps: Step[] }): Scene {
  const typed = `"${answer}"`
  const kept = isText ? typed : answer
  const turns = steps.some(({ stage }) => stage === 'turned')
  const asked = pageOf(question, questionRooms)
  const isLong = asked.rows.length > 1
  const first = !question ? 28 : isLong ? 56 : 52
  return {
    still: steps.findIndex(({ stage }) => stage === 'kept'),
    beats: steps,
    draw: (beat) => {
      const now = beat < 0 ? -1 : order.indexOf(steps[beat]!.stage)
      const isWaiting = now === 1
      const place = now < 2 ? { x: 210, y: -26 } : now < 3 ? { x: 128, y: -2 } : { x: 0, y: -14 }
      return (
        <>
          <g transform="translate(28 22)">
            <Screen width={176} height={72}>
              <Move x={14} y={isLong ? 17 : 22} hidden={now < 0 || !question}>
                <Rows page={asked} gap={17} />
              </Move>
              <Move x={14} y={first} hidden={now < 1}>
                <Code start>{fit(answer, 13)}</Code>
              </Move>
              <Move x={now < 1 ? 14 : 18 + widthOf(fit(answer, 13))} y={first}>
                <path className="pen-line pen-caret" d="M0 -10V10" />
              </Move>
            </Screen>
          </g>
          <g transform="translate(314 52)">
            <Person talking={isWaiting} />
          </g>
          <g transform="translate(314 148)">
            <Keyboard tone={isWaiting ? 'pen' : 'soft'} />
          </g>
          <g transform="translate(104 174)">
            <Crate name={name} least={roomFor(kept)}>
              <Move toss {...place} hidden={now < 1}>
                <Move hidden={turns && now >= 2}>
                  <Card text={turns ? typed : kept} tone="pen" />
                </Move>
                <Move hidden={!turns || now < 2}>
                  <Card text={kept} tone="pen" />
                </Move>
              </Move>
            </Crate>
          </g>
          {steps.map(({ aside }, index) => aside && (
            <Move key={index} x={312} y={beat < index ? 226 : 206} hidden={beat !== index}>
              {aside}
            </Move>
          ))}
        </>
      )
    },
  }
}

const question = (line: Line) => onScreen(line, line.hole('question')).replace(/\s+/g, ' ').trim()

const shown: Step = { stage: 'asked', on: ['question'], say: ['The question shows up on the screen.'] }

export const input: Sketch = (line) => {
  const [asked, name] = [question(line), line.hole('name')]
  const command = line.language === 'python' ? 'input' : 'prompt'
  const hasQuestion = line.pieces.some(({ slot }) => slot === 'question')
  return asking({
    question: asked,
    name,
    answer: answerAt(line),
    steps: [
      ...(hasQuestion ? [shown] : []),
      { stage: 'typed', on: [command], say: say`${command} makes the program wait until someone types an answer.` },
      { stage: 'kept', on: ['=', 'name'], say: say`${'='} puts the answer in ${name}.` },
      { stage: 'kept', on: ['name'], say: ['It’s always text, even if they type a number.'], aside: <Becomes from="5" to={'"5"'} /> },
    ],
  })
}

/** `Number(prompt("Age?"))`, and Python’s `int(input("Age? "))`. */
export const inputNumber: Sketch = (line) => {
  const [asked, name] = [question(line), line.hole('name')]
  const [command, turner] = line.language === 'python' ? ['input', line.pieces.some(({ text }) => text === 'float(') ? 'float' : 'int'] : ['prompt', 'Number']
  const answer = answerAt(line)
  return asking({
    question: asked,
    name,
    answer,
    isText: false,
    steps: [
      shown,
      { stage: 'typed', on: [`${command}(`], say: say`${command} makes the program wait. What comes back is text: ${`"${answer}"`}.` },
      { stage: 'turned', on: [`${turner}(`], say: say`${turner} turns it into ${plain(turner === 'int' ? 'a whole number' : 'a number')}, so you can do sums with it.` },
      { stage: 'kept', on: ['=', 'name'], say: say`${'='} puts the number in ${name}.` },
    ],
  })
}

/** `scanner.nextLine()` and `Console.ReadLine()`. */
export const readText: Sketch = (line) => {
  const name = line.hole('name')
  const command = line.language === 'java' ? 'nextLine' : 'ReadLine'
  return asking({
    name,
    answer: answerAt(line),
    steps: [
      { stage: 'typed', on: [command], say: say`${command} makes the program wait until someone types a line.` },
      { stage: 'kept', on: ['=', 'name'], say: say`${'='} puts what they typed in ${name}.` },
      { stage: 'kept', on: [0], say: ['It’s kept as text, even if they type a number.'], aside: <Becomes from="5" to={'"5"'} /> },
    ],
  })
}

/** `scanner.nextInt()` and `int.Parse(Console.ReadLine())`. */
export const readNumber: Sketch = (line) => {
  const name = line.hole('name')
  const command = /next\w+/.exec(line.pieces.map((piece) => piece.text).join(' '))?.[0]
  const isDecimal = /double|float|decimal/i.test(`${line.lead} ${command}`)
  const kind = plain(isDecimal ? 'a number' : 'a whole number')
  const turner = line.pieces.map(({ text }) => /Convert\.\w+/.exec(text)?.[0]).find(Boolean) ?? 'Parse'
  return asking({
    name,
    answer: answerAt(line),
    isText: false,
    steps: command
      ? [
          { stage: 'typed', on: [command], say: say`${command} makes the program wait until someone types ${kind}.` },
          { stage: 'kept', on: ['=', 'name'], say: say`${'='} puts the number in ${name}.` },
          {
            stage: 'kept',
            on: [command],
            say: ['If they type letters instead, the program stops with an error.'],
            aside: (
              <>
                <g transform="translate(-24 0)">
                  <Card text="abc" />
                </g>
                <g transform="translate(34 0)">
                  <Cross />
                </g>
              </>
            ),
          },
        ]
      : [
          { stage: 'typed', on: ['ReadLine'], say: say`${'ReadLine'} makes the program wait. What comes back is text.` },
          { stage: 'turned', on: [turner], say: say`${turner} turns the text into ${kind}.` },
          { stage: 'kept', on: ['=', 'name'], say: say`${'='} puts the number in ${name}.` },
        ],
  })
}

/** `scanf("%d", &age)` and `cin >> age`. */
export const scan: Sketch = (line) => {
  const name = line.hole('name')
  if (line.language === 'cpp') {
    const answer = answerAt(line)
    return asking({
      name,
      answer,
      isText: !isNumber(answer) || /string|char/.test(line.typeOf(name)),
      steps: [
        { stage: 'typed', on: [0], say: say`${'cin'} is the keyboard. The program waits until someone types an answer.` },
        { stage: 'kept', on: [0, 'name'], say: say`${'>>'} points the way it goes: into ${name}.` },
        { stage: 'kept', on: ['name'], say: ['It stops reading at the first space.'], aside: <OnlyFirst first={answer} rest={isNumber(answer) ? 'cats' : answer === 'Ana' ? 'Cruz' : 'there'} /> },
      ],
    })
  }
  const format = line.hole(0)
  const [code = '%d', letter = 'd'] = /%\d*l*([a-zA-Z])/.exec(format) ?? []
  const isWord = letter === 's'
  const answer = answerAt(line)
  const kind = plain(isWord ? 'one word' : letter === 'c' ? 'one letter' : /[fg]/.test(letter) ? 'a number with a decimal point' : 'a whole number')
  const hasAnd = line.pieces.some((piece) => piece.text === '&')
  return asking({
    name,
    answer,
    isText: isWord || letter === 'c',
    steps: [
      { stage: 'typed', on: [0], say: say`${'scanf'} makes the program wait until someone types an answer.` },
      { stage: 'typed', on: [1], say: say`${code} says what to read: ${kind}.`, aside: <Becomes from={code} to={answer} /> },
      { stage: 'kept', on: hasAnd ? ['&', 'name'] : ['name'], say: hasAnd ? say`${`&${name}`} says where ${name} is, so the answer goes in that box.` : say`The word goes in ${name}. A box for text doesn’t need the ${'&'}.` },
    ],
  })
}

/** `fgets(name, 20, stdin)` and `getline(cin, name)`. */
export const readLine: Sketch = (line) => {
  const [name, size] = [line.hole('name'), line.hole('size')]
  const most = String(Math.max(0, Number(size) - 1))
  const command = line.language === 'c' ? 'fgets' : 'getline'
  return asking({
    name,
    answer: answerAt(line),
    steps: [
      { stage: 'typed', on: [0], say: say`${command} makes the program wait for a whole line, spaces and all.` },
      ...(size
        ? [
            {
              stage: 'typed' as const,
              on: ['size'],
              say: isNumber(size) ? say`It takes ${most} letters at most, so they fit in the box.` : ['It never takes more letters than fit in the box.'],
              aside: isNumber(size) ? (
                <>
                  <g transform={`translate(${-50 - cardWidth(most) / 2 + 19} 0)`}>
                    <Card text={most} tone="pen" />
                  </g>
                  <Note x={-24} start>
                    letters at most
                  </Note>
                </>
              ) : (
                <Card text={size} tone="pen" />
              ),
            },
          ]
        : []),
      { stage: 'kept', on: ['name'], say: say`The line goes in ${name}.` },
    ],
  })
}

/** Java’s `Scanner`: a helper that listens to the keyboard. */
export const scanner: Sketch = (line) => {
  const name = line.hole(0)
  return {
    beats: [
      { on: ['new Scanner'], say: say`${'new Scanner'} makes a helper that can read what people type.` },
      { on: ['System.in'], say: say`${'System.in'} is the keyboard, so that’s where it’s plugged in.` },
      { on: [0, 'scanner'], say: say`You name it ${name}. Use that name each time you want to ask something.` },
    ],
    draw: (beat) => (
      <>
        <path className="pen-line pen-cable pen-stroke" pathLength={1} data-drawn={beat >= 1 || undefined} d="M140 128C190 200 214 40 262 128" />
        <Move x={110} y={beat < 0 ? 50 : 92} hidden={beat < 0}>
          <Helper awake={beat >= 1} />
        </Move>
        <Move x={beat < 0 ? 360 : 312} y={150} hidden={beat < 0}>
          <Keyboard tone={beat === 1 ? 'pen' : 'soft'} />
        </Move>
        <Move x={110 - (widthOf(fit(name, 14)) + 20) / 2} y={beat < 2 ? 220 : 186} hidden={beat < 2}>
          <Tag text={name} />
        </Move>
      </>
    ),
  }
}

/** A small robot. The middle of its face is 0, 0. */
function Helper({ awake }: { awake: boolean }) {
  return (
    <>
      <path className="pen-line" d="M0 -36V-52" />
      <Drawn d="M-6 -56A6 6 0 1 1 6 -56A6 6 0 1 1 -6 -56Z" tone={awake ? 'pen' : 'none'} off={0} />
      <Drawn d={rect(-42, -36, 84, 74, 21)} tone="pen" />
      <Drawn d={rect(-30, -24, 60, 36, 22)} off={0} />
      <path className="pen-line" d={awake ? 'M-14 -12V-2M14 -12V-2' : 'M-19 -6H-9M9 -6H19'} />
      <path className="pen-line" d="M-14 25H14" />
    </>
  )
}
