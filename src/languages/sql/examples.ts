import type { Example } from '../types'

export const examples: Example[] = [
  {
    id: 'table',
    title: 'Make a table and ask it',
    code: `CREATE TABLE fruits (
    id INTEGER PRIMARY KEY,
    name TEXT,
    price INTEGER
);

INSERT INTO fruits (name, price)
VALUES ('Apple', 3),
       ('Mango', 5),
       ('Plum', 2);

SELECT name, price
FROM fruits
WHERE price > 2
ORDER BY price DESC;
`,
  },
  {
    id: 'practice',
    title: 'Use a practice table',
    code: `-- This table is ready to use. The Tables tab has 49 more.
SELECT name, city, score
FROM students
WHERE score >= 80
ORDER BY score DESC
LIMIT 3;
`,
  },
  {
    id: 'total',
    title: 'Add up a list',
    code: `SELECT SUM(price) AS total
FROM products;

SELECT COUNT(*) AS how_many
FROM products;

SELECT MAX(price) AS dearest
FROM products;
`,
  },
  {
    id: 'grade',
    title: 'Pass or try again',
    code: `SELECT name, score,
    CASE
        WHEN score >= 90 THEN 'Excellent!'
        WHEN score >= 60 THEN 'You passed.'
        ELSE 'Try again.'
    END AS result
FROM students
WHERE score IS NOT NULL;
`,
  },
  {
    id: 'group',
    title: 'Count each kind',
    code: `SELECT kind, COUNT(*) AS how_many
FROM pets
GROUP BY kind
HAVING COUNT(*) > 1
ORDER BY how_many DESC;
`,
  },
  {
    id: 'join',
    title: 'Match two tables',
    code: `SELECT pets.name, owners.name AS owner
FROM pets
JOIN owners ON owners.id = pets.owner_id
ORDER BY owner;

SELECT pets.name, owners.name AS owner
FROM pets
LEFT JOIN owners ON owners.id = pets.owner_id
WHERE owners.id IS NULL;
`,
  },
  {
    id: 'change',
    title: 'Change rows and take some out',
    code: `UPDATE products
SET price = 2
WHERE name = 'Pen';

DELETE FROM products
WHERE stock = 0;

SELECT name, price, stock
FROM products;
`,
  },
  {
    id: 'find',
    title: 'Find the right rows',
    code: `SELECT title, year
FROM movies
WHERE title LIKE '%o%'
AND year BETWEEN 2010 AND 2020;

SELECT DISTINCT country
FROM authors
WHERE country IN ('Japan', 'Spain', 'Kenya');
`,
  },
]
