import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { applyEdits } from '../../lib/problems'
import { matchShape } from '../../lib/shapes'
import { sql } from '.'
import { practice } from './practice'
import { runProgram } from './run'

const SQL = await initSqlJs()
const run = (code: string) => runProgram(SQL, code)
const tables = practice.flatMap(({ tables }) => tables)

/** Clauses that need others around them, so there’s something for them to be part of. */
const around: Record<string, [before: string, after: string]> = {
  key: ['CREATE TABLE fruits (', ')'], column: ['CREATE TABLE fruits (', ')'],
  values: ['INSERT INTO fruits (name, price)', ''], row: ["INSERT INTO fruits VALUES ('Apple', 3),", "('Plum', 1);"],
  set: ['UPDATE fruits', "WHERE name = 'Plum';"],
  having: ['SELECT city FROM fruits\nGROUP BY city', ''],
  and: ['SELECT * FROM fruits\nWHERE price > 1', ''], or: ['SELECT * FROM fruits\nWHERE price > 1', ''],
  case: ['SELECT name,', 'WHEN price > 1 THEN 2\nEND AS size FROM fruits;'], when: ['SELECT name,\nCASE', 'END AS size FROM fruits;'], else: ['SELECT name,\nCASE\nWHEN price > 1 THEN 2', 'END AS size FROM fruits;'], end: ['SELECT name,\nCASE\nWHEN price > 1 THEN 2', 'FROM fruits;'],
  from: ['SELECT *', ''], join: ['SELECT * FROM pets', ''], 'left-join': ['SELECT * FROM pets', ''],
}
const isClause = /^(where|like|between|in|empty|group|order|limit)$/

function detect(line: string, kind: string) {
  const [before, after] = around[kind] ?? (isClause.test(kind) ? ['SELECT * FROM fruits', ''] : ['', ''])
  const lines = [...(before ? before.split('\n') : []), line, ...(after ? after.split('\n') : [])]
  return sql.detectShape(lines, before ? before.split('\n').length : 0)
}

/** What beginners ask the practice tables. */
const questions = readFileSync(fileURLToPath(new URL('./questions.sql', import.meta.url)), 'utf8').trim().split(/\n{2,}/)

describe('SQL guides', () => {
  it.each(sql.shapes.map((shape) => [shape.id, shape] as const))('%s fits its own example', (id, shape) => {
    const kind = id.replace('sql:', '')
    for (const example of [shape.example, shape.example.toLowerCase()]) {
      const found = detect(example, kind)
      expect([example, found?.id]).toEqual([example, id])
      expect(matchShape(found!, example, '--')).toMatchObject({ complete: true })
      for (let end = 1; end <= example.length; end++) {
        const typed = example.slice(0, end)
        const shape = detect(typed, kind)
        if (shape) expect([typed, shape.id, matchShape(shape, typed, '--').parts.map(({ status }) => status)]).not.toEqual([typed, shape.id, expect.arrayContaining(['wrong'])])
      }
    }
    // On its own, the example in the guide still says the same.
    expect(matchShape(shape, shape.example, '--').parts.map(({ status }) => status)).not.toContain('wrong')
  })

  const rest = (code: string) => {
    const lines = code.split('\n')
    const shape = sql.detectShape(lines, lines.length - 1)
    return shape && matchShape(shape, lines.at(-1)!, '--').rest.map(({ text, isSlot }) => (isSlot ? `<${text}>` : text)).join('')
  }
  it.each([
    ['SEL', 'ECT <columns>'],
    ['sel', 'ect <columns>'],
    ['SELECT name FR', 'OM <table>;'],
    ['select name from', ' <table>;'],
    ['SELECT * FROM pets', ';'],
    ['SELECT name, f', ''],
    ['SELECT name FROM pets WH', 'ERE <condition>;'],
    ['SELECT name FROM pets ORDER B', 'Y <order>;'],
    ['SELECT COUNT(', '<what>)'],
    ['SELECT name\nFR', 'OM <table>;'],
    ['SELECT name\nFROM pets\nWH', 'ERE <condition>;'],
    ['SELECT name\nFROM pets\nwhere age', ';'],
    ['SELECT name\nFROM pets\nWHERE name LIKE', ' <pattern>;'],
    ['SELECT name\nFROM pets\nGROUP', ' BY <column>;'],
    ['SELECT name\nFROM pets\nLEFT', ' JOIN <table> ON <match>;'],
    ['SELECT name\nFROM pets\nJOIN owners', ' ON <match>;'],
    ['INS', 'ERT INTO <table> (<columns>)'],
    ["INSERT INTO pets (name)\nVALUES ('Rex'", ');'],
    ['CREATE TAB', 'LE <table> ('],
    ['CREATE TABLE pets (\n  name', ' TEXT'],
    ['CREATE TABLE pets (\n  age IN', 'TEGER'],
    ['CREATE TABLE pets (\n  id', ' INTEGER PRIMARY KEY'],
    ['UPDATE pets\nSET age', ' = <value>;'],
    ['DELETE', ' FROM <table>'],
    ['DROP TABLE pets', ';'],
  ])('%j goes on with %j', (code, expected) => expect(rest(code)).toBe(expected))

  it.each(['-- a note', ')', ');', '', 'xyz', 'SELECT 1; SELECT 2;'])('stays quiet for %j', (code) => expect(rest(code)).toBeNull())
})

