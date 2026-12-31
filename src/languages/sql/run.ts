import type { Cell, Database, SqlJs } from 'sql.js'
import { type Limits, Stop } from '../../runner/recorder'
import type { Frame, Grid, Mark, ProgramError, RunResult, Step } from '../../runner/types'
import { type Clause, clauseOf, columnsIn, insertInto, itemsIn, nameOf, parse, type Piece, rowsIn, type Statement } from './parse'
import { fillingOf, practiceIn } from './practice'
import { splitAt } from './scan'

/*
 * Runs SQL on a real SQLite database, and writes down what each clause does.
 * A question is asked again and again, each time with one more clause, so there’s something to see after every one.
 */

/** Rows that can be looked at in a step, and in the answer. */
const IN_STEP = 20
const IN_ANSWER = 200
/** Rows that are compared, to tell which ones a clause kept. */
const COMPARED = 5000
const MOST_ROWS = 200_000

type Rows = Pick<Grid, 'columns' | 'rows' | 'total'>

/** SQLite keeps 15 digits, so 0.1 + 0.2 is 0.3. */
export function cellText(cell: Cell): string {
  if (cell === null) return 'NULL'
  if (typeof cell === 'number') return Number.isInteger(cell) ? String(cell) : String(Number(cell.toPrecision(15)))
  return typeof cell === 'string' ? cell : `${cell.length} bytes`
}

const keyOf = (row: string[]) => JSON.stringify(row)

/** Marks the rows that are also in another list. The same row can be there more than once. */
function marksFor(rows: string[][], others: string[][], isThere: Mark, isGone: Mark): Mark[] {
  const left = new Map<string, number>()
  for (const row of others) left.set(keyOf(row), (left.get(keyOf(row)) ?? 0) + 1)
  return rows.map((row) => {
    const count = left.get(keyOf(row)) ?? 0
    left.set(keyOf(row), count - 1)
    return count > 0 ? isThere : isGone
  })
}

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

export const isNumeric = (text: string) => /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(text)

/** A table in plain letters. Numbers line up on the right. */
export function drawnInText({ columns, rows, total }: Rows): string {
  const isRight = columns.map((_, column) => rows.length > 0 && rows.every((row) => isNumeric(row[column]!) || row[column] === 'NULL') && rows.some((row) => isNumeric(row[column]!)))
  const widths = columns.map((name, column) => Math.max(name.length, ...rows.map((row) => row[column]!.length)))
  const line = (cells: string[]) => cells.map((cell, column) => (isRight[column] ? cell.padStart(widths[column]!) : cell.padEnd(widths[column]!))).join(' | ').trimEnd()
  const more = total > rows.length ? [`… ${total - rows.length} more`] : []
  return [line(columns), widths.map((width) => '-'.repeat(width)).join('-+-'), ...rows.map(line), ...(rows.length ? more : ['(no rows)'])].join('\n')
}

/** The program can’t go on. */
class SqlProblem extends Error {
  readonly line: number

  constructor(message: string, line: number) {
    super(message)
    this.line = line
  }
}

const SIMPLE = new Set(['select', 'from', 'join', 'where', 'group', 'having', 'order', 'limit'])

class Session {
  private db: Database
  private source: string
  private isQuiet: boolean
  private most: number
  private deadline: number
  private steps: Step[] = []
  private output = ''
  private grids: [number, number, Grid][] = []
  private isCut = false
  private known: [string, Grid][] | null = null

  constructor(SQL: Pick<SqlJs, 'Database'>, source: string, { steps = 1000, seconds = 5, once = false }: Limits) {
    this.db = new SQL.Database()
    this.source = source
    this.isQuiet = once
    this.most = steps
    this.deadline = performance.now() + seconds * 1000
  }

  run(): RunResult {
    let error: ProgramError | null = null
    let reason: RunResult['reason'] = null
    try {
      for (const table of practiceIn(this.source)) this.db.run(fillingOf(table))
      const statements = parse(this.source)
      statements.forEach((statement, index) => {
        this.known = null
        if (!this.isQuiet && !statement.isEnded && index < statements.length - 1) throw new SqlProblem('missing ;', statement.endLine)
        try {
          this.statement(statement)
        } catch (problem) {
          if (problem instanceof Stop || problem instanceof SqlProblem) throw problem
          if (!this.isQuiet) throw new SqlProblem(messageOf(problem), this.lineFor(messageOf(problem), statement))
        }
      })
    } catch (problem) {
      if (problem instanceof Stop) reason = problem.reason === 'output' ? 'output' : 'time'
      else if (problem instanceof SqlProblem) error = { type: 'SQL', message: problem.message, line: problem.line }
      else throw problem
    } finally {
      this.db.close()
    }
    return {
      status: error ? 'error' : reason ? 'stopped' : 'done',
      reason,
      steps: this.steps,
      output: this.output,
      typed: [],
      question: '',
      truncated: this.isCut,
      grids: this.grids,
      error,
    }
  }

