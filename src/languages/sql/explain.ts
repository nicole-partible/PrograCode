import type { Concept } from '../../lib/concepts'
import { joinSegs, type Meaning, type Seg } from '../../lib/meaning'
import { clauseOf, columnIn, insertInto, insideBrackets, nameOf, parse, type Piece, type PieceKind, tableIn } from './parse'
import { splitAt, type Token } from './scan'
import { kindOfColumn, Words } from './words'

/** Which idea each part of SQL belongs to. FROM asks a table, and SELECT shows what came out. */
export const conceptOf: Record<PieceKind, Concept> = {
  select: 'show', item: 'show', order: 'show', limit: 'show', returning: 'show',
  from: 'ask', join: 'ask', union: 'ask',
  where: 'decide', and: 'decide', or: 'decide', having: 'decide', case: 'decide', when: 'decide', else: 'decide', end: 'decide', conflict: 'decide',
  group: 'repeat',
  insert: 'store', values: 'store', row: 'store', update: 'store', set: 'store', assign: 'store', delete: 'store', create: 'store', column: 'store', rule: 'store', drop: 'store', alter: 'store',
  view: 'function', index: 'function', with: 'function',
  work: 'other', other: 'other',
}

const missing = (tokens: Token[]) => !tokens.length
const isText = (tokens: Token[], ...words: string[]) => words.every((word, index) => tokens[index]?.up === word)

function rulesInWords(rules: Token[], words: Words): Seg[] {
  const say: Seg[] = []
  rules.forEach((token, index) => {
    const next = rules[index + 1]
    if (token.up === 'NOT' && next?.up === 'NULL') say.push(' It can’t be left empty.')
    else if (token.up === 'UNIQUE') say.push(' No two rows can have the same one.')
    else if (token.up === 'DEFAULT' && next) say.push(' If nobody fills it in, it gets ', words.code(rules.slice(index + 1, next.text === '(' ? undefined : index + (next.text === '-' ? 3 : 2))), '.')
    else if (token.up === 'REFERENCES' && nameOf(next)) say.push(' It says which row of ', { code: nameOf(next) }, ' this one goes with.')
    else if (token.up === 'CHECK') say.push(' It has to be true that ', ...words.condition(insideBrackets(rules.slice(index))), '.')
  })
  return say
}

