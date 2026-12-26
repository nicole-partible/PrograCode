import type { Meaning } from '../lib/meaning'
import { Words } from './Words'

interface Props {
  meanings: Meaning[]
  currentLine: number
  onGoTo: (line: number) => void
}

/** The program retold in plain words. Blocks wrap around what they control. */
export function MeaningPanel({ meanings, currentLine, onGoTo }: Props) {
  if (!meanings.length) {
    return <p className="empty">Type a line of code, or pick an example above. Each line is explained here as you write it.</p>
  }
  return <MeaningList meanings={meanings} currentLine={currentLine} onGoTo={onGoTo} />
}

function MeaningList({ meanings, currentLine, onGoTo }: Props) {
  return (
    <ol className="meanings">
      {meanings.map((meaning, index) => {
        const isBlock = meaning.children.length > 0
        const isCurrent = meaning.line === currentLine
        return (
          <li key={index} className={`meaning meaning-${meaning.concept}`} data-block={isBlock || undefined}>
            <button className="meaning-line" aria-current={isCurrent || undefined} onClick={() => onGoTo(meaning.line)}>
              <span className="meaning-number">{meaning.line}</span>
              <span className="meaning-text" data-incomplete={meaning.incomplete}>
                <Words text={meaning.text} />
              </span>
            </button>
            {meaning.preview && <Cells values={meaning.preview} />}
            {isBlock && <MeaningList meanings={meaning.children} currentLine={currentLine} onGoTo={onGoTo} />}
          </li>
        )
      })}
    </ol>
  )
}

/** The values a loop goes through, side by side. */
export function Cells({ values, current }: { values: string[]; current?: number }) {
  return (
    <div className="cells">
      {values.map((value, index) => (
        <span key={index} className="cell" data-current={index === current || undefined}>
          {value}
        </span>
      ))}
    </div>
  )
}