describe('SQL explanations', () => {
  const told = (code: string) => sql.explain(code).map(({ text }) => text.map((seg) => (typeof seg === 'string' ? seg : `[${seg.code}]`)).join(''))
  it.each<[string, string[]]>([
    ['SELECT name, price FROM fruits;', ['Show [name] and [price].', 'Start with the rows of [fruits].']],
    ['SELECT * FROM fruits f', ['Show every column.', 'Start with the rows of [fruits], called [f] for short.']],
    ['SELECT DISTINCT city FROM a', ['Show [city], each one only once.', 'Start with the rows of [a].']],
    ['SELECT COUNT(*) AS n, AVG(price) FROM a', ['Show how many rows there are, called [n], and the average of [price].', 'Start with the rows of [a].']],
    ["SELECT 1 FROM a WHERE price >= 3 AND name LIKE 'A%' OR city IN ('X', 'Y')", ['Show [1].', 'Start with the rows of [a].', "Keep only the rows where [price] is at least [3] and [name] starts with [A] or [city] is one of ['X'] or ['Y']."]],
    ['SELECT 1 FROM a WHERE x BETWEEN 1 AND 5 AND y IS NOT NULL', ['Show [1].', 'Start with the rows of [a].', 'Keep only the rows where [x] is from [1] to [5] and [y] isn’t empty.']],
    ['SELECT a FROM b\nLEFT JOIN c ON c.id = b.c_id\nGROUP BY a\nHAVING COUNT(*) > 1\nORDER BY a DESC, d\nLIMIT 3', ['Show [a].', 'Start with the rows of [b].', 'Put the matching rows of [c] beside them, where [c.id] is equal to [b.c_id]. Rows without a match stay, with NULL in the gaps.', 'Put the rows with the same [a] together. Each group becomes one row.', 'Keep only the groups where how many rows there are is more than [1].', 'Put the rows in order of [a], from high to low, then [d], from low to high.', 'Show only the first [3] rows.']],
    ["INSERT INTO fruits (name, price)\nVALUES ('Apple', 3),\n('Plum', 2);", ['Add rows to [fruits]. Each one fills [name] and [price].', "A row with ['Apple'] as [name] and [3] as [price].", "A row with ['Plum'] as [name] and [2] as [price]."]],
    ['UPDATE fruits SET price = 4, name = 5;', ['Change rows in [fruits].', 'Put [4] in [price] and put [5] in [name]. There’s no WHERE, so every row changes.']],
    ['DELETE FROM fruits;', ['Take every row out of [fruits]. With WHERE, only some would go.']],
    ['CREATE TABLE fruits (\n id INTEGER PRIMARY KEY,\n name TEXT NOT NULL UNIQUE,\n price REAL DEFAULT 1.5\n);', ['Make a table called [fruits]. The lines inside are its columns.', 'Every row has its own [id], a whole number. No two are the same.', 'Every row has a [name], which is text. It can’t be left empty. No two rows can have the same one.', 'Every row has a [price], which is a number. If nobody fills it in, it gets [1.5].']],
    ['DROP TABLE IF EXISTS fruits;', ['If it’s there, throw away [fruits], with every row in it.']],
  ])('%s', (code, expected) => expect(told(code)).toEqual(expected))
})

