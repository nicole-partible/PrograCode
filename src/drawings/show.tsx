import type { ReactNode } from 'react'
import { type Line, say } from './line'
import { type Point, rect } from './pen'
import type { Beat, Scene, Sketch } from './scene'
import { onScreen } from './sums'
import { Arrow, Card, Code, Crate, Drawn, Move, roomFor, Screen, widthOf } from './things'
import { fit, isName, isNumber, isText, split } from './words'

/* Showing something on the screen */

const GLASS = { x: 212, y: 46, width: 160, height: 100 }
const FIRST_LINE = GLASS.y + 28
const EDGE = GLASS.x + 14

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

/** The screen, with a bit of text that comes from somewhere and lands on its first line. */
function OnGlass({ beat, text, from, mark, children }: { beat: number; text: string; from: Point; mark: string; children: ReactNode }) {
  const label = fit(text, 12)
  const wide = widthOf(label)
  const isNewLine = !!mark && beat >= 3
  return (
    <>
      <g transform={`translate(${GLASS.x} ${GLASS.y})`}>
        <Screen width={GLASS.width} height={GLASS.height} />
      </g>
      {children}
      <Move toss x={beat < 2 ? from[0] - wide / 2 : EDGE} y={beat < 2 ? from[1] : FIRST_LINE} hidden={beat < 2}>
        <Code start>{label}</Code>
      </Move>
      <Move x={beat < 2 || isNewLine ? EDGE : EDGE + wide + 4} y={isNewLine ? FIRST_LINE + 30 : FIRST_LINE} after={beat === 2 ? 600 : 0}>
        <path className="pen-line pen-caret" d="M0 -10V10" />
      </Move>
    </>
  )
}

