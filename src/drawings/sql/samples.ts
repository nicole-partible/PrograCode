import { explain } from '../../languages/sql/explain'
import type { Step } from '../../runner/types'
import type { Found } from '../found'
import { sentencesOf } from '../line'
import recorded from './samples.json'
import { type Stage, stagesAt } from './stage'

/* A small program around each example of the guide, so there’s a table to show it with. What each one does was recorded once, and a test checks that it’s still so. */

const FRUITS = "CREATE TABLE fruits (name TEXT, price INTEGER, city TEXT); INSERT INTO fruits VALUES ('Apple', 3, 'Rome'), ('Mango', 5, 'Lima'), ('Plum', 2, 'Rome'), ('Avocado', 4, NULL), ('Melon', 9, 'Lima');"
const TWO = "CREATE TABLE fruits (name TEXT, price INTEGER); INSERT INTO fruits VALUES ('Plum', 2), ('Fig', 6);"
const PETS = "CREATE TABLE owners (id INTEGER, name TEXT); INSERT INTO owners VALUES (1, 'Ana'), (2, 'Ben'); CREATE TABLE pets (name TEXT, owner_id INTEGER); INSERT INTO pets VALUES ('Rex', 2), ('Milo', 1), ('Luna', 2), ('Nemo', NULL);"
const SCORES = "CREATE TABLE students (name TEXT, score INTEGER); INSERT INTO students VALUES ('Ana', 91), ('Ben', 64), ('Cara', 85), ('Dan', 72);"

const asks = (line: string, before = 'SELECT *\nFROM fruits', after = '') => `${FRUITS}\n${before}\n>${line}${after}`
const grade = (at: number) => [SCORES, ...['SELECT name, score,', 'CASE', "WHEN score >= 80 THEN 'Great'", "ELSE 'Keep going'", 'END AS result', 'FROM students;'].map((line, index) => (index === at ? `>${line}` : line))].join('\n')

/** The line with a `>` is the one that’s drawn. */
export const samples: Record<string, string> = {
  create: '>CREATE TABLE fruits (\nname TEXT,\nprice INTEGER\n);',
  'create-whole': '>CREATE TABLE fruits (name TEXT, price INTEGER);',
  key: 'CREATE TABLE fruits (\n>id INTEGER PRIMARY KEY,\nname TEXT\n);',
  column: 'CREATE TABLE fruits (\nid INTEGER PRIMARY KEY,\n>name TEXT,\nprice INTEGER\n);',
  insert: `${TWO}\n>INSERT INTO fruits (name, price)\nVALUES ('Apple', 3);`,
  values: `${TWO}\nINSERT INTO fruits (name, price)\n>VALUES ('Apple', 3);`,
  row: `${TWO}\nINSERT INTO fruits (name, price)\nVALUES ('Apple', 3),\n>('Mango', 5),\n('Kiwi', 1);`,
  update: `${FRUITS}\n>UPDATE fruits\nSET price = 4\nWHERE city = 'Rome';`,
  set: `${FRUITS}\nUPDATE fruits\n>SET price = 4\nWHERE city = 'Rome';`,
  delete: `${FRUITS}\n>DELETE FROM fruits\nWHERE price > 3;`,
  alter: `${TWO}\n>ALTER TABLE fruits ADD COLUMN color TEXT;`,
  drop: `${TWO}\n>DROP TABLE fruits;`,
  all: `${FRUITS}\n>SELECT * FROM fruits;`,
  select: `${FRUITS}\n>SELECT name, price\nFROM fruits;`,
  distinct: `${FRUITS}\n>SELECT DISTINCT city\nFROM fruits;`,
  order: asks('ORDER BY price DESC;'),
  limit: asks('LIMIT 3;'),
  from: `${FRUITS}\nSELECT *\n>FROM fruits;`,
  join: `${PETS}\nSELECT pets.name, owners.name\nFROM pets\n>JOIN owners ON owners.id = pets.owner_id;`,
  'left-join': `${PETS}\nSELECT pets.name, owners.name\nFROM pets\n>LEFT JOIN owners ON owners.id = pets.owner_id;`,
  where: asks('WHERE price > 3;'),
  and: asks('AND price < 8;', 'SELECT *\nFROM fruits\nWHERE price > 3'),
  or: asks("OR name = 'Plum';", 'SELECT *\nFROM fruits\nWHERE price > 4'),
  like: asks("WHERE name LIKE 'A%';"),
  between: asks('WHERE price BETWEEN 3 AND 5;'),
  in: asks("WHERE name IN ('Apple', 'Plum');"),
  empty: asks('WHERE city IS NULL;'),
  having: asks('HAVING COUNT(*) > 1;', 'SELECT city, COUNT(*) AS total\nFROM fruits\nGROUP BY city'),
  case: grade(1),
  when: grade(2),
  else: grade(3),
  end: grade(4),
  group: asks('GROUP BY city;', 'SELECT city, COUNT(*)\nFROM fruits'),
  count: `${FRUITS}\n>SELECT COUNT(*)\nFROM fruits;`,
  sum: `${FRUITS}\n>SELECT SUM(price)\nFROM fruits;`,
}

/** The program of a sample, and the line that it’s about, counted from 0. */
export function programOf(kind: string): { lines: string[]; at: number } {
  const lines = samples[kind]!.split('\n')
  return { lines: lines.map((line) => line.replace(/^>/, '')), at: lines.findIndex((line) => line.startsWith('>')) }
}

const kept = new Map<string, Stage[]>()

export function stagesOfSample(kind: string): Stage[] {
  const known = kept.get(kind)
  if (known) return known
  const steps = (recorded as unknown as Record<string, Step[]>)[kind]
  if (!samples[kind] || !steps) return []
  const { lines, at } = programOf(kind)
  const meanings = explain(lines.join('\n'))
  const found: Found = { lines, steps, typed: new Map(), skipped: new Set(), madeUp: steps.length }
  const stages = stagesAt({ found, line: at, saysFor: (piece) => sentencesOf(meanings.find((meaning) => meaning.at === piece.from)?.text ?? []) })
  kept.set(kind, stages)
  return stages
}