  /* Asking the database */

  private read(sql: string, most = COMPARED): Rows {
    const prepared = this.db.prepare(sql)
    try {
      const rows: string[][] = []
      let total = 0
      while (prepared.step()) {
        if (++total % 64 === 0 && performance.now() > this.deadline) throw new Stop('time')
        if (total > MOST_ROWS) throw new Stop('output')
        if (rows.length < most) rows.push(prepared.get().map(cellText))
      }
      return { columns: prepared.getColumnNames(), rows, total }
    } finally {
      prepared.free()
    }
  }

  private text = (...clauses: (Clause | undefined)[]) => clauses.flatMap((clause) => (clause ? [this.source.slice(clause.from, clause.to)] : [])).join('\n')

  /** Every table there is right now. */
  private tables(): [string, Grid][] {
    this.known ??= this.read("SELECT name FROM sqlite_schema WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY rowid").rows.flatMap(([name], id): [string, Grid][] => {
      const all = this.attempt(() => this.read(`SELECT * FROM ${quoted(name!)}`))
      return all ? [[name!, gridOf(all, 'table', id)]] : []
    })
    return this.known
  }

  private table = (name: string) => this.tables().find(([each]) => each.toLowerCase() === name.toLowerCase())?.[1]

  private attempt<T>(work: () => T): T | null {
    try {
      return work()
    } catch (problem) {
      if (problem instanceof Stop) throw problem
      return null
    }
  }

  /* Writing down what happened */

  /** `rows` is what a question has found so far. `instead` is a table with marks on it, or one that’s still being made. */
  private step({ line, from }: { line: number; from: number }, { rows, instead, ...extra }: { rows?: Grid; instead?: [string, Grid] } & Partial<Step> = {}, out = this.output.length) {
    if (this.steps.length >= this.most) {
      this.isCut = true
      return
    }
    const tables = this.tables().map((each): [string, Grid] => (each[0].toLowerCase() === instead?.[0].toLowerCase() ? [each[0], instead[1]] : each))
    if (instead && !this.table(instead[0])) tables.push(instead)
    const frames: Frame[] = [{ id: 0, name: null, vars: tables }]
    if (rows) frames.push({ id: 1, name: 'rows', vars: [['rows', rows]] })
    this.steps.push({ event: 'line', line, func: null, frames, hidden: 0, out, expr: null, filled: null, value: null, at: from, ...extra })
  }

  private show(answer: Rows): { wrote: string } {
    const shown = { ...answer, rows: answer.rows.slice(0, IN_ANSWER) }
    const from = this.output.length
    const wrote = `${from ? '\n' : ''}${drawnInText(shown)}\n`
    this.output += wrote
    this.grids.push([from, this.output.length, { kind: 'grid', type: 'rows', ...shown, id: this.grids.length }])
    if (this.output.length > 200_000) throw new Stop('output')
    return { wrote }
  }

  /* Statements */

  private statement(statement: Statement) {
    // Whatever’s wrong with it is told before any of it runs.
    if (!this.isQuiet) this.db.prepare(this.source.slice(statement.from, statement.to)).free()
    const { clauses } = statement
    switch (clauses[0]!.kind) {
      case 'select': return clauseOf(statement, 'from') && clauses.every(({ kind }) => SIMPLE.has(kind)) && clauses.filter(({ kind }) => kind === 'select').length === 1 ? this.question(statement) : this.whole(statement)
      case 'insert': return clauseOf(statement, 'values') ? this.insert(statement) : this.whole(statement)
      case 'update': return clauseOf(statement, 'set') && !clauseOf(statement, 'from') ? this.update(statement) : this.whole(statement)
      case 'delete': return this.remove(statement)
      case 'create': return columnsIn(clauses[0]!).length ? this.create(statement) : this.whole(statement)
      default: return this.whole(statement)
    }
  }

  /** Runs all of it at once. */
  private whole(statement: Statement) {
    const first = statement.clauses[0]!
    const answer = this.read(this.source.slice(statement.from, statement.to))
    this.known = null
    if (!answer.columns.length) return this.step(first)
    const out = this.output.length
    const wrote = this.show(answer)
    this.step(first, { rows: gridOf(answer, 'rows', out + 1), value: many(answer.total, 'row'), ...wrote })
  }

