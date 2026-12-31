import { conceptOf } from '../../languages/sql/explain'
import type { Seg } from '../../lib/meaning'
import type { Grid, Mark } from '../../runner/types'
import { aLine, noted } from '../flow'
import type { Line, Pointer } from '../line'
import { say } from '../line'
import type { Beat, Scene, Sketch } from '../scene'
import { stagesOfSample } from './samples'
import { type ColumnNow, fitting, MOST, type Pose, roomFor, type RowNow, SheetView } from './sheet'
import type { Stage, Use } from './stage'

/* Every syntax of SQL is drawn with the same table, and what the line does to it. */

interface Shot {
  say: Seg[]
  pose: Pose
}

const NONE: Pose = { title: '', isName: true, columns: [], rows: [] }
const count = (total: number, word = 'row') => `${total} ${word}${total === 1 ? '' : 's'}`

/** Several sentences, one after the other. */
const together = (...sentences: (Seg[] | string | undefined)[]): Seg[] => sentences.filter((each) => each?.length).flatMap((each, index): Seg[] => [...(index ? [' '] : []), ...(typeof each === 'string' ? [each] : each!)])

/** Names can come twice when two tables are side by side. */
function keysOf(columns: string[], before = ''): string[] {
  const seen = new Map<string, number>()
  return columns.map((name) => {
    const low = name.toLowerCase()
    seen.set(low, (seen.get(low) ?? 0) + 1)
    return `${before}${low}#${seen.get(low)}`
  })
}

interface Sheet {
  columns: ColumnNow[]
  rows: (Omit<RowNow, 'at'> & { group: number })[]
  total: number
}

function sheetOf(grid: Grid, keys = keysOf(grid.columns), owners: string[] = [], rowKey = 'r'): Sheet {
  return {
    columns: grid.columns.map((name, index) => ({ key: keys[index]!, name, owner: owners[index] })),
    rows: grid.rows.map((row, index) => ({ key: `${rowKey}${index}`, cells: Object.fromEntries(row.map((cell, column) => [keys[column]!, cell])), mark: grid.marks?.[index] ?? null, group: grid.groups?.[index] ?? 0 })),
    total: grid.total,
  }
}

const isUsed = (uses: Use[]) => ({ name, owner }: ColumnNow) => uses.some((use) => use.name === name.toLowerCase() && (!use.owner || !owner || use.owner === owner))

/** The first few rows, from the top. `skip` leaves some out, to get to the ones further down. */
const seated = (rows: Sheet['rows'], skip = 0): RowNow[] =>
  rows.slice(skip, skip + MOST).map(({ group, ...row }, at) => {
    const start = rows[skip]!.group
    return { ...row, at: at + (group - start) * 0.3 }
  })

function noteFor(sheet: Sheet, rows: number, columns: number, all = sheet.columns.length): string {
  const [more, aside] = [sheet.total - rows, all - columns]
  return [more > 0 ? count(more, 'more row') : '', aside > 0 ? count(aside, 'more column') : ''].filter(Boolean).join(' and ')
}

interface Look {
  title?: string
  isName?: boolean
  columns?: ColumnNow[]
  rows?: RowNow[]
  /** Which columns light up. */
  lit?: (column: ColumnNow) => boolean
  hasMarks?: boolean
}

