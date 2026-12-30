import { type Line, plain, say, upFront } from './line'
import { rect } from './pen'
import type { Beat, Sketch } from './scene'
import { answerTo, work } from './sums'
import { Arrow, Card, cardWidth, Code, Crate, Cross, Drawn, Lock, Move, Note, type Place, placeWidth, roomFor, Row, Tag, widthOf } from './things'
import { anOrA, fit, isName, isNumber, isText, split } from './words'

/* Making a box, and changing what's in it */

const holds: [RegExp, string][] = [
  [/^((unsigned|signed|long|short|int|byte|uint|size_t)\s*)+$/, 'whole numbers'],
  [/^(float|double|decimal)$/, 'numbers with a decimal point'],
  [/^char$/, 'one letter'],
  [/^bool(ean)?$/, 'true or false'],
  [/^string$/i, 'text'],
]

/** Takes `public static final int` apart: the type itself, and the word that locks the box. */
function typeOf(lead: string) {
  const type = lead.replace(/\b(public|private|protected|static|final|const|readonly)\b/g, '').replace(/\[\]|[*?]/g, '').trim()
  return { type, kind: holds.find(([pattern]) => pattern.test(type))?.[1], lock: /\b(final|const|readonly)\b/.exec(lead)?.[0] ?? '' }
}

/** `self.name` in Python, and `this.name` everywhere else. */
const isItsOwn = (name: string) => /^(self|this)(\.|->)/.test(name)
const itsOwn = ({ owner }: Line, name: string) => (owner ? say`${name} is a box that this ${owner} keeps for itself.` : say`${name} is a box that this thing keeps for itself.`)

function newBox(line: Line, name: string): Beat {
  const { language, lead } = line
  const { type, kind, lock } = typeOf(lead)
  if (isItsOwn(name)) return { on: ['name'], say: itsOwn(line, name) }
  if (!lead) return { on: ['name'], say: say`${name} is the name on the box. If there isn’t one called that yet, Python makes it.` }
  const on = [0, 'name']
  if (language === 'javascript') return { on, say: say`${lead} makes a new box, and you name it ${name}.` }
  if (kind) return { on, say: say`${type} makes a box for ${plain(kind)}, and you name it ${name}.` }
  if (/^(var|auto)?$/.test(type)) return { on, say: say`${type || lock} makes a box and works out what kind it is. You name it ${name}.` }
  return { on, say: say`This makes a box for ${plain(anOrA(type))} ${type}, and you name it ${name}.` }
}