describe('SQL mistakes', () => {
  const titles = (code: string) => sql.check(code).map(({ title }) => title)
  it.each<[string, string, string?]>([
    ['SELCT * FROM pets;', 'SQL doesn’t know the word SELCT', 'SELECT * FROM pets;'],
    ['SELECT name FORM pets;', 'Is FORM meant to be FROM?', 'SELECT name FROM pets;'],
    ['select name from pets wher age > 3;', 'Is wher meant to be WHERE?', 'select name from pets where age > 3;'],
    ['SELECT name FROM pets\nSELECT 1;', 'This statement needs a ; at the end', 'SELECT name FROM pets;\nSELECT 1;'],
    ['SELECT name, FROM pets;', 'There’s a comma too many', 'SELECT name FROM pets;'],
    ['SELECT name FROM pets WHERE owner_id = NULL;', 'Nothing is ever equal to NULL', 'SELECT name FROM pets WHERE owner_id IS NULL;'],
    ['SELECT name FROM pets WHERE kind = "dog";', 'Text goes in single quotes', "SELECT name FROM pets WHERE kind = 'dog';"],
    ['SELECT name FROM pets WHERE kind = dog;', 'Text needs quotes around it', "SELECT name FROM pets WHERE kind = 'dog';"],
    ["SELECT name FROM pets WHERE kind = 'dog;", 'This text never closes'],
    ['SELECT COUNT(* FROM pets;', 'This ( never closes'],
    ['SELECT name FROM petz;', 'There’s no table called petz', 'SELECT name FROM pets;'],
    ['SELECT nme FROM pets;', 'pets has no column called nme', 'SELECT name FROM pets;'],
    ['SELECT name FROM pets ORDER BY age WHERE age > 3;', 'WHERE goes before ORDER BY'],
    ['SELECT name FROM pets WHERE age > 3 WHERE age < 8;', 'There’s a WHERE already'],
    ['SELECT kind FROM pets WHERE COUNT(*) > 1;', 'COUNT can’t go in WHERE'],
    ['SELECT kind, COUNT(*) FROM pets;', 'kind needs a GROUP BY', 'SELECT kind, COUNT(*) FROM pets\nGROUP BY kind;'],
    ['SELECT name FROM pets JOIN owners ON owners.id = pets.owner_id;', 'More than one table has a column called name'],
    ['SELECT name age FROM pets;', 'Is a comma missing here?', 'SELECT name, age FROM pets;'],
    ['SELECT name FROM pets GROUP kind;', 'GROUP needs BY after it', 'SELECT name FROM pets GROUP BY kind;'],
    ["INSERT owners VALUES (9, 'Eve', NULL);", 'INSERT needs INTO after it', "INSERT INTO owners VALUES (9, 'Eve', NULL);"],
    ["INSERT INTO owners VALUES (9, 'Eve');", 'This row has 2 values for 3 columns'],
    ["UPDATE pets SET age = 3 AND name = 'Rex';", 'SET needs a comma here', "UPDATE pets SET age = 3 , name = 'Rex';"],
    ['CREATE TABLE a (\n  x TEXT\n  y TEXT\n);', 'A comma is missing', 'CREATE TABLE a (\n  x TEXT,\n  y TEXT\n);'],
    ['SELECT * FROM a;\nCREATE TABLE a (x TEXT);', 'a isn’t there yet'],
    ['SELECT name FROM pets WHERE age == 3;', 'SQL compares with one =', 'SELECT name FROM pets WHERE age = 3;'],
    ["INSERT INTO pets (id, name) VALUE (20, 'Zed');", 'Is VALUE meant to be VALUES?', "INSERT INTO pets (id, name) VALUES (20, 'Zed');"],
    ['SELECT name FROM pets WHERE age IN (1, 2) ODER BY age;', 'Is ODER meant to be ORDER?', 'SELECT name FROM pets WHERE age IN (1, 2) ORDER BY age;'],
    ['SELECT name FROM orders ORDERS BY id;', 'Is ORDERS meant to be ORDER?'],
    ['SELECT TOP 3 name FROM pets;', 'This kind of SQL uses LIMIT', 'SELECT name FROM pets LIMIT 3;'],
    ['DELETE * FROM pets;', 'DELETE takes out whole rows', 'DELETE FROM pets;'],
    ['SELECT FROM pets;', 'SELECT needs something to show', 'SELECT * FROM pets;'],
    ['SELECT name FROM;', 'FROM needs a table'],
    ['SELECT name FROM pets WHERE ORDER BY name;', 'WHERE needs something to test'],
    ['SELECT name FROM pets LIMIT;', 'LIMIT needs a number'],
    ['SELECT kind, phone FROM pets JOIN owners;', 'This JOIN doesn’t say what matches', 'SELECT kind, phone FROM pets JOIN owners ON owners.id = pets.owner_id;'],
    ['SELECT status, method FROM orders o JOIN payments p;', 'This JOIN doesn’t say what matches', 'SELECT status, method FROM orders o JOIN payments p ON p.order_id = o.id;'],
  ])('%s', (code, title, fixed) => {
    const problems = sql.check(code)
    expect(problems.map((each) => each.title)).toContain(title)
    if (fixed) {
      expect(applyEdits(code, problems.find((each) => each.title === title)!.fix!.edits)).toBe(fixed)
      expect(titles(fixed)).toEqual([])
    }
  })

  it.each([
    'SELECT p.name, o.name owner FROM pets p JOIN owners AS o ON o.id = p.owner_id ORDER BY owner;',
    "SELECT name FROM pets WHERE kind IN (SELECT kind FROM pets WHERE age > 3) AND name LIKE '%o';",
    'WITH old AS (SELECT * FROM pets WHERE age > 3)\nSELECT name FROM old;',
    'SELECT name FROM pets\nUNION\nSELECT name FROM owners\nORDER BY name;',
    "CREATE TABLE a (x TEXT);\nINSERT INTO a\nSELECT name FROM pets;\nALTER TABLE a ADD COLUMN y TEXT;\nUPDATE a SET y = 'b', x = UPPER(x);\nSELECT x, y FROM a;",
    'CREATE VIEW big AS\nSELECT name FROM pets WHERE age > 3;\nSELECT * FROM big;',
    'SELECT kind, COUNT(*) AS n FROM pets GROUP BY kind HAVING n > 1 ORDER BY n DESC LIMIT 2 OFFSET 1;',
    'DROP TABLE IF EXISTS a;\nCREATE TABLE a (x INTEGER PRIMARY KEY, y TEXT, FOREIGN KEY (y) REFERENCES pets(name));',
    'SELECT name, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY age) AS place FROM pets;',
    "SELECT name, CAST(age AS TEXT), age * 2 AS twice, CASE WHEN age > 5 THEN 'old' ELSE 'young' END FROM pets;",
    'SELECT x.name FROM (SELECT name FROM pets) x;',
    "INSERT INTO pets (id, name) VALUES (20, 'Zed')\nON CONFLICT (id) DO UPDATE SET name = excluded.name;",
    'BEGIN;\nDELETE FROM pets;\nROLLBACK;\nSELECT COUNT(*) FROM pets;',
    'VALUES (1, 2);',
    ...questions,
  ])('finds nothing wrong with %s', (code) => {
    expect(titles(code)).toEqual([])
    expect(run(code)).toMatchObject({ status: 'done', error: null })
  })
})