/** What one piece means. `null` if there’s nothing to say about it. */
function tell({ kind, clause, statement, tokens }: Piece, words: Words): { text: Seg[]; isUnfinished?: boolean } | null {
  const isWhole = tokens[0] === clause.head[0]
  const body = isWhole ? tokens.slice(clause.head.length) : tokens
  const code = (tokens: Token[]): Seg => (tokens.length ? words.code(tokens) : '…')
  const first = statement.clauses[0]!
  const table = (tokens: Token[]): Seg => (nameOf(tokens[0]) ? { code: nameOf(tokens[0]) } : '…')
  const withoutEnd = body.at(-1)?.text === ',' ? body.slice(0, -1) : body
  const done = (text: Seg[], isUnfinished = missing(withoutEnd)) => ({ text, isUnfinished })

  switch (kind) {
    case 'select': {
      const isOnce = clause.head.some(({ up }) => up === 'DISTINCT')
      if (missing(body)) return clause.body.length ? { text: ['Show these columns.'] } : done(['Show …'])
      return done(['Show ', ...words.items(splitAt(body)), isOnce ? ', each one only once.' : '.'])
    }
    case 'item': return done(['Show ', ...words.items(splitAt(withoutEnd)), ' as well.'])
    case 'from': {
      const tables = splitAt(body).map(tableIn)
      if (tables.length > 1 && tables.every(Boolean)) return done(['Put every row of ', ...joinSegs(tables.map((each) => [{ code: each!.table }]), ', ', ' beside every row of '), '.'])
      const [use] = tables
      if (!use) return body[0]?.text === '(' ? done(['Start with the rows that the question in brackets finds.']) : done(['Start with the rows of …'])
      return done(['Start with the rows of ', { code: use.table }, ...(use.as === use.table ? [] : [', called ', { code: use.as }, ' for short']), '.'])
    }
    case 'join': {
      const use = tableIn(body)
      const on = body.findIndex(({ up }) => up === 'ON' || up === 'USING')
      const name: Seg = use ? { code: use.table } : '…'
      const nickname: Seg[] = use && use.as !== use.table ? [', called ', { code: use.as }, ' for short'] : []
      if (clause.head[0]!.up === 'CROSS') return done(['Put every row of ', name, ...nickname, ' beside every row there is.'])
      const match: Seg[] = on < 0 ? [''] : body[on]!.up === 'USING' ? [', where both have the same ', code(insideBrackets(body.slice(on)))] : [', where ', ...words.condition(body.slice(on + 1))]
      const kept = clause.head.some(({ up }) => up === 'LEFT' || up === 'FULL') ? ' Rows without a match stay, with NULL in the gaps.' : ''
      return done(['Put the matching rows of ', name, ...nickname, ' beside them', ...match, '.', kept].filter((seg) => seg !== ''), missing(body) || (on < 0 && !clause.head.some(({ up }) => up === 'NATURAL')) || on === body.length - 1)
    }
    case 'where':
      if (first.kind === 'update') return done(['Only in the rows where ', ...words.condition(body), '.'])
      if (first.kind === 'delete') return done(['Only the rows where ', ...words.condition(body), '.'])
      return done(['Keep only the rows where ', ...words.condition(body), '.'])
    case 'and': return done(['And ', ...words.condition(body.slice(1)), '. Both have to be true.'], body.length < 2)
    case 'or': return done(['Or ', ...words.condition(body.slice(1)), '. One of them is enough.'], body.length < 2)
    case 'having': return done(['Keep only the groups where ', ...words.condition(body), '.'])
    case 'group': return done(missing(body) ? ['Put the rows in groups, by …'] : ['Put the rows with the same ', ...joinSegs(splitAt(body).map((each) => [code(each)]), ', ', ' and '), ' together. Each group becomes one row.'])
    case 'order': {
      const all = splitAt(body).filter((each) => each.length).map((each): Seg[] => {
        const isDown = each.some(({ up }) => up === 'DESC')
        return [...words.value(each.filter(({ up }) => !['ASC', 'DESC', 'NULLS', 'FIRST', 'LAST'].includes(up))), isDown ? ', from high to low' : ', from low to high']
      })
      return done(['Put the rows in order of ', ...(all.length ? joinSegs(all, ', then ') : ['…']), '.'])
    }
    case 'limit': {
      const at = body.findIndex(({ up }) => up === 'OFFSET')
      const comma = splitAt(body)
      const [count, skip] = at >= 0 ? [body.slice(0, at), body.slice(at + 1)] : comma.length > 1 ? [comma[1]!, comma[0]!] : [body, []]
      if (isText(count, '1') && !skip.length) return done(['Show only the first row.'])
      return done([...(skip.length ? ['Skip ', code(skip), ', then show'] : ['Show']), ' only the first ', code(count), ' rows.'])
    }
    case 'union': return { text: [{ UNION: clause.head.length > 1 ? 'Put the next answer below this one.' : 'Put the next answer below this one, without repeats.', INTERSECT: 'Keep only the rows that are in the next answer too.', EXCEPT: 'Leave out the rows that are in the next answer.' }[clause.head[0]!.up]!] }
    case 'insert': {
      const { columns } = insertInto(clause)
      const isReplacing = clause.head.some(({ up }) => up === 'REPLACE')
      return done(['Add rows to ', table(body), ...(columns.length ? ['. Each one fills ', ...joinSegs(columns.map((name) => [{ code: name }]), ', ', ' and ')] : []), '.', ...(isReplacing ? [' If a row is there already, the new one takes its place.'] : [])])
    }
    case 'values':
    case 'row': {
      if (missing(withoutEnd)) return clause.body.length ? { text: ['These are the rows.'] } : done(['A row with …'])
      const rows = splitAt(withoutEnd).filter((each) => each[0]?.text === '(')
      const { columns } = insertInto(first)
      const cells = splitAt(insideBrackets(rows[0] ?? [])).filter((each) => each.length)
      if (rows.length > 1) return { text: [`${rows.length} rows with values, in the order of the columns.`] }
      const isNamed = columns.length === cells.length
      const all = cells.map((cell, index): Seg[] => [code(cell), ...(isNamed ? [' as ', { code: columns[index]! }] : [])])
      return done(['A row with ', ...(all.length ? joinSegs(all, ', ', ' and ') : ['…']), '.'], !cells.length)
    }
    case 'conflict': return { text: [body.some(({ up }) => up === 'NOTHING') ? 'If a row like that is there already, leave it alone.' : 'If a row like that is there already, change it instead.'] }
    case 'returning': return done(['Show ', ...words.items(splitAt(body)), ' of the rows that changed.'])
    case 'update': return done(['Change rows in ', table(body), '.'])
    case 'set':
    case 'assign': {
      const all = splitAt(withoutEnd).filter((each) => each.length).map((each): Seg[] => {
        const at = each.findIndex(({ text }) => text === '=')
        return ['put ', ...words.value(at < 0 ? [] : each.slice(at + 1)), ' in ', code(at < 0 ? each : each.slice(0, at))]
      })
      const text = joinSegs(all, ', ', ' and ')
      const isEvery = kind === 'set' && first.kind === 'update' && !clauseOf(statement, 'where')
      if (!text.length) return clause.body.length ? { text: ['Put these new values in.'] } : done(['Put … in …'])
      return done([`P${(text[0] as string).slice(1)}`, ...text.slice(1), '.', ...(isEvery ? [' There’s no WHERE, so every row changes.'] : [])], !withoutEnd.some(({ text }) => text === '=') || withoutEnd.at(-1)!.text === '=')
    }
    case 'delete': return clauseOf(statement, 'where') ? done(['Take rows out of ', table(body), '.']) : done(['Take every row out of ', table(body), '. With WHERE, only some would go.'])
    case 'create': {
      const isInside = statement.pieces.some((piece) => piece.kind === 'column')
      const columns = isInside ? [] : splitAt(insideBrackets(body)).flatMap((each) => (each.length ? (columnIn(each) ?? []) : []))
      if (body[1]?.up === 'AS') return done(['Make a table called ', table(body), ' out of an answer.'])
      const inside: Seg[] = isInside ? ['. The lines inside are its columns.'] : columns.length ? [', with the columns ', ...joinSegs(columns.map(({ name }) => [{ code: name }]), ', ', ' and '), '.'] : ['.']
      return done([clause.head.some(({ up }) => up === 'EXISTS') ? 'If it isn’t there yet, make a table called ' : 'Make a table called ', table(body), ...inside], missing(body) || !body.some(({ text }) => text === '('))
    }
    case 'column': {
      const column = columnIn(tokens)
      if (!column) return done(['A column for every row.'], true)
      if (column.rules.some(({ up }) => up === 'PRIMARY')) return done(['Every row has its own ', { code: column.name }, `, ${kindOfColumn(column.type)}. No two are the same.`])
      return done(['Every row has a ', { code: column.name }, `, which is ${kindOfColumn(column.type)}.`, ...rulesInWords(column.rules, words)], !column.type)
    }
    case 'rule': {
      const inside = joinSegs(splitAt(insideBrackets(tokens)).filter((each) => each.length).map((each) => [code(each)]), ', ', ' and ')
      if (tokens.some(({ up }) => up === 'FOREIGN')) {
        const at = tokens.findIndex(({ up }) => up === 'REFERENCES')
        return done([...inside, ' says which row of ', at < 0 ? '…' : table(tokens.slice(at + 1)), ' this one goes with.'], at < 0)
      }
      if (tokens.some(({ up }) => up === 'CHECK')) return done(['It has to be true that ', ...words.condition(insideBrackets(tokens)), '.'])
      return done(['No two rows can have the same ', ...inside, '.'], !inside.length)
    }
    case 'drop': return done([clause.head.some(({ up }) => up === 'EXISTS') ? 'If it’s there, throw away ' : 'Throw away ', table(body), clause.head[1]?.up === 'TABLE' ? ', with every row in it.' : '.'])
    case 'alter': {
      const rest = body.slice(1)
      if (isText(rest, 'ADD')) {
        const column = columnIn(rest.slice(rest[1]?.up === 'COLUMN' ? 2 : 1))
        return done(['Give ', table(body), ' one more column: ', column ? { code: column.name } : '…', ...(column ? [`, which is ${kindOfColumn(column.type)}`] : []), '. It’s empty in the rows that are there already.'], !column)
      }
      if (isText(rest, 'RENAME', 'TO')) return done(['Call ', table(body), ' ', table(rest.slice(2)), ' from now on.'], !rest[2])
      if (isText(rest, 'RENAME')) return done(['Give a column of ', table(body), ' another name: ', code(rest.slice(1)), '.'], rest.length < 4)
      if (isText(rest, 'DROP')) return done(['Throw away the column ', table(rest.slice(rest[1]?.up === 'COLUMN' ? 2 : 1)), ' of ', table(body), '.'], rest.length < 2)
      return done(['Change how ', table(body), ' is made.'], true)
    }
    case 'view': return done(['Save the question below as ', table(body), ', so it can be used like a table.'])
    case 'index': return done(['Make a list that finds rows faster: ', table(body), '.'])
    case 'with': return done(['Give the question in brackets a name, ', table(body), ', to use it below.'])
    case 'case': return { text: ['Pick a value for each row. The first WHEN that’s true wins.'] }
    case 'when': {
      const then = tokens.findIndex(({ up }) => up === 'THEN')
      return done(['When ', ...words.condition(tokens.slice(1, then < 0 ? undefined : then)), ', the value is ', then < 0 ? '…' : code(tokens.slice(then + 1)), '.'], then < 0 || then === tokens.length - 1)
    }
    case 'else': return done(['When none of them is true, the value is ', code(tokens.slice(1)), '.'], tokens.length < 2)
    case 'end': {
      const name = tokens.findIndex(({ up }) => up === 'AS')
      return done(name < 0 ? ['That’s the end of the choices.'] : ['That’s the end of the choices. The column is called ', table(tokens.slice(name + 1)), '.'], name === tokens.length - 1)
    }
    case 'work': return { text: [{ BEGIN: 'From here on, nothing counts until COMMIT.', COMMIT: 'Keep everything that changed since BEGIN.', ROLLBACK: 'Undo everything that changed since BEGIN.' }[tokens[0]!.up]!] }
    case 'other': return null
  }
}