function shots(stage: Stage): Shot[] {
  const { kind, first, says, told, name, before, after, uses, wanted, owners } = stage
  const opening = says[0] ?? ['This line has its turn.']
  const more = together(...says.slice(1), told)
  const isQuestion = first === 'select'
  const lit = isUsed(uses)

  /** Makes a pose out of a table. Only what fits is in it. */
  const pose = (sheet: Sheet, { title = isQuestion ? (kind === 'from' ? name : 'The rows so far') : name, isName = !isQuestion || kind === 'from', columns, rows = seated(sheet.rows), lit = () => false, hasMarks = false }: Look = {}): Pose => {
    const shown = columns ?? fitting(sheet.columns, sheet.rows, isUsed(uses.length ? [...uses, ...wanted] : wanted))
    return {
      title,
      isName,
      columns: shown.map((column) => ({ ...column, isLit: lit(column) })),
      rows: hasMarks ? rows : rows.map((row) => ({ ...row, mark: null })),
      note: rows.length ? noteFor(sheet, rows.length, shown.length) : '',
    }
  }
  const sheet = before && sheetOf(before, undefined, owners)
  const next = after && sheetOf(after, undefined, owners)

  switch (kind) {
    case 'select':
    case 'item':
      return isQuestion && sheet && next ? chosen(stage, sheet, next, pose, opening, more) : arriving(next ?? sheet, opening, more, pose)
    case 'case':
    case 'when':
    case 'else':
    case 'end':
      return sheet && next ? choices(stage, sheet, next, pose, opening, more) : []
    case 'join':
      return stage.other && sheet && next ? matched(stage, sheet, next, opening, more) : arriving(next ?? sheet, opening, more, pose)
    case 'where':
    case 'and':
    case 'or':
    case 'having':
    case 'limit': {
      if (!sheet) return []
      if (!next) return [{ say: opening, pose: pose(sheet, { lit }) }]
      const isLimit = kind === 'limit'
      const marked = pose(next, { lit, hasMarks: true })
      const tested: Shot[] = [
        { say: opening, pose: pose(sheet, { lit }) },
        { say: together(...(isLimit ? [] : says.slice(1)), told), pose: isQuestion ? marked : { ...marked, rows: around(next, kind) } },
      ]
      const kept = next.rows.filter(({ mark }) => mark !== 'drop')
      if (!isQuestion || kept.length === next.rows.length || !kept.length) return tested
      const left = { ...next, rows: kept, total: next.total - (next.rows.length - kept.length) }
      return [...tested, { say: [left.total === 1 ? 'Only this one is left.' : 'Only these are left.'], pose: pose(left, { columns: marked.columns.map((column) => ({ ...column, isLit: false })), rows: seated(kept) }) }]
    }
    case 'group': {
      if (!sheet || !next) return arriving(next ?? sheet, opening, more, pose)
      follow(sheet, next)
      return [
        { say: opening, pose: pose(sheet, { lit }) },
        { say: more, pose: pose(next, { lit }) },
      ]
    }
    case 'order': {
      if (!sheet) return []
      if (!next) return [{ say: opening, pose: pose(sheet, { lit }) }]
      follow(sheet, next)
      return [
        { say: opening, pose: pose(sheet, { lit }) },
        { say: more.length ? more : ['The same rows, in a new order.'], pose: pose(next) },
      ]
    }
    case 'insert': {
      if (!sheet) return []
      const skip = Math.max(0, sheet.rows.length - MOST + 1)
      const own = pose(sheet, { lit, rows: seated(sheet.rows, skip) })
      const room: RowNow = { key: 'room', at: own.rows.length, cells: Object.fromEntries(own.columns.map(({ key }) => [key, ''])), isOpen: true }
      return [
        { say: opening, pose: { ...own, columns: own.columns.map((column) => ({ ...column, isLit: false })) } },
        { say: more.length ? more : ['The new rows go in below.'], pose: { ...own, rows: [...own.rows, room] } },
      ]
    }
    case 'values':
    case 'row': {
      if (!next) return arriving(sheet, opening, more, pose)
      const skip = Math.max(0, next.rows.length - MOST)
      const rows = seated(next.rows, skip)
      const isNew = ({ mark }: RowNow) => mark === 'new'
      return [
        { say: opening, pose: pose(next, { rows: rows.map((row) => (isNew(row) ? { ...row, at: row.at + 0.5 } : row)), hasMarks: true }) },
        { say: together(more, say`Now ${name} has ${next.total} ${{ words: next.total === 1 ? 'row' : 'rows' }}.`), pose: pose(next, { rows }) },
      ]
    }
    case 'from':
      return arriving(next ?? sheet, opening, more, pose)
    case 'update':
      return arriving(sheet ?? next, opening, together(more, sheet && `It has ${count(sheet.total)}.` || ''), pose)
    case 'set':
    case 'assign': {
      if (!sheet || !next) return arriving(sheet ?? next, opening, more, pose)
      const rows = around(next, 'where', 'changed')
      return [
        { say: opening, pose: pose(sheet, { lit, rows: rows.map(({ key, at }) => ({ ...sheet.rows.find((row) => row.key === key)!, at, mark: null })) }) },
        { say: together(...says.slice(1), told), pose: { ...pose(next, { rows, hasMarks: true }), columns: pose(sheet, { lit }).columns.map((column) => ({ ...column, isLit: false })) } },
      ]
    }
    case 'delete': {
      if (!sheet) return []
      if (!next) return [{ say: opening, pose: pose(sheet) }]
      follow(sheet, next)
      const left = new Set(next.rows.map(({ key }) => key))
      const going = { ...sheet, rows: sheet.rows.map((row): Sheet['rows'][number] => (left.has(row.key) ? row : { ...row, mark: 'drop' })) }
      const rows = around(going, 'delete')
      return [
        { say: opening, pose: pose(sheet, { rows, hasMarks: true }) },
        { say: more.length ? more : ['They’re gone.'], pose: { ...pose(next), columns: pose(sheet).columns } },
      ]
    }
    case 'create': {
      const title: Pose = { ...NONE, title: name }
      if (!next) return [{ say: opening, pose: title }]
      const room: ColumnNow = { key: 'room', name: 'columns', isOpen: true }
      return [
        { say: opening, pose: next.columns.length ? title : { ...title, columns: [] } },
        { say: more.length ? more : ['There’s nothing in it until rows go in.'], pose: next.columns.length ? pose(next) : { ...title, columns: [room] } },
      ]
    }
    case 'column': {
      if (!next?.columns.length) return []
      const [last, ...others] = [...next.columns].reverse() as [ColumnNow, ...ColumnNow[]]
      const all = fitting([...others.reverse(), { ...last, under: stage.under }], [], ({ key }) => key === last.key)
      const type = stage.under.split('\n')[0]
      return [
        { say: opening, pose: pose(next, { columns: all.map((column) => ({ ...column, under: '' })), lit: ({ key }) => key === last.key }) },
        { say: more.length ? more : type ? say`${type} says what can go in it.` : ['Anything can go in it.'], pose: pose(next, { columns: all, lit: ({ key }) => key === last.key }) },
      ]
    }
    case 'rule': {
      if (!next) return []
      return [
        { say: opening, pose: pose(next, { lit }) },
        { say: together(more, 'From now on, every new row is checked for that.'), pose: pose(next) },
      ]
    }
    case 'drop': {
      if (!sheet) return []
      return [
        { say: say`This is ${name}, with ${{ words: count(sheet.total) }} in it.`, pose: pose(sheet) },
        { say: together(...says, told), pose: { ...NONE, title: '' } },
      ]
    }
    case 'alter': {
      const old = sheet ?? next
      if (!old) return []
      if (!next) return [{ say: opening, pose: pose(old) }]
      const isNew = ({ key }: ColumnNow) => !old.columns.some((column) => column.key === key)
      return [
        { say: opening, pose: pose(old) },
        { say: more.length ? more : ['Everything else in it stays the same.'], pose: pose(next, { columns: fitting(next.columns, next.rows, isNew), lit: isNew }) },
      ]
    }
    default:
      return []
  }
}

