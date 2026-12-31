import { plainName, scan, splitAt, type Token } from './scan'

/* SQL, taken apart the way it’s read: statements, then clauses, then the lines that a clause is written on. */

export type ClauseKind =
  | 'select' | 'from' | 'join' | 'where' | 'group' | 'having' | 'order' | 'limit' | 'union'
  | 'insert' | 'values' | 'conflict' | 'returning'
  | 'update' | 'set' | 'delete'
  | 'create' | 'view' | 'index' | 'drop' | 'alter' | 'with' | 'work' | 'other'

/** What one line of a clause does. A clause on one line has one piece, of its own kind. */
export type PieceKind = ClauseKind | 'and' | 'or' | 'item' | 'case' | 'when' | 'else' | 'end' | 'row' | 'assign' | 'column' | 'rule'

export interface Clause {
  kind: ClauseKind
  /** The words that begin it, such as `GROUP BY`. */
  head: Token[]
  body: Token[]
  from: number
  to: number
  line: number
}

export interface Piece {
  kind: PieceKind
  clause: Clause
  statement: Statement
  tokens: Token[]
  from: number
  to: number
  /** 1-based. */
  line: number
  endLine: number
}

export interface Statement {
  tokens: Token[]
  clauses: Clause[]
  pieces: Piece[]
  from: number
  /** Just before its `;`. */
  to: number
  line: number
  endLine: number
  /** Whether there’s a `;` at the end. */
  isEnded: boolean
}

export interface Column {
  name: string
  /** In capitals, without its size: `VARCHAR`. Empty if there’s none. */
  type: string
  /** What else is said about it: `NOT NULL`. */
  rules: Token[]
  tokens: Token[]
}

const STARTERS = new Set(['SELECT', 'INSERT', 'CREATE', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'WITH', 'REPLACE', 'BEGIN', 'COMMIT', 'ROLLBACK', 'PRAGMA', 'EXPLAIN'])
const JOINS = new Set(['LEFT', 'RIGHT', 'FULL', 'INNER', 'OUTER', 'CROSS', 'NATURAL', 'JOIN'])
const SETS = new Set(['UNION', 'INTERSECT', 'EXCEPT'])

/** Whether a word like SELECT carries on what’s there already, instead of starting something new. */
function carriesOn(before: Token[], token: Token, depth: number): boolean {
  const last = before.at(-1)!
  if (depth > 0) return last.text === '(' || SETS.has(last.up) || last.up === 'ALL'
  if (SETS.has(last.up) || ['ALL', 'AS', 'EXPLAIN', 'PLAN', 'DO', 'ON'].includes(last.up)) return true
  const first = before[0]!.up
  if (first === 'WITH') return last.text === ')' && !before.some(({ up }, index) => index > 0 && STARTERS.has(up) && depthAt(before, index) === 0)
  if (token.up === 'SELECT' && (first === 'INSERT' || first === 'REPLACE')) return !before.some(({ up }) => up === 'VALUES' || up === 'SELECT')
  return false
}

function depthAt(tokens: Token[], index: number): number {
  let depth = 0
  for (const { text } of tokens.slice(0, index)) depth += text === '(' ? 1 : text === ')' ? -1 : 0
  return depth
}

export function parse(source: string): Statement[] {
  const groups: { tokens: Token[]; isEnded: boolean }[] = []
  let [current, depth] = [[] as Token[], 0]
  const close = (isEnded: boolean) => {
    if (current.length) groups.push({ tokens: current, isEnded })
    current = []
    depth = 0
  }
  for (const token of scan(source)) {
    if (token.text === ';') {
      close(true)
      continue
    }
    if (current.length && token.isFirst && STARTERS.has(token.up) && !carriesOn(current, token, depth)) close(false)
    if (token.text === '(') depth++
    else if (token.text === ')') depth = Math.max(0, depth - 1)
    current.push(token)
  }
  close(false)
  return groups.map(({ tokens, isEnded }) => {
    const [first, last] = [tokens[0]!, tokens.at(-1)!]
    const statement: Statement = { tokens, clauses: clausesOf(tokens), pieces: [], from: first.from, to: last.to, line: first.line, endLine: last.line, isEnded }
    statement.pieces = statement.clauses.flatMap((clause) => piecesOf(clause, statement))
    return statement
  })
}

