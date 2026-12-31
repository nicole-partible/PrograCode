import { nearest, type Problem, tidy } from '../../lib/problems'
import { keywords } from './keywords'
import { type Clause, clauseOf, type ClauseKind, columnIn, columnsIn, hasSum, insertInto, insideBrackets, itemsIn, nameOf, parse, rowsIn, sourcesOf, type Statement, tableIn } from './parse'
import { madeIn, practiceIn, practiceNames, tableNames } from './practice'
import { splitAt, type Token } from './scan'

type Extra = Partial<Pick<Problem, 'severity' | 'fix' | 'until'>>

const problem = (token: Token, title: string, detail: string, extra: Extra = {}): Problem => ({ from: token.from, to: token.to, line: token.line, severity: 'error', title, detail, unfinished: true, ...extra })
const swap = (token: Token, insert: string, label = `Change to ${insert}`) => ({ label, edits: [{ from: token.from, to: token.to, insert }] })
const put = (at: number, insert: string, label = `Add ${insert.trim()}`) => ({ label, edits: [{ from: at, to: at, insert }] })
/** A fix in the letters the learner uses. */
const like = (typed: string, word: string) => (typed === typed.toLowerCase() ? word.toLowerCase() : word)

const beginnings = ['SELECT', 'INSERT', 'CREATE', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'WITH', 'BEGIN', 'COMMIT', 'ROLLBACK']
const clauseWords = ['FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'VALUES', 'JOIN']
const needs: Partial<Record<ClauseKind, string>> = { insert: 'INTO', delete: 'FROM', group: 'BY', order: 'BY' }

/** SQL only takes its clauses in this order. */
const ranks: Partial<Record<ClauseKind, number>> = { select: 0, from: 1, join: 2, where: 3, group: 4, having: 5, order: 6, limit: 7 }
const names: Partial<Record<ClauseKind, string>> = { select: 'SELECT', from: 'FROM', join: 'JOIN', where: 'WHERE', group: 'GROUP BY', having: 'HAVING', order: 'ORDER BY', limit: 'LIMIT' }

/** The columns of each table there is, in small letters. `null` if they can’t be known without running. */
type Tables = Map<string, string[] | null>

function brackets({ tokens, to }: Statement): Problem[] {
  const open: Token[] = []
  for (const token of tokens) {
    if (token.text === '(') open.push(token)
    else if (token.text === ')' && !open.pop()) return [problem(token, 'This ) has no partner', 'Take it out, or add the ( that it closes.', { fix: swap(token, '', 'Take out )') })]
  }
  return open.slice(-1).map((token) => problem(token, 'This ( never closes', 'Every ( needs a ) after it.', { fix: put(to, ')') }))
}

function spelling({ clauses, tokens, to }: Statement, tables: Tables): Problem[] {
  const [first] = clauses
  if (first!.kind === 'other') {
    const [token] = tokens
    if (token!.kind !== 'word') return [problem(token!, 'SQL can’t start with this', 'Start with a word like SELECT, INSERT or CREATE.')]
    const close = nearest(token!.up, beginnings) ?? (/^(PRINT|SHOW|DISPLAY|ECHO|GET)$/.test(token!.up) ? 'SELECT' : null)
    if (['VALUES', 'PRAGMA', 'EXPLAIN', 'REPLACE'].includes(token!.up)) return []
    if (token!.up === close) return []
    return [problem(token!, `SQL doesn’t know the word ${token!.text}`, close ? `Did you mean ${close}?` : 'Start with a word like SELECT, INSERT or CREATE.', close ? { fix: swap(token!, like(token!.text, close)) } : {})]
  }
  return clauses.flatMap(({ kind, body, head }) => {
    const [star, count, after] = body
    if (kind === 'delete' && star?.text === '*') return [problem(star, 'DELETE takes out whole rows', 'There are no columns to pick, so it doesn’t need the *.', { fix: { label: 'Take out *', edits: [{ from: star.from, to: tokens[tokens.indexOf(star) + 1]?.from ?? star.to, insert: '' }] } })]
    if (kind === 'select' && star?.up === 'TOP' && count?.kind === 'number') {
      const edits = [{ from: star.from, to: after?.from ?? count.to, insert: '' }, { from: to, to, insert: ` ${like(star.text, 'LIMIT')} ${count.text}` }]
      return [problem(star, 'This kind of SQL uses LIMIT', `TOP is for other databases. Here, LIMIT ${count.text} goes at the end.`, clauses.some((clause) => clause.kind === 'limit') ? {} : { fix: { label: `Change to LIMIT ${count.text}`, edits } })]
    }
    const own = needs[kind]
    if (own && body.length && !head.some(({ up }) => up === own)) {
      const last = head.at(-1)!
      return [problem(last, `${last.up} needs ${own} after it`, `Write ${last.up} ${own}.`, { fix: put(last.to, ` ${like(last.text, own)}`) })]
    }
    if (!['select', 'from', 'where', 'join', 'group', 'order', 'having', 'insert', 'delete'].includes(kind)) return []
    return body.flatMap((token, index) => {
      // The table orders isn’t a slip for ORDER.
      if ((tables.has(token.text.toLowerCase()) && body[index + 1]?.up !== 'BY') || body[index + 1]?.text === '.') return []
      if (!index || token.kind !== 'word' || keywords.has(token.up) || (body[index - 1]!.kind === 'mark' && body[index - 1]!.text !== ')') || ['AS', 'AND', 'OR', 'NOT', 'ON'].includes(body[index - 1]!.up)) return []
      // In SELECT, `name FORM students` has a table after it, and `price form` is only a heading.
      if (kind === 'select' && !(nameOf(body[index + 1]) && !keywords.has(body[index + 1]!.up)) && !token.isFirst) return []
      const close = nearest(token.up, clauseWords)
      return close && token.up !== close ? [problem(token, `Is ${token.text} meant to be ${close}?`, 'SQL doesn’t know this word, so it reads the line in another way.', { fix: swap(token, like(token.text, close)) })] : []
    })
  })
}

function order({ clauses }: Statement): Problem[] {
  let last: Clause | null = null
  for (const clause of clauses) {
    const rank = ranks[clause.kind]
    if (clause.kind === 'select' || clause.kind === 'union') last = null
    if (rank === undefined) continue
    const before = last && ranks[last.kind]!
    if (before !== null && before === rank && clause.kind !== 'join') {
      return [problem(clause.head[0]!, `There’s a ${names[clause.kind]} already`, clause.kind === 'where' || clause.kind === 'having' ? 'Use AND to test for one more thing.' : 'One question can only have one of these.')]
    }
    if (before !== null && before > rank) return [problem(clause.head[0]!, `${names[clause.kind]} goes before ${names[last!.kind]}`, `SQL wants its parts in this order: SELECT, FROM, JOIN, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT.`)]
    last = clause
  }
  return []
}

function commas(statement: Statement): Problem[] {
  const { tokens, pieces, clauses } = statement
  const starts = new Set(clauses.map(({ head }) => head[0]!))
  const extra = tokens.flatMap((token, index) => {
    const next = tokens[index + 1]
    if (token.text !== ',') return []
    if (!next || next.text === ')' || next.text === ',' || starts.has(next)) return [problem(token, 'There’s a comma too many', 'A comma only goes between two things.', { fix: swap(token, '', 'Take out the comma') })]
    return []
  })
  const missing = pieces.flatMap((piece, index) => {
    const before = pieces[index - 1]
    const last = before?.tokens.at(-1)
    if (!before || !last || last.text === ',' || last.kind === 'mark' && last.text !== ')' && last.text !== '*') return []
    const isNext = (piece.kind === 'column' && ['column', 'rule'].includes(before.kind)) || (piece.kind === 'rule' && before.kind === 'column') || (piece.kind === 'row' && before.tokens.length > 1) || (piece.kind === 'assign' && ['set', 'assign'].includes(before.kind) && before.tokens.length > 1) || (piece.kind === 'item' && ['select', 'item'].includes(before.kind) && before.tokens.length > before.clause.head.length && !!nameOf(piece.tokens[0]) && !keywords.has(last.up) && !nearest(piece.tokens[0]!.up, clauseWords))
    return isNext ? [problem(last, 'A comma is missing', 'There’s one more below, so this one needs a comma after it.', { fix: put(last.to, ','), until: last.line })] : []
  })
  return [...extra, ...missing]
}

const missing: Partial<Record<ClauseKind, [title: string, detail: string]>> = {
  select: ['SELECT needs something to show', 'Name some columns, or write * for all of them.'],
  from: ['FROM needs a table', 'Write its name after FROM. The Tables tab has 50 to pick from.'],
  where: ['WHERE needs something to test', 'Write what’s true for the rows to keep, such as price > 3.'],
  group: ['GROUP BY needs a column', 'Rows with the same value in it go together.'],
  having: ['HAVING needs something to test', 'Write what’s true for the groups to keep, such as COUNT(*) > 1.'],
  order: ['ORDER BY needs a column', 'The rows get sorted by what’s in it.'],
  limit: ['LIMIT needs a number', 'Write how many rows to show.'],
}

/** Parts of a question with nothing in them. */
function empties({ clauses }: Statement): Problem[] {
  return clauses.flatMap(({ kind, head, body }) => {
    const [first, last] = [head[0]!, head.at(-1)!]
    if (body.length || !missing[kind] || (needs[kind] && last.up !== needs[kind])) return []
    return [problem({ ...first, to: last.to }, ...missing[kind], kind === 'select' ? { fix: put(last.to, ' *') } : {})]
  })
}

/** A JOIN that doesn’t say which rows go together. */
function loneJoins(statement: Statement, tables: Tables): Problem[] {
  const uses = sourcesOf(statement)
  if (!uses) return []
  const columnsOf = (table: string) => tables.get(table.toLowerCase()) ?? []
  /** `pets.owner_id` goes with the id of owners. */
  const goesTo = (column: string, table: string) => column.endsWith('_id') && columnsOf(table).includes('id') && table.toLowerCase().startsWith(column.slice(0, -4))
  return statement.clauses.flatMap(({ kind, head, body }) => {
    const own = kind === 'join' ? tableIn(body) : null
    if (!own || head.some(({ up }) => up === 'CROSS' || up === 'NATURAL') || body.some(({ up }) => up === 'ON' || up === 'USING')) return []
    const matches = uses.slice(0, uses.findIndex(({ as }) => as === own.as)).flatMap(({ table, as }) => [
      ...columnsOf(table).filter((column) => goesTo(column, own.table)).map((column) => `${own.as}.id = ${as}.${column}`),
      ...columnsOf(own.table).filter((column) => goesTo(column, table)).map((column) => `${own.as}.${column} = ${as}.id`),
    ])
    const on = matches.length === 1 ? `${like(head.at(-1)!.text, 'ON')} ${matches[0]}` : null
    return [problem(head.at(-1)!, 'This JOIN doesn’t say what matches', `Without ON, every row goes with every other row.${on ? '' : ' Write ON, and the two columns that have to be equal.'}`, { severity: 'warning', ...(on && { fix: put(body.at(-1)!.to, ` ${on}`) }) })]
  })
}

/** Things that other languages do, or that SQL quietly gets wrong. */
function habits({ clauses }: Statement, known: Set<string>): Problem[] {
  return clauses.flatMap((clause) => {
    const { kind, body } = clause
    const isTest = ['where', 'having', 'join'].includes(kind)
    const found = body.flatMap((token, index): Problem[] => {
      const [before, next] = [body[index - 1], body[index + 1]]
      if (isTest && next?.up === 'NULL' && ['=', '==', '!=', '<>'].includes(token.text)) {
        const word = like(next.text, /^=/.test(token.text) ? 'IS' : 'IS NOT')
        return [problem(token, `Nothing is ever ${/^=/.test(token.text) ? 'equal' : 'unequal'} to NULL`, `To find the empty places, use ${word.toUpperCase()} NULL.`, { fix: swap(token, word) })]
      }
      if (token.text === '==') return [problem(token, 'SQL compares with one =', 'It isn’t like other languages, where one = puts a value in a box.', { severity: 'warning', fix: swap(token, '=') })]
      if (token.text === '&&') return [problem(token, 'SQL uses the word AND', 'It doesn’t know &&.', { fix: swap(token, 'AND') })]
      if (token.kind === 'name' && token.text[0] === '"' && !token.isOpen && kind !== 'create' && !known.has(nameOf(token).toLowerCase()) && before && (/^(=|==|<>|!=|<|>|<=|>=|\(|,)$/.test(before.text) || ['LIKE', 'THEN', 'ELSE', 'BETWEEN', 'VALUES'].includes(before.up)) && !['insert', 'from'].includes(kind)) {
        return [problem(token, 'Text goes in single quotes', 'Double quotes are for the names of columns and tables.', { fix: swap(token, `'${nameOf(token).replaceAll("'", "''")}'`) })]
      }
      return []
    })
    if (kind === 'where' && hasSum(body) && !body.some(({ up }) => up === 'SELECT')) {
      const token = body.find((each, index) => hasSum([each, body[index + 1] ?? each]))!
      found.push(problem(token, `${token.up} can’t go in WHERE`, 'WHERE looks at one row at a time. To test a whole group, use HAVING after GROUP BY.'))
    }
    const and = kind === 'set' && !body.some(({ up }) => ['CASE', 'BETWEEN', 'SELECT'].includes(up)) ? body.find(({ up }, index) => up === 'AND' && body[index + 2]?.text === '=') : undefined
    if (and) found.push(problem(and, 'SET needs a comma here', 'With AND, SQL works out one true or false, and puts that in the column.', { fix: { label: 'Change to a comma', edits: [{ from: and.from, to: and.to, insert: ',' }] } }))
    return found
  })
}

function groups(statement: Statement): Problem[] {
  const [select, from] = [clauseOf(statement, 'select'), clauseOf(statement, 'from')]
  if (!select || !from || statement.clauses[0] !== select || clauseOf(statement, 'group') || clauseOf(statement, 'union')) return []
  const items = itemsIn(select)
  if (!items.some(({ tokens }) => hasSum(tokens)) || select.body.some(({ up }) => ['OVER', 'SELECT'].includes(up))) return []
  const alone = items.find(({ tokens }) => tokens.length === 1 && nameOf(tokens[0]) && !hasSum(tokens))
  if (!alone) return []
  const name = alone.tokens[0]!.text
  const at = (clauseOf(statement, 'where') ?? statement.clauses.findLast(({ kind }) => kind === 'join') ?? from).to
  return [problem(alone.tokens[0]!, `${name} needs a GROUP BY`, `COUNT, SUM and the others make one row out of many, so SQL has to know which rows go together.`, { severity: 'warning', fix: put(at, `\n${like(select.head[0]!.text, 'GROUP BY')} ${name}`, `Add GROUP BY ${name}`) })]
}

function rowLengths(statement: Statement, tables: Tables): Problem[] {
  const [insert, values] = [clauseOf(statement, 'insert'), clauseOf(statement, 'values')]
  if (!insert || !values) return []
  const { table, columns } = insertInto(insert)
  const wanted = columns.length || tables.get(table.toLowerCase())?.length
  if (!wanted) return []
  return rowsIn(values).flatMap((row) => {
    if (row.at(-1)!.text !== ')') return []
    const count = splitAt(insideBrackets(row)).filter((each) => each.length).length
    return count === wanted ? [] : [problem({ ...row[0]!, to: row.at(-1)!.to }, `This row has ${count} ${count === 1 ? 'value' : 'values'} for ${wanted} ${wanted === 1 ? 'column' : 'columns'}`, columns.length ? `It needs one each for ${columns.join(', ')}.` : `${table} has ${tables.get(table.toLowerCase())!.join(', ')}. To fill only some, name them after ${table}, in brackets.`)]
  })
}

function unknownTables(statement: Statement, tables: Tables, made: Set<string>): Problem[] {
  const [first] = statement.clauses
  const isMaking = first!.kind === 'create' || first!.kind === 'view'
  const own = new Set(statement.tokens.flatMap((token, index, all) => (all[index + 1]?.up === 'AS' && all[index + 2]?.text === '(' ? [nameOf(token).toLowerCase()] : [])))
  return tableNames(statement.tokens).flatMap((token) => {
    const name = nameOf(token)
    if (tables.has(name.toLowerCase()) || own.has(name.toLowerCase()) || /^sqlite_|^json_|^pragma_/i.test(name) || keywords.has(token.up)) return []
    if ((isMaking && token === first!.body[0]) || statement.tokens.some(({ up }, index) => up === 'IF' && statement.tokens[index + 1]?.up === 'EXISTS')) return []
    // `length FROM name` in a command is something else.
    if (statement.tokens[statement.tokens.indexOf(token) + 1]?.text === '(' && first!.kind !== 'insert') return []
    if (made.has(name.toLowerCase())) return [problem(token, `${name} isn’t there yet`, 'SQL runs from top to bottom, so CREATE TABLE has to be above this line.')]
    const close = nearest(name, [...tables.keys(), ...practiceNames.filter((each) => !made.has(each))])
    return [problem(token, `There’s no table called ${name}`, close ? `Did you mean ${close}?` : 'Make it first with CREATE TABLE, or pick one from the Tables tab.', close ? { fix: swap(token, close) } : {})]
  })
}

function unknownColumns(statement: Statement, tables: Tables): Problem[] {
  const { clauses, tokens } = statement
  const insert = clauseOf(statement, 'insert')
  if (tokens.some(({ isOpen, up }, index) => isOpen || (index > 0 && (up === 'SELECT' || up === 'WITH')))) return []
  const uses = insert ? [{ ...tableIn(insert.body.slice(0, 1))!, as: nameOf(insert.body[0]) }] : sourcesOf(statement)
  if (!uses?.length || uses.some((use) => !tables.get(use.table?.toLowerCase()))) return []
  const owners = new Map(uses.map(({ as, table }) => [as.toLowerCase(), tables.get(table.toLowerCase())!]))
  const headings = new Set(clauses.filter(({ kind }) => kind === 'select').flatMap((clause) => itemsIn(clause).filter(({ isRenamed }) => isRenamed).map(({ heading }) => heading.toLowerCase())))
  const isShared = tokens.some(({ up }) => up === 'USING' || up === 'NATURAL')
  const all = [...owners.values()].flat()
  const isColumn = (name: string, columns: string[]) => columns.includes(name) || /^(rowid|oid|_rowid_|excluded)$/.test(name)

  return clauses.flatMap(({ kind, body }) => {
    if (!['select', 'where', 'group', 'having', 'order', 'join', 'set', 'insert'].includes(kind)) return []
    const on = kind === 'join' ? body.findIndex(({ up }) => up === 'ON' || up === 'USING') : 0
    const inside = kind === 'join' ? (on < 0 ? [] : body.slice(on)) : kind === 'insert' ? body.slice(1) : body
    return inside.flatMap((token, index): Problem[] => {
      const [before, next] = [inside[index - 1], inside[index + 1]]
      const name = nameOf(token)
      const low = name.toLowerCase()
      if (!name || token.text[0] === '"' || keywords.has(token.up) || next?.text === '(' || before?.up === 'AS' || before?.up === 'COLLATE') return []
      if (next?.text === '.') {
        if (owners.has(low)) return []
        const close = nearest(name, [...owners.keys()])
        return [problem(token, `${name} isn’t in this question`, 'Only the tables after FROM and JOIN can be used here, by their short name if they have one.', close ? { fix: swap(token, close) } : {})]
      }
      const owner = before?.text === '.' ? inside[index - 2] : undefined
      const columns = owner ? owners.get(nameOf(owner).toLowerCase()) : all
      if (!columns) return []
      if (isColumn(low, columns)) {
        const isBoth = !owner && !isShared && !headings.has(low) && columns.filter((each) => each === low).length > 1
        return isBoth ? [problem(token, `More than one table has a column called ${name}`, `Put the table in front, so SQL knows which one: ${uses.find(({ table }) => tables.get(table.toLowerCase())!.includes(low))!.as}.${name}.`)] : []
      }
      // The heading of something in SELECT.
      if (!owner && (headings.has(low) || (kind === 'select' && before && before.kind !== 'mark' && !keywords.has(before.up)))) return []
      const close = nearest(name, [...new Set(columns), ...(owner ? [] : headings)])
      const isText = !close && !owner && !!before && (/^(=|<>|!=|\(|,)$/.test(before.text) || before.up === 'LIKE') && ['where', 'having', 'set'].includes(kind)
      if (isText) return [problem(token, 'Text needs quotes around it', `Without them, SQL looks for a column called ${name}.`, { fix: swap(token, `'${name}'`, `Change to '${name}'`) })]
      const table = owner ? nameOf(owner) : uses.length === 1 ? uses[0]!.table : ''
      return [problem(token, table ? `${table} has no column called ${name}` : `None of these tables has a column called ${name}`, close ? `Did you mean ${close}?` : `It has ${[...new Set(columns)].join(', ')}.`, close ? { fix: swap(token, close) } : {})]
    })
  })
}

/** `SELECT name price` shows one column, not two. */
function headingsLikeColumns(statement: Statement, tables: Tables): Problem[] {
  const [select, uses] = [clauseOf(statement, 'select'), sourcesOf(statement)]
  if (!select || !uses) return []
  const columns = uses.flatMap(({ table }) => tables.get(table.toLowerCase()) ?? [])
  return splitAt(select.body).flatMap((tokens) => {
    const [first, second] = tokens
    if (tokens.length !== 2 || !columns.includes(nameOf(first).toLowerCase()) || !columns.includes(nameOf(second).toLowerCase())) return []
    return [problem(first!, 'Is a comma missing here?', `Without it, SQL shows ${first!.text} and puts ${second!.text} above it.`, { severity: 'warning', fix: put(first!.to, ',') })]
  })
}

/** What a statement does to the tables that the ones below it can use. */
function change({ clauses: [first], tokens }: Statement, tables: Tables) {
  const { kind, body } = first!
  const name = nameOf(body[0]).toLowerCase()
  if (kind === 'create') tables.set(name, body[1]?.up === 'AS' ? null : columnsIn(first!).map((column) => column.name.toLowerCase()))
  else if (kind === 'view') tables.set(name, null)
  else if (kind === 'drop') tables.delete(name)
  else if (kind === 'alter') {
    const rest = tokens.slice(3)
    const added = rest[0]?.up === 'ADD' ? columnIn(rest.slice(rest[1]?.up === 'COLUMN' ? 2 : 1)) : null
    const columns = tables.get(name)
    if (rest[0]?.up === 'RENAME' && rest[1]?.up === 'TO') tables.set(nameOf(rest[2]).toLowerCase(), columns ?? null)
    tables.set(name, added && columns ? [...columns, added.name.toLowerCase()] : null)
  }
}

export function check(source: string): Problem[] {
  const statements = parse(source)
  const made = madeIn(source)
  const tables: Tables = new Map(practiceIn(source).map(({ name, columns }) => [name, columns.map((column) => column.name.toLowerCase())]))
  const problems: Problem[] = []
  statements.forEach((statement, index) => {
    // Until its ; is there, the next line can still add what’s missing, such as a JOIN or a GROUP BY.
    const waiting = (found: Problem[]) => found.map((each) => (statement.isEnded || each.until ? each : { ...each, until: statement.endLine + 1 }))
    const open = statement.tokens.find(({ isOpen }) => isOpen)
    if (open) problems.push(problem(open, 'This text never closes', `It needs a ${open.text[0] === '[' ? ']' : open.text[0]} at the end.`, { fix: put(open.to, open.text[0] === '[' ? ']' : open.text[0]!) }))
    if (!statement.isEnded && index < statements.length - 1) {
      problems.push(problem(statement.tokens.at(-1)!, 'This statement needs a ; at the end', 'That’s how SQL knows that the next one starts.', { fix: put(statement.to, ';') }))
    }
    const slips = spelling(statement, tables)
    problems.push(...slips, ...order(statement), ...waiting([...(open ? [] : brackets(statement)), ...commas(statement), ...empties(statement)]))
    const uses = sourcesOf(statement) ?? []
    const known = new Set([...uses.flatMap(({ table, as }) => [as, table, ...(tables.get(table.toLowerCase()) ?? [])]), ...statement.clauses.filter(({ kind }) => kind === 'select').flatMap((clause) => itemsIn(clause).map(({ heading, isRenamed }) => (isRenamed ? heading : '')))].map((each) => each.toLowerCase()))
    problems.push(...waiting([...habits(statement, known), ...rowLengths(statement, tables)]))
    // One slip can make the rest of the line look wrong, so that one comes first.
    if (!slips.length) problems.push(...unknownTables(statement, tables, made), ...waiting([...loneJoins(statement, tables), ...unknownColumns(statement, tables), ...groups(statement), ...headingsLikeColumns(statement, tables)]))
    change(statement, tables)
  })
  return tidy(problems).map((each) => ({ ...each, until: each.until ?? each.line }))
}

