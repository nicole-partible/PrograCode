import { keywords } from '../../languages/sql/keywords'
import { type Clause, clauseOf, type ClauseKind, columnIn, columnsIn, insertInto, insideBrackets, itemsIn, nameOf, parse, type Piece, type PieceKind, sourcesOf, type Statement } from '../../languages/sql/parse'
import { practiceIn } from '../../languages/sql/practice'
import { plainText, splitAt, type Token } from '../../languages/sql/scan'
import type { Seg } from '../../lib/meaning'
import type { Frame, Grid, Mark, Step } from '../../runner/types'
import type { Found } from '../found'

/* What a line of SQL worked on, and what came of it. */

/** A column that’s used somewhere, with the table in front of it if there is one. */
export interface Use {
  name: string
  owner: string
}

/** One column of an answer. */
export interface Pick {
  /** Which column of the rows before it’s a copy of. -1 if it’s worked out. */
  from: number
  /** Where in the code it stands. */
  at: number
}

export interface Stage {
  kind: PieceKind
  /** The first word of the statement, which says what its WHERE is for. */
  first: ClauseKind
  says: Seg[][]
  /** What came of it, in words. */
  told: string
  /** The table it’s about. */
  name: string
  before: Grid | null
  after: Grid | null
  /** Which table each column of the rows comes from, when there’s more than one. */
  owners: string[]
  /** The table that JOIN brings. */
  other: { name: string; grid: Grid } | null
  /** The columns that the line looks at. */
  uses: Use[]
  /** Every column that the statement looks at. */
  wanted: Use[]
  picks: Pick[]
  /** Which columns of the answer this line is about, from the first up to but not including the second. */
  own: [from: number, to: number]
  /** What the choices above this line give, and what this one gives. Empty for a value that isn’t known. */
  gives: string[]
  /** What’s said about a new column, below its name. */
  under: string
  isOnce: boolean
}

const SKIP = new Set(['AS'])

/** The columns that some code looks at. */
export function usesOf(tokens: Token[]): Use[] {
  return tokens.flatMap((token, index): Use[] => {
    const [before, next] = [tokens[index - 1], tokens[index + 1]]
    const name = nameOf(token)
    if (!name || (token.kind === 'word' && keywords.has(token.up)) || next?.text === '(' || next?.text === '.' || SKIP.has(before?.up ?? '')) return []
    return [{ name: name.toLowerCase(), owner: before?.text === '.' ? nameOf(tokens[index - 2]).toLowerCase() : '' }]
  })
}

export function columnFor(columns: string[], owners: string[], { name, owner }: Use): number {
  return columns.findIndex((each, index) => each.toLowerCase() === name && (!owner || !owners.length || owners[index] === owner))
}

const parsed = new WeakMap<Found, { statements: Statement[]; ready: Frame[] }>()

/** The practice tables a program uses are there before it starts. */
const readyFor = (source: string): Frame[] => [
  { id: 0, name: null, vars: practiceIn(source).map(({ name, columns, rows }, id) => [name, { kind: 'grid', type: 'table', columns: columns.map((column) => column.name), rows: rows.map((row) => row.map((cell) => cell ?? 'NULL')), total: rows.length, id }]) },
]

function readOnce(found: Found) {
  const known = parsed.get(found)
  if (known) return known
  const source = found.lines.join('\n')
  const read = { statements: parse(source), ready: readyFor(source) }
  parsed.set(found, read)
  return read
}

const gridIn = (value: unknown): Grid | null => ((value as Grid | undefined)?.kind === 'grid' ? (value as Grid) : null)
const rowsAt = (step: Step | undefined): Grid | null => gridIn(step?.frames[1]?.vars[0]?.[1])
const tableAt = (frames: Frame[] | undefined, name: string): Grid | null => gridIn(frames?.[0]?.vars.find(([each]) => each.toLowerCase() === name.toLowerCase())?.[1])

function unmarked(grid: Grid | null): Grid | null {
  if (!grid?.marks) return grid
  const plain = { ...grid }
  delete plain.marks
  return plain
}

/** The rows that a step left. */
function leftOf(grid: Grid | null): Grid | null {
  if (!grid?.marks) return grid
  const rows = grid.rows.filter((_, index) => grid.marks![index] !== 'drop')
  const { marks, ...rest } = grid
  return { ...rest, rows, total: grid.total - marks.filter((mark) => mark === 'drop').length }
}

