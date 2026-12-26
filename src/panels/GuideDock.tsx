import type { Concept } from '../lib/concepts'
import type { Meaning } from '../lib/explain'
import { type HelpLevel, type HelpMode, TIMES_PER_LEVEL } from '../lib/memory'
import type { ShapeMatch } from '../lib/shapes'
import { ShapeStrip } from './ShapeStrip'
import { Words } from './Words'

export interface Starter {
  concept: Concept
  label: string
  text: string
  select: [number, number]
}

const starters: Starter[] = [
  { concept: 'store', label: 'Store a value', text: 'box = ', select: [0, 3] },
  { concept: 'show', label: 'Show something', text: 'print()', select: [6, 6] },
  { concept: 'ask', label: 'Ask a question', text: 'answer = input()', select: [15, 15] },
  { concept: 'decide', label: 'Decide', text: 'if ', select: [3, 3] },
  { concept: 'repeat', label: 'Repeat', text: 'for ', select: [4, 4] },
  { concept: 'function', label: 'Make a command', text: 'def ', select: [4, 4] },
]

interface Props {
  match: ShapeMatch | null
  level: HelpLevel
  mode: HelpMode
  count: number
  lineIsEmpty: boolean
  meaning: Meaning | undefined
  onPeek: () => void
  onStart: (starter: Starter) => void
}

/** Sits under the editor and answers "what does this line need next?" */
export function GuideDock({ match, level, mode, count, lineIsEmpty, meaning, onPeek, onStart }: Props) {
  if (lineIsEmpty) {
    return (
      <section className="dock" aria-label="Syntax guide">
        <h2 className="dock-title">What should this line do?</h2>
        <div className="starters">
          {starters.map((starter) => (
            <button key={starter.label} className={`starter ink-${starter.concept}`} onClick={() => onStart(starter)}>
              {starter.label}
            </button>
          ))}
        </div>
      </section>
    )
  }

  if (!match) {
    return (
      <section className="dock" aria-label="Syntax guide">
        <p className="dock-note">{meaning && !meaning.incomplete ? <Words text={meaning.text} /> : 'Keep typing. The guide appears when it recognises the line.'}</p>
      </section>
    )
  }

  const { shape, parts, complete } = match
  return (
    <section className="dock" aria-label="Syntax guide">
      <div className="dock-head">
        <h2 className="dock-title">{shape.title}</h2>
        {level !== 'full' && !complete && (
          <button className="quiet" onClick={onPeek}>
            Peek
          </button>
        )}
      </div>
      {level === 'none' && !complete ? (
        <p className="dock-note">{mode === 'off' ? 'The guide is off. Peek if you get stuck.' : 'You’ve typed this one enough to know it. Try it from memory.'}</p>
      ) : (
        <ShapeStrip shape={shape} parts={parts} level={level} showHints />
      )}
      <p className="dock-foot" role="status">
        {footnote(match, level, mode, count)}
      </p>
    </section>
  )
}

function footnote({ shape, complete, parts }: ShapeMatch, level: HelpLevel, mode: HelpMode, count: number) {
  if (complete) return shape.opensBlock ? 'That’s the whole line. Press Enter, and the next lines move in.' : 'That’s the whole line.'
  if (parts.some((part) => part.status === 'wrong')) return 'This part doesn’t fit the shape.'
  if (level === 'full') {
    if (mode !== 'fade') return 'Tab adds the next solid piece.'
    const left = TIMES_PER_LEVEL - count
    if (left <= 0) return 'Here’s the whole line again. The guide will help a little longer with this one.'
    return `Tab adds the next solid piece. Type it yourself ${left} more ${left === 1 ? 'time' : 'times'} and this fades.`
  }
  return level === 'part' ? 'Some pieces are hidden now. Can you remember them?' : ''
}