type PoseOf = (sheet: Sheet, look?: Look) => Pose

/** First the headings, and then the rows. */
function arriving(sheet: Sheet | null, opening: Seg[], more: Seg[], pose: PoseOf): Shot[] {
  if (!sheet) return []
  const all = pose(sheet)
  return [
    { say: opening, pose: { ...all, rows: [], note: '' } },
    { say: more.length ? more : [`${count(sheet.total)}.`], pose: all },
  ]
}

/** Gives each row the same key that it has in another table, so it can be seen going to its new place. */
function follow(from: Sheet, to: Sheet, same: [from: string, to: string][] = to.columns.flatMap(({ key }) => (from.columns.some((column) => column.key === key) ? [[key, key] as [string, string]] : []))) {
  const left = [...from.rows]
  to.rows.forEach((row, index) => {
    const at = left.findIndex(({ cells }) => same.length > 0 && same.every(([old, now]) => cells[old] === row.cells[now]))
    row.key = at < 0 ? `new${index}` : left.splice(at, 1)[0]!.key
  })
}

/** Some of the rows, with the ones that something happens to among them. */
function around(sheet: Sheet, kind: string, mark: Mark = kind === 'delete' ? 'drop' : null): RowNow[] {
  const isPicked = (row: Sheet['rows'][number]) => (mark ? row.mark === mark : !!row.mark)
  const last = sheet.rows.findLastIndex(isPicked)
  if (last < MOST) return seated(sheet.rows)
  const picked = sheet.rows.filter(isPicked).slice(0, MOST)
  const others = sheet.rows.filter((row) => !isPicked(row)).slice(0, MOST - picked.length)
  return seated(sheet.rows.filter((row) => picked.includes(row) || others.includes(row)))
}