export const show: Sketch = (line) => {
  const command = /[\w.]+/.exec(line.lead)?.[0] ?? 'print'
  // `end=""` isn’t shown. It only says how the line ends.
  const value = command === 'print' ? split(line.hole(0)).filter((each) => !/^(end|sep)\s*=/.test(each)).join(', ') || line.hole(0) : line.hole(0)
  if (command === 'System.out.printf') {
    const [words = '', ...rest] = split(value)
    return withGaps(line, words, rest, [1])
  }
  const hasGaps = isText(value) && (/^(f|rf|fr|\$)["']/i.test(value) ? /\{/.test(value) : value.startsWith('`') && value.includes('${'))
  const result = onScreen(line, value)
  const { mark, beat: last } = ending(line, command, value)

  const isBox = isName(value)
  const isWords = isText(value) && !hasGaps
  const words = fit(result, 11)
  const wide = widthOf(words)
  const several = split(value, line.language === 'cpp' ? '<<' : ',').length > 1
  const about: Beat = isWords
    ? { on: [1], say: ['The quotes mark where the words start and end.'] }
    : isBox
      ? { on: [1], say: say`${value} has no quotes, so it’s the name of a box. It looks inside.` }
      : isNumber(value)
        ? { on: [1], say: say`${value} is a number, so it doesn’t need quotes.` }
        : hasGaps
          ? { on: [1], say: say`Each ${'{ }'} is a gap. It gets filled with what’s in that box.` }
          : several
            ? { on: [1], say: line.language === 'cpp' ? say`Each ${'<<'} adds one more thing to the line.` : ['It takes each thing in turn, and puts a space between them.'] }
            : { on: [1], say: say`It works out ${value} first.` }
  return {
    still: 2,
    beats: [
      { on: [0], say: say`${command} shows something on the screen.` },
      about,
      { on: [1], say: isWords ? ['The words land on the screen. The quotes stay behind.'] : isBox ? say`A copy lands on the screen. ${value} still holds it.` : ['That’s what lands on the screen.'] },
      last,
    ],
    draw: (beat) => (
      <OnGlass beat={beat} text={result} from={isBox ? [100, 122] : [100, 96]} mark={mark}>
        {isBox ? (
          <Move x={100} y={beat < 1 ? 176 : 136} hidden={beat < 1}>
            <Crate name={value} tone="soft" least={roomFor(result)}>
              <Move y={-14}>
                <Card text={result} tone="pen" />
              </Move>
            </Crate>
          </Move>
        ) : isWords ? (
          <>
            <Move x={100} y={beat < 1 ? 140 : 96} hidden={beat < 1}>
              <Drawn d={rect(-wide / 2 - 20, -18, wide + 40, 36, 4)} tone={beat < 2 ? 'pen' : 'none'} />
              <Code x={-wide / 2 - 9}>"</Code>
              <Code x={wide / 2 + 9}>"</Code>
              <Move hidden={beat >= 2}>
                <Code>{words}</Code>
              </Move>
            </Move>
            <Move x={100 + wide / 2 + 20} y={beat < 1 ? 176 : 132} hidden={beat < 1 || !/^\\n$/.test(mark) || beat >= 3}>
              <Code size={14} soft>{mark}</Code>
            </Move>
          </>
        ) : (
          <>
            <Move x={100} y={beat < 1 ? 140 : 96} hidden={beat < 1}>
              <Card text={value} tone={beat < 2 ? 'pen' : 'none'} most={13} />
            </Move>
            <Arrow d="M100 122C97 132 103 140 100 148" tip={[100, 152]} turn={90} drawn={beat >= 1 && !isNumber(value)} after={500} />
            <Move x={100} y={176} hidden={beat < 1 || isNumber(value)} after={900}>
              <Card text={result} tone={beat < 2 ? 'none' : 'pen'} most={13} />
            </Move>
          </>
        )}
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

/** A gap in the words of `printf`, such as `%d` or `%.2f`. */
const GAP = /%[-+ 0#.\d]*l*[a-zA-Z]/

/** `%.2f` shows two digits after the point. */
function fillGap(mark: string, value: string) {
  const digits = /\.(\d)/.exec(mark)?.[1]
  return digits && isNumber(value) ? Number(value).toFixed(Number(digits)) : value
}

/** `printf`, whose words have gaps like `%d` in them. */
function withGaps(line: Line, format: string, values: string[], at: Beat['on']): Scene {
  const words = onScreen(line, isText(format) ? format : `"${format}"`).replaceAll('%n', '')
  const [mark = '%d'] = GAP.exec(words) ?? []
  const from = Math.max(0, words.indexOf(mark))
  const [before, after] = [words.slice(0, from), words.slice(from + mark.length)]
  const value = values[0] ?? ''
  const filled = values.map((each, index) => fillGap([...words.matchAll(new RegExp(GAP, 'g'))][index]?.[0] ?? mark, onScreen(line, each)))
  const fill = fit(filled[0] ?? '…', 7)
  let gaps = 0
  const result = words.replace(new RegExp(GAP, 'g'), () => filled[gaps++] ?? '…')
  const { beat: last, mark: end } = ending(line, 'printf', format.replace(/%n(?="?$)/, '\\n'))
  const [left, right] = [fit(before, 6), fit(after.trimEnd(), 4)]
  const room = Math.max(widthOf(mark), widthOf(fill)) + 14
  const all = widthOf(left) + room + widthOf(right)
  const start = 100 - all / 2
  return {
    still: 1,
    beats: [
      { on: at, say: gapWords[mark.at(-1)!] ? [...say`${mark} is a gap in the words. It’s for ${{ words: gapWords[mark.at(-1)!]! }}.`] : say`${mark} is a gap in the words.` },
      { on: values.length && line.hole('value') ? ['value'] : at, say: values.length > 1 ? say`What comes after the comma fills the gaps, in order: first ${value}, then ${values[1]!}.` : say`What comes after the comma fills the gap: ${value}.` },
      { on: at, say: say`So the screen shows the value. Nobody sees the ${mark}.` },
      last,
    ],
    draw: (beat) => (
      <OnGlass beat={beat} text={result.trimEnd()} from={[100, 64]} mark={end}>
        <Move x={0} y={beat < 0 ? 100 : 64} hidden={beat < 0}>
          <Drawn d={rect(start - 12, -20, all + 24, 40, 4)} tone={beat < 1 ? 'pen' : 'none'} />
          <Code x={start} start>{left}</Code>
          <path className="pen-line pen-open" d={rect(start + widthOf(left) + 2, -13, room - 4, 26, 8)} />
          <Move x={start + widthOf(left) + room / 2} hidden={beat >= 1}>
            <Code>{mark}</Code>
          </Move>
          <Code x={start + widthOf(left) + room} start>{right}</Code>
        </Move>
        <Move x={100} y={beat < 0 ? 200 : 168} hidden={beat < 0}>
          {isName(value) ? (
            <Crate name={value} tone="soft">
              <Move y={-14}>
                <Card text={fill} tone="pen" />
              </Move>
            </Crate>
          ) : (
            <Card text={value} tone="pen" most={13} />
          )}
        </Move>
        <Move toss x={beat < 1 ? 100 : start + widthOf(left) + room / 2} y={beat < 1 ? 152 : 64} hidden={beat < 1}>
          <Code>{fill}</Code>
        </Move>
      </OnGlass>
    ),
  }
}

export const showValue: Sketch = (line) => withGaps(line, line.hole(0), split(line.hole('value')), [1])