/** Says which table each column comes from, once their rows are side by side. */
function ownersOf(statement: Statement, frames: Frame[], columns: string[]): string[] {
  const owners: string[] = []
  for (const { table, as } of sourcesOf(statement) ?? []) {
    if (owners.length >= columns.length) break
    const grid = tableAt(frames, table)
    if (!grid) return []
    owners.push(...grid.columns.map(() => as.toLowerCase()))
  }
  return owners.length === columns.length ? owners : []
}

/** Where each column of an answer comes from. */
function picksOf(select: Clause, before: Grid | null, after: Grid | null, owners: string[]): Pick[] {
  if (!after) return []
  const columns = before?.columns ?? []
  // After HAVING, the columns are chosen already.
  if (columns.length === after.columns.length && columns.every((name, index) => name === after.columns[index]) && clauseless(select)) return columns.map((_, from) => ({ from, at: select.from }))
  const picks = itemsIn(select).flatMap(({ tokens }): Pick[] => {
    const at = tokens[0]?.from ?? select.from
    if (tokens.at(-1)?.text === '*' && tokens.length !== 2) {
      const owner = tokens.length > 1 ? nameOf(tokens[0]).toLowerCase() : ''
      return columns.flatMap((_, from) => (!owner || !owners.length || owners[from] === owner ? [{ from, at }] : []))
    }
    const [use, more] = usesOf(tokens)
    const isPlain = !!use && !more && tokens.length === (use.owner ? 3 : 1)
    return [{ from: isPlain ? columnFor(columns, owners, use) : -1, at }]
  })
  return picks.length === after.columns.length ? picks : after.columns.map((name) => ({ from: columnFor(columns, owners, { name: name.toLowerCase(), owner: '' }), at: select.from }))
}

const clauseless = ({ body }: Clause) => !body.some(({ text }) => text === '*')

/** What THEN or ELSE gives, if it’s written out. */
function givenBy({ tokens, kind }: Piece): string {
  const then = kind === 'else' ? 0 : tokens.findIndex(({ up }) => up === 'THEN')
  const [value, more] = then < 0 ? [] : tokens.slice(then + 1)
  if (!value || more) return ''
  return value.kind === 'text' ? plainText(value.text) : value.kind === 'number' ? value.text : ''
}

interface Asked {
  found: Found
  /** Counted from 0, in the program that was tried. */
  line: number
  saysFor: (piece: Piece) => Seg[][]
}