/** How many words begin a clause here, and which one it is. `null` if none does. */
function startOf(tokens: Token[], at: number, first: string): { kind: ClauseKind; size: number } | null {
  const word = (offset: number) => tokens[at + offset]?.up
  const upTo = (...words: string[]) => {
    let size = 1
    while (words.includes(word(size) ?? '')) size++
    return size
  }
  switch (word(0)) {
    case 'SELECT': return { kind: 'select', size: upTo('DISTINCT', 'ALL') }
    case 'FROM': return { kind: 'from', size: 1 }
    case 'WHERE': return { kind: 'where', size: 1 }
    case 'GROUP': return { kind: 'group', size: upTo('BY') }
    case 'HAVING': return { kind: 'having', size: 1 }
    case 'ORDER': return { kind: 'order', size: upTo('BY') }
    case 'LIMIT': return { kind: 'limit', size: 1 }
    case 'RETURNING': return { kind: 'returning', size: 1 }
    case 'UNION':
    case 'INTERSECT':
    case 'EXCEPT': return { kind: 'union', size: upTo('ALL') }
    case 'VALUES': return { kind: 'values', size: 1 }
    case 'SET':
      if (first === 'UPDATE') return { kind: 'set', size: 1 }
      break
    case 'ON':
      if (word(1) === 'CONFLICT') return { kind: 'conflict', size: 2 }
  }
  if (JOINS.has(word(0) ?? '') && at > 0 && first !== 'CREATE') return { kind: 'join', size: upTo(...JOINS) }
  if (at > 0 && !(first === 'WITH' && depthAt(tokens, at) === 0)) return null
  switch (word(0)) {
    case 'INSERT':
    case 'REPLACE': return { kind: 'insert', size: upTo('OR', 'REPLACE', 'IGNORE', 'ABORT', 'FAIL', 'ROLLBACK', 'INTO') }
    case 'UPDATE': return { kind: 'update', size: upTo('OR', 'REPLACE', 'IGNORE') }
    case 'DELETE': return { kind: 'delete', size: upTo('FROM') }
    case 'DROP': return { kind: 'drop', size: upTo('TABLE', 'VIEW', 'INDEX', 'IF', 'EXISTS') }
    case 'ALTER': return { kind: 'alter', size: upTo('TABLE') }
    case 'WITH': return at ? null : { kind: 'with', size: upTo('RECURSIVE') }
    case 'BEGIN':
    case 'COMMIT':
    case 'ROLLBACK': return { kind: 'work', size: 1 }
    case 'CREATE': {
      const size = upTo('TEMP', 'TEMPORARY', 'UNIQUE', 'TABLE', 'VIEW', 'INDEX', 'IF', 'NOT', 'EXISTS')
      const words = tokens.slice(at, at + size).map(({ up }) => up)
      return { kind: words.includes('VIEW') ? 'view' : words.includes('INDEX') ? 'index' : 'create', size }
    }
  }
  return at ? null : { kind: 'other', size: 1 }
}

