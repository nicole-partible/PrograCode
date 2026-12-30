import type { Starter } from '../languages/types'
import type { Meaning } from '../lib/meaning'
import { type HelpLevel, type HelpMode, TIMES_PER_LEVEL } from '../lib/memory'
import type { ShapeMatch } from '../lib/shapes'
import { ShapeStrip } from './ShapeStrip'
import { Words } from './Words'

interface Props {
  starters: Starter[]
  match: ShapeMatch | null
  level: HelpLevel
  mode: HelpMode
  count: number
  lineIsEmpty: boolean
  closesBlock: boolean
  meaning: Meaning | undefined
  onPeek: () => void
  onMode: (mode: HelpMode) => void
  onStart: (starter: Starter) => void
}

/** Sits under the editor and answers "what does this line need next?" */
export function GuideDock(props: Props) {
  const { starters, match, level, mode, count, lineIsEmpty, closesBlock, meaning, onPeek, onMode, onStart } = props
  const shown = lineIsEmpty ? null : match
  return (
    <section className="dock" aria-label="Syntax hints">
      <div className="dock-head">
        {(lineIsEmpty || shown) && <h2>{shown ? shown.shape.title : 'What should this line do?'}</h2>}
        <div className="dock-tools">
          {shown && level !== 'full' && !shown.complete && (
            <button className="quiet" onClick={onPeek}>
              Peek
            </button>
          )}
          <select className="dock-mode" aria-label="Syntax hints" value={mode} onChange={(event) => onMode(event.target.value as HelpMode)}>
            <option value="fade">Hints fade as I learn</option>
            <option value="always">Hints always on</option>
            <option value="off">Hints off</option>
          </select>
        </div>
      </div>
      {lineIsEmpty && (
        <div className="starters">
          {starters.map((starter) => (
            <button key={starter.label} className={`starter key of-${starter.concept}`} onClick={() => onStart(starter)}>
              {starter.label}
            </button>
          ))}
        </div>
      )}
      {!lineIsEmpty && !match && (
        <p className="dock-note">
          {closesBlock ? (
            'This } closes the block above it. Its partner { is highlighted when the cursor is beside it.'
          ) : meaning && !meaning.incomplete ? (
            <Words text={meaning.text} />
          ) : (
            'Keep typing. Hints appear once the line is recognised.'
          )}
        </p>
      )}
      {shown && (
        <>
          {level === 'none' && !shown.complete ? (
            <p className="dock-note">{mode === 'off' ? 'Hints are off. Peek if you get stuck.' : 'You’ve typed this one enough to know it. Try it from memory.'}</p>
          ) : (
            <ShapeStrip shape={shown.shape} parts={shown.parts} level={level} showHints />
          )}
          <p className="dock-foot" role="status">
            {footnote(shown, level, mode, count)}
          </p>
        </>
      )}
    </section>
  )
}

function footnote({ shape, complete, parts }: ShapeMatch, level: HelpLevel, mode: HelpMode, count: number) {
  if (complete) return shape.opensBlock ? 'That’s the whole line. Press Enter, and the next lines go inside.' : 'That’s the whole line.'
  if (parts.some((part) => part.status === 'wrong')) return 'This part doesn’t fit the shape.'
  if (level === 'full') {
    if (mode !== 'fade') return 'Tab adds the next solid piece.'
    const left = TIMES_PER_LEVEL - count
    if (left <= 0) return 'Here’s the whole line again. Hints will stay a little longer for this one.'
    return `Tab adds the next solid piece. Type it yourself ${left} more ${left === 1 ? 'time' : 'times'} and this fades.`
  }
  return level === 'part' ? 'Some pieces are hidden now. Can you remember them?' : ''
}
