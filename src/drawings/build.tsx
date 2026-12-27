import type { Seg } from '../lib/meaning'
import { type Line, plain, say } from './line'
import { rect, road } from './pen'
import type { Beat, Sketch } from './scene'
import { answerTo } from './sums'
import { Arrow, Card, Code, Cross, Drawn, Flag, Lines, Machine, Marble, Move, Plan, Road, Tag, Toolbox, widthOf } from './things'
import { fit, split } from './words'

/* Functions, and the parts around them */

/** The names a function gives to what it’s given. Types and starting values are left out. */
function inputNames(line: Line): string[] {
  const namesFirst = line.language === 'python' || line.language === 'javascript'
  return split(line.hole('inputs')).map((input) => {
    const bare = split(input, '=')[0] ?? input
    return (namesFirst ? /[\w$]+/.exec(bare)?.[0] : /\w+(?=\W*$)/.exec(bare)?.[0]) ?? bare
  })
}

const comesOut: [RegExp, string][] = [
  [/\b(int|long|short)$/, 'a whole number comes out'],
  [/\b(float|double|decimal)$/, 'a number with a decimal point comes out'],
  [/\bchar$/, 'one letter comes out'],
  [/\bbool(ean)?$/, 'true or false comes out'],
  [/\bstring$/i, 'text comes out'],
]

export const makeCommand: Sketch = (line) => {
  const name = line.hole('name')
  const inputs = inputNames(line)
  const drawn = inputs.slice(0, 3)
  const given = drawn.map((input) => line.value(input) || '…')
  const call = `${name}(${given.join(', ')})`
  const end = line.pieces.length - 1
  const type = line.lead.replace(/\b(public|private|protected|static|function|def|async)\b/g, '').trim()
  const isEmpty = type === 'void'
  const kind = comesOut.find(([pattern]) => pattern.test(type))?.[1]
  const half = Math.max(156, widthOf(fit(name, 12)) + 30, drawn.length * 72) / 2
  const gap = (half * 2) / (drawn.length || 1)
  const out = given.length === 2 && !given.includes('…') ? answerTo(line, `${given[0]} * ${given[1]}`) : '…'
  return {
    still: 1,
    beats: [
      { on: ['name'], say: say`This builds a machine called ${name}.` },
      { on: ['inputs', '('], say: !inputs.length ? ['The brackets are empty, so there’s nothing to put into it.'] : inputs.length === 1 ? say`${inputs[0]!} is the way in. Whatever you put in gets that name inside.` : ([...inputs.slice(0, 3).flatMap((input, index): Seg[] => [...(index ? [index === Math.min(inputs.length, 3) - 1 ? ' and ' : ', '] : []), { code: input }]), ' are the ways in. Whatever you put in gets those names inside.'] satisfies Seg[]) },
      { on: [0, end], say: ['The lines inside say what the machine does. Nothing runs yet.'] },
      { on: ['name'], say: say`It only runs when you call it: ${call}.` },
      ...(isEmpty ? [{ on: [0], say: say`${'void'} means nothing comes out. The machine just does its job.` }] : kind ? [{ on: [0], say: say`${type} means ${plain(kind)}.` }] : []),
    ],
    draw: (beat) => (
      <>
        <Move x={beat < 4 || isEmpty ? 172 + half : 172 + half + 62} y={161} hidden={beat < 4 || isEmpty}>
          <Card text={out} tone="pen" most={6} />
        </Move>
        <Move x={172} y={beat < 0 ? 220 : 150} hidden={beat < 0}>
          {drawn.map((_, index) => (
            <Move key={index} x={-half + gap * (index + 0.5)} y={beat < 3 ? -124 : -40} hidden={beat !== 3} after={beat === 3 ? index * 250 : 0}>
              <Card text={given[index]!} tone="none" most={5} />
            </Move>
          ))}
          <Machine name={name} inputs={drawn} open={beat >= 1} turn={beat < 3 ? 0 : 360} working={beat >= 3} />
          <Move x={half - 25} y={-18} hidden={beat < 2}>
            <path className="pen-scribble" data-lit d="M-20 -12h30M-20 0h20M-20 12h26" />
          </Move>
        </Move>
      </>
    ),
  }
}