function clausesOf(tokens: Token[]): Clause[] {
  const clauses: Clause[] = []
  const first = tokens[0]!.up
  let depth = 0
  for (let at = 0; at < tokens.length; ) {
    const token = tokens[at]!
    // A bracket that never closes doesn’t swallow the clauses below it.
    const isClause = token.isFirst && ['FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'VALUES'].includes(token.up) && depth > 0 && !closesLater(tokens, at)
    if (isClause) depth = 0
    const start = depth === 0 ? startOf(tokens, at, first) : null
    if (start) {
      const head = tokens.slice(at, at + start.size)
      clauses.push({ kind: start.kind, head, body: [], from: token.from, to: head.at(-1)!.to, line: token.line })
      at += start.size
      continue
    }
    if (token.text === '(') depth++
    else if (token.text === ')') depth = Math.max(0, depth - 1)
    const clause = clauses.at(-1)!
    clause.body.push(token)
    clause.to = token.to
    at++
  }
  return clauses
}

function closesLater(tokens: Token[], at: number): boolean {
  let depth = 0
  for (const { text } of tokens.slice(at)) {
    depth += text === '(' ? 1 : text === ')' ? -1 : 0
    if (depth < 0) return true
  }
  return false
}

const CASES: Record<string, PieceKind> = { CASE: 'case', WHEN: 'when', ELSE: 'else', END: 'end' }
const RULES = new Set(['PRIMARY', 'FOREIGN', 'UNIQUE', 'CHECK', 'CONSTRAINT'])

/** What a new line inside a clause is. `null` if it only carries on the line above. */
function newLine(kind: ClauseKind, token: Token, depth: number): PieceKind | null {
  if (kind === 'create') return depth === 1 && token.text !== ')' ? (RULES.has(token.up) ? 'rule' : 'column') : null
  if (depth > 0) return null
  if (CASES[token.up]) return CASES[token.up]!
  switch (kind) {
    case 'where':
    case 'having':
    case 'join': return token.up === 'AND' ? 'and' : token.up === 'OR' ? 'or' : null
    case 'select': return token.up === 'AS' ? null : 'item'
    case 'values': return token.text === '(' ? 'row' : null
    case 'set': return 'assign'
    default: return null
  }
}

function piecesOf(clause: Clause, statement: Statement): Piece[] {
  const pieces: Piece[] = []
  const add = (kind: PieceKind, token: Token) => pieces.push({ kind, clause, statement, tokens: [], from: token.from, to: token.to, line: token.line, endLine: token.line })
  let depth = 0
  const tokens = [...clause.head, ...clause.body]
  tokens.forEach((token, index) => {
    if (token.text === ')') depth = Math.max(0, depth - 1)
    const kind = index ? (token.isFirst ? newLine(clause.kind, token, token.text === ')' ? depth + 1 : depth) : null) : clause.kind
    if (kind) add(kind, token)
    const piece = pieces.at(-1)!
    piece.tokens.push(token)
    piece.to = token.to
    piece.endLine = token.line
    if (token.text === '(') depth++
  })
  // The bracket at the end of a table doesn’t belong to its last column.
  const last = pieces.at(-1)!
  while (clause.kind === 'create' && last.tokens.length > 1 && last.tokens.at(-1)!.text === ')' && last.tokens.at(-1)!.isFirst) {
    last.tokens.pop()
    last.to = last.tokens.at(-1)!.to
    last.endLine = last.tokens.at(-1)!.line
  }
  return pieces
}

/* What’s inside the clauses */

export const clauseOf = ({ clauses }: Statement, kind: ClauseKind) => clauses.find((clause) => clause.kind === kind)

/** The code of some tokens, on one line. */
export function codeOf(tokens: Token[], source: string): string {
  if (!tokens.length) return ''
  return tokens.map(({ from, to }, index) => (index ? (from > tokens[index - 1]!.to ? ' ' : '') : '') + source.slice(from, to)).join('')
}

export const nameOf = (token: Token | undefined) => (token && (token.kind === 'word' || token.kind === 'name') ? plainName(token.text) : '')

export interface TableUse {
  table: string
  /** Its nickname, or its own name. */
  as: string
  token: Token
}

/** `fruits`, `fruits f` or `fruits AS f`. `null` for a query in brackets. */
export function tableIn(tokens: Token[]): TableUse | null {
  const [token, second, third] = tokens
  const table = nameOf(token)
  if (!table || second?.text === '(') return null
  const isNickname = second && second.up !== 'ON' && second.up !== 'USING' && second.text !== '.'
  return { table, as: (isNickname && nameOf(second.up === 'AS' ? third : second)) || table, token: token! }
}

/** Every table a statement reads from, with its nickname. `null` if one of them is a query in brackets. */
export function sourcesOf({ clauses }: Statement): TableUse[] | null {
  const found = clauses.flatMap(({ kind, body }) => (kind === 'from' ? splitAt(body).map(tableIn) : kind === 'join' || kind === 'update' || kind === 'delete' ? [tableIn(body)] : []))
  return found.some((use) => !use) ? null : (found as TableUse[])
}

/** What’s inside the first brackets. */
export function insideBrackets(tokens: Token[]): Token[] {
  const open = tokens.findIndex(({ text }) => text === '(')
  if (open < 0) return []
  let depth = 0
  for (let at = open; at < tokens.length; at++) {
    depth += tokens[at]!.text === '(' ? 1 : tokens[at]!.text === ')' ? -1 : 0
    if (depth === 0) return tokens.slice(open + 1, at)
  }
  return tokens.slice(open + 1)
}

/** One line of a table: `price INTEGER NOT NULL`. `null` for a rule about the whole table. */
export function columnIn(tokens: Token[]): Column | null {
  const all = tokens.at(-1)?.text === ',' ? tokens.slice(0, -1) : tokens
  const [first, second] = all
  const name = nameOf(first)
  if (!name || RULES.has(first!.up)) return null
  const hasType = second?.kind === 'word' && !['NOT', 'NULL', 'PRIMARY', 'UNIQUE', 'DEFAULT', 'CHECK', 'REFERENCES', 'COLLATE'].includes(second.up)
  let rest = hasType ? 2 : 1
  // `VARCHAR(20)` has a size, which SQLite skips.
  if (hasType && all[rest]?.text === '(') while (rest < all.length && all[rest++]!.text !== ')');
  return { name, type: hasType ? second.up : '', rules: all.slice(rest), tokens: all }
}

export const columnsIn = (create: Clause): Column[] => splitAt(insideBrackets(create.body)).flatMap((tokens) => (tokens.length ? (columnIn(tokens) ?? []) : []))

/** Where an INSERT puts its rows, and which columns it fills. */
export function insertInto({ body }: Clause): { table: string; columns: string[] } {
  return { table: nameOf(body[0]), columns: splitAt(insideBrackets(body)).map((tokens) => nameOf(tokens[0])).filter(Boolean) }
}

/** The rows after VALUES, each with its brackets. */
export function rowsIn(values: Clause): Token[][] {
  return splitAt(values.body).filter((tokens) => tokens[0]?.text === '(')
}

/** One thing that’s shown, and its heading. */
export interface Item {
  tokens: Token[]
  /** The name after AS, or the column’s own. */
  heading: string
  isRenamed: boolean
}

export function itemIn(tokens: Token[]): Item {
  const at = tokens.findLastIndex(({ up }, index) => up === 'AS' && depthAt(tokens, index) === 0)
  if (at > 0) return { tokens: tokens.slice(0, at), heading: nameOf(tokens[at + 1]), isRenamed: true }
  const [last, before] = [tokens.at(-1), tokens.at(-2)]
  const isBare = tokens.length > 1 && !!nameOf(last) && last!.up !== 'END' && before!.kind !== 'mark'
  if (isBare && !/^(?:NOT|IS|IN|LIKE|AND|OR|DISTINCT|CASE|WHEN|THEN|ELSE)$/.test(before!.up)) return { tokens: tokens.slice(0, -1), heading: nameOf(last), isRenamed: true }
  return { tokens, heading: (tokens.length === 1 || (tokens.length === 3 && tokens[1]!.text === '.')) ? nameOf(last) || (last?.text ?? '') : '', isRenamed: false }
}

export const itemsIn = (select: Clause): Item[] => splitAt(select.body).filter((tokens) => tokens.length).map(itemIn)

/** `COUNT(price)`: which sum it is, and what goes in. `null` if it’s something else. */
export function sumIn(tokens: Token[]): { name: string; of: Token[] } | null {
  const [name, open] = tokens
  if (!name || open?.text !== '(' || !/^(COUNT|SUM|AVG|MIN|MAX|TOTAL|GROUP_CONCAT)$/.test(name.up)) return null
  const of = insideBrackets(tokens)
  // `COUNT(*) > 1` is more than the sum itself.
  return tokens.length > of.length + 3 ? null : { name: name.up, of }
}

export const hasSum = (tokens: Token[]) => tokens.some(({ up }, index) => /^(COUNT|SUM|AVG|MIN|MAX|TOTAL|GROUP_CONCAT)$/.test(up) && tokens[index + 1]?.text === '(')
