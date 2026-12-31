import type { Mark } from '../../runner/types'
import { rect } from '../pen'
import { Code, Drawn, HEIGHT, Move, Note, WIDTH, widthOf } from '../things'
import { fit } from '../words'

/* A table that moves. Its rows and columns keep their own place in the picture, so they can be followed from step to step. */

export interface Column {
  key: string
  name: string
  /** The table it comes from, by the name it has in the question. */
  owner?: string | undefined
}

/** A column in one moment. */
export interface ColumnNow extends Column {
  /** Whether the line looks at it. */
  isLit?: boolean
  /** Its place is there, but it isn’t. */
  isOpen?: boolean
  /** What stands below its name while it’s being made. */
  under?: string
  /** Stands a little apart from the one before it. */
  isApart?: boolean
}

export interface RowNow {
  key: string
  /** How many rows down it is. */
  at: number
  cells: Record<string, string>
  mark?: Mark
  /** Its place is there, but it isn’t. */
  isOpen?: boolean
  /** Where it goes when it becomes one with other rows. */
  to?: number | undefined
}

/** One moment of a table. */
export interface Pose {
  title: string
  /** Whether that’s the name of a table. */
  isName: boolean
  columns: ColumnNow[]
  rows: RowNow[]
  note?: string
}

const SIZE = 13
const TALL = 24
const HEAD = 24
const ROOM = 352
const LETTERS = 13
const GAP = 22

/** How many rows are drawn. */
export const MOST = 6

/** A long tail of digits says nothing in a drawing: 5.33333333333333 is 5.333. */
const label = (text: string) => fit(/^-?\d+\.\d{4,}$/.test(text) ? String(Number(Number(text).toFixed(3))) : text, LETTERS)

/** How wide each column has to be, for everything that’s ever in it. */
export function widthsOf(poses: Pose[]): Map<string, number> {
  const widths = new Map<string, number>()
  const need = (key: string, text: string, size = SIZE) => widths.set(key, Math.max(widths.get(key) ?? 38, widthOf(label(text), size) + 16))
  for (const { columns, rows } of poses) {
    for (const { key, name, under = '' } of columns) {
      need(key, name)
      for (const word of under.split('\n')) need(key, word, 11)
      for (const row of rows) need(key, row.cells[key] ?? '')
    }
  }
  return widths
}

/** The columns that fit side by side. The ones that matter go first when there isn’t room for all. */
export function fitting<Each extends ColumnNow>(columns: Each[], rows: { cells: Record<string, string> }[], matters: (column: Each) => boolean): Each[] {
  const widths = widthsOf([{ title: '', isName: false, columns, rows: rows.slice(0, MOST * 2).map(({ cells }, at) => ({ key: '', at, cells })) }])
  let left = ROOM - (columns.some(({ isApart }) => isApart) ? GAP : 0)
  const chosen = new Set<Each>()
  for (const column of [...columns.filter(matters), ...columns.filter((column) => !matters(column))]) {
    const width = widths.get(column.key)!
    if (width > left && chosen.size) continue
    chosen.add(column)
    left -= width
  }
  return columns.filter((column) => chosen.has(column))
}

const nearest = <Each,>(all: (Each | undefined)[], at: number): Each => {
  for (let far = 0; far < all.length; far++) {
    const found = all[at - far] ?? all[at + far]
    if (found) return found
  }
  return all.find(Boolean)!
}

const unique = <Each,>(all: Each[]) => [...new Set(all)]

/** Where every column is in a pose, and how wide and tall that makes it. */
function placedIn({ columns, rows }: Pose, widths: Map<string, number>) {
  let x = 0
  const xs = new Map<string, number>()
  for (const { key, isApart } of columns) {
    x += isApart ? GAP : 0
    xs.set(key, x)
    x += widths.get(key)!
  }
  return { xs, total: x, low: Math.max(0, ...rows.map((row) => row.at + 1)) }
}

/** The title goes above, and a note below. */
const ABOVE = 26
const BELOW = 24

/** How big a table is drawn, and where its top is. */
export interface Room {
  scale: number
  top: number
}

/** One place for all of these, so that nothing jumps from part to part. Small tables are drawn bigger. */
export function roomFor(groups: Pose[][]): Room {
  const all = groups.flatMap((poses) => {
    const widths = widthsOf(poses)
    return poses.map((pose) => placedIn(pose, widths))
  })
  const [wide, low] = [Math.max(...all.map(({ total }) => total)), Math.max(1, ...all.map(({ low }) => low))]
  const tall = ABOVE + HEAD + low * TALL + BELOW
  const scale = Math.min(1.35, Math.max(1, Math.min(ROOM / Math.max(wide, 1), HEIGHT / tall)))
  return { scale: Math.round(scale * 100) / 100, top: ABOVE + Math.max(0, (HEIGHT / scale - tall) / 2) }
}

