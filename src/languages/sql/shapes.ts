import { fixed, optional, type Part, type Shape, slot, withoutNote } from '../../lib/shapes'
import { conceptOf } from './explain'
import { type ClauseKind, columnIn, insideBrackets, parse, type Piece, type PieceKind, rowsIn, type Statement, sumIn } from './parse'
import { splitAt, type Token } from './scan'
import { testsIn } from './words'

/** Turns the words that never change into the kind of letters that the learner uses. */
type Say = (words: string) => string
const LOUD: Say = (words) => words

const shape = (key: string, concept: Shape['concept'], title: string, parts: Part[], example: string): Shape => ({
  id: `sql:${key}`,
  concept,
  title,
  parts,
  example,
  anyCase: true,
  ...(example.endsWith('(') ? { opensBlock: true } : {}),
})

const column = slot('column', 'one of its columns')
const table = slot('table', 'which table')
const end = [optional(';')]

/** Every line that the guide teaches. `end` is the mark after it, if one belongs there. */
const make = {
  create: (say = LOUD, head = 'CREATE TABLE ') => shape('create', 'store', 'Make a table', [fixed(say(head)), slot('table', 'what to call it'), fixed(' (')], `${head}fruits (`),
  createWhole: (say = LOUD, head = 'CREATE TABLE ') => shape('create-whole', 'store', 'Make a table', [fixed(say(head)), slot('table', 'what to call it'), fixed(' ('), slot('columns', 'each column and its kind'), fixed(')'), ...end], `${head}fruits (name TEXT, price INTEGER);`),
  key: (say = LOUD, after: Part[] = [optional(',')], type = 'INTEGER') => shape('key', 'store', 'Number every row', [slot('column', 'usually id'), fixed(say(` ${type}`)), fixed(say(' PRIMARY KEY')), ...after], `id ${type} PRIMARY KEY,`),
  column: (say = LOUD, after: Part[] = [optional(',')], type = 'TEXT', hasRule = false) =>
    shape('column', 'store', 'Add a column', [slot('column', 'what to call it'), fixed(say(` ${type}`)), ...(hasRule ? [slot('rule', 'what it has to be')] : []), ...after], `name ${type}${hasRule ? ' NOT NULL' : ''},`),
  insert: (say = LOUD, hasColumns = true, head = 'INSERT INTO ') =>
    shape('insert', 'store', 'Add rows to a table', [fixed(say(head)), table, ...(hasColumns ? [fixed(' ('), slot('columns', 'which ones to fill'), fixed(')')] : [])], `${head}fruits${hasColumns ? ' (name, price)' : ''}`),
  values: (say = LOUD, after: Part[] = end) => shape('values', 'store', 'The values of a row', [fixed(say('VALUES')), fixed(' ('), slot('values', 'text goes in single quotes'), fixed(')'), ...after], "VALUES ('Apple', 3);"),
  row: (after: Part[] = [optional(',')]) => shape('row', 'store', 'One more row', [fixed('('), slot('values', 'in the same order'), fixed(')'), ...after], "('Mango', 5),"),
  update: (say = LOUD) => shape('update', 'store', 'Change some rows', [fixed(say('UPDATE ')), table], 'UPDATE fruits'),
  set: (say = LOUD, after: Part[] = []) => shape('set', 'store', 'Put a new value in', [fixed(say('SET ')), column, fixed(' = '), slot('value', 'what goes in it'), ...after], 'SET price = 4'),
  delete: (say = LOUD, after: Part[] = []) => shape('delete', 'store', 'Take rows out', [fixed(say('DELETE FROM ')), table, ...after], 'DELETE FROM fruits'),
  alter: (say = LOUD, type = 'TEXT', add = ' ADD COLUMN ') => shape('alter', 'store', 'Give a table one more column', [fixed(say('ALTER TABLE ')), table, fixed(say(add)), slot('column', 'what to call it'), fixed(say(` ${type}`)), ...end], `ALTER TABLE fruits ADD COLUMN color ${type};`),
  drop: (say = LOUD, head = 'DROP TABLE ') => shape('drop', 'store', 'Throw a table away', [fixed(say(head)), table, ...end], `${head}fruits;`),

  all: (say = LOUD, after: Part[] = end) => shape('all', 'show', 'Show a whole table', [fixed(say('SELECT ')), fixed('*'), fixed(say(' FROM ')), table, ...after], 'SELECT * FROM fruits;'),
  select: (say = LOUD, after: Part[] = []) => shape('select', 'show', 'Choose the columns', [fixed(say('SELECT ')), slot('columns', 'with commas between, or *'), ...after], 'SELECT name, price'),
  distinct: (say = LOUD, after: Part[] = []) => shape('distinct', 'show', 'Show each one only once', [fixed(say('SELECT DISTINCT ')), slot('columns', 'what to look at'), ...after], 'SELECT DISTINCT city'),
  order: (say = LOUD, after: Part[] = end, way = ' DESC') => shape('order', 'show', 'Put the rows in order', [fixed(say('ORDER BY ')), slot('column', 'what to sort by'), ...(way ? [fixed(say(way))] : []), ...after], `ORDER BY price${way};`),
  limit: (say = LOUD, after: Part[] = end) => shape('limit', 'show', 'Only the first few', [fixed(say('LIMIT ')), slot('count', 'how many rows'), ...after], 'LIMIT 3;'),

  from: (say = LOUD, after: Part[] = []) => shape('from', 'ask', 'Pick the table', [fixed(say('FROM ')), table, ...after], 'FROM fruits'),
  join: (say = LOUD, after: Part[] = [], head = 'JOIN ', on = ' ON ') => shape('join', 'ask', 'Match another table', [fixed(say(head)), slot('table', 'the other table'), fixed(say(on)), slot('match', 'what has to be the same'), ...after], `${head}owners ON owners.id = pets.owner_id`),
  leftJoin: (say = LOUD, after: Part[] = [], head = 'LEFT JOIN ') => shape('left-join', 'ask', 'Match, and keep the rest', [fixed(say(head)), slot('table', 'the other table'), fixed(say(' ON ')), slot('match', 'what has to be the same'), ...after], `${head}owners ON owners.id = pets.owner_id`),

  where: (say = LOUD, after: Part[] = []) => shape('where', 'decide', 'Keep only some rows', [fixed(say('WHERE ')), slot('condition', 'something true or false'), ...after], 'WHERE price > 3'),
  and: (say = LOUD, after: Part[] = []) => shape('and', 'decide', 'Both have to be true', [fixed(say('AND ')), slot('condition', 'another thing to test'), ...after], 'AND price < 8'),
  or: (say = LOUD, after: Part[] = []) => shape('or', 'decide', 'One of them is enough', [fixed(say('OR ')), slot('condition', 'another thing to test'), ...after], "OR name = 'Plum'"),
  like: (say = LOUD, after: Part[] = [], not = '') => shape('like', 'decide', 'Match part of a text', [fixed(say('WHERE ')), column, fixed(say(`${not} LIKE `)), slot('pattern', '% stands for anything'), ...after], `WHERE name${not} LIKE 'A%'`),
  between: (say = LOUD, after: Part[] = [], not = '') => shape('between', 'decide', 'From one value to another', [fixed(say('WHERE ')), column, fixed(say(`${not} BETWEEN `)), slot('lowest', 'where it starts'), fixed(say(' AND ')), slot('highest', 'where it ends'), ...after], `WHERE price${not} BETWEEN 3 AND 5`),
  in: (say = LOUD, after: Part[] = [], not = '') => shape('in', 'decide', 'Any of these', [fixed(say('WHERE ')), column, fixed(say(`${not} IN`)), fixed(' ('), slot('values', 'with commas between'), fixed(')'), ...after], `WHERE name${not} IN ('Apple', 'Plum')`),
  empty: (say = LOUD, after: Part[] = [], not = '') => shape('empty', 'decide', 'Find the empty places', [fixed(say('WHERE ')), column, fixed(say(` IS${not} NULL`)), ...after], `WHERE city IS${not} NULL`),
  having: (say = LOUD, after: Part[] = []) => shape('having', 'decide', 'Keep only some groups', [fixed(say('HAVING ')), slot('condition', 'something about the group'), ...after], 'HAVING COUNT(*) > 1'),
  case: (say = LOUD) => shape('case', 'decide', 'Pick a value by a test', [fixed(say('CASE'))], 'CASE'),
  when: (say = LOUD) => shape('when', 'decide', 'If this, then that', [fixed(say('WHEN ')), slot('condition', 'something true or false'), fixed(say(' THEN ')), slot('value', 'what it gives')], "WHEN score >= 80 THEN 'Great'"),
  else: (say = LOUD) => shape('else', 'decide', 'If nothing fits', [fixed(say('ELSE ')), slot('value', 'what it gives')], "ELSE 'Keep going'"),
  end: (say = LOUD, after: Part[] = []) => shape('end', 'decide', 'Name what it gave', [fixed(say('END')), fixed(say(' AS ')), slot('name', 'a heading for the column'), ...after], 'END AS result'),

  group: (say = LOUD, after: Part[] = []) => shape('group', 'repeat', 'Put rows in groups', [fixed(say('GROUP BY ')), slot('column', 'what they share'), ...after], 'GROUP BY city'),

  count: (say = LOUD, name = '', after: Part[] = []) => shape('count', 'function', 'Count the rows', [fixed(say('SELECT ')), fixed(say('COUNT(')), slot('what', '* means every row'), fixed(')'), ...(name ? [fixed(say(' AS ')), slot('name', 'a heading for it')] : []), ...after], `SELECT COUNT(*)${name && ' AS total'}`),
  sum: (say = LOUD, which = 'SUM', name = '', after: Part[] = []) =>
    shape('sum', 'function', { SUM: 'Add them all up', TOTAL: 'Add them all up', AVG: 'Find the average', MIN: 'Find the lowest', MAX: 'Find the highest', GROUP_CONCAT: 'Join them into one text' }[which]!, [fixed(say('SELECT ')), fixed(say(`${which}(`)), column, fixed(')'), ...(name ? [fixed(say(' AS ')), slot('name', 'a heading for it')] : []), ...after], `SELECT ${which}(price)${name && ' AS total'}`),
}