/** Everything a line did, in the order that it happened. Empty if it’s not known. */
export function stagesAt({ found, line, saysFor }: Asked): Stage[] {
  const { statements, ready } = readOnce(found)
  const { steps } = found
  const framesBefore = (index: number) => (index > 0 ? steps[index - 1]!.frames : ready)
  const all: [order: number, stage: Stage][] = []
  for (const statement of statements) {
    const pieces = statement.pieces.filter((piece) => piece.line === line + 1)
    if (!pieces.length) continue
    const isInside = ({ at = -1 }: Step) => at >= statement.from && at <= statement.to
    const start = steps.findIndex(isInside)
    if (start < 0) continue
    const first = statement.clauses[0]!
    const select = clauseOf(statement, 'select')
    const wanted = usesOf(statement.clauses.filter(({ kind }) => !['from', 'insert', 'update', 'delete', 'create', 'drop'].includes(kind)).flatMap(({ body }) => body))

    for (const piece of pieces) {
      const { kind, clause, tokens } = piece
      const isChoice = ['item', 'case', 'when', 'else', 'end'].includes(kind)
      const exact = steps.findIndex(({ at }) => at === piece.from)
      const near = steps.findIndex(({ at }) => at === clause.from)
      const isOpening = (kind === 'insert' || kind === 'update' || kind === 'delete') && exact < 0
      const index = exact >= 0 ? exact : near >= 0 && kind !== 'row' ? near : isOpening ? start : -1
      if (index < 0) continue
      const step = steps[index]!
      let last = index
      while (steps[last + 1]?.at === step.at && steps[last + 1]!.line === step.line) last++
      const final = steps[last]!
      const says = saysFor(piece)
      const own = rowsAt(step)
      const base = { kind, first: first.kind, says, told: step.told ?? '', wanted, uses: usesOf(kind === 'join' ? tokens.slice(tokens.findIndex(({ up }) => up === 'ON' || up === 'USING') + 1 || tokens.length) : tokens), owners: [], other: null, picks: [], own: [0, 0] as [number, number], gives: [], under: '', isOnce: false }

      if (first.kind === 'select') {
        const earlier = rowsAt(steps[index - 1]) && isInside(steps[index - 1]!) ? leftOf(rowsAt(steps[index - 1])) : null
        const before = step.isBroken ? own : kind === 'where' || kind === 'and' || kind === 'or' || kind === 'having' || kind === 'limit' ? unmarked(own) : earlier
        const after = step.isBroken ? null : own
        const joined = before ?? after
        const owners = joined ? ownersOf(statement, step.frames, joined.columns) : []
        const picks = select && (clause === select || isChoice) ? picksOf(select, before, after, owners) : []
        const mine = picks.flatMap(({ at }, column) => (at <= piece.to && (at >= piece.from || (isChoice && kind !== 'item' && kind !== 'case')) ? [column] : []))
        // CASE is several lines, and all of them are about the one column.
        const isCase = ['case', 'when', 'else', 'end'].includes(kind)
        const range: [number, number] = isCase ? [picks.findLastIndex(({ at }) => at <= piece.from), picks.findLastIndex(({ at }) => at <= piece.from) + 1] : mine.length ? [mine[0]!, mine.at(-1)! + 1] : [0, picks.length]
        const choices = isCase ? statement.pieces.filter((each) => (each.kind === 'when' || each.kind === 'else') && each.from <= piece.from && each.from >= (picks[range[0]]?.at ?? 0)) : []
        const use = kind === 'join' ? tableOf(tokens, clause) : null
        const grid = use && tableAt(step.frames, use.table)
        all.push([index, { ...base, name: nameOf(clauseOf(statement, 'from')?.body[0]), before, after, owners, picks, own: range, gives: choices.map(givenBy), other: use && grid ? { name: use.as.toLowerCase(), grid } : null, isOnce: clause.head.some(({ up }) => up === 'DISTINCT') }])
        continue
      }

      const name = step.name ?? nameOf(first.body[0])
      const before = tableAt(framesBefore(index), name)
      const isSame = isOpening && index === start
      const left = isSame ? before : tableAt(final.frames, name)
      // Several rows on one line went in one by one, but they’re all new here.
      const after = step.isBroken || !left ? null : last > index && before ? { ...left, marks: left.rows.map((_, row): Mark => (row >= before.rows.length ? 'new' : null)) } : left
      const column = kind === 'column' ? columnIn(tokens) : null
      const added = kind === 'insert' ? insertInto(clause).columns : []
      all.push([
        isOpening ? index - 0.5 : index,
        {
          ...base,
          name,
          before: kind === 'create' ? null : before,
          after,
          told: isSame ? '' : base.told,
          uses: kind === 'insert' ? added.map((each) => ({ name: each.toLowerCase(), owner: '' })) : kind === 'create' ? columnsIn(clause).map((each) => ({ name: each.name.toLowerCase(), owner: '' })) : kind === 'set' || kind === 'assign' ? splitAt(tokens).flatMap((each) => usesOf(each.slice(0, each.findIndex(({ text }) => text === '=') + 1 || undefined))) : kind === 'rule' ? usesOf(insideBrackets(tokens)) : base.uses,
          under: column ? [column.type, ...ruleWords(column.rules)].filter(Boolean).join('\n') : '',
        },
      ])
    }
  }
  return all.sort(([a], [b]) => a - b).map(([, stage]) => stage)
}

const tableOf = (tokens: Token[], { head }: Clause) => {
  const body = tokens.slice(head.length)
  const [name, second, third] = body
  const nickname = second?.up === 'AS' ? third : second
  return name ? { table: nameOf(name), as: nickname && nickname.kind === 'word' && !keywords.has(nickname.up) ? nameOf(nickname) : nameOf(name) } : null
}

/** `NOT NULL UNIQUE` is two rules. */
function ruleWords(rules: Token[]): string[] {
  const words: string[] = []
  rules.forEach(({ up, text }, index) => {
    if (['PRIMARY', 'NOT', 'UNIQUE', 'DEFAULT', 'CHECK', 'REFERENCES'].includes(up) || !index) words.push(up)
    else words.push(`${words.pop()}${/^[(),.]$/.test(text) || /\($/.test(words.at(-1) ?? '') ? '' : ' '}${text}`)
  })
  return words
}