/** SELECT: the columns that weren’t asked for go, and the others come together. */
function chosen(stage: Stage, sheet: Sheet, next: Sheet, pose: PoseOf, opening: Seg[], more: Seg[]): Shot[] {
  const { picks, own: [start, end], uses, isOnce } = stage
  // The copy of a column is the same column, unless it’s there twice.
  const taken = new Set<string>()
  const keys = next.columns.map((column, index) => {
    const from = sheet.columns[picks[index]?.from ?? -1]?.key
    const key = from && !taken.has(from) ? from : `made ${column.key}`
    taken.add(key)
    return key
  })
  const renamed: Sheet = {
    ...next,
    columns: next.columns.map((column, index) => ({ ...column, key: keys[index]! })),
    rows: next.rows.map((row) => ({ ...row, cells: Object.fromEntries(next.columns.map(({ key }, index) => [keys[index]!, row.cells[key]!])) })),
  }
  const same = picks.flatMap(({ from }, index): [string, string][] => (from >= 0 ? [[sheet.columns[from]!.key, keys[index]!]] : []))
  const isOneForOne = sheet.total === next.total && !isOnce
  if (isOneForOne) renamed.rows.forEach((row, index) => (row.key = sheet.rows[index]?.key ?? row.key))
  else follow(sheet, renamed, same)
  const soFar = renamed.columns.slice(0, end)
  const isOwn = ({ key }: ColumnNow) => keys.slice(start, end).includes(key) || (!keys.includes(key) && isUsed(uses)({ key, name: key.replace(/#\d+$/, '') }))
  const before = start > 0 ? { ...renamed, columns: renamed.columns.slice(0, start) } : sheet
  const isLit = (column: ColumnNow) => isOwn(column) || (start === 0 && isUsed(uses)(column))
  const first = start > 0 ? pose(before) : pose(sheet, { columns: fitting(sheet.columns, sheet.rows, isLit), lit: isLit })
  const answer = pose(renamed, { columns: fitting(soFar, renamed.rows, isOwn), ...(start > 0 ? { lit: isOwn } : {}) })
  // Rows that become one go to where that one is.
  if (!isOneForOne && start === 0) {
    const places = new Map(answer.rows.map((row) => [row.key, row]))
    const target = (row: RowNow) => answer.rows.find(({ cells }) => same.length > 0 && same.every(([old, now]) => row.cells[old] === cells[now])) ?? (answer.rows.length === 1 ? answer.rows[0] : undefined)
    first.rows.forEach((row) => {
      const goal = places.has(row.key) ? undefined : target(row)
      row.to = goal?.at
    })
  }
  return [
    { say: opening, pose: first },
    { say: more.length ? more : [`${count(next.total)} to show.`], pose: { ...answer, note: noteFor(next, answer.rows.length, answer.columns.length, soFar.length) } },
  ]
}

/** CASE: a new column that’s filled in choice by choice. */
function choices(stage: Stage, sheet: Sheet, next: Sheet, pose: PoseOf, opening: Seg[], more: Seg[]): Shot[] {
  const { kind, own: [at], gives, uses } = stage
  const made = next.columns[at]
  if (!made || sheet.total !== next.total) return arriving(next, opening, more, pose)
  const looks = isUsed(uses.length ? uses : stage.wanted)
  const chosen = next.columns.slice(0, at)
  const beside = sheet.columns.filter((column) => looks(column) && !chosen.some(({ name }) => name === column.name)).map((column) => ({ ...column, key: `beside ${column.key}` }))
  const rows = next.rows.map((row, index) => ({ ...row, cells: { ...row.cells, ...Object.fromEntries(beside.map(({ key }) => [key, sheet.rows[index]?.cells[key.replace('beside ', '')] ?? ''])) } }))
  const isKnown = gives.every(Boolean)
  const values = new Set(gives)
  const last = gives.at(-1) ?? ''
  const isMade = ({ key }: ColumnNow) => key === made.key
  const columns = (name: string) => fitting([...chosen, ...beside, { ...made, name }], rows, (column) => isMade(column) || looks(column))
  /** Only the values that have been given out already are there. */
  const filled = (upTo: Set<string> | null, mark = '') => seated(rows.map((row) => {
    const value = row.cells[made.key]!
    const isThere = !upTo || upTo.has(value)
    return { ...row, cells: { ...row.cells, [made.key]: isThere ? value : '' }, mark: mark && value === mark ? ('new' as const) : null }
  }))
  const all = { ...next, columns: [...chosen, ...beside, made] }
  const show = (name: string, seats: RowNow[], lit: (column: ColumnNow) => boolean): Pose => pose(all, { columns: columns(name), rows: seats, lit, hasMarks: true })
  const isNamed = made.name && !/^case\b/i.test(made.name)

  if (kind === 'case') return [{ say: opening, pose: pose(all, { columns: fitting([...chosen, ...beside], rows, looks), rows: seated(rows) }) }, { say: more, pose: show('', filled(new Set()), isMade) }]
  if (kind === 'end') return [{ say: opening, pose: show('', filled(null), () => false) }, { say: more, pose: show(isNamed ? made.name : '', filled(null), isMade) }]
  const earlier = new Set(gives.slice(0, -1))
  const got = rows.filter((row) => row.cells[made.key] === last).length
  return [
    { say: opening, pose: show('', filled(isKnown ? earlier : new Set()), looks) },
    { say: isKnown ? say`${{ words: count(got) }} ${{ words: got === 1 ? 'gets' : 'get' }} ${last}.` : more, pose: show('', filled(isKnown ? values : null, last), isMade) },
  ]
}

/** JOIN: two tables apart, and then side by side. */
function matched(stage: Stage, sheet: Sheet, next: Sheet, opening: Seg[], more: Seg[]): Shot[] {
  const { other, uses, wanted, owners, name } = stage
  const own = sheetOf(other!.grid, undefined, other!.grid.columns.map(() => other!.name))
  const size = sheet.columns.length
  const isWhole = next.columns.length === size + own.columns.length
  // The columns of both tables keep their keys, so they can be seen coming together.
  const right = own.columns.map((column) => ({ ...column, key: `right ${column.key}` }))
  const rename = (cells: Record<string, string>) => Object.fromEntries(own.columns.map(({ key }) => [`right ${key}`, cells[key]!]))
  const matters = isUsed([...uses, ...wanted])
  const lefts = sheet.columns.map((column, index) => ({ ...column, owner: owners[index] ?? name.toLowerCase() }))
  const theirs = right.map((column, index) => ({ ...column, isApart: index === 0 }))
  const everyRow = [...sheet.rows, ...own.rows.map((row) => ({ ...row, cells: rename(row.cells) }))]
  const apart = (columns: ColumnNow[]) => columns.map((column, index) => ({ ...column, isApart: column.key.startsWith('right ') && !columns[index - 1]?.key.startsWith('right ') && index > 0 }))
  const columns = fitting([...lefts, ...theirs], everyRow, matters)
  const lit = isUsed(uses)
  const seats = (rows: Sheet['rows'], side: string) => rows.slice(0, MOST).map(({ cells }, at): RowNow => ({ key: `${side}${at}`, at, cells: side === 'right' ? rename(cells) : cells }))
  const before: Pose = { title: `${name} and ${other!.name}`, isName: true, columns: apart(columns).map((column) => ({ ...column, isLit: lit(column) })), rows: [...seats(sheet.rows, 'left'), ...seats(own.rows, 'right')], note: '' }
  if (!isWhole) return [{ say: opening, pose: before }, { say: more, pose: { title: 'The rows so far', isName: false, columns: fitting(next.columns, next.rows, matters), rows: seated(next.rows), note: noteFor(next, Math.min(next.rows.length, MOST), next.columns.length) } }]

  /** Each half goes to where its match is. One that has more than one match is there again. */
  const seen = new Map<string, number>()
  const halves = next.rows.slice(0, MOST).flatMap((row, at): RowNow[] => {
    const cells = next.columns.map(({ key }) => row.cells[key]!)
    const parts: [string, Sheet, string[]][] = [['left', sheet, cells.slice(0, size)], ['right', own, cells.slice(size)]]
    return parts.map(([side, from, values]) => {
      const index = from.rows.findIndex((each) => from.columns.every(({ key }, column) => each.cells[key] === values[column]))
      const id = index < 0 ? `${side} none ${at}` : `${side}${index}`
      const times = seen.get(id) ?? 0
      seen.set(id, times + 1)
      const named = Object.fromEntries(from.columns.map(({ key }, column) => [key, values[column]!]))
      return { key: times ? `${id} again ${times}` : id, at, cells: side === 'right' ? rename(named) : named }
    })
  })
  const after: Pose = { title: 'The rows so far', isName: false, columns: columns.map((column) => ({ ...column, isApart: false })), rows: halves, note: noteFor(next, Math.min(next.rows.length, MOST), columns.length) }
  return [{ say: opening, pose: before }, { say: more, pose: after }]
}

/** Words that begin another part of a question. */
const PART = /^(?:SELECT|FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|(?:LEFT |RIGHT |FULL |INNER |CROSS |NATURAL |OUTER )*JOIN|INSERT|VALUES|UPDATE|SET|DELETE FROM)\b/i
const begins: Partial<Record<Stage['kind'], RegExp>> = { select: /^SELECT/i, from: /^FROM/i, join: /JOIN/i, where: /^WHERE/i, group: /^GROUP/i, having: /^HAVING/i, order: /^ORDER/i, limit: /^LIMIT/i, insert: /^(INSERT|REPLACE)/i, values: /^VALUES/i, update: /^UPDATE/i, set: /^SET/i, delete: /^DELETE/i }

/** The pieces of the line that a stage is about. */
function piecesFor({ pieces }: Line, kind: Stage['kind']): Pointer[] {
  const isMark = ({ slot, text }: Line['pieces'][number]) => slot === null && /^[;,]$/.test(text)
  const start = pieces.findIndex(({ slot, text }) => slot === null && !!begins[kind]?.test(text))
  const all = pieces.flatMap((piece, index) => (isMark(piece) ? [] : [index]))
  if (start < 0) return all
  const end = pieces.findIndex(({ slot, text }, index) => index > start && slot === null && PART.test(text))
  return all.filter((index) => index >= start && (end < 0 || index < end))
}

/** The moment that tells the most, for the small pictures. */
const telling: Partial<Record<Stage['kind'], number>> = { where: 1, and: 1, or: 1, having: 1, limit: 1, values: 1, delete: 0, drop: 0 }

export const sqlSketch: Sketch = (line): Scene => {
  if (line.kind === 'note') return noted(line)
  const stages = line.stages ?? stagesOfSample(line.kind)
  const played = stages.map((stage) => ({ stage, all: shots(stage) })).filter(({ all }) => all.length > 0)
  if (!played.length) return aLine(line)
  const beats = played.flatMap(({ stage, all }, group) => all.map(({ say }, step): Beat & { group: number; step: number } => ({ say, on: piecesFor(line, stage.kind), group, step })))
  const { stage } = played.at(-1)!
  const lastStart = beats.length - played.at(-1)!.all.length
  const room = roomFor(played.map(({ all }) => all.map(({ pose }) => pose)))
  return {
    beats,
    still: lastStart + Math.min(telling[stage.kind] ?? Infinity, played.at(-1)!.all.length - 1),
    draw: (beat) => {
      const { group, step } = beats[Math.max(beat, 0)]!
      const poses = played[group]!.all.map(({ pose }) => pose)
      // Just before it starts, nothing is lit up yet.
      const [first] = poses as [Pose]
      const quiet: Pose = { ...first, columns: first.columns.map((column) => ({ ...column, isLit: false })), rows: first.rows.map((row) => ({ ...row, mark: null })) }
      return (
        // Each part of a question has the colour of its own idea.
        <g key={group} className={`of-${conceptOf[played[group]!.stage.kind]}`}>
          <SheetView poses={[quiet, ...poses]} at={beat < 0 ? 0 : step + 1} room={room} />
        </g>
      )
    },
  }
}