export const shapes: Shape[] = [
  make.create(), make.key(), make.column(), make.insert(), make.values(), make.row(), make.update(), make.set(), make.delete(), make.alter(), make.drop(),
  make.all(), make.select(), make.distinct(), make.order(), make.limit(),
  make.from(), make.join(), make.leftJoin(),
  make.where(), make.and(), make.or(), make.like(), make.between(), make.in(), make.empty(), make.having(), make.case(), make.when(), make.else(), make.end(),
  make.group(),
  make.count(), make.sum(),
]

/** What can come next in a statement, in the order it’s guessed. */
const after: Partial<Record<ClauseKind, string[]>> = {
  select: ['FROM', 'WHEN', 'ELSE', 'END', 'CASE'],
  from: ['WHERE', 'JOIN', 'LEFT JOIN', 'GROUP BY', 'ORDER BY', 'LIMIT'],
  join: ['WHERE', 'JOIN', 'LEFT JOIN', 'GROUP BY', 'ORDER BY', 'LIMIT', 'AND'],
  where: ['AND', 'ORDER BY', 'OR', 'GROUP BY', 'LIMIT'],
  group: ['HAVING', 'ORDER BY', 'LIMIT'],
  having: ['ORDER BY', 'LIMIT', 'AND'],
  order: ['LIMIT'],
  insert: ['VALUES', 'SELECT'],
  update: ['SET'],
  set: ['WHERE'],
  delete: ['WHERE'],
}
const first = ['SELECT', 'INSERT INTO', 'CREATE TABLE', 'UPDATE', 'DELETE FROM', 'DROP TABLE', 'ALTER TABLE']