/** The words that say what a piece is, so they get its colour. */
function marksOf(piece: Piece): Meaning['marks'] {
  const isWhole = piece.tokens[0] === piece.clause.head[0]
  const own = isWhole ? piece.clause.head.filter((token) => piece.tokens.includes(token)) : piece.tokens.filter(({ up }, index) => index === 0 && ['AND', 'OR', 'CASE', 'WHEN', 'ELSE', 'END', 'FOREIGN', 'PRIMARY', 'CHECK', 'UNIQUE', 'CONSTRAINT'].includes(up))
  const words = piece.tokens.filter(({ up }) => ['ON', 'AS', 'DESC', 'ASC', 'THEN', 'BETWEEN', 'LIKE', 'IN', 'IS', 'OFFSET', 'AND', 'OR', 'WHEN', 'ELSE', 'END', 'CASE'].includes(up))
  return [...new Set([...own, ...words])].sort((a, b) => a.from - b.from).map(({ from, to }) => ({ from, to }))
}

export function explain(source: string): Meaning[] {
  const words = new Words(source)
  return parse(source).flatMap(({ pieces }) =>
    pieces.map((piece): Meaning => {
      const told = tell(piece, words)
      return {
        concept: conceptOf[piece.kind],
        line: piece.line,
        endLine: piece.endLine,
        text: told?.text ?? ['Type SELECT, INSERT, CREATE or another word that SQL knows.'],
        marks: marksOf(piece),
        children: [],
        at: piece.from,
        ...(told && !told.isUnfinished ? {} : { incomplete: true }),
      }
    }),
  )
}