/** Draws one of the poses. Whatever isn’t in it waits, unseen, where it was last. */
export function SheetView({ poses, at, room: { scale, top } }: { poses: Pose[]; at: number; room: Room }) {
  const widths = widthsOf(poses)
  const placed = poses.map((pose) => placedIn(pose, widths))
  const [wide, tall] = [WIDTH / scale, HEIGHT / scale]
  const left = (index: number) => (wide - placed[index]!.total) / 2
  const { columns, rows, title, note } = poses[at]!
  const columnKeys = unique(poses.flatMap((pose) => pose.columns.map(({ key }) => key)))
  const rowKeys = unique(poses.flatMap((pose) => pose.rows.map(({ key }) => key)))
  const columnAt = (key: string) => poses.map((pose, index) => (pose.columns.some((column) => column.key === key) ? { x: left(index) + placed[index]!.xs.get(key)! } : undefined))
  const isRowHere = new Map(rows.map((row) => [row.key, row]))

  return (
    <g className="pen-sheet" transform={`scale(${scale})`}>
      {unique(poses.map((pose) => `${pose.isName ? 'name' : 'words'} ${pose.title}`)).map((each) => {
        const [kind, ...words] = each.split(' ')
        const isShown = words.join(' ') === title
        return (
          <Move key={each} x={Math.max(left(at), 4)} y={top - 14} hidden={!isShown}>
            {kind === 'name' ? (
              <Code size={14} start>
                {fit(words.join(' '), 24)}
              </Code>
            ) : (
              <Note start>{words.join(' ')}</Note>
            )}
          </Move>
        )
      })}
      {rowKeys.map((key) => {
        const row = isRowHere.get(key)
        const seat = nearest(poses.map((pose) => pose.rows.find((each) => each.key === key)), at)
        const mark = row?.mark
        const isGoing = mark === 'drop'
        return (
          <Move key={`row ${key}`} y={top + HEAD + (row ? seat.at : (seat.to ?? seat.at)) * TALL} hidden={!row}>
            {columnKeys.map((column) => {
              const now = columns.find((each) => each.key === column)
              const texts = unique(poses.flatMap((pose) => pose.rows.filter((each) => each.key === key).map((each) => each.cells[column] ?? '')))
              const isHere = seat.cells[column] !== undefined
              const tone = row?.isOpen || isGoing ? 'none' : mark === 'new' || mark === 'changed' || now?.isLit ? 'pen' : 'none'
              return (
                <Move key={column} x={nearest(columnAt(column), at).x} hidden={!now || !isHere}>
                  {row?.isOpen ? <path className="pen-line pen-open" d={rect(0, 0, widths.get(column)!, TALL, 0)} /> : <Drawn d={rect(0, 0, widths.get(column)!, TALL, 0)} tone={tone} />}
                  {texts.map((text) => (
                    <Move key={text} x={8} y={TALL / 2} hidden={text !== (seat.cells[column] ?? '')}>
                      <Code size={SIZE} soft={isGoing || text === 'NULL'} start>
                        {label(text)}
                      </Code>
                    </Move>
                  ))}
                </Move>
              )
            })}
            <Move x={left(at) - 13} y={TALL / 2} hidden={mark !== 'keep' && !isGoing}>
              <path className={isGoing ? 'pen-line pen-no' : 'pen-line'} d={isGoing ? 'M-4 -4L4 4M4 -4L-4 4' : 'M-5 0L-1 4L5 -4'} />
            </Move>
          </Move>
        )
      })}
      {columnKeys.map((key) => {
        const now = columns.find((each) => each.key === key)
        const seat = nearest(poses.map((pose) => pose.columns.find((each) => each.key === key)), at)
        const names = unique(poses.flatMap((pose) => pose.columns.filter((each) => each.key === key).map(({ name }) => name)))
        const under = unique(poses.flatMap((pose) => pose.columns.filter((each) => each.key === key).map((each) => each.under ?? ''))).filter(Boolean)
        const width = widths.get(key)!
        return (
          <Move key={`column ${key}`} x={nearest(columnAt(key), at).x} y={top} hidden={!now}>
            {now?.isOpen ? <path className="pen-line pen-open" d={rect(0, 0, width, HEAD, 0)} /> : <Drawn d={rect(0, 0, width, HEAD, 0)} tone={now?.isLit ? 'pen' : 'soft'} />}
            {names.map((name) => (
              <Move key={name} x={8} y={HEAD / 2} hidden={seat.isOpen || name !== seat.name}>
                <Code size={SIZE} start>
                  {label(name)}
                </Code>
              </Move>
            ))}
            {under.map((words) => (
              <Move key={words} x={8} y={words === seat.under ? HEAD + 13 : HEAD} hidden={words !== seat.under}>
                {words.split('\n').map((word, index) => (
                  <Code key={index} size={11} y={index * 16} soft start>
                    {label(word)}
                  </Code>
                ))}
              </Move>
            ))}
          </Move>
        )
      })}
      {unique(poses.map((pose) => pose.note ?? '').filter(Boolean)).map((words) => (
        <Move key={`note ${words}`} x={wide / 2} y={Math.min(top + HEAD + placed[at]!.low * TALL + 14, tall - 9)} hidden={words !== note}>
          <Note>{words}</Note>
        </Move>
      ))}
    </g>
  )
}