const byWord: Record<string, (say: Say, after?: Part[]) => Shape> = {
  SELECT: (say) => make.select(say), FROM: make.from, WHERE: make.where, JOIN: make.join, 'LEFT JOIN': make.leftJoin, 'GROUP BY': make.group, HAVING: make.having, 'ORDER BY': (say, after) => make.order(say, after, ''), LIMIT: make.limit,
  AND: make.and, OR: make.or, CASE: (say) => make.case(say), WHEN: (say) => make.when(say), ELSE: (say) => make.else(say), END: (say) => make.end(say),
  'INSERT INTO': (say) => make.insert(say), VALUES: make.values, UPDATE: (say) => make.update(say), SET: make.set, 'DELETE FROM': (say) => make.delete(say), 'CREATE TABLE': (say) => make.create(say), 'DROP TABLE': (say) => make.drop(say), 'ALTER TABLE': (say) => make.alter(say),
}

/** The clause that a word is on its way to: `WH` is WHERE. */
const guess = (typed: string, words: string[]) => (typed.length < 2 ? undefined : words.find((word) => word.startsWith(typed.toUpperCase())))

/** The words that begin a clause, as they’re always written. */
const headOf = ({ clause: { head } }: Piece) => `${head.map(({ up }) => up).join(' ')} `