export const giveBack: Sketch = (line) => {
  const value = line.hole('value')
  const answer = answerTo(line, value) || '…'
  const isEmpty = !line.pieces.some((piece) => piece.slot === 'value')
  const stops: Beat = { on: [0], say: ['The function stops there. Lines after this one don’t run.'] }
  return {
    still: 1,
    beats: isEmpty
      ? [{ on: [0], say: say`${'return'} on its own stops the function right here. Nothing comes out.` }, { on: [0], say: ['The program goes back to where the function was called.'] }, stops]
      : [{ on: ['value'], say: say`The function works out its answer: ${value}.` }, { on: ['return'], say: say`${'return'} sends the answer out, back to the line that called the function.` }, stops],
    draw: (beat) => (
      <>
        {/* The line that called the function, with a place where the answer goes. */}
        <Drawn d={rect(48, 14, 304, 42, 61)} tone={beat >= 1 ? 'none' : 'soft'} />
        <path className="pen-scribble" d="M68 35H190M330 35H334" />
        <path className="pen-line pen-open" d={rect(210, 20, 104, 30, 62)} />
        <Arrow d="M262 142C318 142 322 96 288 66" tip={[284, 62]} turn={-136} drawn={beat >= 1} />
        <Move x={beat < 1 ? 214 : 262} y={beat < 1 ? 141 : 35} hidden={beat < 1 || isEmpty}>
          <Card text={answer} tone="pen" most={7} />
        </Move>
        <Move x={128} y={130}>
          <Machine name={isEmpty ? 'return' : value} inputs={[]} turn={beat < 0 ? 0 : beat < 1 ? 220 : 360} working={beat < 2} />
        </Move>
        <Move x={128} y={beat < 2 ? 222 : 212} hidden={beat < 2}>
          <Lines width={150} height={44} rows={2} tone="soft" />
          <Cross />
        </Move>
      </>
    ),
  }
}

export const start: Sketch = (line) => {
  const end = line.pieces.length - 1
  const way = road([62, 58], [214, 58], [214, 136], [214, 214], [336, 214])
  return {
    still: 1,
    beats: [
      { on: ['main('], say: say`When you press Run, the computer looks for ${'main'}. That’s the start.` },
      { on: [end], say: ['It goes in, and runs the lines inside from top to bottom.'] },
      { on: [end], say: ['When it gets to the closing brace, the program is over.'] },
    ],
    draw: (beat) => (
      <>
        <Road d={way.d} />
        <Move x={62} y={beat < 0 ? 20 : 58} hidden={beat < 0}>
          <Flag text="main" />
        </Move>
        <g transform="translate(214 136)">
          <Lines width={150} height={92} rows={4} tone={beat === 1 ? 'pen' : 'none'} />
        </g>
        <Move x={336} y={beat < 2 ? 180 : 214} hidden={beat < 2} after={beat === 2 ? 700 : 0}>
          <Card text="}" tone="pen" />
        </Move>
        <Marble road={way.d} at={beat < 1 ? 0 : beat < 2 ? way.at[2]! : 82} hidden={beat < 0} time={1500} />
      </>
    ),
  }
}