describe('SQL runs', () => {
  it.each(sql.examples.map(({ title, code }) => [title, code] as const))('%s', (_, code) => {
    expect(sql.check(code)).toEqual([])
    const result = run(code)
    expect(result).toMatchObject({ status: 'done', error: null })
    expect(result.output).toMatchSnapshot()
    const lines = code.split('\n')
    expect(lines.filter((line, index) => /\w/.test(line) && !/^\s*--/.test(line) && !sql.detectShape(lines, index))).toEqual([])
  })

  it('goes in the order that SQL works things out', () => {
    const { steps } = run('SELECT kind, COUNT(*) AS n\nFROM pets\nWHERE age > 1\nGROUP BY kind\nHAVING n > 1\nORDER BY n DESC\nLIMIT 1;')
    expect(steps.map(({ line, value, told }) => [line, value, told])).toEqual([
      [2, '7 rows', '7 rows to start with.'],
      [3, '5 rows', '5 rows stay, and 2 go.'],
      [4, '2 groups', '2 groups.'],
      [5, '2 rows', 'All 2 groups stay.'],
      [1, '2 rows', '2 rows to show.'],
      [6, '2 rows', 'The same rows, in a new order.'],
      [7, '1 row', '1 row stays, and 1 goes.'],
    ])
  })

  it('puts rows in one at a time, and none of them if one is wrong', () => {
    const start = "CREATE TABLE a (x INTEGER PRIMARY KEY);\n"
    expect(run(`${start}INSERT INTO a VALUES (1),\n(2),\n(3);`).steps.map(({ line, value }) => [line, value])).toEqual([[1, null], [2, '1 row'], [3, '2 rows'], [4, '3 rows']])
    const { error, steps } = run(`${start}INSERT INTO a VALUES (1),\n(1);`)
    expect(error).toEqual({ type: 'SQL', message: 'UNIQUE constraint failed: a.x', line: 3 })
    expect(steps).toHaveLength(2)
  })

  it.each<[string, number, string]>([
    ['SELECT name\nFORM pets;', 2, 'SQL didn’t expect pets here'],
    ['SELECT name\nFROM pets\nWHERE agee > 3;', 3, 'There’s no column called agee here'],
    ['SELECT *\nFROM petz;', 2, 'There’s no table called petz'],
    ["SELECT 1;\nSELECT 'abc;", 2, 'This text never ends'],
    ['SELECT 1\nSELECT 2;', 1, 'This statement never ends'],
    ['CREATE TABLE a (x TEXT);\nCREATE TABLE a (x TEXT);', 2, 'There’s something called a already'],
    ['INSERT INTO owners\nVALUES (1, 2);', 2, 'owners has 3 columns, but this row has 2'],
    ['SELECT kind\nFROM pets\nWHERE COUNT(*) > 1;', 3, 'COUNT, SUM and the others can’t be used here'],
    ['UPDATE owners\nSET id = 1;', 2, 'Another row has the same id already'],
  ])('explains what’s wrong in %j', (code, line, title) => {
    const { error } = run(code)
    expect([error?.line, sql.explainError(error!).title]).toEqual([line, title])
  })

  it('stops a question that never ends', () => {
    expect(runProgram(SQL, 'WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT x FROM n;', { seconds: 0.2 })).toMatchObject({ status: 'stopped' })
  })
})