/** One clause in the middle of a line, and how it looks in an example. */
function partsOf(piece: Piece, say: Say): [parts: Part[], example: string] | null {
  const { kind, clause, tokens } = piece
  const head = headOf(piece)
  const one = (name: string, hint: string, example: string, words = head): [Part[], string] => [[fixed(say(` ${words}`)), slot(name, hint)], ` ${words}${example}`]
  switch (kind) {
    case 'select': return one('columns', 'with commas between, or *', tokens[clause.head.length]?.text === '*' ? '*' : 'name')
    case 'from': return one('table', 'which table', 'fruits')
    case 'join': {
      const words = head.includes('JOIN') ? head : 'JOIN '
      if (/CROSS|NATURAL/.test(head)) return one('table', 'the other table', 'owners')
      const on = tokens.some(({ up }) => up === 'USING') ? ' USING ' : ' ON '
      return [[fixed(say(` ${words}`)), slot('table', 'the other table'), fixed(say(on)), slot('match', 'what has to be the same')], ` ${words}owners${on}${on === ' ON ' ? 'owners.id = owner_id' : '(id)'}`]
    }
    case 'where': return one('condition', 'something true or false', 'price > 3')
    case 'group': return one('group', 'what they share', 'city', 'GROUP BY ')
    case 'having': return one('groups', 'something about the group', 'COUNT(*) > 1')
    case 'order': return one('order', 'what to sort by', 'price', 'ORDER BY ')
    case 'limit': return one('count', 'how many rows', '3')
    case 'update': return one('table', 'which table', 'fruits')
    case 'set': return one('changes', 'a column = its new value', 'price = 4')
    case 'delete': return one('table', 'which table', 'fruits', 'DELETE FROM ')
    case 'insert': {
      const hasColumns = tokens.some(({ text }) => text === '(')
      return [[fixed(say(` ${head}`)), table, ...(hasColumns ? [fixed(' ('), slot('columns', 'which ones to fill'), fixed(')')] : [])], ` ${head}fruits${hasColumns ? ' (name, price)' : ''}`]
    }
    case 'values':
      if (rowsIn(clause).filter(([open]) => open!.line === piece.line).length > 1) return one('rows', 'each in its own brackets', "('Apple', 3), ('Plum', 2)")
      return [[fixed(say(' VALUES')), fixed(' ('), slot('values', 'text goes in single quotes'), fixed(')')], " VALUES ('Apple', 3)"]
    default: return null
  }
}

const wholeTitles: Partial<Record<PieceKind, [key: string, title: string]>> = {
  select: ['query', 'Ask for some rows'],
  insert: ['insert-row', 'Add a row to a table'],
  update: ['update-rows', 'Change some rows'],
  delete: ['delete-rows', 'Take some rows out'],
}

/** Several clauses on one line. */
function wholeLine(pieces: Piece[], say: Say, extra: string | undefined, tail: Part[]): Shape | null {
  const [lead] = pieces as [Piece]
  const isAll = pieces.length === 2 && lead.kind === 'select' && lead.tokens.length === 2 && lead.tokens[1]!.text === '*' && pieces[1]!.kind === 'from'
  if (isAll && !extra) return make.all(say, tail)
  const all = pieces.map((piece) => partsOf(piece, say))
  if (all.some((each) => !each)) return null
  const next = extra && byWord[extra]!(say)
  const parts = [...(all as [Part[], string][]).flatMap(([parts]) => parts), ...(next ? next.parts.filter((part) => !('fixed' in part && part.optional)).map((part, index) => (index || !('fixed' in part) ? part : fixed(` ${part.fixed}`))) : [])]
  const example = `${(all as [Part[], string][]).map(([, example]) => example).join('')}${next ? ` ${next.example.replace(/;$/, '')}` : ''}`.trim()
  const [key, title] = wholeTitles[lead.kind] ?? ['query', 'Ask for some rows']
  const [begin] = parts as [{ fixed: string }]
  return shape(key, conceptOf[lead.kind], title, [fixed(begin.fixed.trimStart()), ...parts.slice(1), ...tail], `${example}${tail.length ? ';' : ''}`)
}

/** A WHERE with one test in it, which may have a shape of its own. */
function whereShape(tokens: Token[], say: Say, tail: Part[]): Shape {
  const tests = testsIn(tokens.slice(1))
  const at = tests[0]!.tokens.findIndex(({ up }) => ['LIKE', 'BETWEEN', 'IN', 'IS'].includes(up))
  if (tests.length > 1 || at < 1 || tests[0]!.tokens[0]!.up === 'NOT') return make.where(say, tail)
  const [sign, next] = [tests[0]!.tokens[at]!, tests[0]!.tokens[at + 1]]
  const not = tests[0]!.tokens[at - 1]!.up === 'NOT' ? ' NOT' : ''
  switch (sign.up) {
    case 'LIKE': return make.like(say, tail, not)
    case 'BETWEEN': return make.between(say, tail, not)
    case 'IN': return next && next.text !== '(' ? make.where(say, tail) : make.in(say, tail, not)
    default: return next && !['NOT', 'NULL'].includes(next.up) && !'NULL'.startsWith(next.up) ? make.where(say, tail) : make.empty(say, tail, next?.up === 'NOT' ? ' NOT' : '')
  }
}

