import type { Phase } from '../../types';
import { md } from './md';

type Exam = Phase['exam'];

export const p3Exam: Exam = {
  minutes: 90,
  passPercent: 70,
  questions: [
    { kind: 'mcq', id: 'p3-exam-1', prompt: 'Which workload is a typical **OLTP** query?', options: ['Sum revenue per month for five years of orders', 'Fetch one customer\'s open order by `order_id` and update its status', 'Scan every event to build a funnel report', 'Train a model on the full order history'], answer: 1, explanation: 'OLTP means many small, selective reads and writes against current data. The other options scan large history, which is OLAP (analytical) work.', tags: ['db-oltp-olap'] },
    { kind: 'truefalse', id: 'p3-exam-2', prompt: 'In PostgreSQL, a transaction is only durable after its changes have been written to the write-ahead log (WAL).', answer: true, explanation: 'WAL records are flushed at commit before the commit is acknowledged, so after a crash the server can replay them. Data pages can be written to disk later.', tags: ['db-wal', 'db-acid'] },
    { kind: 'mcq', id: 'p3-exam-3', prompt: 'What is the **logical** order in which SQL clauses are evaluated?', options: ['SELECT, FROM, WHERE, GROUP BY', 'FROM, WHERE, GROUP BY, HAVING, SELECT, ORDER BY', 'WHERE, FROM, SELECT, GROUP BY', 'FROM, SELECT, WHERE, ORDER BY'], answer: 1, explanation: 'FROM/JOIN builds rows, WHERE filters them, GROUP BY groups, HAVING filters groups, SELECT computes output columns, then ORDER BY and LIMIT. That is why a SELECT alias cannot be used in WHERE.', tags: ['sql-select', 'sql-logical-order'] },
    { kind: 'mcq', id: 'p3-exam-4', prompt: 'What does `SELECT NULL = NULL` return?', options: ['true', 'false', 'NULL', 'An error'], answer: 2, explanation: 'Comparing anything with NULL yields NULL (unknown). Use `IS NULL` or `IS NOT DISTINCT FROM`.', tags: ['sql-null'] },
    { kind: 'mcq', id: 'p3-exam-5', prompt: 'Why can `WHERE id NOT IN (SELECT customer_id FROM orders)` return no rows even for customers who never ordered?', options: ['NOT IN is deprecated', 'If the subquery returns a single NULL, the predicate becomes unknown for every row', 'NOT IN only works with integers', 'The subquery is evaluated once per row'], answer: 1, explanation: '`x NOT IN (1, NULL)` evaluates to unknown, never true. Use `NOT EXISTS` or filter NULLs out of the subquery.', tags: ['sql-null', 'sql-anti-join'] },
    { kind: 'fill', id: 'p3-exam-6', prompt: 'To keep all customers even when they have no orders: `customers c ___ JOIN orders o ON o.customer_id = c.customer_id`.', answers: [['left', 'left outer']], explanation: 'A LEFT JOIN preserves every row of the left table and fills right-side columns with NULL when nothing matches.', tags: ['sql-joins'] },
    { kind: 'mcq', id: 'p3-exam-7', prompt: 'A LEFT JOIN query adds `WHERE o.status = \'delivered\'` on the right table. What happens?', options: ['Nothing changes', 'Unmatched left rows are removed, so it behaves like an INNER JOIN', 'The query errors', 'NULLs become zeros'], answer: 1, explanation: 'Unmatched rows have NULL in `o.status`, and `NULL = \'delivered\'` is not true, so they are filtered out. Put the condition in the ON clause instead.', tags: ['sql-joins'] },
    { kind: 'truefalse', id: 'p3-exam-8', prompt: 'Joining `orders` to `order_items` and then summing `orders.total` will overstate revenue.', answer: true, explanation: 'Each order row is repeated once per item (join fan-out), so a header-level amount is counted several times. Aggregate before joining or sum the line-level values.', tags: ['sql-fanout', 'sql-aggregation'] },
    { kind: 'mcq', id: 'p3-exam-9', prompt: 'Which clause filters **groups** after aggregation?', options: ['WHERE', 'HAVING', 'QUALIFY', 'FILTER'], answer: 1, explanation: 'HAVING runs after GROUP BY and can reference aggregates. WHERE runs before grouping. PostgreSQL has no QUALIFY; FILTER restricts rows inside a single aggregate.', tags: ['sql-aggregation'] },
    { kind: 'mcq', id: 'p3-exam-10', prompt: 'You need the latest order per customer. Which approach is correct?', options: ['`GROUP BY customer_id` and select `order_id`', '`ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY order_ts DESC)` then keep row 1', '`DISTINCT customer_id, order_id`', '`ORDER BY order_ts DESC LIMIT 1`'], answer: 1, explanation: 'A window function ranks within each customer. GROUP BY cannot select a non-aggregated column; DISTINCT keeps every order; LIMIT 1 returns one row overall.', tags: ['sql-window'] },
    { kind: 'truefalse', id: 'p3-exam-11', prompt: 'Window functions collapse the rows of each partition into a single row.', answer: false, explanation: 'Window functions keep every input row and add a computed column. Aggregation with GROUP BY is what collapses rows.', tags: ['sql-window'] },
    { kind: 'mcq', id: 'p3-exam-12', prompt: 'Which window expression gives a running total of daily revenue?', options: ['`SUM(revenue) OVER ()`', '`SUM(revenue) OVER (ORDER BY day)`', '`SUM(revenue) OVER (PARTITION BY day)`', '`LAG(revenue) OVER (ORDER BY day)`'], answer: 1, explanation: 'With ORDER BY and the default frame, the sum covers all rows from the start up to the current row. An empty OVER gives the grand total; PARTITION BY day gives each day\'s own total.', tags: ['sql-window'] },
    { kind: 'mcq', id: 'p3-exam-13', prompt: 'What must a recursive CTE contain to avoid running forever on a cycle-free tree?', options: ['An ORDER BY', 'A non-recursive anchor member and a recursive member that eventually returns no rows', 'The keyword LOOP', 'A LIMIT of 1'], answer: 1, explanation: 'The anchor seeds the result; the recursive part joins to the previous iteration and the recursion stops when that iteration yields no new rows.', tags: ['sql-recursive-cte'] },
    { kind: 'fill', id: 'p3-exam-14', prompt: 'To read a JSONB key as text: `properties ___ \'page\'`.', answers: [['->>']], explanation: '`->` returns jsonb, `->>` returns text. Use `->>` when you need to compare or cast the value.', tags: ['sql-jsonb'] },
    { kind: 'mcq', id: 'p3-exam-15', prompt: 'A table has `(customer_id, product_id, product_name)` with `product_name` depending only on `product_id` and the key being `(customer_id, product_id)`. Which normal form is violated?', options: ['1NF', '2NF', 'Already in BCNF', 'None, names may repeat'], answer: 1, explanation: 'A non-key attribute depends on only part of a composite key (partial dependency), which violates 2NF. Move product attributes to a `products` table.', tags: ['db-normalization'] },
    { kind: 'mcq', id: 'p3-exam-16', prompt: 'Which constraint guarantees an order cannot reference a customer that does not exist?', options: ['PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY', 'CHECK'], answer: 2, explanation: 'A foreign key enforces referential integrity. CHECK validates a single row\'s values; UNIQUE and PRIMARY KEY prevent duplicates.', tags: ['db-constraints'] },
    { kind: 'truefalse', id: 'p3-exam-17', prompt: '`TRUNCATE` and `DELETE` without a WHERE clause are interchangeable in every respect.', answer: false, explanation: 'TRUNCATE removes all rows quickly without scanning, does not fire row-level delete triggers and takes a stronger lock. DELETE is row-by-row and can use WHERE.', tags: ['sql-dml'] },
    { kind: 'mcq', id: 'p3-exam-18', prompt: 'What is the main difference between a view and a materialized view in PostgreSQL?', options: ['Views cannot be joined', 'A materialized view stores its result and must be refreshed; a view runs its query every time', 'Materialized views update automatically', 'Views are read-only, materialized views are writable'], answer: 1, explanation: 'A plain view is a saved query. A materialized view stores the result set on disk, which is fast to read but stale until `REFRESH MATERIALIZED VIEW`.', tags: ['sql-views'] },
    { kind: 'mcq', id: 'p3-exam-19', prompt: 'Which query is **least** likely to use a B-tree index on `orders(order_ts)`?', options: ['`WHERE order_ts >= \'2025-01-01\' AND order_ts < \'2025-02-01\'`', '`WHERE date_trunc(\'month\', order_ts) = \'2025-01-01\'`', '`ORDER BY order_ts DESC LIMIT 10`', '`WHERE order_ts = \'2025-01-01 10:00+00\'`'], answer: 1, explanation: 'Wrapping the indexed column in a function hides it from a plain index. Rewrite as a range or create an expression index.', tags: ['db-indexes', 'db-performance'] },
    { kind: 'mcq', id: 'p3-exam-20', prompt: 'You run `EXPLAIN ANALYZE UPDATE orders SET status = \'cancelled\' WHERE order_id = 7`. What happens to the row?', options: ['Nothing, EXPLAIN only plans', 'The update is really executed', 'Only the plan is shown and the update is queued', 'It is rolled back automatically'], answer: 1, explanation: 'ANALYZE actually runs the statement. Wrap it in `BEGIN; ... ROLLBACK;` when you only want timings.', tags: ['db-explain'] },
    { kind: 'mcq', id: 'p3-exam-21', prompt: 'Two sessions each read an account balance and then write back balance minus 10 without locks. What anomaly is this?', options: ['Dirty read', 'Lost update', 'Phantom row', 'Deadlock'], answer: 1, explanation: 'Both write based on the same old value, so one change overwrites the other. Fix with `SELECT ... FOR UPDATE`, an atomic `SET balance = balance - 10`, or a stricter isolation level.', tags: ['db-transactions'] },
    { kind: 'truefalse', id: 'p3-exam-22', prompt: 'Concatenating user input into a SQL string is safe as long as you escape quotes with replace().', answer: false, explanation: 'Hand-rolled escaping is error-prone. Use parameterized queries so values never become SQL syntax.', tags: ['db-security'] },
    { kind: 'fill', id: 'p3-exam-23', prompt: 'To reclaim dead row versions and refresh planner statistics in one command: `VACUUM ___ orders;`.', answers: [['analyze', '(analyze)']], explanation: '`VACUUM ANALYZE` cleans up dead tuples left by MVCC and updates statistics so the planner picks good plans.', tags: ['db-admin', 'db-mvcc'] },
    { kind: 'mcq', id: 'p3-exam-24', prompt: 'Which statement upserts a row on `UNIQUE(sku)` in PostgreSQL?', options: ['`MERGE INTO ... USING DUAL`', '`INSERT ... ON CONFLICT (sku) DO UPDATE SET ...`', '`REPLACE INTO items ...`', '`UPDATE OR INSERT items ...`'], answer: 1, explanation: '`INSERT ... ON CONFLICT` is PostgreSQL\'s upsert. REPLACE INTO is MySQL syntax; the last option does not exist.', tags: ['sql-dml'] },
  ],
  exercises: [
    {
      kind: 'sql',
      id: 'p3-exam-ex-1',
      title: 'Delivered orders per channel',
      difficulty: 'beginner',
      tags: ['sql-aggregation', 'sql-select'],
      datasets: ['ecommerce'],
      prompt: md`Return one row per sales \`channel\` with the number of **delivered** orders, as columns \`channel\` and \`orders\`. Ignore other statuses.`,
      starter: md`SELECT channel
FROM orders;`,
      hints: ['Filter on `status` before grouping, with WHERE.', 'Group by `channel` and count rows.', 'SELECT channel, count(*) AS orders FROM orders WHERE status = \'delivered\' GROUP BY channel'],
      solution: md`SELECT channel, count(*) AS orders
FROM orders
WHERE status = 'delivered'
GROUP BY channel;`,
      solutionExplanation: md`WHERE removes non-delivered rows first, then GROUP BY collapses the remaining rows per channel and \`count(*)\` counts each group.`,
      checks: [{ type: 'resultMatches', name: 'Counts match', expected: `SELECT channel, count(*)::bigint AS orders FROM orders WHERE status = 'delivered' GROUP BY channel` }],
    },
    {
      kind: 'sql',
      id: 'p3-exam-ex-2',
      title: 'Customers who never ordered',
      difficulty: 'intermediate',
      tags: ['sql-anti-join', 'sql-joins'],
      datasets: ['ecommerce'],
      prompt: md`List \`customer_id\` and \`email\` of every customer with **no** orders at all. Use an anti join pattern that is safe with NULLs.`,
      starter: md`SELECT c.customer_id, c.email
FROM customers c;`,
      hints: ['You need customers for whom no matching order row exists.', 'Try `NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)`.', 'SELECT c.customer_id, c.email FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)'],
      solution: md`SELECT c.customer_id, c.email
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id
);`,
      solutionExplanation: md`\`NOT EXISTS\` is an anti join: it keeps a customer only when the correlated subquery finds no order. Unlike \`NOT IN\`, it is not broken by NULLs.`,
      checks: [{ type: 'resultMatches', name: 'Same customers', expected: `SELECT c.customer_id, c.email FROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id WHERE o.order_id IS NULL` }],
    },
    {
      kind: 'sql',
      id: 'p3-exam-ex-3',
      title: 'Highest paid employee per department',
      difficulty: 'advanced',
      tags: ['sql-window', 'sql-cte'],
      datasets: ['employees'],
      prompt: md`For each department return the highest-paid employee: columns \`dept_id\`, \`emp_id\`, \`salary\`. If two people tie, return the one with the lower \`emp_id\`. One row per department that has employees.`,
      starter: md`SELECT dept_id, emp_id, salary
FROM employees;`,
      hints: ['A window function can number employees inside each department.', 'ROW_NUMBER() OVER (PARTITION BY dept_id ORDER BY salary DESC, emp_id) in a subquery or CTE.', 'WITH r AS (SELECT dept_id, emp_id, salary, ROW_NUMBER() OVER (PARTITION BY dept_id ORDER BY salary DESC, emp_id) AS rn FROM employees) SELECT dept_id, emp_id, salary FROM r WHERE rn = 1'],
      solution: md`WITH ranked AS (
  SELECT dept_id, emp_id, salary,
         ROW_NUMBER() OVER (PARTITION BY dept_id ORDER BY salary DESC, emp_id) AS rn
  FROM employees
  WHERE dept_id IS NOT NULL
)
SELECT dept_id, emp_id, salary
FROM ranked
WHERE rn = 1;`,
      solutionExplanation: md`Window functions cannot appear in WHERE, so rank in a CTE and filter in the outer query. Adding \`emp_id\` to the ORDER BY makes ties deterministic.`,
      checks: [{ type: 'resultMatches', name: 'Top earner per department', expected: `SELECT DISTINCT ON (dept_id) dept_id, emp_id, salary FROM employees WHERE dept_id IS NOT NULL ORDER BY dept_id, salary DESC, emp_id` }],
    },
    {
      kind: 'sql',
      id: 'p3-exam-ex-4',
      title: 'Design a constrained table',
      difficulty: 'intermediate',
      tags: ['db-constraints', 'sql-ddl'],
      datasets: [],
      setup: `CREATE TABLE suppliers (supplier_id int PRIMARY KEY, name text NOT NULL);`,
      prompt: md`Create a table \`purchase_orders\` with: \`po_id\` integer primary key, \`supplier_id\` integer **NOT NULL** referencing \`suppliers(supplier_id)\`, \`quantity\` integer NOT NULL with a CHECK that it is greater than 0, and \`status\` text NOT NULL defaulting to \`'open'\`.`,
      starter: md`-- CREATE TABLE purchase_orders (...);`,
      hints: ['Use CREATE TABLE with column definitions and inline constraints.', 'REFERENCES suppliers(supplier_id) creates the foreign key; CHECK (quantity > 0) validates the value.', 'CREATE TABLE purchase_orders (po_id int PRIMARY KEY, supplier_id int NOT NULL REFERENCES suppliers(supplier_id), quantity int NOT NULL CHECK (quantity > 0), status text NOT NULL DEFAULT \'open\');'],
      solution: md`CREATE TABLE purchase_orders (
  po_id       integer PRIMARY KEY,
  supplier_id integer NOT NULL REFERENCES suppliers (supplier_id),
  quantity    integer NOT NULL CHECK (quantity > 0),
  status      text    NOT NULL DEFAULT 'open'
);`,
      solutionExplanation: md`Constraints push the business rules into the database so no application bug can store a zero quantity or an order for a missing supplier.`,
      checks: [
        { type: 'assert', name: 'Table exists', query: `SELECT count(*) = 1 FROM information_schema.tables WHERE table_name = 'purchase_orders'` },
        { type: 'assert', name: 'Primary key on po_id', query: `SELECT count(*) = 1 FROM pg_constraint WHERE conrelid = 'purchase_orders'::regclass AND contype = 'p'` },
        { type: 'assert', name: 'Foreign key to suppliers', query: `SELECT count(*) = 1 FROM pg_constraint WHERE conrelid = 'purchase_orders'::regclass AND contype = 'f' AND confrelid = 'suppliers'::regclass` },
        { type: 'assert', name: 'CHECK on quantity', query: `SELECT count(*) >= 1 FROM pg_constraint WHERE conrelid = 'purchase_orders'::regclass AND contype = 'c'` },
        { type: 'assert', name: 'Default status is open', query: `SELECT column_default LIKE '%open%' AND is_nullable = 'NO' FROM information_schema.columns WHERE table_name = 'purchase_orders' AND column_name = 'status'` },
      ],
    },
  ],
};