describe('practice tables', () => {
  it('has 50 of them, each with its own name', () => {
    expect(tables).toHaveLength(50)
    expect(new Set(tables.map(({ name }) => name)).size).toBe(50)
  })

  it.each(tables.map((table) => [table.name, table] as const))('%s has rows that fit', (name, { rows, columns }) => {
    expect(rows.length).toBeGreaterThanOrEqual(4)
    for (const row of rows) {
      expect(row).toHaveLength(columns.length)
      row.forEach((cell, index) => cell !== null && columns[index]!.type !== 'TEXT' && expect(cell).toMatch(/^-?\d+(\.\d+)?$/))
    }
    const code = `SELECT * FROM ${name};`
    expect(sql.check(code)).toEqual([])
    const { grids, error } = run(code)
    expect(error).toBeNull()
    expect(grids![0]![2]).toMatchObject({ columns: columns.map((column) => column.name), total: rows.length })
  })

  it('has a match for every number that goes with another table', () => {
    const owners: Record<string, string> = { home: 'teams', away: 'teams', member: 'library_members', manager: 'employees', category: 'categories', dish: 'dishes', city: 'cities', country: 'countries', class: 'classes' }
    for (const { name, columns, rows } of tables) {
      columns.forEach((column, index) => {
        const word = /^(\w+)_id$/.exec(column.name)?.[1]
        if (!word) return
        const other = tables.find((table) => table.name === (owners[word] ?? `${word}s`))
        if (!other) return expect.fail(`${name}.${column.name} goes with nothing`)
        const ids = new Set(other.rows.map(([id]) => id))
        for (const row of rows) if (row[index] !== null && !ids.has(row[index]!)) expect.fail(`${name}.${column.name} has ${row[index]}, and ${other.name} doesn’t`)
      })
    }
  })
})