const TYPES = ['TEXT', 'INTEGER', 'REAL', 'DATE', 'BOOLEAN', 'VARCHAR', 'DECIMAL', 'NUMERIC']

function columnShape(tokens: Token[], say: Say, tail: Part[], text: string): Shape | null {
  const found = columnIn(tokens)
  if (!found) return null
  const size = found.tokens[2]?.text === '(' ? /\([^)]*\)/.exec(text)?.[0] : undefined
  // `price IN` is on its way to INTEGER.
  const type = `${TYPES.find((each) => found.type.length > 1 && !found.rules.length && !size && /^\S+\s+\w+$/.test(text) && each.startsWith(found.type)) ?? (found.type || (found.name.toLowerCase() === 'id' ? 'INTEGER' : 'TEXT'))}${size ?? ''}`
  const rules = size ? found.rules.filter(({ from }) => from >= text.indexOf(size)) : found.rules
  const isKey = rules[0]?.up === 'PRIMARY' || (!rules.length && found.name.toLowerCase() === 'id' && type === 'INTEGER') || (rules.length === 1 && rules[0]!.up.length > 1 && 'PRIMARY'.startsWith(rules[0]!.up))
  if (isKey) return rules.length > 2 ? null : make.key(say, tail, type)
  return make.column(say, tail, type, rules.length > 0)
}

