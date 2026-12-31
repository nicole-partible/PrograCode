import data from './practice.txt?raw'
import { nameOf, parse } from './parse'
import { scan, type Token } from './scan'

/* Tables that are always there to practise with. They’re written down in practice.txt: a topic, its tables, and their rows. An empty place is NULL. */

export interface PracticeTable {
  name: string
  columns: { name: string; type: string }[]
  rows: (string | null)[][]
  /** What’s in its columns, as CREATE TABLE has it. */
  plan: string
}

export interface Topic {
  name: string
  tables: PracticeTable[]
}

function read(text: string): Topic[] {
  const topics: Topic[] = []
  for (const line of text.split(/\r?\n/)) {
    const [, name, plan] = /^(\w+): (.+)$/.exec(line) ?? []
    if (line.startsWith('# ')) topics.push({ name: line.slice(2), tables: [] })
    else if (name && plan) topics.at(-1)!.tables.push({ name, plan, columns: plan.split(', ').map((column) => ({ name: column.split(' ')[0]!, type: column.split(' ')[1]! })), rows: [] })
    else if (line) topics.at(-1)!.tables.at(-1)!.rows.push(line.split('|').map((cell) => cell || null))
  }
  return topics
}

export const practice: Topic[] = read(data)

const byName = new Map(practice.flatMap(({ tables }) => tables.map((table) => [table.name, table])))

/** SQL that makes a table and fills it. */
export function fillingOf({ name, plan, columns, rows }: PracticeTable): string {
  const cell = (value: string | null, column: number) => (value === null ? 'NULL' : columns[column]!.type === 'TEXT' ? `'${value.replaceAll("'", "''")}'` : value)
  return `CREATE TABLE ${name} (${plan}); INSERT INTO ${name} VALUES ${rows.map((row) => `(${row.map(cell).join(', ')})`).join(', ')};`
}

/** Words that have the name of a table after them. */
const BEFORE_TABLE = new Set(['FROM', 'JOIN', 'INTO', 'UPDATE', 'TABLE', 'EXISTS', 'REFERENCES'])

/** The names of tables that a program uses, wherever they are in it. */
export function tableNames(tokens: Token[]): Token[] {
  const found: Token[] = []
  let isListing = false
  let isIndex = false
  tokens.forEach((token, index) => {
    const before = tokens[index - 1]
    // `CREATE INDEX by_name ON pets` has it after ON.
    isIndex = token.up === 'INDEX' || (isIndex && token.text !== ';')
    if (token.up === 'FROM') isListing = true
    // `FROM pets, owners` lists more than one.
    else if (/^(WHERE|JOIN|ON|GROUP|ORDER|LIMIT|SELECT|SET|VALUES|\(|\)|;)$/.test(token.up)) isListing = false
    if (before && nameOf(token) && !['IF', 'NOT', 'SELECT'].includes(token.up) && (BEFORE_TABLE.has(before.up) || (isIndex && before.up === 'ON') || (isListing && before.text === ','))) found.push(token)
  })
  return found
}

/** The tables and views that a program makes itself. */
export function madeIn(source: string): Set<string> {
  return new Set(
    parse(source).flatMap(({ clauses: [first] }) => {
      if (first!.kind === 'with') return first!.body.flatMap((token, index, all) => (all[index + 1]?.up === 'AS' ? [nameOf(token).toLowerCase()] : []))
      return first!.kind === 'create' || first!.kind === 'view' ? [nameOf(first!.body[0]).toLowerCase()] : []
    }),
  )
}

/** The practice tables that a program uses. If it makes one with the same name, it gets its own. */
export function practiceIn(source: string): PracticeTable[] {
  const made = madeIn(source)
  const used = new Set(tableNames(scan(source)).map((token) => nameOf(token).toLowerCase()))
  return [...used].flatMap((name) => (made.has(name) ? [] : (byName.get(name) ?? [])))
}

export const practiceNames = [...byName.keys()]