  /** `SELECT … FROM …`, in the order that it’s worked out: FROM comes first, and SELECT nearly last. */
  private question(statement: Statement) {
    const pick = (kind: Clause['kind']) => clauseOf(statement, kind)
    const [select, from] = [pick('select')!, pick('from')!]
    let base = this.text(from)
    let where = ''
    let group = ''
    let rows: Rows | null = null
    const stages: [Clause, Partial<Step> & { rows: Grid }][] = []
    let id = this.output.length + 1
    const note = (clause: Clause, found: Rows, told: string, marks?: Mark[], extra: Partial<Grid> = {}) => {
      const grid = { ...gridOf(found, 'rows', id++), ...(marks ? { marks: marks.slice(0, IN_STEP) } : {}), ...extra }
      stages.push([clause, { rows: grid, value: many(marks ? marks.filter((mark) => mark !== 'drop').length : found.total, 'row'), told }])
    }
    /** While someone’s still typing, a clause that can’t run yet is left out of the rest. */
    const stage = (clause: Clause | undefined, work: () => void): boolean => {
      if (!clause) return false
      if (!this.isQuiet) {
        work()
        return true
      }
      const isFine = this.attempt(() => (work(), true)) ?? false
      if (!isFine && rows) stages.push([clause, { rows: gridOf(rows, 'rows', id++), isBroken: true }])
      return isFine
    }

    stage(from, () => {
      rows = this.read(`SELECT * ${base}`)
      note(from, rows, `${many(rows.total, 'row')} to start with.`)
    })
    for (const join of statement.clauses.filter(({ kind }) => kind === 'join')) {
      stage(join, () => {
        const next = `${base}\n${this.text(join)}`
        rows = this.read(`SELECT * ${next}`)
        base = next
        note(join, rows, `${many(rows.total, 'row')} now, with the columns side by side.`)
      })
    }
    stage(pick('where'), () => {
      const text = this.text(pick('where'))
      const next = this.read(`SELECT * ${base}\n${text}`)
      const marks = marksFor(rows!.rows, next.rows, 'keep', 'drop')
      note(pick('where')!, rows!, stayed(next.total, rows!.total, 'row'), marks)
      where = text
      rows = next
    })
    stage(pick('group'), () => {
      const text = this.text(pick('group'))
      const by = this.keysOf(pick('group')!, select)
      const all = this.read(`SELECT ${by.map((code) => `(${code})`).join(', ')}, * ${base}\n${where}\nORDER BY ${by.map((_, index) => index + 1).join(', ')}`)
      // The first few columns only say which group it is.
      const keys = [...new Set(all.rows.map((row) => keyOf(row.slice(0, by.length))))]
      const groups = all.rows.map((row) => keys.indexOf(keyOf(row.slice(0, by.length))))
      const own = { columns: all.columns.slice(by.length), rows: all.rows.map((row) => row.slice(by.length)), total: all.total }
      // Not everything can be grouped by, such as COUNT(*).
      this.read(`SELECT ${by.join(', ')} ${base}\n${where}\nGROUP BY ${by.map((_, index) => index + 1).join(', ')}`)
      note(pick('group')!, own, `${many(keys.length, 'group')}.`, undefined, { groups: groups.slice(0, IN_STEP) })
      stages.at(-1)![1].value = many(keys.length, 'group')
      group = text
    })
    const chosen = this.text(select)
    let having = ''
    stage(pick('having'), () => {
      const text = this.text(pick('having'))
      const before = this.read(`${chosen}\n${base}\n${where}\n${group}`)
      const after = this.read(`${chosen}\n${base}\n${where}\n${group}\n${text}`)
      note(pick('having')!, before, stayed(after.total, before.total, 'group'), marksFor(before.rows, after.rows, 'keep', 'drop'))
      having = text
    })
    const isChosen = stage(select, () => {
      rows = this.read(`${chosen}\n${base}\n${where}\n${group}\n${having}`)
      note(select, rows, `${many(rows.total, 'row')} to show.`)
    })
    let order = ''
    if (isChosen) {
      stage(pick('order'), () => {
        rows = this.read(`${chosen}\n${base}\n${where}\n${group}\n${having}\n${this.text(pick('order'))}`)
        order = this.text(pick('order'))
        note(pick('order')!, rows, 'The same rows, in a new order.')
      })
      stage(pick('limit'), () => {
        const next = this.read(`${chosen}\n${base}\n${where}\n${group}\n${having}\n${order}\n${this.text(pick('limit'))}`)
        const skipped = Number(/\bOFFSET\s+(\d+)/i.exec(this.text(pick('limit')))?.[1] ?? /^\w+\s+(\d+)\s*,/.exec(this.text(pick('limit')))?.[1] ?? 0)
        note(pick('limit')!, rows!, stayed(next.total, rows!.total, 'row'), rows!.rows.map((_, index) => (index >= skipped && index < skipped + next.total ? 'keep' : 'drop')))
        rows = next
      })
    }
    stages.forEach(([clause, extra], index) => {
      const isLast = index === stages.length - 1 && isChosen
      const before = this.output.length
      this.step(clause, { ...extra, ...(isLast && rows ? this.show(rows) : {}) }, isLast ? this.output.length : before)
    })
  }