/** Works out which shape a line is heading towards. `null` means there is nothing useful to say. */
export function detectShape(lines: string[], index: number): Shape | null {
  const text = withoutNote(lines[index] ?? '', '--').trim()
  if (!text || /^(?:\/\*|\*|\)|;)/.test(text)) return null
  const word = /^[A-Za-z]+/.exec(text)?.[0] ?? ''
  const say: Say = word && word === word.toLowerCase() ? (words) => words.toLowerCase() : LOUD
  const statements = parse(lines.join('\n'))
  const pieces = statements.flatMap((statement) => statement.pieces.filter(({ line }) => line === index + 1))
  const statement = statements.findLast(({ line, endLine }) => line <= index + 1 && endLine >= index + 1)
  if (!statement) return null

  if (/^[A-Za-z]+$/.test(text)) {
    // After a space, `OR` is no longer on its way to ORDER BY.
    const isWhole = /\s$/.test(lines[index]!)
    const found = guess(text, nextWords(statement, index + 1).filter((each) => !isWhole || `${each} `.startsWith(`${text.toUpperCase()} `)))
    if (found) return byWord[found]!(say, statement.endLine > index + 1 || statement.isEnded ? [] : end)
    if (statement.tokens.length === 1) return null
  }
  // Two statements on one line are told in words.
  const [piece, ...others] = pieces.filter((each) => each.statement === pieces[0]!.statement)
  if (!piece || others.length + 1 < pieces.length) return null
  const { tokens, kind } = piece
  // A column has no words of its own to go by.
  const sayType: Say = statement.tokens[0]!.text === statement.tokens[0]!.up ? LOUD : (words) => words.toLowerCase()
  const lastPiece = others.at(-1) ?? piece
  const isLast = statement.pieces.at(-1) === lastPiece && !statement.isEnded
  const tail: Part[] = text.endsWith(';') || isLast ? end : []
  const typedEnd: Part[] = text.endsWith(';') ? end : []
  const row: Part[] = text.endsWith(',') || !(text.endsWith(';') || isLast) ? [optional(',')] : end

  const body = lastPiece.tokens
  const extra = body.at(-1)!.kind === 'word' && body.length > lastPiece.clause.head.length + 1 && body.at(-2)!.text !== ',' && !/[\s;]$/.test(lines[index]!) ? guess(body.at(-1)!.text, after[lastPiece.clause.kind] ?? []) : undefined
  // A nickname can look like the start of a word, but a finished word is that word.
  if (others.length || (extra && ['select', 'from', 'where', 'group', 'having', 'order', 'set', 'delete', 'update'].includes(kind) && !after[lastPiece.clause.kind]!.includes(body.at(-1)!.up))) return wholeLine([piece, ...others], say, extra, tail)

  switch (kind) {
    case 'select': return selectShape(tokens, say, typedEnd)
    case 'from': return make.from(say, tail)
    case 'join': {
      const head = headOf(piece)
      if (/CROSS|NATURAL/.test(head)) return null
      if (/^(LEFT|FULL)/.test(head)) return make.leftJoin(say, tail, head.includes('JOIN') ? head : 'LEFT JOIN ')
      return make.join(say, tail, head.includes('JOIN') ? head : `${head}JOIN `, tokens.some(({ up }) => up === 'USING') ? ' USING ' : ' ON ')
    }
    case 'where': return whereShape(tokens, say, tail)
    case 'and': return make.and(say, tail)
    case 'or': return make.or(say, tail)
    case 'group': return make.group(say, tail)
    case 'having': return make.having(say, tail)
    case 'order': {
      const way = tokens.at(-1)!.up
      const isWay = splitAt(tokens).length === 1 && (way === 'DESC' || way === 'ASC')
      const next = tokens.length === 4 && guess(way, ['DESC', 'ASC'])
      return make.order(say, tail, isWay ? ` ${way}` : next ? ` ${next}` : '')
    }
    case 'limit': return make.limit(say, tail)
    case 'case': return tokens.length === 1 ? make.case(say) : null
    case 'when': return make.when(say)
    case 'else': return make.else(say)
    case 'end': return make.end(say, typedEnd)
    case 'insert': return make.insert(say, tokens.some(({ text }) => text === '(') || /\s$/.test(lines[index]!) || tokens.length < 3, headOf(piece).endsWith('INTO ') ? headOf(piece) : 'INSERT INTO ')
    case 'values': return tokens.length === 1 && !isLast ? null : rowsIn(piece.clause).filter(([open]) => open!.line === piece.line).length > 1 ? null : make.values(say, row)
    case 'row': return make.row(row)
    case 'update': return make.update(say)
    case 'set': return splitAt(tokens).filter((each) => each.length).length > 1 || text.endsWith(',') ? null : make.set(say, tail)
    case 'delete': return make.delete(say, typedEnd)
    case 'drop': return headOf(piece).includes('TABLE') || tokens.length < 3 ? make.drop(say, headOf(piece).includes('EXISTS') ? 'DROP TABLE IF EXISTS ' : 'DROP TABLE ') : null
    case 'create': {
      const head = headOf(piece).includes(' IF') ? 'CREATE TABLE IF NOT EXISTS ' : 'CREATE TABLE '
      if (tokens.some(({ up }) => up === 'AS')) return null
      return insideBrackets(tokens).some(({ line }) => line === index + 1) ? make.createWhole(say, head) : make.create(say, head)
    }
    case 'alter': {
      const rest = tokens.slice(3)
      if (rest[0] && !'ADD'.startsWith(rest[0].up)) return null
      const at = rest[1] && 'COLUMN'.startsWith(rest[1].up) ? 2 : 1
      const type = rest[at + 1]?.up
      return make.alter(say, (type && (TYPES.find((each) => type.length > 1 && each.startsWith(type)) ?? type)) || 'TEXT', rest[1] && at === 1 ? ' ADD ' : ' ADD COLUMN ')
    }
    case 'column': return columnShape(tokens, sayType, text.endsWith(',') || !/^\s*\)/.test(lines[index + 1] ?? ')') ? [optional(',')] : [], text)
    default: return null
  }
}

function selectShape(tokens: Token[], say: Say, tail: Part[]): Shape {
  const isOnce = tokens[1]?.up === 'DISTINCT'
  if (isOnce) return make.distinct(say, tail)
  const items = splitAt(tokens.slice(1))
  const as = items[0]!.findIndex(({ up }) => up === 'AS')
  const sum = items.length === 1 && sumIn(as < 0 ? items[0]! : items[0]!.slice(0, as))
  if (!sum) return make.select(say, tail)
  const name = as < 0 ? '' : 'name'
  return sum.name === 'COUNT' ? make.count(say, name, tail) : make.sum(say, sum.name, name, tail)
}

/** The words that could start this line. */
function nextWords(statement: Statement, line: number): string[] {
  if (statement.line === line) return first
  const { clauses } = statement
  const above = clauses.findLast((clause) => clause.line < line)
  if (!above) return first
  const isInTable = above.kind === 'create'
  return isInTable ? [] : (after[above.kind] ?? [])
}