/** A few of the tools a learner is likely to meet first. */
const tools: Record<string, string[]> = {
  random: ['random.randint', 'random.choice'],
  math: ['math.sqrt', 'math.pi'],
  time: ['time.sleep'],
  datetime: ['datetime.date'],
  'stdio.h': ['printf', 'scanf'],
  'string.h': ['strlen', 'strcmp'],
  'stdlib.h': ['rand', 'malloc'],
  'math.h': ['sqrt', 'pow'],
  'ctype.h': ['toupper', 'tolower'],
  'stdbool.h': ['bool', 'true'],
  iostream: ['cout', 'cin'],
  string: ['string', 'getline'],
  vector: ['vector'],
  map: ['map'],
  cmath: ['sqrt', 'pow'],
  algorithm: ['sort', 'max'],
  cstdlib: ['rand'],
  statistics: ['statistics.mean'],
  turtle: ['turtle.forward', 'turtle.left'],
}

export const toolkit: Sketch = (line) => {
  const name = line.hole('toolkit')
  const isJava = line.language === 'java'
  const short = isJava ? (name.split('.').at(-1) ?? name) : name
  const inside = isJava ? [short === '*' ? '…' : short] : (tools[name] ?? ['…'])
  const isKnown = inside[0] !== '…'
  const comesAlong = name in tools || name.startsWith('java')
  return {
    beats: [
      { on: ['toolkit'], say: comesAlong ? say`${name} is a toolbox that comes with ${plain({ python: 'Python', javascript: 'JavaScript', java: 'Java', c: 'C', cpp: 'C++', csharp: 'C#' }[line.language])}.` : say`${name} is a toolbox: code that somebody has already written.` },
      { on: [0], say: say`${line.lead || 'import'} opens it for your program.` },
      { on: ['toolkit'], say: isKnown ? [...say`Now you can use what’s in it, like `, { code: inside[0]! }, ...(inside[1] ? [' and ', { code: inside[1] }] : []), '.'] : ['Now you can use what’s in it.'] },
    ],
    draw: (beat) => (
      <Move x={200} y={beat < 0 ? 60 : 146} hidden={beat < 0}>
        <Toolbox name={isJava ? short : name} open={beat >= 1}>
          {inside.map((tool, index) => (
            <Move key={index} toss x={beat < 2 ? 0 : inside.length > 1 ? (index ? 104 : -96) : 0} y={beat < 2 ? 24 : inside.length > 1 ? -96 + index * 22 : -92} hidden={beat < 2} after={index * 260}>
              <Card text={tool} tone="pen" most={15} />
            </Move>
          ))}
        </Toolbox>
      </Move>
    ),
  }
}

export const shortNames: Sketch = () => ({
  beats: [
    { on: ['std'], say: say`Everything in the C++ toolkits has the same first name: ${'std'}.` },
    { on: ['using namespace'], say: ['This line lets you leave it off.'] },
    { on: ['std'], say: say`So ${'std::cout'} is just ${'cout'}.` },
  ],
  draw: (beat) =>
    ['cout', 'cin', 'endl'].map((name, index) => (
      <g key={name} transform={`translate(200 ${62 + index * 58})`}>
        <Move x={beat < 1 ? 38 : 0} hidden={beat < 0} after={beat === 1 ? 300 + index * 120 : index * 120}>
          <Drawn d={rect(-40, -20, 80, 40, index + 3)} tone={beat < 2 ? 'none' : 'pen'} />
          <Code>{name}</Code>
        </Move>
        <Move x={beat < 1 ? -39 : -128} y={beat < 1 ? 0 : 26} turn={beat < 1 ? 0 : -18} hidden={beat < 0 || beat >= 2} after={index * 120}>
          <Drawn d={rect(-37, -20, 74, 40, index + 8)} tone="soft" />
          <Code>std::</Code>
        </Move>
      </g>
    )),
})