  /** What the rows are grouped by. It can be the heading of something in SELECT, or its place in there. */
  private keysOf(group: Clause, select: Clause): string[] {
    const items = itemsIn(select)
    return splitAt(group.body).map((tokens) => {
      const code = this.source.slice(tokens[0]!.from, tokens.at(-1)!.to)
      const item = /^\d+$/.test(code) ? items[Number(code) - 1] : tokens.length === 1 ? items.find((each) => each.isRenamed && each.heading.toLowerCase() === nameOf(tokens[0]).toLowerCase()) : undefined
      return item?.tokens.length ? this.source.slice(item.tokens[0]!.from, item.tokens.at(-1)!.to) : code
    })
  }

  private insert(statement: Statement) {
    const [insert, values] = [clauseOf(statement, 'insert')!, clauseOf(statement, 'values')!]
    const { table } = insertInto(insert)
    const rest = statement.clauses.filter(({ from }) => from > values.from)
    const rows = rowsIn(values)
    if (rows[0]?.[0]!.line !== insert.line) this.step(insert, { name: table })
    // Each row goes in on its own, so there’s something to see. If one is wrong, none of them stay.
    this.db.run('SAVEPOINT rows_going_in')
    for (const row of rows) {
      const before = this.table(table)
      const place = statement.pieces.findLast((piece: Piece) => piece.from <= row[0]!.from)!
      try {
        this.read(`${this.text(insert)} VALUES ${this.source.slice(row[0]!.from, row.at(-1)!.to)} ${this.text(...rest)}`)
        this.known = null
      } catch (problem) {
        if (this.isQuiet) continue
        this.db.run('ROLLBACK TO rows_going_in; RELEASE rows_going_in')
        throw new SqlProblem(messageOf(problem), row[0]!.line)
      }
      const after = this.table(table)
      const marks = after && marksFor(after.rows, before?.rows ?? [], null, 'new')
      this.step(row[0]!.line === place.line ? place : { line: row[0]!.line, from: row[0]!.from }, { name: table, ...(after ? { instead: [table, { ...after, marks }], value: many(after.total, 'row') } : {}) })
    }
    this.db.run('RELEASE rows_going_in')
  }

  /** Marks the rows that a WHERE is about. */
  private chosenRows(table: string, where: Clause | undefined, mark: Mark, other: Mark): Grid | null {
    const all = this.table(table)
    if (!all) return null
    const found = this.read(`SELECT * FROM ${quoted(table)} ${this.text(where)}`)
    return { ...all, marks: marksFor(all.rows, found.rows, mark, other) }
  }

  private update(statement: Statement) {
    const [update, set, where] = [clauseOf(statement, 'update')!, clauseOf(statement, 'set')!, clauseOf(statement, 'where')]
    const table = nameOf(update.body[0])
    if (set.line !== update.line) this.step(update, { name: table })
    if (where) this.noteChosen(where, table, 'keep', null, (count) => `${many(count, 'row')} to change.`)
    const before = this.table(table)
    this.read(this.source.slice(statement.from, statement.to))
    this.known = null
    const after = this.table(table)
    const marks = after?.rows.map((row, index): Mark => (before && keyOf(before.rows[index] ?? []) !== keyOf(row) ? 'changed' : null))
    const count = this.db.getRowsModified()
    this.step(set, { name: table, told: `${many(count, 'row')} changed.`, value: many(count, 'row'), ...(after ? { instead: [table, { ...after, marks }] } : {}) })
  }