/** Whether some code is already a value, or has to be worked out first. */
const isPlain = (code: string) => isNumber(code) || isText(code) || /^(true|false|none|null|'.')$/i.test(code)
/** Whether a value can be written down. A thing that a class made can’t. */
const isShown = (value: string) => isPlain(value) || /^[[{(]/.test(value)

/** The step before `=`, for anything that isn’t a plain value yet. */
function workingOut(line: Line, name: string, value: string): { answer: string; beats: Beat[] } {
  if (isPlain(value)) return { answer: value, beats: [] }
  const answer = answerTo(line, value) || [line.becomes(name)].find(isShown)
  const told = fit(answer ?? '', 24)
  if (isName(value)) return { answer: answer ?? '…', beats: [{ on: ['value'], say: told ? say`It looks in ${value}, and copies what’s there: ${told}.` : say`It looks in ${value}, and copies what’s there.` }] }
  return { answer: answer ?? '…', beats: [{ on: ['value'], say: told ? say`It works out ${value} first. That’s ${told}.` : say`It works out ${value} first.` }] }
}

/** A sum that turns into its answer. */
function Turning({ from, to, isDone, tone }: { from: string; to: string; isDone: boolean; tone: 'pen' | 'none' }) {
  if (from === to) return <Card text={to} tone={tone} />
  return (
    <>
      <Move scale={isDone ? 0.6 : 1} hidden={isDone}>
        <Card text={from} most={14} />
      </Move>
      <Move scale={isDone ? 1 : 0.6} hidden={!isDone}>
        <Card text={to} tone={tone} />
      </Move>
    </>
  )
}

export const store: Sketch = (line) => {
  const [name, value] = [line.hole('name'), line.hole('value') || line.hole(1)]
  // C++ also has `int age{9};`, without the `=`.
  const mark = line.pieces.some(({ slot, text }) => slot === null && text === '{') ? '{' : '='
  const { lock } = typeOf(line.lead)
  const { answer, beats } = workingOut(line, name, value)
  // Which beat drops the value in the box, and the one after that.
  const inside = 1 + beats.length
  const after = inside + 1
  const isKnown = answer !== '…'
  const told = fit(answer, 24)
  const label = widthOf(fit(name))
  const half = Math.max(roomFor(answer), label + 26) / 2
  // A wide box moves over, to leave room for what comes after it.
  const x = half > 60 ? half + 28 : 134
  const means = 388 - Math.max(cardWidth(answer), label) / 2
  return {
    still: inside,
    beats: [
      newBox(line, name),
      ...beats,
      { on: [mark, ...(beats.length ? [] : ['value'])], say: isKnown ? say`${mark === '{' ? '{ }' : '='} puts ${told} inside.` : say`${mark === '{' ? '{ }' : '='} puts the answer inside.` },
      lock
        ? { on: [0], say: say`${lock} locks the box. Trying to put something else in it later is an error.` }
        : { on: ['name'], say: isKnown ? say`From now on, ${name} means ${told}, until you put something else in it.` : say`From now on, ${name} means that, until you put something else in it.` },
    ],
    draw: (beat) => (
      <>
        <Move x={x} y={beat < 0 ? 70 : 134} hidden={beat < 0}>
          <Crate name={name} least={half * 2}>
            <Move toss x={beat < inside ? 298 - x : 0} y={beat < inside ? -90 : -14}>
              <Turning from={value} to={answer} isDone={beat >= 1} tone={beat <= inside ? 'pen' : 'none'} />
            </Move>
          </Crate>
          {lock && (
            <Move y={beat < after ? 96 : 68} hidden={beat < after}>
              <Lock />
            </Move>
          )}
        </Move>
        {lock ? (
          <Move x={beat < after ? 340 : 306} y={beat < after ? 40 : 88} turn={beat < after ? 0 : 14} hidden={beat < after} after={300}>
            <Card text="…" tone="soft" />
            <Move hidden={beat < after} after={700}>
              <Cross />
            </Move>
          </Move>
        ) : (
          <>
            <Arrow d={`M${x + half + 14} 160C${x + half + 28} 153 ${means - cardWidth(answer) / 2 - 24} 153 ${means - cardWidth(answer) / 2 - 12} 159`} tip={[means - cardWidth(answer) / 2 - 9, 161]} turn={20} drawn={beat >= after} />
            <Move x={beat < after ? x : means} y={beat < after ? 120 : 162} hidden={beat < after}>
              <Code y={-36}>{fit(name)}</Code>
              <Card text={answer} tone="pen" />
            </Move>
          </>
        )}
      </>
    ),
  }
}

export const text: Sketch = (line) => {
  const [name, value] = [line.hole('name'), line.hole(1)]
  const { type } = typeOf(line.lead)
  // `\n` is one letter, even though it’s typed with two.
  const letters = isText(value) ? (value.slice(1, -1).match(/\\.|./gu) ?? []) : ['…']
  const tiles = letters.length > 6 ? [...letters.slice(0, 5), '…'] : letters
  const inC = line.language === 'c'
  const brackets = line.pieces.find((piece) => piece.slot === null && piece.text.startsWith('['))?.text ?? '[]'
  const places = brackets.slice(1, -1).trim()
  const wide = tiles.length * 25
  const end = inC ? 26 : 0
  return {
    beats: [
      { on: [0, 'name'], say: say`${type} makes a box for ${plain(inC ? 'letters' : 'text')}, and you name it ${name}.` },
      { on: ['"text"'], say: ['The double quotes mean: exactly these letters.'] },
      { on: ['='], say: say`${'='} puts them in the box together.` },
      ...(inC
        ? [
            {
              on: ['['],
              say: brackets === '[]' ? say`${'[]'} makes the box just long enough, with one hidden mark to show where the text ends.` : isNumber(places) ? say`${brackets} makes room for ${places} letters. One of them is a hidden mark that shows where the text ends.` : ['One hidden mark goes in as well, to show where the text ends.'],
            },
          ]
        : []),
    ],
    draw: (beat) => (
      <Move x={beat < 2 ? 134 : 200} y={beat < 0 ? 70 : 142} hidden={beat < 0}>
        <Crate name={name} least={Math.max(104, (wide + end) * 0.8 + 50)}>
          <Move toss x={beat < 2 ? 140 : beat < 3 ? 0 : -end * 0.4} y={beat < 2 ? -90 : -15} scale={beat < 2 ? 1 : 0.8} hidden={beat < 1}>
            {tiles.map((letter, index) => (
              <Move key={index} x={(index - (tiles.length - 1) / 2) * 25} after={beat === 1 ? index * 90 : 0} y={beat < 1 ? -16 : 0}>
                <Drawn d={rect(-12, -16, 24, 32, index + 2)} tone="pen" off={2} />
                <Code>{letter}</Code>
              </Move>
            ))}
            <Move x={-wide / 2 - 11} y={-6} hidden={beat >= 2}>
              <Code size={26}>“</Code>
            </Move>
            <Move x={wide / 2 + 11} y={-6} hidden={beat >= 2}>
              <Code size={26}>”</Code>
            </Move>
            <Move x={wide / 2 + (beat < 3 ? 30 : 12)} hidden={beat < 3}>
              <Drawn d={rect(-9, -16, 18, 32, 9)} tone="soft" off={2} />
              <Code size={12}>\0</Code>
            </Move>
          </Move>
        </Crate>
      </Move>
    ),
  }
}

/** What a box holds before anything has been put in it. */
function atFirst({ language, lead }: Line): { say: Beat['say']; inside: string; isReady?: boolean } {
  const { type, kind } = typeOf(lead)
  if (language === 'javascript') return { say: say`Nothing has been put in it yet, so all it says is ${'undefined'}.`, inside: 'undefined' }
  if (language === 'java' || language === 'csharp') return { say: ['There’s no value in it yet.'], inside: '' }
  if (language === 'cpp' && type === 'string') return { say: ['It’s ready, but there are no letters in it yet.'], inside: '""', isReady: true }
  if (language === 'cpp' && !kind) return { say: say`There’s a new ${type} in it, ready to use.`, inside: type, isReady: true }
  return { say: ['There’s no value yet, so what’s in it is leftover junk.'], inside: '?' }
}

export const empty: Sketch = (line) => {
  const name = line.hole('name')
  const { say: first, inside, isReady } = atFirst(line)
  return {
    beats: [
      newBox(line, name),
      { on: [line.pieces.length - 1], say: first },
      { on: ['name'], say: isReady ? say`Now you can put something else in ${name}.` : say`Put something in ${name} before you use it.` },
    ],
    draw: (beat) => (
      <>
        <Move x={200} y={beat < 0 ? 70 : 134} hidden={beat < 0}>
          <Crate name={name} least={roomFor(inside)}>
            <Move y={beat < 1 ? 14 : -14} hidden={beat < 1} turn={beat < 1 || isReady ? 0 : -6}>
              {inside ? <Card text={inside} tone="soft" /> : <path className="pen-line pen-open" d={rect(-24, -16, 48, 32, 4)} />}
            </Move>
          </Crate>
        </Move>
        <Arrow d="M200 30V72" tip={[200, 76]} turn={90} drawn={beat >= 2} />
      </>
    ),
  }
}

export const set: Sketch = (line) => {
  const [name, value] = [line.hole('name'), line.hole('value')]
  if (isItsOwn(name)) return store(line)
  const old = [line.inside(name)].find(isShown) ?? (isNumber(value) ? (value === '10' ? '5' : '10') : '…')
  const { answer, beats } = workingOut(line, name, value)
  const out = 1 + beats.length
  return {
    beats: [
      { on: ['name'], say: say`${name} is a box you already have, with something in it.` },
      ...beats,
      { on: ['='], say: say`${'='} throws out what was there…` },
      { on: beats.length ? ['='] : ['value'], say: answer === '…' ? ['…and puts the answer in instead. The old value is gone.'] : say`…and puts ${fit(answer, 24)} in instead. The old value is gone.` },
    ],
    draw: (beat) => (
      <Move x={200} y={140}>
        <Crate name={name} least={roomFor(old, answer)}>
          <Move toss x={beat < out ? 0 : -140} y={beat < out ? -14 : -72} turn={beat < out ? 0 : -24} hidden={beat > out}>
            <Card text={old} tone="soft" />
          </Move>
          <Move toss x={beat <= out ? 110 : 0} y={beat <= out ? -96 : -14} hidden={beat < 0}>
            <Turning from={value} to={answer} isDone={beat >= 1} tone="pen" />
          </Move>
        </Crate>
      </Move>
    ),
  }
}

const jobs: Record<string, string> = {
  '+': 'adds',
  '-': 'takes away',
  '*': 'multiplies it by',
  '/': 'divides it by',
  '%': 'keeps what’s left over from dividing by',
}

/** A value to start from, and what comes out. */
function workOut(line: Line, sign: string, amount: string): [old: string, answer: string] {
  const name = line.hole('name')
  const [before, after] = [line.value(name), line.becomes(name)]
  if (before && isPlain(after)) return [before, after]
  const added = isText(amount) ? amount : line.value(amount)
  if (isText(added) && sign === '+') {
    const old = isText(before) ? before : '"Hi"'
    return [old, `${old.slice(0, -1)}${added.slice(1)}`]
  }
  const by = isNumber(amount) ? amount : added
  const old = isNumber(before) ? before : sign === '/' && Number(by) ? String(Number(by) * 2) : '10'
  return [old, work(line.language, old, sign, by) || `${old} ${sign} ${amount}`]
}

function changing(line: Line, sign: string, mark: string, amount: string, amountOn: Beat['on']): ReturnType<Sketch> {
  const name = line.hole('name')
  const [old, answer] = workOut(line, sign, amount)
  const known = isNumber(amount) || isText(amount)
  const added = line.value(amount)
  const worked = !answer.includes(' ') || isText(answer)
  // The start is only a guess if nothing in the program says what it is.
  const isGuess = !line.value(name) || !(line.source(name) || line.becomes(name))
  return {
    beats: [
      { on: ['name'], say: [isGuess ? 'Say ' : upFront(line, [name]), ...say`${name} holds ${fit(old, 24)}.`].filter(Boolean) },
      { on: amountOn, say: known ? say`${mark} takes it out and ${plain(jobs[sign]!)} ${amount}.` : added ? say`${mark} takes it out and ${plain(jobs[sign]!)} what’s in ${amount}, which is ${fit(added, 24)}.` : say`${mark} takes it out and ${plain(jobs[sign]!)} what’s in ${amount}.` },
      { on: ['name'], say: worked ? say`The answer, ${fit(answer, 24)}, goes back in the same box.` : say`The answer goes back in ${name}, in place of the old value.` },
    ],
    draw: (beat) => (
      <Move x={136} y={142}>
        <Crate name={name} least={roomFor(old, answer)}>
          <Move toss x={beat < 1 ? 0 : 60} y={beat < 1 ? -14 : -86} hidden={beat >= 2}>
            <Card text={old} />
          </Move>
          <Move x={beat < 1 ? 188 : beat < 2 ? 166 : 110} y={-86} hidden={beat < 0 || beat >= 2}>
            <Move x={-Math.max(38, widthOf(fit(amount, 8)) + 20) / 2 - 22} hidden={beat < 1}>
              <Code size={24}>{sign === '*' ? '×' : sign === '/' ? '÷' : sign}</Code>
            </Move>
            <Card text={amount} tone="pen" most={8} />
          </Move>
          <Move toss x={beat < 2 ? 112 : 0} y={beat < 2 ? -86 : -14} hidden={beat < 2}>
            <Card text={answer} tone="pen" />
          </Move>
        </Crate>
      </Move>
    ),
  }
}

export const change: Sketch = (line) => {
  const mark = line.pieces[1]?.text ?? '+='
  return changing(line, mark[0] && mark[0] in jobs ? mark[0] : '+', mark, line.hole('amount'), [1, 'amount'])
}

export const increment: Sketch = (line) => {
  // `score++` and `++score` do the same thing here.
  const at = line.pieces.findIndex(({ slot, text }) => slot === null && /^(\+\+|--)$/.test(text))
  const mark = line.pieces[at]?.text ?? '++'
  return changing(line, mark[0]!, mark, '1', [at])
}

/* Lists */

/** Where a name goes, just above the left end of a row. */
const above = (count: number, width: number) => 200 - (count * width) / 2

/** At most four things are drawn, then dots. */
const few = (items: string[], most = 4) => (items.length > most ? [...items.slice(0, most - 1), '…'] : items)

export const list: Sketch = (line) => {
  const name = line.hole('name')
  const items = split(line.hole('items'))
  const drawn = few(items)
  const width = placeWidth(drawn)
  if (!items.length) {
    const marks = line.pieces.some(({ slot, text }) => slot === null && text.includes('{')) ? '{}' : '[]'
    return {
      beats: [
        { on: ['name'], say: say`${name} is a list: a row of places, side by side.` },
        { on: ['='], say: ['There’s nothing between the brackets, so it starts empty.'] },
        // Everywhere else, a list stays as long as it is.
        ...(line.language === 'python' || line.language === 'javascript' ? [{ on: ['name'], say: ['It gets longer each time you add something.'] }] : []),
      ],
      draw: (beat) => <Growing name={name} beat={beat} marks={marks} />,
    }
  }
  return {
    beats: [
      { on: ['name'], say: say`${name} is a list: a row of places, side by side.` },
      { on: ['items'], say: ['Each thing gets a place of its own, in the order you write them.'] },
      { on: ['name'], say: say`Places are counted from 0, so ${`${name}[0]`} is ${items[0]!}.` },
    ],
    draw: (beat) => (
      <>
        <Move x={above(drawn.length, width)} y={78} hidden={beat < 0}>
          <Tag text={name} />
        </Move>
        <g transform="translate(200 130)">
          <Row
            width={width}
            numbers={beat >= 2}
            places={drawn.map((item, index): Place => ({ text: item, missing: beat < 0, from: beat < 1 ? [30, -120] : undefined, after: beat === 1 ? index * 350 : beat < 1 ? index * 120 : 0, tone: beat < 2 ? 'none' : index ? 'none' : 'pen' }))}
          />
        </g>
      </>
    ),
  }
}

/** An empty list with room to grow. */
function Growing({ name, beat, type, marks = '' }: { name: string; beat: number; type?: string; marks?: string }) {
  return (
    <>
      <Move x={92} y={78} hidden={beat < 0}>
        <Tag text={name} />
      </Move>
      {type && (
        <Move x={beat < 1 ? 330 : 308 - widthOf(fit(type, 10)) - 20} y={78} hidden={beat < 1}>
          <Tag text={type} tone="soft" />
        </Move>
      )}
      <g transform="translate(200 130)">
        <Row width={72} places={[0, 1, 2].map((index): Place => ({ text: '', open: true, missing: index > 0 ? beat < 2 : beat < 0, after: index * 250 }))} />
      </g>
      {[...marks].map((mark, index) => (
        <Move key={mark} x={index ? (beat < 2 ? 178 : 322) : 78} y={beat < 1 ? 100 : 140} hidden={beat < 1}>
          <Code size={38}>{mark}</Code>
        </Move>
      ))}
      <Arrow d="M112 178C160 190 240 190 284 178" tip={[288, 177]} turn={-14} drawn={beat >= 2} />
    </>
  )
}

export const growing: Sketch = (line) => {
  const [name, type] = [line.hole('name'), line.hole('Type')]
  const items = split(line.hole('items'))
  const drawn = few(items, 3)
  const width = placeWidth(drawn)
  return {
    beats: [
      { on: ['name'], say: items.length ? say`${name} is a list that starts with ${items.length} ${plain(items.length === 1 ? 'thing' : 'things')} in it.` : say`${name} is a new list, with nothing in it.` },
      { on: ['Type'], say: say`It holds ${type}, so that’s all you can put in it.` },
      { on: ['name'], say: ['It has no fixed size. It gets longer each time you add something.'] },
    ],
    draw: (beat) =>
      items.length ? (
        <>
          <Move x={above(drawn.length + 1, width)} y={78} hidden={beat < 0}>
            <Tag text={name} />
          </Move>
          <g transform="translate(200 130)">
            <Row width={width} places={[...drawn.map((item, index): Place => ({ text: item, missing: beat < 0, after: index * 120, tone: beat === 1 ? 'pen' : 'none' })), { text: '', open: true, missing: beat < 2 }]} />
          </g>
        </>
      ) : (
        <Growing name={name} type={type} beat={beat} />
      ),
  }
}

export const space: Sketch = (line) => {
  const [name, size] = [line.hole('name'), line.hole('size')]
  const { type } = typeOf(line.lead)
  const count = isNumber(size) ? Math.floor(Number(size)) : 0
  const fills = line.language === 'java' || line.language === 'csharp'
  const start = /^bool/.test(type) ? 'false' : /^string$/i.test(type) ? 'null' : '0'
  const isLetters = type === 'char' && !fills
  const drawn = count > 0 && count <= 6 ? count : 5
  return {
    beats: [
      { on: ['name', 'size'], say: say`This makes room for ${size} ${plain(isLetters ? 'letters' : 'things')} in a row, called ${name}.` },
      fills
        ? { on: ['new'], say: say`Nothing has been put in yet, so each place holds ${start}.` }
        : isLetters
          ? { on: ['size'], say: count > 1 ? say`The text can have ${count - 1} letters. The last place is for a hidden mark that ends it.` : ['Keep one place free for the hidden mark that ends the text.'] }
          : { on: ['name'], say: ['What’s in them is leftover junk until you fill them.'] },
      { on: ['size'], say: count > 0 ? say`They’re counted from 0, so the last one is ${`${name}[${count - 1}]`}, not ${`${name}[${count}]`}.` : say`They’re counted from 0, so the last one is ${`${name}[${size} - 1]`}.` },
    ],
    draw: (beat) => {
      const places = Array.from({ length: drawn }, (_, index): Place => {
        const isLast = index === drawn - 1
        const isDots = index === drawn - 2 && count > 6
        const inside = isDots ? '…' : fills ? start : isLetters ? (isLast ? '\\0' : '') : '?'
        return { text: inside, missing: beat < 0, after: beat < 1 ? index * 110 : 0, from: beat < 1 ? [0, -40] : undefined, tone: isLast && (beat >= 2 || (beat === 1 && isLetters)) ? 'pen' : 'none' }
      })
      const width = start === 'false' ? 66 : 52
      return (
        <>
          <Move x={above(drawn, width)} y={78} hidden={beat < 0}>
            <Tag text={name} />
          </Move>
          <g transform="translate(200 130)">
            <Row width={width} places={places} numbers={beat >= 2 && count <= 6} />
            {count > 6 && [0, 1, 2, count - 1].map((number, index) => (
              <Move key={index} x={(index === 3 ? 2 : index - 2) * width} y={34} hidden={beat < 2}>
                <Note>{String(number)}</Note>
              </Move>
            ))}
          </g>
        </>
      )
    },
  }
}

export const append: Sketch = (line) => {
  const [name, code] = [line.hole('list'), line.hole('item')]
  // What it comes to is at the end of the list once the line has run.
  const last = isPlain(code) ? code : answerTo(line, code) || split(line.becomes(name).slice(1, -1)).at(-1)
  const item = last && last !== '…' ? last : code
  const word = /\w+/.exec(line.pieces[1]?.text ?? '')?.[0] ?? 'add'
  const before = few(line.items(name) ?? ['…', '…'], 3)
  const isFirst = !before.length
  const width = placeWidth([...before, item])
  return {
    beats: [
      { on: ['list'], say: isFirst ? say`${name} is a list you already have, with nothing in it yet.` : say`${name} is a list you already have.` },
      { on: [1, 'item'], say: item === code ? say`${word} makes a new place at the end, and puts ${item} in it.` : say`${word} makes a new place at the end, and puts ${code} in it. That’s ${fit(item, 24)}.` },
      { on: ['list'], say: isFirst ? ['Now the list has one thing in it.'] : ['The list is one longer now. Everything else stayed where it was.'] },
    ],
    draw: (beat) => (
      <>
        <Move x={above(before.length + 1, width)} y={82}>
          <Tag text={name} />
        </Move>
        <g transform="translate(200 134)">
          <Row
            width={width}
            numbers={beat >= 2}
            places={[...before.map((each): Place => ({ text: each })), { text: item, open: isFirst && beat < 1, missing: !isFirst && beat < 1, from: beat < 1 ? [20, -110] : undefined, tone: 'pen', after: beat === 1 ? 250 : 0 }]}
          />
        </g>
      </>
    ),
  }
}

export const item: Sketch = (line) => {
  const [name, position, value] = [line.hole('list'), line.hole('position'), line.hole('value')]
  if (isText(position) || line.isTable(name)) {
    return newRow(name, position, value, [
      { on: ['list'], say: say`${name} is a table you already have.` },
      { on: ['position', 'value'], say: say`This adds a row: look up ${position}, and you find ${value}.` },
      { on: ['position'], say: say`If ${position} was in the table already, its old value is replaced.` },
    ])
  }
  const at = /^[0-3]$/.test(position) ? Number(position) : 1
  const before = line.items(name) ?? []
  const items = Array.from({ length: Math.max(Math.min(before.length, 4) || 3, at + 1) }, (_, index) => before[index] ?? '…')
  const width = placeWidth([...items, value])
  const x = 200 + (at - (items.length - 1) / 2) * width
  return {
    beats: [
      { on: ['list'], say: say`${name} is a list. Its places are counted from 0.` },
      { on: ['position'], say: position === '0' ? say`${'[0]'} is the first place.` : isNumber(position) ? say`${`[${position}]`} is place ${position}, counting from 0.` : say`${`[${position}]`} is the place whose number is in ${position}.` },
      { on: ['=', 'value'], say: say`${'='} swaps what was there for ${value}. The other places stay the same.` },
    ],
    draw: (beat) => (
      <>
        <Move x={above(items.length, width)} y={76}>
          <Tag text={name} />
        </Move>
        <g transform="translate(200 128)">
          <Row width={width} numbers={beat >= 0 && at < 4 && (isNumber(position) ? Number(position) < 4 : false)} places={items.map((each, index): Place => ({ text: index === at && beat >= 2 ? '' : each, tone: index === at && beat >= 1 ? 'pen' : 'none' }))} />
        </g>
        <Move toss x={beat < 2 ? 350 : x} y={beat < 2 ? 40 : 128} hidden={beat < 0}>
          <Card text={value} tone={beat < 2 ? 'none' : 'pen'} most={7} />
        </Move>
        <Move x={x} y={beat < 1 ? 214 : 196} hidden={beat < 1}>
          <Arrow d="M0 18V-10" tip={[0, -14]} turn={-90} drawn={beat >= 1} />
          <Note y={30}>{fit(`[${position}]`, 12)}</Note>
        </Move>
      </>
    ),
  }
}

/* Tables, and boxes that belong together */

function Table({ rows, beat, lit, left = 104, right = 96 }: { rows: { key: string; value: string; from?: number; away?: number }[]; beat: number; lit?: 'key' | 'value' | 'both'; left?: number; right?: number }) {
  return rows.map(({ key, value, from = 0, away = 0 }, index) => (
    <g key={index} transform={`translate(0 ${index * 38})`}>
      <Move x={beat < from ? away : 0} hidden={beat < from} after={index * 120}>
        <Drawn d={rect(-left, 0, left, 38, index + 4)} tone={lit === 'key' || lit === 'both' ? 'pen' : 'soft'} />
        <Code x={-left / 2} y={19}>{fit(key, 9)}</Code>
        <Drawn d={rect(0, 0, right, 38, index + 9)} tone={lit === 'value' || lit === 'both' ? 'pen' : 'none'} />
        <Code x={right / 2} y={19}>{fit(value, 8)}</Code>
      </Move>
    </g>
  ))
}

export const lookup: Sketch = (line) => {
  const name = line.hole('name')
  // Nothing between the braces in Python, or a language that says what kind of things go in it instead.
  const isBare = line.language === 'python' && !line.hole('key').replace(/[{}\s]/g, '')
  if (isBare || line.language !== 'python') {
    const [key, value] = isBare ? ['', ''] : [line.hole('Key'), line.hole('Value')]
    return {
      beats: [
        { on: ['name'], say: say`${name} is a table with two columns. It starts empty.` },
        { on: isBare ? ['key'] : ['Key'], say: isBare ? ['On the left goes what you look up, like a name.'] : say`On the left goes what you look up. It’s always ${key}.` },
        { on: isBare ? ['key'] : ['Value'], say: isBare ? ['On the right goes what you find there, like an age.'] : say`On the right goes what you find there. It’s always ${value}.` },
      ],
      draw: (beat) => (
        <>
          <Move x={96} y={46} hidden={beat < 0}>
            <Tag text={name} />
          </Move>
          <g transform="translate(204 86)">
            <Table beat={beat} lit={beat === 1 ? 'key' : beat === 2 ? 'value' : undefined} rows={[{ key: beat < 1 ? '' : key, value: beat < 2 ? '' : value }, { key: '', value: '' }, { key: '', value: '' }]} />
          </g>
        </>
      ),
    }
  }
  const pairs = split(`${line.hole('key')}: ${line.hole('value')}`).map((pair) => split(pair, ':'))
  const [key = '', value = ''] = pairs[0] ?? []
  const rows = pairs.slice(0, 3).map(([left = '', right = '']) => ({ key: left, value: right }))
  // Fewer rows sit lower, so they’re still in the middle.
  const spare = (3 - Math.max(1, rows.length)) * 14
  return {
    beats: [
      { on: ['name'], say: say`${name} is a table with two columns.` },
      { on: ['key'], say: say`On the left is what you look up, like ${key}.` },
      { on: ['value'], say: say`On the right is what you find there: ${split(value)[0] ?? value}.` },
      { on: ['name'], say: say`Ask for ${`${name}[${key}]`}, and you get ${value}.` },
    ],
    draw: (beat) => (
      <>
        <Move x={beat < 3 ? 96 : 40} y={46 + spare} hidden={beat < 0}>
          <Tag text={name} />
        </Move>
        <Move x={beat < 3 ? 204 : 148} y={86 + spare}>
          <Table beat={beat} lit={beat === 1 ? 'key' : beat === 2 ? 'value' : beat === 3 ? 'both' : undefined} rows={rows.map((row) => ({ key: beat < 1 ? '' : row.key, value: beat < 2 ? '' : row.value }))} />
        </Move>
        <g transform={`translate(0 ${spare})`}>
          <Arrow d="M252 106C268 100 284 100 296 105" tip={[300, 106]} turn={14} drawn={beat >= 3} />
          <Move x={beat < 3 ? 196 : 346} y={106} hidden={beat < 3}>
            <Card text={value} tone="pen" most={7} />
          </Move>
        </g>
      </>
    ),
  }
}

export const put: Sketch = (line) => {
  const [name, key, value] = [line.hole('table'), line.hole('key'), line.hole('value')]
  return newRow(name, key, value, [
    { on: ['table'], say: say`${name} is a table you already have.` },
    { on: [1, 'key', 'value'], say: say`${/\w+/.exec(line.pieces[1]!.text)?.[0] ?? 'put'} adds a row: look up ${key}, and you find ${value}.` },
    { on: ['key'], say: say`If ${key} was in the table already, its old value is replaced.` },
  ])
}

/** A table that gets one more row. */
function newRow(name: string, key: string, value: string, beats: Beat[]): ReturnType<Sketch> {
  return {
    beats,
    draw: (beat) => (
      <>
        <Move x={96} y={46}>
          <Tag text={name} />
        </Move>
        <g transform="translate(204 86)">
          <Table beat={beat} rows={[{ key: '…', value: '…' }]} />
          <g transform="translate(0 38)">
            <Table beat={beat} lit="both" rows={[{ key, value, from: 1, away: 150 }]} />
            <Move toss x={beat < 2 ? 50 : 144} y={beat < 2 ? 0 : 44} turn={beat < 2 ? 0 : 14} hidden={beat < 2}>
              <Card text="…" tone="soft" />
              <Cross />
            </Move>
          </g>
        </g>
      </>
    ),
  }
}

export const object: Sketch = (line) => {
  const name = line.hole('name')
  const fields = split(line.hole('items')).map((field): [string, string] => {
    const [key = field, ...rest] = split(field, ':')
    return [key, rest.join(': ') || key]
  })
  const drawn = fields.slice(0, 3)
  const width = Math.max(94, ...drawn.map(([key, value]) => Math.max(widthOf(fit(key, 8)), widthOf(fit(value, 8))) + 26))
  const [first] = fields
  return {
    beats: [
      { on: ['name'], say: say`${name} is one box with smaller boxes inside.` },
      { on: ['items'], say: first ? ['Each small box has its own name and its own value.'] : ['There are none in it yet.'] },
      ...(first ? [{ on: ['name'], say: say`A dot opens one of them: ${`${name}.${first[0]}`} is ${first[1]}.` }] : []),
    ],
    draw: (beat) => {
      const half = Math.max(150, drawn.length * width + 40) / 2
      return (
        <>
          <Move x={200 - half} y={48} hidden={beat < 0}>
            <Tag text={name} />
          </Move>
          <Move y={beat < 0 ? -30 : 0} hidden={beat < 0}>
            <Drawn d={rect(200 - half, 68, half * 2, 118, 5)} tone="soft" />
          </Move>
          {!first && (
            <Move x={200} y={beat < 1 ? 60 : 127} hidden={beat < 1}>
              <path className="pen-line pen-open" d={rect(-46, -24, 92, 48, 6)} />
            </Move>
          )}
          {drawn.map(([key, value], index) => (
            <Move key={index} toss x={200 + (index - (drawn.length - 1) / 2) * width} y={beat < 1 ? 10 : 136} hidden={beat < 1} after={beat === 1 ? index * 300 : 0}>
              <Note y={-32}>{fit(key, 10)}</Note>
              <Drawn d={rect(-width / 2 + 8, -18, width - 16, 38, index + 6)} tone={beat >= 2 && index === 0 ? 'pen' : 'none'} />
              <Code>{fit(value, 8)}</Code>
            </Move>
          ))}
        </>
      )
    },
  }
}

export const pointer: Sketch = (line) => {
  const [name, box] = [line.hole('name'), line.hole('box')]
  return {
    beats: [
      { on: ['box'], say: say`${box} is a box you already have.` },
      { on: [0, 'name'], say: say`The ${'*'} makes ${name} a different kind of box. It holds a place, not a value.` },
      { on: ['&'], say: say`${`&${box}`} means “where ${plain(box)} is”. So ${name} points at that box.` },
      { on: ['name'], say: say`${`*${name}`} follows the arrow, to use or change what’s in ${box}.` },
    ],
    draw: (beat) => (
      <>
        <Move x={294} y={beat < 0 ? 80 : 142} hidden={beat < 0}>
          <Crate name={box} tone={beat >= 3 ? 'pen' : 'soft'}>
            <Move y={-14}>
              <Card text={line.value(box) || '…'} tone={beat >= 3 ? 'pen' : 'none'} />
            </Move>
          </Crate>
        </Move>
        <Move x={98} y={beat < 1 ? 80 : 142} hidden={beat < 1}>
          <Crate name={name} />
        </Move>
        <Arrow d="M98 128C104 48 236 30 280 86" tip={[284, 92]} turn={54} drawn={beat >= 2} />
      </>
    ),
  }
}