export const kindOfThing: Sketch = (line) => {
  const name = line.hole('Name')
  const end = line.pieces.length - 1
  if (line.language === 'java' && line.lead.includes('public')) {
    return {
      beats: [
        { on: ['Name'], say: say`In Java, everything lives inside a class. This one is called ${name}.` },
        { on: [end], say: ['Whatever is between its braces belongs to it.'] },
        { on: ['Name'], say: say`Its file has to have the same name: ${`${name}.java`}.` },
      ],
      draw: (beat) => (
        <>
          <Move x={0} y={beat < 0 ? -40 : 0} hidden={beat < 0}>
            <Drawn d={rect(64, 46, 272, 168, 5)} tone="pen" />
          </Move>
          <Move x={84} y={beat < 0 ? 0 : 44} hidden={beat < 0}>
            <Tag text={beat < 2 ? name : `${name}.java`} tone="none" />
          </Move>
          {[0, 1].map((index) => (
            <Move key={index} x={beat < 1 ? 440 : 200} y={104 + index * 66} hidden={beat < 1} after={index * 250}>
              <Lines width={220} height={52} rows={2} />
            </Move>
          ))}
        </>
      ),
    }
  }
  const isStruct = line.lead.includes('struct')
  const made = line.language === 'c' ? `struct ${name} mine;` : line.language === 'cpp' ? `${name} mine;` : `new ${name}()`
  return {
    beats: [
      { on: ['Name'], say: say`${name} is a plan for a kind of thing. It isn’t a thing yet.` },
      { on: [end], say: isStruct ? ['Between the braces go the boxes each one will have.'] : ['Between the braces goes what each one has, and what it can do.'] },
      { on: ['Name'], say: say`Then you can make as many as you like from the one plan, each with ${made}.` },
    ],
    draw: (beat) => (
      <>
        <Move x={beat < 2 ? 200 : 118} y={beat < 0 ? 60 : 122} hidden={beat < 0}>
          <Plan name={name} isFilled={beat >= 1} />
        </Move>
        {[0, 1].map((index) => (
          <Move key={index} x={beat < 2 ? 200 : 304} y={beat < 2 ? 122 : 74 + index * 98} scale={beat < 2 ? 0.7 : 1} hidden={beat < 2} after={index * 300}>
            <Thing name={name} />
          </Move>
        ))}
      </>
    ),
  }
}

/** One of them, made from the plan. The middle is 0, 0. */
function Thing({ name, tone = 'pen' }: { name: string; tone?: 'pen' | 'none' }) {
  return (
    <>
      <Drawn d={rect(-58, -36, 116, 74, 12)} tone={tone} />
      <Code y={-16} size={15}>{fit(name, 11)}</Code>
      <Drawn d={rect(-42, 0, 38, 24, 13)} off={0} />
      <Drawn d={rect(6, 0, 38, 24, 14)} off={0} />
    </>
  )
}

export const makeOne: Sketch = (line) => {
  const [name, inputs] = [line.hole('name'), split(line.hole('inputs'))]
  const type = line.lead
  return {
    still: 2,
    beats: [
      { on: ['new'], say: say`${type} is the plan, and ${`new ${type}`} makes a new thing from it.` },
      { on: ['new', 'inputs'], say: inputs.length ? [...say`${inputs[0]!} goes in while it’s being made.`] : ['The brackets are empty, so it’s made without anything extra.'] },
      { on: ['name'], say: say`You name the new one ${name}. The plan stays, ready for the next one.` },
    ],
    draw: (beat) => (
      <>
        <Move x={112} y={126}>
          <Plan name={type} isFilled />
        </Move>
        <Move x={beat < 0 ? 112 : 298} y={126} scale={beat < 0 ? 0.7 : 1} hidden={beat < 0}>
          <Thing name={type} tone={beat < 2 ? 'none' : 'pen'} />
        </Move>
        <Move toss x={beat < 1 ? 360 : 275} y={beat < 1 ? 20 : 138} scale={beat < 1 ? 1 : 0.62} hidden={beat < 1 || !inputs.length}>
          <Card text={inputs[0] ?? ''} tone="pen" most={7} />
        </Move>
        <Move x={298 - (widthOf(fit(name, 14)) + 20) / 2} y={beat < 2 ? 230 : 196} hidden={beat < 2}>
          <Tag text={name} />
        </Move>
      </>
    ),
  }
}
