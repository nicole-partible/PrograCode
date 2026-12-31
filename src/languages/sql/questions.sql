select name, score from students where score between 70 and 90 order by score desc;

SELECT city, COUNT(*) AS n FROM students GROUP BY city ORDER BY n DESC;

SELECT DISTINCT genre FROM artists ORDER BY genre;

SELECT s.name, e.mark FROM students s JOIN enrollments e ON e.student_id = s.id WHERE e.mark >= 85;

SELECT e.name AS worker, m.name AS boss FROM employees AS e LEFT JOIN employees AS m ON e.manager_id = m.id;

SELECT customers.name, SUM(products.price * order_items.quantity) AS spent
FROM customers
JOIN orders ON orders.customer_id = customers.id
JOIN order_items ON order_items.order_id = orders.id
JOIN products ON products.id = order_items.product_id
GROUP BY customers.id
HAVING spent > 20
ORDER BY spent DESC
LIMIT 3;

SELECT name FROM employees WHERE salary > (SELECT AVG(salary) FROM employees);

SELECT title FROM books WHERE author_id IN (SELECT id FROM authors WHERE country = 'Japan');

SELECT name FROM customers WHERE NOT EXISTS (SELECT 1 FROM orders WHERE orders.customer_id = customers.id);

SELECT name, CASE WHEN stock = 0 THEN 'sold out' WHEN stock < 20 THEN 'low' ELSE 'fine' END AS state FROM products;

WITH big AS (SELECT * FROM countries WHERE millions > 100) SELECT name FROM big ORDER BY name;

SELECT name FROM cities UNION SELECT capital FROM countries;

SELECT UPPER(name), LENGTH(name) FROM teams;

SELECT name || ' (' || country || ')' AS label FROM directors;

SELECT ROUND(AVG(rating), 1) AS average, MIN(year), MAX(year) FROM movies;

SELECT name FROM products WHERE name LIKE '%e%' AND NOT price > 10;

SELECT book_id FROM loans WHERE returned IS NULL;

SELECT COALESCE(phone, 'none') FROM owners;

INSERT INTO pets (name, kind, age, owner_id) VALUES ('Pip', 'cat', 1, 2);
SELECT * FROM pets WHERE name = 'Pip';

UPDATE employees SET salary = salary * 1.1 WHERE department_id = 1;

DELETE FROM tasks WHERE is_done = 1;

CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL, made TEXT DEFAULT CURRENT_TIMESTAMP, pet_id INTEGER REFERENCES pets(id));
INSERT INTO notes (body) VALUES ('hello');
SELECT body FROM notes;

CREATE TABLE marks (
  student_id INTEGER,
  mark INTEGER CHECK (mark BETWEEN 0 AND 100),
  PRIMARY KEY (student_id, mark),
  FOREIGN KEY (student_id) REFERENCES students(id)
);

ALTER TABLE pets ADD COLUMN color TEXT DEFAULT 'brown';
SELECT name, color FROM pets;

ALTER TABLE pets RENAME TO animals;
SELECT name FROM animals;

CREATE VIEW dogs AS SELECT * FROM pets WHERE kind = 'dog';
SELECT name FROM dogs;

CREATE INDEX by_name ON pets (name);

SELECT start || ' to ' || finish AS trip, price FROM flights ORDER BY price, trip LIMIT 5 OFFSET 2;

SELECT position, COUNT(*) FROM players GROUP BY position;

SELECT day, COUNT(*) FROM matches GROUP BY day HAVING COUNT(*) > 1;

SELECT h.name AS home, a.name AS away, home_goals, away_goals FROM matches JOIN teams h ON h.id = home_id JOIN teams a ON a.id = away_id;

SELECT name, salary, RANK() OVER (ORDER BY salary DESC) AS place FROM employees;

SELECT strftime('%Y', hired) AS year, COUNT(*) FROM employees GROUP BY year;

SELECT COUNT(DISTINCT city) FROM students;

SELECT * FROM students, clubs LIMIT 4;

SELECT students.name, clubs.name FROM students CROSS JOIN clubs;

SELECT * FROM students INNER JOIN club_members ON students.id = club_members.student_id INNER JOIN clubs ON clubs.id = club_members.club_id;

SELECT dishes.name, ingredients.name FROM dishes JOIN recipes ON recipes.dish_id = dishes.id JOIN ingredients ON ingredients.id = recipes.ingredient_id WHERE dishes.is_spicy = 1;

SELECT p.name, COUNT(a.id) AS visits FROM patients p LEFT JOIN appointments a ON a.patient_id = p.id GROUP BY p.id ORDER BY visits DESC;

SELECT 7 / 2, 7 / 2.0, 7 % 2;

-- just a note
SELECT name -- and one here
FROM rivers /* long
note */ WHERE km > 4000;

BEGIN;
UPDATE teams SET points = 0;
ROLLBACK;
SELECT name, points FROM teams;

SELECT 'it''s fine' AS message;

INSERT INTO categories (name) SELECT DISTINCT genre FROM artists;

SELECT title, year FROM albums WHERE year = (SELECT MAX(year) FROM albums);

SELECT CAST(price AS INTEGER) FROM products;

SELECT SUM(minutes) / 60.0 AS hours FROM movies WHERE rating > 7;
