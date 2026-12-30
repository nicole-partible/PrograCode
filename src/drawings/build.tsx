import type { LanguageId } from '../languages/types'
import type { Seg } from '../lib/meaning'
import { doneInline, type Line, listed, plain, say } from './line'
import { rect, ring, road } from './pen'
import type { Beat, Sketch } from './scene'
import { answerTo } from './sums'
import { Arrow, Card, Code, Cross, Drawn, Flag, Lines, Machine, Marble, Move, Plan, Road, Tag, Toolbox, widthOf } from './things'
import { anOrA, fit, split, unquoted } from './words'

/* Functions, and the parts around them */

/** The names a function gives to what it’s given. Types and starting values are left out. */
function namesOf(language: LanguageId, inputs: string): string[] {
  // In C, `(void)` means there’s nothing in the brackets.
  if (inputs.trim() === 'void') return []
  const namesFirst = language === 'python' || language === 'javascript'
  return split(inputs).map((input) => {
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

/** Python gives a command in a class the thing it belongs to, all by itself. */
const isItself = (input: string | undefined) => input === 'self' || input === 'cls'

/** A made-up call, for a command that nothing calls yet. */
function likelyCall(line: Line, name: string, given: string[], owner: string, isSetUp: boolean) {
  const inputs = `(${given.join(', ')})`
  if (!owner) return `${/^(javascript|python)$/.test(line.language) && line.owner ? `${line.owner}.` : ''}${name}${inputs}`
  if (!isSetUp) return `${owner.toLowerCase()}.${name}${inputs}`
  return line.language === 'python' ? `${owner}${inputs}` : line.language === 'cpp' ? `${owner} ${owner.toLowerCase()}${inputs}` : `new ${owner}${inputs}`
}

export const makeCommand: Sketch = (line) => {
  const name = line.hole('name')
  const all = namesOf(line.language, line.hole('inputs'))
  const itself = line.language === 'python' && line.owner && isItself(all[0]) ? all[0]! : ''
  const inputs = itself ? all.slice(1) : all
  // The class whose things can do this. A `static` command stands on its own.
  const owner = (line.language !== 'python' || itself) && !/\bstatic\b/.test(line.lead) ? line.owner : ''
  const isSetUp = !!owner && ['__init__', 'constructor', owner].includes(name)
  const drawn = inputs.slice(0, 3)
  const real = line.callOf(isSetUp ? owner : name)
  const values = real ? split(/\((.*)\)$/.exec(real)?.[1] ?? '') : []
  const given = drawn.map((input, index) => values[index] || line.value(input) || '…')
  const call = real ?? likelyCall(line, name, given, owner, isSetUp)
  const end = line.pieces.length - 1
  const [answer, inline] = [line.hole('answer'), doneInline(line)]
  // `Dog(string n) : name(n) {`
  const first = line.hole('first')
  // JavaScript’s `get size() {` runs without any brackets.
  const quiet = /^(get|set)$/.exec(line.lead)?.[0]
  const bracket = line.pieces.some(({ slot, text }) => slot === null && text.includes('(')) ? ['('] : []
  const type = line.lead.replace(/\b(public|private|protected|internal|static|override|virtual|abstract|function|def|async|const|let|var|export|default|get|set)\b/g, '').replace(/\s+/g, ' ').trim()
  const isEmpty = type === 'void'
  const kind = comesOut.find(([pattern]) => pattern.test(type))?.[1]
  const half = Math.max(156, widthOf(fit(name, 12)) + 30, drawn.length * 72) / 2
  const gap = (half * 2) / (drawn.length || 1)
  const out = !real && given.length === 2 && !given.includes('…') ? answerTo(line, `${given[0]} * ${given[1]}`) : '…'
  const waysIn: Seg[] = !inputs.length
    ? itself
      ? say`${itself} is the ${owner} itself. You don’t put it in. Python does that.`
      : ['The brackets are empty, so there’s nothing to put into it.']
    : [
        ...(inputs.length === 1 ? say`${inputs[0]!} is the way in. Whatever you put in gets that name inside.` : [...listed(drawn), ' are the ways in. Whatever you put in gets those names inside.']),
        ...(itself ? [' ', ...say`${itself} is the ${owner} itself.`] : []),
      ]
  return {
    still: 1,
    beats: [
      { on: ['name'], say: isSetUp ? say`This sets up each new ${owner} you make.` : owner ? say`This gives every ${owner} a machine called ${name}.` : say`This builds a machine called ${name}.` },
      { on: ['inputs', ...bracket], say: waysIn },
      answer
        ? { on: ['answer'], say: isEmpty ? say`What’s after the arrow is what it does: ${answer}. Nothing runs yet.` : say`What’s after the arrow is what comes out: ${answer}. Nothing runs yet.` }
        : first
        ? { on: ['first'], say: say`What’s after the colon gets it ready: ${first}. Nothing runs yet.` }
        : { on: [0, end], say: inline ? say`What it does is right there: ${inline}. Nothing runs yet.` : [`The lines inside ${isSetUp ? 'get it ready' : 'say what the machine does'}. Nothing runs yet.`] },
      { on: ['name'], say: quiet ? say`It runs when you ${plain(quiet === 'get' ? 'ask for' : 'put something in')} ${`${line.owner.toLowerCase()}.${name}`}.` : isSetUp ? say`It runs by itself when you make one: ${call}.` : say`It only runs when you call it: ${call}.` },
      ...(isEmpty ? [{ on: [0], say: say`${'void'} means nothing comes out. The machine just does its job.` }] : kind ? [{ on: [0], say: say`${type} means ${plain(kind)}.` }] : []),
    ],
    draw: (beat) => (
      <>
        <Move x={beat < 4 ? 172 + half : 172 + half + 62} y={161} hidden={beat < 4}>
          {isEmpty ? <path className="pen-line pen-open" d={rect(-20, -16, 40, 32, 9)} /> : <Card text={out} tone="pen" most={6} />}
        </Move>
        <Move x={172} y={beat < 0 ? 220 : 150} hidden={beat < 0}>
          {drawn.map((_, index) => (
            <Move key={index} x={-half + gap * (index + 0.5)} y={beat < 3 ? -124 : -18} hidden={beat !== 3} after={beat === 3 ? index * 250 : 0}>
              <Card text={given[index]!} tone="none" most={5} />
            </Move>
          ))}
          <Machine name={name} inputs={drawn} open={beat >= 1} turn={beat < 3 ? 0 : 360} working={beat >= 3} />
          {/* With nothing to put in, the top stays closed. */}
          {!drawn.length && (
            <Move y={beat < 1 ? -92 : -50} hidden={beat < 1}>
              <Drawn d={rect(-34, -6, 68, 12, 23)} tone="soft" />
              <path className="pen-line" d={ring(0, -12, 5, 3)} />
            </Move>
          )}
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
  // Python writes text with single quotes. Most people type the double ones.
  const gave = line.language === 'python' ? line.gave.replace(/'([^'"\\]*)'/g, '"$1"') : line.gave
  const answer = answerTo(line, value) || gave || '…'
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

/** The tools whose names go in front of a command, as in `random.choice(names)`. */
const isTool = (owner: string) => /^[A-Z]/.test(owner) || owner in tools

/** `greet("Ana")`: the program goes into a command, and comes back. */
export const call: Sketch = (line) => {
  const [, before = '', name = ''] = /^(?:(.*)(?:\.|->|::))?(.*)$/.exec(line.hole('name'))!
  const owner = before.replace(/^this\.|^self\./, '')
  const given = split(line.hole('inputs'))
  const drawn = given.slice(0, 3)
  const made = line.inputs(name)
  const inside = made === null ? [] : namesOf(line.language, made).filter((input) => !isItself(input))
  const isGoodbye = /^((sys|process|System|Environment)\.)?(exit|quit|Exit)$/.test(line.hole('name'))
  // “Run `greet("Ana")`” says nothing that the picture doesn’t.
  // And what’s said about `Collections.sort(names)` shouldn’t be about `Collections`.
  const told = line.says.filter(([first, ...more]) => first !== 'Run ' && !(isTool(owner) && more.some((seg) => typeof seg !== 'string' && seg.code === owner)))
  const half = drawn.length > 2 ? 108 : 78
  const x = 366 - half
  const gap = (half * 2) / (drawn.length || 1)
  const way = road([74, -14], [74, 112], [x - half + 30, 112], [x - half + 30, 176], [74, 176], [74, 256])
  const tag = widthOf(fit(owner, 14)) + 20
  const last = line.pieces.length - 1
  const who: Seg[] = name === 'super'
    ? say`This class is built on another one. ${'super'} sets up that part.`
    : !owner
    ? made === null
      ? say`${name} is a command. This line tells it to run.`
      : say`This line calls ${name}, the machine you made.`
    : made !== null
      ? say`This line tells ${owner} to run ${name}.`
      : isTool(owner)
        ? say`${name} is one of the tools in ${owner}. This line runs it.`
        : say`The dot means that ${name} works on ${owner}.`
  return {
    still: 2,
    beats: [
      { on: ['name'], say: who },
      {
        on: ['inputs', '('],
        say: !given.length ? ['The brackets are empty, so nothing goes in.'] : given.length > 1 ? [...listed(given), ' go in, in that order.'] : inside[0] ? say`${given[0]!} goes in. Inside, it’s called ${inside[0]}.` : say`${given[0]!} goes in.`,
      },
      { on: ['name'], say: told.length ? told.flatMap((sentence, index) => [...(index ? [' '] : []), ...sentence]) : made === null ? ['The machine does its job.'] : ['The lines inside the machine run, from top to bottom.'] },
      { on: [last], say: isGoodbye ? ['The program ends here. Nothing below this line runs.'] : ['Then the program comes back to this line, and carries on below.'] },
    ],
    draw: (beat) => (
      <>
        <Road d={way.d} />
        <Marble road={way.d} at={beat < 0 ? 0 : beat < 2 ? way.at[1]! : beat < 3 ? way.at[2]! + 8 : way.at[4]! + 6} hidden={beat === 3 && isGoodbye} time={beat === 3 ? 1500 : 1100} />
        <Move x={x} y={146}>
          {drawn.map((input, index) => (
            <Move key={index} x={-half + gap * (index + 0.5)} y={beat < 1 ? -124 : beat < 2 ? -86 : -18} hidden={beat !== 1 && beat !== 2} after={beat === 1 ? index * 250 : 0} lingers={beat > 2}>
              <Card text={input} most={5} />
            </Move>
          ))}
          <Machine name={name} inputs={drawn.map((_, index) => inside[index] ?? '')} open={beat >= 0} turn={beat < 2 ? 0 : 360} working={beat === 2} />
          {owner && (
            <Move x={-tag / 2} y={beat < 0 ? 40 : 62} hidden={beat < 0}>
              <Tag text={owner} tone={beat === 0 ? 'pen' : 'none'} />
            </Move>
          )}
        </Move>
      </>
    ),
  }
}

export const start: Sketch = (line) => {
  const name = line.language === 'csharp' ? 'Main' : 'main'
  const end = line.pieces.length - 1
  const way = road([62, 58], [214, 58], [214, 136], [214, 214], [336, 214])
  return {
    still: 1,
    beats: [
      { on: [`${name}(`], say: say`When you press Run, the computer looks for ${name}. That’s the start.` },
      { on: [end], say: ['It goes in, and runs the lines inside from top to bottom.'] },
      { on: [end], say: ['When it gets to the closing brace, the program is over.'] },
    ],
    draw: (beat) => (
      <>
        <Road d={way.d} />
        <Move x={62} y={beat < 0 ? 20 : 58} hidden={beat < 0}>
          <Flag text={name} />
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
  System: ['Console.WriteLine', 'Math.Max'],
  'System.Collections.Generic': ['List', 'Dictionary'],
}

/** What a toolkit gives you, by the names this program can use. */
function toolsFrom(line: Line, name: string): { inside: string[]; on: string } {
  if (line.language === 'java') return { inside: [name.split('.').at(-1)!.replace('*', '…')], on: 'toolkit' }
  // `import random as r` makes it `r.choice`.
  const short = line.hole('short')
  if (short) return { inside: (tools[name] ?? [`${name}.…`]).map((tool) => tool.replace(/^\w+/, short)), on: 'short' }
  const wanted = line.hole('tools') || line.hole('name').replace(/^\{|\}$/g, '')
  if (wanted) return { inside: split(wanted).map((tool) => tool.replace(/^.*\sas\s+/, '').replace('*', '…')), on: line.hole('tools') ? 'tools' : 'name' }
  return { inside: tools[name] ?? ['…'], on: 'toolkit' }
}

export const toolkit: Sketch = (line) => {
  const name = unquoted(line.hole('toolkit'))
  const { inside: every, on } = toolsFrom(line, name)
  const inside = every.slice(0, 2)
  const isKnown = inside.length > 0 && !inside[0]!.includes('…')
  const label = line.language === 'java' && isKnown ? inside[0]! : name
  const comesAlong = name in tools || /^(java|System)\b/.test(name)
  return {
    beats: [
      { on: ['toolkit'], say: /^\.|\.h$/.test(name) && !comesAlong ? say`${name} is another file, with code you can use here.` : comesAlong ? say`${name} is a toolbox that comes with ${plain({ python: 'Python', javascript: 'JavaScript', java: 'Java', c: 'C', cpp: 'C++', csharp: 'C#' }[line.language])}.` : say`${name} is a toolbox: code that somebody has already written.` },
      { on: [0], say: say`${line.lead === 'from' ? 'import' : line.lead || 'import'} opens it for your program.` },
      { on: [on], say: !isKnown ? ['Now you can use what’s in it.'] : on === 'toolkit' ? ['Now you can use what’s in it, like ', ...listed(inside), '.'] : on === 'short' ? ['You use its short name from now on, like ', ...listed(inside), '.'] : ['Now you can use ', ...listed(every), '.'] },
    ],
    draw: (beat) => (
      <Move x={200} y={beat < 0 ? 60 : 146} hidden={beat < 0}>
        <Toolbox name={label} open={beat >= 1}>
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

/** `class Puppy(Dog):`, `class Puppy extends Dog {` and `class Puppy : Dog {` all build on another plan. */
const classIn = (text: string) => {
  const [, name = text, parent] = /^([\w$]+)(?:\s*\(|\s+extends\s|\s*:)?\s*(?:public\s+)?([\w$.]+)?/.exec(text) ?? []
  return { name, parent }
}

/** The class that a whole program sits in, in Java and C#. */
export const wrapProgram: Sketch = (line) => {
  const { name } = classIn(line.hole('Name'))
  const isJava = line.language === 'java'
  const hasFile = isJava && line.lead.includes('public')
  return {
    beats: [
      { on: ['Name'], say: say`In ${plain(isJava ? 'Java' : 'C#')}, everything lives inside a class. This one is called ${name}.` },
      { on: [line.pieces.length - 1], say: ['Whatever is between its braces belongs to it.'] },
      ...(hasFile ? [{ on: ['Name'], say: say`Its file has to have the same name: ${`${name}.java`}.` }] : []),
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

export const kindOfThing: Sketch = (line) => {
  const { name, parent } = classIn(line.hole('Name'))
  const end = line.pieces.length - 1
  if (line.language === 'java' && line.lead.includes('public')) return wrapProgram(line)
  const isStruct = line.lead.includes('struct')
  const isPython = line.language === 'python'
  const made = isPython ? `${name}()` : line.language === 'c' ? `struct ${name} mine;` : line.language === 'cpp' ? `${name} mine;` : `new ${name}()`
  return {
    beats: [
      { on: ['Name'], say: parent ? say`${name} is a plan for a kind of thing. It starts with everything ${plain(anOrA(parent))} ${parent} has.` : say`${name} is a plan for a kind of thing. It isn’t a thing yet.` },
      { on: [end], say: isStruct ? ['Between the braces go the boxes each one will have.'] : [`${isPython ? 'The lines inside say' : 'Between the braces goes'} what each one has, and what it can do.`] },
      { on: ['Name'], say: say`Then you can make as many as you like from the one plan, each with ${made}.` },
    ],
    draw: (beat) => (
      <>
        <Move x={beat < 2 ? 200 : 118} y={beat < 0 ? 60 : 122} hidden={beat < 0}>
          <Plan name={name} isFilled={beat >= 1} />
          {parent && (
            <Move x={-widthOf(fit(parent, 14)) / 2 - 10} y={100}>
              <Tag text={parent} tone="soft" />
            </Move>
          )}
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
function Thing({ name, tone = 'pen', isFilled = false }: { name: string; tone?: 'pen' | 'none'; isFilled?: boolean }) {
  return (
    <>
      <Drawn d={rect(-58, -36, 116, 74, 12)} tone={tone} />
      <Code y={-16} size={15}>{fit(name, 11)}</Code>
      <Move hidden={isFilled} after={isFilled ? 450 : 0}>
        <Drawn d={rect(-42, 0, 38, 24, 13)} off={0} />
      </Move>
      <Drawn d={rect(6, 0, 38, 24, 14)} off={0} />
    </>
  )
}

export const makeOne: Sketch = (line) => {
  const [name, inputs] = [line.hole('name'), split(line.hole('inputs'))]
  // C++ and Python can do without the word `new`.
  const maker = line.pieces.findIndex(({ slot, text }) => slot === null && text.startsWith('new '))
  const on = maker < 0 ? Math.max(0, line.pieces.findIndex(({ slot, text }) => slot === null && /^\w+\($/.test(text))) : maker
  const type = /^(?:new\s+)?(\w+)/.exec(line.pieces[on]!.text)?.[1] ?? ''
  return {
    still: 2,
    beats: [
      { on: [on], say: maker < 0 ? say`${type} is the plan, and this line makes a new thing from it.` : say`${type} is the plan, and ${`new ${type}`} makes a new thing from it.` },
      { on: [on, 'inputs'], say: inputs.length ? [...say`${inputs[0]!} goes in while it’s being made.`] : ['The brackets are empty, so it’s made without anything extra.'] },
      { on: ['name'], say: say`You name the new one ${name}. The plan stays, ready for the next one.` },
    ],
    draw: (beat) => (
      <>
        <Move x={112} y={126}>
          <Plan name={type} isFilled />
        </Move>
        <Move x={beat < 0 ? 112 : 298} y={126} scale={beat < 0 ? 0.7 : 1} hidden={beat < 0}>
          <Thing name={type} tone={beat < 2 ? 'none' : 'pen'} isFilled={beat >= 1 && inputs.length > 0} />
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
