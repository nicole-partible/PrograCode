import { isNumber } from '../drawings/words'
import type { Grid, Step } from '../runner/types'

/** What a mark says to someone who can’t see its colour. */
const said = { keep: 'stays', drop: 'goes', new: 'new', changed: 'changed' }

interface Props {
  grid: Pick<Grid, 'columns' | 'rows' | 'total' | 'marks' | 'groups'>
  /** What each column can hold, to show below its name. */
  types?: string[]
}

/** A table with rows and columns. */
export function Sheet({ grid: { columns, rows, total, marks, groups }, types }: Props) {
  const isRight = columns.map((_, column) => rows.some((row) => isNumber(row[column]!)) && rows.every((row) => isNumber(row[column]!) || row[column] === 'NULL'))
  const hasMarks = marks?.some(Boolean)
  return (
    <div className="sheet-frame" tabIndex={0} role="group" aria-label="Table">
      <table className="sheet">
        <thead>
          <tr>
            {columns.map((name, column) => (
              <th key={column} scope="col" data-right={isRight[column] || undefined}>
                {name}
                {types && <span className="sheet-type">{types[column]}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} data-mark={marks?.[index] ?? undefined} data-group={groups ? groups[index]! % 2 : undefined} data-first={(groups && index > 0 && groups[index] !== groups[index - 1]) || undefined}>
              {row.map((cell, column) => (
                <td key={column} data-right={isRight[column] || undefined} data-empty={cell === 'NULL' || undefined}>
                  {cell}
                  {hasMarks && column === row.length - 1 && marks![index] && <span className="sr-only">, {said[marks![index]!]}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="sheet-note">{columns.length ? 'No rows' : 'No columns yet'}</p>}
      {total > rows.length && <p className="sheet-note">{total - rows.length} more</p>}
    </div>
  )
}

/** The rows that a question has found so far, and every table there is. */
export function Sheets({ step }: { step: Step }) {
  const [tables, found] = step.frames
  const rows = found?.vars[0]?.[1]
  return (
    <div className="sheets">
      {rows?.kind === 'grid' && (
        <section className="sheet-box" data-active>
          <h3>{rows.groups ? 'The groups so far' : 'The rows so far'}</h3>
          <Sheet grid={rows} />
        </section>
      )}
      {tables!.vars.map(
        ([name, value]) =>
          value.kind === 'grid' && (
            <section key={name} className="sheet-box" data-active={(!rows && name === step.name) || undefined}>
              <h3>
                <code>{name}</code>
              </h3>
              <Sheet grid={value} />
            </section>
          ),
      )}
      {!rows && !tables!.vars.length && <p className="no-boxes">No tables yet. They appear when a line makes one, or asks one.</p>}
    </div>
  )
}
