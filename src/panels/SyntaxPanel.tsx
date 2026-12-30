import { type Concept, conceptNames } from '../lib/concepts'
import { isRemembered, type Memory, progressOf } from '../lib/memory'
import type { Shape } from '../lib/shapes'
import { ShapeStrip } from './ShapeStrip'

const order: Concept[] = ['store', 'show', 'ask', 'decide', 'repeat', 'function']

interface Props {
  shapes: Shape[]
  memory: Memory
  onUse: (shape: Shape) => void
}

/** Every shape in one place, with how well each is remembered. */
export function SyntaxPanel({ shapes, memory, onUse }: Props) {
  const groups = order.map((concept) => ({ concept, own: shapes.filter((shape) => shape.concept === concept) })).filter(({ own }) => own.length > 0)
  const remembered = shapes.filter((shape) => isRemembered(memory, shape.id)).length
  return (
    <div>
      <p className="syntax-intro">
        Solid pieces never change. Holes are yours to fill. {remembered ? `You’ve typed ${remembered} of ${shapes.length} from memory.` : 'The bar fills as you type each one yourself.'}
      </p>
      {groups.map(({ concept, own }, index) => (
        <details key={concept} className="fold" open={index === 0}>
          <summary className={`key of-${concept}`}>
            {conceptNames[concept]} <span className="fold-count">{own.length}</span>
          </summary>
          <ul>
            {own.map((shape) => (
              <li key={shape.id} className="syntax-row">
                <div className="syntax-main">
                  <h4>{shape.title}</h4>
                  <ShapeStrip shape={shape} />
                  <code className="syntax-example">{shape.example}</code>
                </div>
                <div className="syntax-side">
                  <meter min={0} max={1} value={progressOf(memory, shape.id)} aria-label={`How well you remember “${shape.title}”`} />
                  <button className="quiet" onClick={() => onUse(shape)}>
                    Add example
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}
