import type { HelpLevel } from '../lib/memory'
import type { PartState, Shape } from '../lib/shapes'

interface Props {
  shape: Shape
  /** What has been typed so far. Leave out to show the shape on its own. */
  parts?: PartState[]
  level?: HelpLevel
  showHints?: boolean
}

/** A line of code drawn as solid pieces that never change, and holes to fill. */
export function ShapeStrip({ shape, parts, level = 'full', showHints = false }: Props) {
  const states = parts ?? shape.parts.map((part): PartState => ({ part, status: 'todo', typed: '' }))
  const length = states.reduce((sum, { part, typed }) => sum + ('slot' in part ? typed || part.slot : part.fixed).length, 0)
  return (
    <div className={`strip strip-${shape.concept}`} data-long={length > 28 || undefined}>
      {states.map(({ part, status, typed }, index) => {
        if ('slot' in part) {
          return (
            <span className="strip-part" key={index}>
              <span className="piece hole" data-status={parts ? status : undefined}>
                {typed || part.slot}
              </span>
              {showHints && <span className="strip-hint">{part.hint}</span>}
            </span>
          )
        }
        const text = part.fixed.trim()
        const hidden = level === 'part' && status !== 'done'
        return (
          <span className="strip-part" key={index}>
            <span className="piece solid" data-status={parts ? status : undefined} data-hidden={hidden || undefined}>
              {hidden ? (
                <>
                  <span className="sr-only">hidden piece</span>
                  <span aria-hidden="true">{'?'.repeat(text.length)}</span>
                </>
              ) : (
                text
              )}
            </span>
          </span>
        )
      })}
    </div>
  )
}