  private remove(statement: Statement) {
    const [remove, where] = [clauseOf(statement, 'delete')!, clauseOf(statement, 'where')]
    const table = nameOf(remove.body[0])
    if (where) this.noteChosen(where, table, 'drop', null, (count) => `${many(count, 'row')} to take out.`)
    this.read(this.source.slice(statement.from, statement.to))
    const count = this.db.getRowsModified()
    this.known = null
    this.step(remove, { name: table, told: `${many(count, 'row')} gone.`, value: many(count, 'row') })
  }

  private noteChosen(where: Clause, table: string, mark: Mark, other: Mark, told: (count: number) => string) {
    const chosen = this.isQuiet ? this.attempt(() => this.chosenRows(table, where, mark, other)) : this.chosenRows(table, where, mark, other)
    if (!chosen) return this.step(where, { name: table, isBroken: true })
    const count = chosen.marks!.filter((each) => each === mark).length
    this.step(where, { name: table, instead: [table, chosen], told: told(count), value: many(count, 'row') })
  }

  /** The columns come one at a time, the way they’re written. */
  private create(statement: Statement) {
    const create = statement.clauses[0]!
    const name = nameOf(create.body[0])
    const columns = columnsIn(create)
    const wasThere = !!this.table(name)
    try {
      this.db.run(this.source.slice(statement.from, statement.to))
    } catch (problem) {
      if (!this.isQuiet || wasThere) throw problem
      this.db.run(`CREATE TABLE ${quoted(name)} (${columns.map((column) => `${quoted(column.name)} ${column.type}`).join(', ')})`)
    }
    this.known = null
    const own = this.table(name) ?? gridOf({ columns: [], rows: [], total: 0 }, 'table', 0)
    const later = statement.pieces.filter(({ kind }) => kind === 'column' || kind === 'rule')
    if (wasThere || !later.length) return this.step(create, { name })
    const madeBy = (piece: Piece) => columns.filter(({ tokens }) => tokens[0]!.from < piece.to).length
    this.step(create, { name, instead: [name, { ...own, columns: own.columns.slice(0, columns.filter(({ tokens }) => tokens[0]!.from < later[0]!.from).length) }] })
    for (const piece of later) this.step(piece, { name, instead: [name, { ...own, columns: own.columns.slice(0, madeBy(piece)) }] })
  }

  /** Finds the line that SQLite is talking about. */
  private lineFor(message: string, { tokens, from, line, endLine, clauses }: Statement): number {
    const near = /near "(.+?)": syntax error/s.exec(message)?.[1]
    if (near) {
      const isHere = (to: number) => {
        try {
          this.db.prepare(this.source.slice(from, to)).free()
          return false
        } catch (problem) {
          return messageOf(problem) === message
        }
      }
      return tokens.find(({ text, to }) => text === near && isHere(to))?.line ?? line
    }
    if (/incomplete input|unrecognized token/.test(message)) return tokens.find(({ isOpen }) => isOpen)?.line ?? endLine
    const wanted = /^no such \w+: (?:.*\.)?(.+)$/.exec(message)?.[1] ?? /^ambiguous column name: (?:.*\.)?(.+)$/.exec(message)?.[1] ?? /has no column named (.+)$/.exec(message)?.[1] ?? /misuse of (?:aggregate|window)(?: function)?:? (\w+)/.exec(message)?.[1] ?? /wrong number of arguments to function (\w+)/.exec(message)?.[1]
    const found = wanted && tokens.find((token) => nameOf(token).toLowerCase() === wanted.toLowerCase())
    if (found) return found.line
    if (/values/i.test(message)) return clauses.find(({ kind }) => kind === 'values')?.line ?? line
    if (/HAVING/.test(message)) return clauses.find(({ kind }) => kind === 'having')?.line ?? line
    return clauses.find(({ kind }) => kind === 'set')?.line ?? line
  }
}

const messageOf = (problem: unknown) => (problem instanceof Error ? problem.message : String(problem))
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`
const gridOf = ({ columns, rows, total }: Rows, type: Grid['type'], id: number): Grid => ({ kind: 'grid', type, columns, rows: rows.slice(0, IN_STEP), total, id })

function stayed(kept: number, all: number, word: string): string {
  if (kept === all) return all === 1 ? `The only ${word} stays.` : `All ${many(all, word)} stay.`
  if (!kept) return all === 1 ? `The only ${word} goes, so nothing is left.` : `All ${many(all, word)} go, so nothing is left.`
  return `${many(kept, word)} ${kept === 1 ? 'stays' : 'stay'}, and ${all - kept} ${all - kept === 1 ? 'goes' : 'go'}.`
}

export const runProgram = (SQL: Pick<SqlJs, 'Database'>, source: string, limits: Limits = {}): RunResult => new Session(SQL, source, limits).run()
