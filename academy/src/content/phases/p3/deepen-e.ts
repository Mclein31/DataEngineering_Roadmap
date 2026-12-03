import { md } from './md';
import type { Deepening } from './deepen';

/**
 * Second deepening pass (2026-12-03): the lessons that were still under 1,200 words get a section that
 * teaches something the original lesson did not (see research/AUDIT_P3.md). Entries for lessons that already
 * have a deepening in deepen.ts are concatenated with it by p3-sql-databases.ts.
 */
export const deepenE: Record<string, Deepening> = {
  /* ------------------------------------------------------------------ */
  'p3-null-three-valued-logic': {
    minutes: 15,
    objectives: ['Predict how NULL behaves in CHECK constraints, GROUP BY/DISTINCT and join conditions, and why sentinel values corrupt metrics'],
    blocks: [
      {
        type: 'text',
        md: md`
## The same NULL, four different rules

So far NULL has been "unknown, so not TRUE". That is the rule for \`WHERE\`, \`HAVING\`, \`JOIN … ON\` and \`CASE WHEN\`. But SQL uses **different rules in different places**, and the differences cause real bugs:

| Where | How NULL is treated |
|---|---|
| \`WHERE\`, \`HAVING\`, \`ON\`, \`CASE WHEN\` | A condition that is UNKNOWN **does not pass** (only TRUE passes) |
| \`CHECK (…)\` constraint | A condition that is UNKNOWN **does pass** (only FALSE rejects the row) |
| \`GROUP BY\`, \`DISTINCT\`, \`UNION\`, \`INTERSECT\`, \`EXCEPT\` | All NULLs are **equal** to each other: one group, one distinct value |
| \`UNIQUE\` | NULLs are **different**: any number of them is allowed (unless \`NULLS NOT DISTINCT\`) |
| Aggregates (\`sum\`, \`avg\`, \`count(col)\`) | NULLs are **skipped** |

### CHECK lets NULL through

\`\`\`sql
CREATE TABLE prices (id int, price numeric CHECK (price > 0));
INSERT INTO prices VALUES (1, NULL);   -- succeeds! NULL > 0 is UNKNOWN, and CHECK only rejects FALSE
\`\`\`

The SQL standard defines it this way so that adding a constraint to a nullable column does not suddenly reject every missing value. The consequence for you: **a CHECK never replaces NOT NULL**. If a price must exist *and* be positive, declare \`price numeric NOT NULL CHECK (price > 0)\`. Data-quality audits that only look for violated CHECKs will never report the NULLs.

### GROUP BY and DISTINCT see NULL as one value

\`\`\`sql
SELECT r, count(*) FROM (VALUES (NULL), (NULL), ('a')) v(r) GROUP BY r;
--  r    | count
--  a    | 1
--  NULL | 2      -- the two NULLs form ONE group
\`\`\`

This is the opposite of \`=\`, and it is why \`count(DISTINCT r)\` reports 1 for that data (NULL is skipped by the aggregate) while \`SELECT DISTINCT r\` returns two rows (\`a\` and one NULL). When you reconcile a report that uses \`count(DISTINCT …)\` against a \`SELECT DISTINCT\` list, a NULL category explains the off-by-one.

### Joins never match NULL keys

\`\`\`sql
-- a(k): 1, NULL    b(k): 1, NULL
SELECT * FROM a JOIN b ON a.k = b.k;                      -- 1 row  (the NULL rows do not match)
SELECT * FROM a JOIN b ON a.k IS NOT DISTINCT FROM b.k;   -- 2 rows (NULL matches NULL)
\`\`\`

An inner join silently drops rows whose key is NULL, a common reason that revenue after a join is lower than before it. Matching NULL to NULL with \`IS NOT DISTINCT FROM\` is occasionally right (comparing two snapshots), but think first: usually a NULL key means "we do not know which customer", and joining all of those unknowns to each other produces nonsense. Also look at \`EXPLAIN\`: a null-safe comparison is not a plain equality, so the planner often cannot use it for an index lookup or a hash join.

### Sentinel values: NULL's worst substitute

Legacy systems often store "unknown" as \`-1\`, \`0\`, \`''\`, \`'N/A'\` or \`1900-01-01\`. Because those are real values, every aggregate counts them:

\`\`\`sql
SELECT avg(x)            AS avg_with_sentinel,   -- 1.75
       avg(NULLIF(x, -1)) AS avg_clean           -- 4.5
FROM (VALUES (4), (5), (-1), (-1)) v(x);        -- ratings, with -1 meaning "not rated"
\`\`\`

The decision rule: **use NULL for "unknown / not applicable / not yet"; use NOT NULL with a real default only for values that always exist** (a status, a created timestamp). Convert sentinels to NULL at the boundary where data enters your warehouse (\`NULLIF(col, -1)\`, \`NULLIF(trim(col), '')\`), and track the **NULL rate per column** (\`count(*) FILTER (WHERE col IS NULL)::numeric / count(*)\`) as a data-quality metric: a jump from 2 % to 40 % after a deploy is how most upstream breakages first show up.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'truefalse',
            id: 'p3-null-three-valued-logic-q-check-null',
            prompt: 'A column declared `price numeric CHECK (price > 0)` (without NOT NULL) rejects an INSERT of NULL.',
            answer: false,
            explanation: 'CHECK rejects a row only when the condition is FALSE. `NULL > 0` is UNKNOWN, so the row is accepted. Add NOT NULL when the value must exist.',
            tags: ['sql-null', 'sql-constraints'],
          },
          {
            kind: 'mcq',
            id: 'p3-null-three-valued-logic-q-group-null',
            prompt: 'A column has the values `NULL, NULL, \'a\'`. What does `SELECT DISTINCT col` return?',
            options: ['One row: a', 'Two rows: a and a single NULL', 'Three rows', 'No rows, because NULL = NULL is UNKNOWN'],
            answer: 1,
            explanation: 'DISTINCT, GROUP BY and the set operations use "not distinct" comparison, under which NULLs are equal to each other, so the two NULLs collapse into one row. (`count(DISTINCT col)` would still return 1, because aggregates skip NULL.)',
            tags: ['sql-null', 'sql-distinct'],
          },
          {
            kind: 'mcq',
            id: 'p3-null-three-valued-logic-q-sentinel',
            prompt: 'A legacy feed stores "not rated" as `-1` in `rating`. Which fix gives a correct average without changing the feed?',
            options: ['`avg(rating)`, because the -1 values cancel out over many rows', '`avg(NULLIF(rating, -1))`', '`avg(COALESCE(rating, -1))`', '`sum(rating) / count(*)`'],
            answer: 1,
            explanation: '`NULLIF(rating, -1)` turns the sentinel into a real NULL, which `avg` then skips. The other options either include the -1 values or, in the case of `COALESCE`, create them.',
            tags: ['sql-null', 'sql-nullif', 'data-quality'],
          },
        ],
      },
    ],
    commonMistakes: ['Relying on a CHECK constraint to reject missing values (it passes NULL).', 'Joining on a nullable key and not noticing that the NULL-key rows disappear from an inner join.', 'Storing "unknown" as -1, 0 or an empty string, so aggregates silently include it.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-keys-relationships-constraints': {
    minutes: 20,
    objectives: ['Choose between identity, UUID and natural primary keys', 'Use deferrable constraints to reorder rows and load tables in any order'],
    blocks: [
      {
        type: 'text',
        md: md`
## Choosing a primary key in practice

Every design review asks "what is the key?", and the usual choices have real operational consequences:

| Key type | Strengths | Costs |
|---|---|---|
| **Identity bigint** (\`GENERATED ALWAYS AS IDENTITY\`) | Small (8 bytes), sequential inserts hit the right-hand edge of the B-tree, easy to read in logs | Reveals row counts, collides when you merge two databases, must be generated by the database |
| **Random UUID** (\`gen_random_uuid()\`, UUIDv4) | Can be generated anywhere (apps, devices, offline) without coordination | 16 bytes in the table, every foreign key and every index; random values scatter inserts over the whole index, so more page splits and a cold cache |
| **Time-ordered UUID** (\`uuidv7()\`, PostgreSQL 18+) | Same global uniqueness, but new values sort roughly by creation time, so inserts stay local like an identity column | Still 16 bytes; leaks the creation time |
| **Natural key** (email, ISO country code, SKU) | Meaningful, already unique | Real-world "unique" values change (people change email addresses) and every foreign key must then be updated; keep them as \`UNIQUE NOT NULL\` columns instead |

A good default for a new OLTP table: a **surrogate key** (identity or UUIDv7) as the primary key plus a **\`UNIQUE\` constraint on the natural key**. The surrogate never changes, the natural key still cannot be duplicated, and foreign keys stay narrow. Warehouse dimension tables follow the same pattern with a warehouse-generated surrogate key and the source system's id kept as the *business key*.

For a **junction table** (many-to-many), the key is the **composite** of the two foreign keys, \`PRIMARY KEY (student_id, course_id)\`: it forbids duplicates, serves lookups by student, and needs only one extra index (on \`course_id\`) to serve the other direction.

## Deferrable constraints: checking at the end of the statement or transaction

Normally PostgreSQL checks a \`UNIQUE\` constraint **row by row, immediately**. That makes a harmless-looking operation fail: swapping two rows' positions in a playlist.

\`\`\`sql
CREATE TABLE playlist_items (
  track    text PRIMARY KEY,
  position int  NOT NULL,
  CONSTRAINT playlist_items_position_key UNIQUE (position)
);
INSERT INTO playlist_items VALUES ('intro', 1), ('verse', 2), ('outro', 3);

UPDATE playlist_items
SET position = CASE track WHEN 'verse' THEN 3 WHEN 'outro' THEN 2 END
WHERE track IN ('verse', 'outro');
-- ERROR: duplicate key value violates unique constraint "playlist_items_position_key"
\`\`\`

The final state is perfectly valid (positions 1, 3, 2), but while the update is half-done two rows briefly hold position 3. Declaring the constraint \`DEFERRABLE\` changes *when* it is checked: a deferrable unique constraint is checked **at the end of the statement**, and with \`INITIALLY DEFERRED\` (or \`SET CONSTRAINTS … DEFERRED\`) at the end of the **transaction**.

\`\`\`sql
ALTER TABLE playlist_items DROP CONSTRAINT playlist_items_position_key;
ALTER TABLE playlist_items
  ADD CONSTRAINT playlist_items_position_key UNIQUE (position) DEFERRABLE INITIALLY IMMEDIATE;
-- the same UPDATE now succeeds
\`\`\`

The same switch works for **foreign keys**: two tables that reference each other (an \`employees.department_id\` and a \`departments.manager_id\`), or a bulk load whose files arrive in arbitrary order, can be loaded inside one transaction with \`SET CONSTRAINTS ALL DEFERRED\` and are verified at \`COMMIT\`. Three limits to remember, all from the \`CREATE TABLE\` reference: only \`UNIQUE\`, \`PRIMARY KEY\`, \`EXCLUDE\` and foreign-key constraints can be deferrable (\`CHECK\` and \`NOT NULL\` cannot); a foreign key must reference a **non-deferrable** unique or primary key constraint (or a plain non-partial unique index); and a deferrable constraint **cannot be the arbiter of \`INSERT … ON CONFLICT\`**. So use deferral for ordering columns and for load order, not on the keys that other tables point to or that your upserts rely on.
`,
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'Deferred does not mean forgiven',
        md: md`A deferred constraint that fails is reported at \`COMMIT\`, far from the statement that caused it, and the whole transaction is rolled back. Keep deferral scoped to the transaction that needs it; do not make constraints \`INITIALLY DEFERRED\` by default just to silence errors during development.`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-keys-relationships-constraints-q-uuid',
            prompt: 'Why can a random UUIDv4 primary key make inserts into a large table slower than an identity column?',
            options: [
              'UUIDs cannot be indexed',
              'Random values land on random leaf pages of the B-tree, causing more page splits and cache misses',
              'UUIDs force a sequential scan for every foreign key',
              'PostgreSQL stores UUIDs as text, which cannot be compared',
            ],
            answer: 1,
            explanation: 'Sequential keys (identity, UUIDv7) always append to the right-hand edge of the index, which stays hot in memory. Random keys touch any page, so the index must be mostly cached and pages split more often. UUIDs are indexed normally and stored as 16 bytes, not text.',
            tags: ['db-keys', 'db-indexes'],
          },
          {
            kind: 'truefalse',
            id: 'p3-keys-relationships-constraints-q-deferrable',
            prompt: 'Declaring a UNIQUE constraint DEFERRABLE lets one UPDATE swap two rows\' values, because the uniqueness check moves from each row to the end of the statement.',
            answer: true,
            explanation: 'A non-deferrable unique constraint is checked as each row is changed, so the intermediate duplicate fails. A deferrable one is checked after the statement (or, if deferred, at commit), when the data is valid again.',
            tags: ['db-constraints', 'sql-ddl'],
          },
          {
            kind: 'mcq',
            id: 'p3-keys-relationships-constraints-q-natural',
            prompt: 'A table `users(email text …)` uses `email` as its primary key. A customer changes their email address. What is the main problem?',
            options: [
              'Primary keys cannot contain text',
              'Every foreign key that references the old email must be updated too',
              'The index on email must be rebuilt by hand',
              'PostgreSQL forbids updating a primary key',
            ],
            answer: 1,
            explanation: 'Primary keys can be text and can be updated, but a changing key forces cascading updates in every child table (or fails with a foreign-key error). A surrogate key plus `UNIQUE (email)` avoids the cascade.',
            tags: ['db-keys', 'db-design'],
          },
        ],
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-deferrable-swap',
          title: 'Swap two playlist positions',
          prompt: md`The table \`playlist_items(track, position)\` has a \`UNIQUE (position)\` constraint named **playlist_items_position_key**. Swap the positions of the tracks **verse** and **outro** (verse must end at position 3 and outro at position 2) **using a single UPDATE statement**. The starter does exactly that and fails with a duplicate-key error. Change the constraint (keep its name and keep it UNIQUE) so the swap works, perform the swap, and finish the script with \`SELECT * FROM playlist_items ORDER BY position;\` so the result can be checked.`,
          starter: `UPDATE playlist_items
SET position = CASE track WHEN 'verse' THEN 3 WHEN 'outro' THEN 2 END
WHERE track IN ('verse', 'outro');

SELECT * FROM playlist_items ORDER BY position;`,
          setup: `CREATE TABLE playlist_items (
  track text PRIMARY KEY,
  position int NOT NULL,
  CONSTRAINT playlist_items_position_key UNIQUE (position)
);
INSERT INTO playlist_items VALUES ('intro', 1), ('verse', 2), ('outro', 3);`,
          hints: [
            'The final state is valid; the error comes from the check happening row by row. Which property of a constraint controls when it is checked?',
            'Constraints cannot be altered into DEFERRABLE in place: drop the unique constraint and add it again with DEFERRABLE.',
            'ALTER TABLE playlist_items DROP CONSTRAINT playlist_items_position_key; ALTER TABLE playlist_items ADD CONSTRAINT playlist_items_position_key UNIQUE (position) DEFERRABLE INITIALLY IMMEDIATE; then run the UPDATE.',
          ],
          solution: `ALTER TABLE playlist_items DROP CONSTRAINT playlist_items_position_key;
ALTER TABLE playlist_items
  ADD CONSTRAINT playlist_items_position_key UNIQUE (position) DEFERRABLE INITIALLY IMMEDIATE;

UPDATE playlist_items
SET position = CASE track WHEN 'verse' THEN 3 WHEN 'outro' THEN 2 END
WHERE track IN ('verse', 'outro');

SELECT * FROM playlist_items ORDER BY position;`,
          solutionExplanation: md`A normal unique constraint is enforced immediately for every row an UPDATE touches, so setting \`verse\` to 3 while \`outro\` still holds 3 fails even though the statement ends in a valid state. Re-creating the constraint as \`DEFERRABLE INITIALLY IMMEDIATE\` makes PostgreSQL check uniqueness at the end of the statement instead of per row, so one UPDATE can swap values. \`INITIALLY IMMEDIATE\` keeps normal behaviour for everything else (errors are reported at the statement), and a transaction can still opt into \`SET CONSTRAINTS … DEFERRED\` when it needs to move rows over several statements. The alternative without changing the schema is a three-step swap through a temporary value, which is less safe under concurrency.`,
          difficulty: 'intermediate',
          datasets: [],
          checks: [
            {
              type: 'resultMatches',
              name: 'Verse and outro swapped, intro untouched',
              ordered: true,
              expected: `SELECT * FROM (VALUES ('intro', 1), ('outro', 2), ('verse', 3)) v(track, position) ORDER BY position`,
            },
            {
              type: 'assert',
              name: 'The unique constraint on position is still there and is deferrable',
              query: `SELECT count(*) = 1 AND bool_and(condeferrable) FROM pg_constraint WHERE conrelid = 'playlist_items'::regclass AND contype = 'u'`,
              equals: true,
            },
          ],
          tags: ['db-constraints', 'sql-ddl', 'sql-deferrable'],
        },
      },
    ],
    commonMistakes: ['Using a mutable natural key (email, username) as the primary key and then cascading updates through every child table.', 'Assuming CHECK or NOT NULL constraints can be deferred (only UNIQUE, PRIMARY KEY, EXCLUDE and foreign keys can).'],
    references: [
      { title: 'PostgreSQL docs: UUID Functions (gen_random_uuid, uuidv7)', url: 'https://www.postgresql.org/docs/current/functions-uuid.html', publisher: 'PostgreSQL Global Development Group' },
      { title: 'PostgreSQL docs: SET CONSTRAINTS', url: 'https://www.postgresql.org/docs/current/sql-set-constraints.html', publisher: 'PostgreSQL Global Development Group' },
      { title: 'PostgreSQL docs: CREATE TABLE (DEFERRABLE, non-deferred uniqueness)', url: 'https://www.postgresql.org/docs/current/sql-createtable.html', publisher: 'PostgreSQL Global Development Group' },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-indexes': {
    minutes: 20,
    objectives: ['Find and remove redundant prefix indexes', 'Design an index from the query: equality columns, then range or sort column'],
    blocks: [
      {
        type: 'text',
        md: md`
## From query to index: a design recipe

"Which index should I create?" has a mechanical answer for most queries. Take the \`WHERE\` and \`ORDER BY\` of the slow query and build the column list in this order:

1. **Equality columns first** (\`depot_id = 7\`, \`status = 'open'\`). Any order among them serves this query, so order them to also help other queries: put the column that other queries filter on alone first.
2. **Then the single range or sort column** (\`logged_at >= …\`, or the \`ORDER BY\` column). A B-tree can only use a range on one column to stop scanning; columns after a range column are checked but cannot narrow the scan.
3. **Optionally \`INCLUDE\` the output columns** so the query is answered from the index alone (an index-only scan), at the cost of a bigger index.

\`\`\`sql
-- Query: the 50 newest open log entries of one depot
SELECT log_id, logged_at
FROM shipment_log
WHERE depot_id = 7 AND status = 'open'
ORDER BY logged_at DESC
LIMIT 50;

CREATE INDEX shipment_log_depot_status_logged_idx
  ON shipment_log (depot_id, status, logged_at DESC);
\`\`\`

With that index the database jumps to \`(7, 'open')\`, then reads 50 entries already in \`logged_at DESC\` order and stops. There is **no sort step and no scan of the other rows** of that depot. With the columns in the wrong order, for instance \`(logged_at, depot_id, status)\`, the same query has to walk the newest rows of the *whole table* and filter them, which is fast only when most rows match.

### The redundant prefix rule

A B-tree on \`(a, b)\` can answer every query that an index on \`(a)\` alone could, because \`a\` is its leading column. So \`(a)\` is **redundant** if it has the same method, is not \`UNIQUE\`, has no \`WHERE\` clause and some other index starts with \`a\`. Redundant indexes are pure cost: every INSERT, UPDATE of an indexed column and VACUUM maintains them, and they use disk and buffer cache for nothing.

\`\`\`text
(depot_id)               ← redundant: (depot_id, status) starts with depot_id
(depot_id, status)       ← keep
(status)                 ← keep: status is not a leading column elsewhere
(logged_at)              ← redundant if (logged_at, depot_id) exists
(note) UNIQUE            ← keep: it enforces a constraint
(status) WHERE logged_at > '2026-01-01'   ← keep: a partial index is a different thing
\`\`\`

The catalog makes it auditable: \`pg_index\` has one row per index, \`indkey\` lists its column numbers (counting from 0 in that vector), \`indnkeyatts\` the number of key columns (without \`INCLUDE\` columns), \`indpred\` is non-NULL for a partial index and \`indisunique\` marks unique ones.

### Before you drop one

- Confirm in \`pg_stat_user_indexes\` that \`idx_scan\` is zero for a representative period (statistics reset on a restore or a stats reset, and replicas keep their own counters).
- Drop with \`DROP INDEX CONCURRENTLY\` so writers are not blocked, and keep the \`CREATE INDEX\` statement to recreate it if a monthly report suddenly slows down.
- Never drop an index that backs a \`PRIMARY KEY\` or \`UNIQUE\` constraint: drop the constraint instead, deliberately.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-indexes-q-column-order',
            prompt: 'For `WHERE depot_id = 7 AND logged_at >= \'2026-11-01\' ORDER BY logged_at`, which index is the best fit?',
            options: ['`(logged_at, depot_id)`', '`(depot_id, logged_at)`', '`(depot_id)` and `(logged_at)` separately', '`(logged_at) INCLUDE (depot_id)`'],
            answer: 1,
            explanation: 'Equality column first, range/sort column second: the scan starts at (7, 2026-11-01) and reads rows already ordered by logged_at. With the range column first the scan covers every depot; two single-column indexes need a bitmap combination and a sort; INCLUDE columns are not searchable keys.',
            tags: ['sql-indexes', 'sql-query-tuning'],
          },
          {
            kind: 'truefalse',
            id: 'p3-indexes-q-redundant-prefix',
            prompt: 'A plain (non-unique, non-partial) B-tree index on `(depot_id)` is redundant when an index on `(depot_id, status)` exists on the same table.',
            answer: true,
            explanation: 'The two-column index can serve every lookup the one-column index could (depot_id is its leading column). The single-column index is smaller and can be a little faster for the narrowest scans, but in most workloads the saved write and cache cost outweighs that.',
            tags: ['sql-indexes'],
          },
          {
            kind: 'fill',
            id: 'p3-indexes-q-concurrently',
            prompt: 'To remove an index without blocking concurrent writes, run `DROP INDEX ___ idx_name;`.',
            answers: [['concurrently']],
            explanation: '`DROP INDEX CONCURRENTLY` waits for existing transactions instead of taking an exclusive lock on the table. Like `CREATE INDEX CONCURRENTLY`, it cannot run inside a transaction block.',
            tags: ['sql-indexes', 'sql-admin'],
          },
        ],
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-redundant-indexes',
          title: 'Find redundant prefix indexes',
          prompt: md`The table \`shipment_log\` has several indexes. List the **index_name** of every index that is **redundant under the prefix rule**: a **single-column**, **non-unique**, **non-primary-key**, **non-partial** index whose column is the **leading key column of another, multi-column, non-partial index** on the same table. Order by index name. Use the system catalogs (\`pg_index\`); the starter lists every index of the table.`,
          starter: `SELECT i.indexrelid::regclass::text AS index_name
FROM pg_index i
WHERE i.indrelid = 'shipment_log'::regclass
ORDER BY 1;`,
          setup: `CREATE TABLE shipment_log (log_id bigint PRIMARY KEY, depot_id int, status text, logged_at timestamptz, note text);
CREATE INDEX shipment_log_depot_idx ON shipment_log (depot_id);
CREATE INDEX shipment_log_depot_status_idx ON shipment_log (depot_id, status);
CREATE INDEX shipment_log_status_idx ON shipment_log (status);
CREATE INDEX shipment_log_logged_at_idx ON shipment_log (logged_at);
CREATE INDEX shipment_log_logged_depot_idx ON shipment_log (logged_at, depot_id);
CREATE UNIQUE INDEX shipment_log_note_unique ON shipment_log (note);
CREATE INDEX shipment_log_recent_idx ON shipment_log (status) WHERE logged_at > '2026-01-01';`,
          hints: [
            'pg_index has columns indisunique, indisprimary, indpred (NULL when the index is not partial), indnkeyatts (number of key columns) and indkey (column numbers).',
            'Filter the candidate rows (single key column, not unique, not primary, indpred IS NULL), then require that another index of the same table (indexrelid <> this one) has indnkeyatts > 1, a NULL indpred and the same first column: indkey[0] is the first column of the vector.',
            'EXISTS (SELECT 1 FROM pg_index j WHERE j.indrelid = i.indrelid AND j.indexrelid <> i.indexrelid AND j.indnkeyatts > 1 AND j.indpred IS NULL AND j.indkey[0] = i.indkey[0])',
          ],
          solution: `SELECT i.indexrelid::regclass::text AS index_name
FROM pg_index i
WHERE i.indrelid = 'shipment_log'::regclass
  AND i.indnkeyatts = 1
  AND NOT i.indisunique
  AND NOT i.indisprimary
  AND i.indpred IS NULL
  AND EXISTS (
    SELECT 1
    FROM pg_index j
    WHERE j.indrelid = i.indrelid
      AND j.indexrelid <> i.indexrelid
      AND j.indnkeyatts > 1
      AND j.indpred IS NULL
      AND j.indkey[0] = i.indkey[0]
  )
ORDER BY 1;`,
          solutionExplanation: md`The outer query keeps only *candidates*: single-column indexes that enforce nothing (not unique, not the primary key) and are not partial (\`indpred IS NULL\`). The \`EXISTS\` then looks for a *covering sibling*: a different index on the same table, with more than one key column, that is also not partial and starts with the same column (\`indkey[0]\`; \`indkey\` is an \`int2vector\`, which is indexed from 0). \`shipment_log_depot_idx\` is covered by \`(depot_id, status)\` and \`shipment_log_logged_at_idx\` by \`(logged_at, depot_id)\`. \`shipment_log_status_idx\` is kept because \`status\` is only the *second* column of another index, the unique index on \`note\` enforces a rule, and the partial index serves a different row set. In production you would also check \`pg_stat_user_indexes.idx_scan\` before dropping anything.`,
          difficulty: 'advanced',
          datasets: [],
          checks: [
            {
              type: 'resultMatches',
              name: 'Redundant single-column prefix indexes',
              ordered: true,
              expected: `SELECT * FROM (VALUES ('shipment_log_depot_idx'), ('shipment_log_logged_at_idx')) v(index_name) ORDER BY 1`,
            },
          ],
          tags: ['sql-indexes', 'sql-catalog', 'sql-admin'],
        },
      },
    ],
    commonMistakes: ['Keeping an index on (a) after adding one on (a, b) "just in case".', 'Putting the range or sort column before the equality columns in a composite index.'],
    references: [
      { title: 'PostgreSQL docs: The pg_index system catalog', url: 'https://www.postgresql.org/docs/current/catalog-pg-index.html', publisher: 'PostgreSQL Global Development Group' },
      { title: 'PostgreSQL docs: DROP INDEX', url: 'https://www.postgresql.org/docs/current/sql-dropindex.html', publisher: 'PostgreSQL Global Development Group' },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-recursive-ctes': {
    minutes: 20,
    objectives: ['Explode a bill of materials by carrying a multiplied quantity down the recursion', 'Control output order with SEARCH DEPTH FIRST / BREADTH FIRST and choose between adjacency list and other hierarchy designs'],
    blocks: [
      {
        type: 'text',
        md: md`
## Carrying state down the tree: a bill of materials

The org-chart examples carry a level or a root id. A **bill of materials (BOM)** shows the more general pattern: each step *calculates* something from the parent row. A bike needs 2 wheels; each wheel needs 36 spokes; so the bike needs 2 × 36 = **72** spokes. The recursion multiplies the quantity as it descends.

\`\`\`sql
CREATE TABLE bom (parent text, child text, qty int);
INSERT INTO bom VALUES
  ('bike','frame',1), ('bike','wheel',2),
  ('frame','tube',4), ('frame','bolt',6),
  ('wheel','rim',1), ('wheel','spoke',36), ('wheel','tire',1), ('wheel','bolt',2);

WITH RECURSIVE explode AS (
  SELECT child AS part, qty AS total_qty, 1 AS depth       -- anchor: direct children of the product
  FROM bom WHERE parent = 'bike'
  UNION ALL
  SELECT b.child, e.total_qty * b.qty, e.depth + 1         -- step: multiply down the tree
  FROM explode e
  JOIN bom b ON b.parent = e.part
)
SELECT part, sum(total_qty) AS qty
FROM explode
WHERE part NOT IN (SELECT parent FROM bom)                 -- keep only leaf parts you can buy
GROUP BY part
ORDER BY part;
-- bolt 10, rim 2, spoke 72, tire 2, tube 4
\`\`\`

Three details carry the lesson. First, **\`bolt\` appears twice** in the tree (6 in the frame, 2 per wheel × 2 wheels = 4), so the recursion produces two rows for it and the final \`GROUP BY … sum()\` adds them: 6 + 4 = 10. Skipping that aggregation, or using \`UNION\` to remove "duplicates", would silently keep or drop the wrong number. Second, the multiplication happens in the **recursive term**, where the previous row's \`total_qty\` is available; an outer query cannot do it afterwards. Third, filtering to leaves uses \`NOT IN (SELECT parent …)\`, which is safe here only because \`parent\` is never NULL; use \`NOT EXISTS\` if it could be.

### Controlling the order: SEARCH

A recursive query returns rows in whatever order the working table produced them, which is neither a tidy tree nor stable. PostgreSQL's \`SEARCH\` clause adds an ordering column for you:

\`\`\`sql
WITH RECURSIVE t(part, depth) AS (
  SELECT child, 1 FROM bom WHERE parent = 'bike'
  UNION ALL
  SELECT b.child, t.depth + 1 FROM t JOIN bom b ON b.parent = t.part
) SEARCH DEPTH FIRST BY part SET ord
SELECT part, depth FROM t ORDER BY ord;
-- frame, bolt, tube, wheel, bolt, rim, spoke, tire
-- each parent is followed by its whole subtree; siblings are ordered by the BY column
\`\`\`

\`SEARCH BREADTH FIRST\` lists all of one level before the next instead. Both are cleaner and cheaper than hand-building a path string, and they pair with the \`CYCLE\` clause from the cycles section.

### Is an adjacency list the right design?

\`(parent, child)\` rows are simple and recursive CTEs read them well, but every traversal costs one join per level. For read-heavy hierarchies (category trees, folders) consider alternatives: a **materialized path** column (\`'/1/4/9/'\`, queried with \`LIKE '/1/4/%'\`), a **closure table** of all (ancestor, descendant) pairs, or the \`ltree\` extension. They make subtree reads a single indexed lookup but make moves and inserts more expensive. For a few thousand nodes that change often, stay with the adjacency list.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-recursive-ctes-q-bom-multiply',
            prompt: 'In a bill-of-materials explosion, where must the quantity multiplication (`total_qty * qty`) happen?',
            options: ['In the anchor member', 'In the recursive member, using the previous row\'s value', 'In an outer query after the CTE', 'In a separate UPDATE'],
            answer: 1,
            explanation: 'Only the recursive member sees the previous level\'s row, so the running product must be computed there. An outer query only sees the finished rows and cannot reconstruct which parent quantity applied to which child.',
            tags: ['sql-recursive-cte', 'sql-hierarchies'],
          },
          {
            kind: 'truefalse',
            id: 'p3-recursive-ctes-q-bom-union',
            prompt: 'Using `UNION` instead of `UNION ALL` in a BOM explosion is a safe way to remove the duplicate part rows.',
            answer: false,
            explanation: '`UNION` removes duplicate rows, but two legitimate paths that happen to give the same part and the same quantity are different usages that must both be added. Use `UNION ALL`, and aggregate with `GROUP BY` deliberately.',
            tags: ['sql-recursive-cte'],
          },
          {
            kind: 'mcq',
            id: 'p3-recursive-ctes-q-search-clause',
            prompt: 'Which clause makes a recursive CTE return each parent immediately followed by its whole subtree?',
            options: ['`SEARCH BREADTH FIRST BY id SET ord`', '`SEARCH DEPTH FIRST BY id SET ord`', '`CYCLE id SET is_cycle`', '`ORDER BY depth`'],
            answer: 1,
            explanation: 'Depth-first search visits a node and then all of its descendants before the next sibling. Breadth-first lists a whole level first, `CYCLE` only detects loops, and `ORDER BY depth` is a breadth-first order.',
            tags: ['sql-recursive-cte'],
          },
        ],
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-recursive-bom-explode',
          title: 'Explode a bill of materials',
          prompt: md`The table \`bom(parent, child, qty)\` (created for you) describes how many units of each child part one unit of its parent needs. Return the **total quantity of every leaf part** (a part that is never a \`parent\`) needed to build **one \`bike\`**, as columns **part** and **qty**, ordered by part. A part used in several places must appear once, with its quantities added together. The starter only lists the direct children and does not multiply quantities.`,
          starter: `SELECT child AS part, qty
FROM bom
WHERE parent = 'bike'
ORDER BY part;`,
          setup: `CREATE TABLE bom (parent text, child text, qty int);
INSERT INTO bom VALUES
  ('bike','frame',1), ('bike','wheel',2), ('bike','saddle',1),
  ('frame','tube',4), ('frame','bolt',6),
  ('wheel','rim',1), ('wheel','spoke',36), ('wheel','tire',1), ('wheel','bolt',2),
  ('saddle','rail',2), ('saddle','foam',1);`,
          hints: [
            'You need a recursive CTE: the anchor selects the direct children of bike, the recursive step joins each part to its own children.',
            'Carry a running quantity: in the recursive step use e.total_qty * b.qty. Finally keep only parts that are not a parent anywhere and sum per part.',
            'WITH RECURSIVE explode AS (SELECT child AS part, qty AS total_qty FROM bom WHERE parent = \'bike\' UNION ALL SELECT b.child, e.total_qty * b.qty FROM explode e JOIN bom b ON b.parent = e.part) SELECT part, sum(total_qty) AS qty FROM explode WHERE NOT EXISTS (SELECT 1 FROM bom x WHERE x.parent = explode.part) GROUP BY part ORDER BY part',
          ],
          solution: `WITH RECURSIVE explode AS (
  SELECT child AS part, qty AS total_qty
  FROM bom
  WHERE parent = 'bike'
  UNION ALL
  SELECT b.child, e.total_qty * b.qty
  FROM explode e
  JOIN bom b ON b.parent = e.part
)
SELECT part, sum(total_qty)::int AS qty
FROM explode
WHERE NOT EXISTS (SELECT 1 FROM bom x WHERE x.parent = explode.part)
GROUP BY part
ORDER BY part;`,
          solutionExplanation: md`The anchor starts from the direct children of \`bike\`. Each recursive step joins the parts found so far to their own children and multiplies the running quantity, so 2 wheels × 36 spokes gives 72. \`bolt\` is reached through two paths (6 from the frame, 2 × 2 = 4 from the wheels), so the recursion yields two rows that the final \`GROUP BY\` adds to 10. \`NOT EXISTS\` keeps only leaf parts (frame, wheel and saddle are assemblies, not purchasable parts) and, unlike \`NOT IN\`, stays correct even if \`parent\` could contain NULL. Expected result: bolt 10, foam 1, rail 2, rim 2, spoke 72, tire 2, tube 4.`,
          difficulty: 'advanced',
          datasets: [],
          checks: [
            {
              type: 'resultMatches',
              name: 'Total leaf parts for one bike',
              ordered: true,
              expected: `SELECT * FROM (VALUES ('bolt', 10), ('foam', 1), ('rail', 2), ('rim', 2), ('spoke', 72), ('tire', 2), ('tube', 4)) v(part, qty) ORDER BY part`,
            },
          ],
          tags: ['sql-recursive-cte', 'sql-hierarchies', 'sql-bom'],
        },
      },
    ],
    commonMistakes: ['Using UNION in a BOM or graph traversal and losing legitimate repeated paths.', 'Trying to multiply quantities in the outer query instead of in the recursive term.'],
    references: [
      { title: 'PostgreSQL docs: WITH Queries (SEARCH and CYCLE clauses)', url: 'https://www.postgresql.org/docs/current/queries-with.html', publisher: 'PostgreSQL Global Development Group' },
      { title: 'PostgreSQL docs: ltree', url: 'https://www.postgresql.org/docs/current/ltree.html', publisher: 'PostgreSQL Global Development Group' },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-group-by-aggregates': {
    minutes: 20,
    objectives: ['Report median and percentiles with ordered-set aggregates and explain why an average can mislead', 'Order inside aggregates (string_agg, array_agg) and pick the most frequent value with mode()'],
    blocks: [
      {
        type: 'text',
        md: md`
## When the average lies: medians and percentiles

\`avg()\` is dominated by outliers. Payment amounts, session durations, latencies and salaries are all **right-skewed**: most values are small and a few are huge, so the average sits well above what a typical row looks like. On the Kestrel payments, the *average* card payment is 185.94 but the *median* is 128.04, so half of all card payments are below that. A dashboard that shows only the average overstates the typical payment by about 45 %.

PostgreSQL computes medians and percentiles with **ordered-set aggregates**, which use a different syntax: \`WITHIN GROUP (ORDER BY …)\` names the column whose sorted order matters.

\`\`\`sql
SELECT method,
       count(*)                                                           AS payments,
       round(avg(amount), 2)                                              AS avg_amount,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY amount))::numeric, 2) AS median_amount,
       round((percentile_cont(0.9) WITHIN GROUP (ORDER BY amount))::numeric, 2) AS p90_amount,
       mode() WITHIN GROUP (ORDER BY amount)                              AS most_common_amount
FROM payments
GROUP BY method;
\`\`\`

- **\`percentile_cont(p)\`** interpolates between the two nearest values (continuous); **\`percentile_disc(p)\`** returns an actual value from the data (discrete). For money or counts where you want a value that really occurred, use \`disc\`; for a smooth metric such as latency, \`cont\`.
- \`percentile_cont\` returns **double precision**, so cast to \`numeric\` before \`round(…, 2)\`; otherwise PostgreSQL reports that \`round(double precision, integer)\` does not exist.
- \`mode()\` returns the single most frequent value (on a tie, the first in sort order). For a top 3 use \`GROUP BY … ORDER BY count(*) DESC LIMIT 3\`.
- Ordered-set aggregates have to **sort the group**, so on very large tables they are far more expensive than \`avg\`. Warehouses offer approximate versions (t-digest, \`approx_percentile\`) for exactly that reason.

### Ordering inside an aggregate

Ordinary aggregates that build a list also accept an \`ORDER BY\` *inside* the parentheses. Without it the order is undefined, and pipelines that diff outputs between runs flap:

\`\`\`sql
SELECT customer_id,
       string_agg(DISTINCT method, ', ' ORDER BY method) AS methods_used,
       array_agg(amount ORDER BY paid_ts DESC)           AS amounts_newest_first
FROM payments p JOIN orders o USING (order_id)
GROUP BY customer_id;
\`\`\`

Note the rule: with \`DISTINCT\`, the \`ORDER BY\` expression must appear in the argument list, which is why the example orders by \`method\`.

### A rule for choosing the summary

| Distribution | Report |
|---|---|
| Roughly symmetric (heights, test scores) | mean, with standard deviation |
| Right-skewed money / duration / counts | **median and p90 (or p95)**, plus the mean only if finance needs the total ÷ count |
| A total that must reconcile (revenue) | \`sum\`, never an average of averages |
| Latency / SLA | p95 and p99, never the mean |
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-group-by-aggregates-q-median',
            prompt: 'Which expression returns the median order amount in PostgreSQL?',
            options: [
              '`median(amount)`',
              '`percentile_cont(0.5) WITHIN GROUP (ORDER BY amount)`',
              '`avg(amount ORDER BY amount)`',
              '`percentile_cont(amount, 0.5)`',
            ],
            answer: 1,
            explanation: 'PostgreSQL has no built-in `median()` function; the median is the 0.5 percentile, written with the ordered-set syntax `WITHIN GROUP (ORDER BY …)`. The fraction is the direct argument, the column goes in the ORDER BY.',
            tags: ['sql-aggregates', 'sql-percentile'],
          },
          {
            kind: 'truefalse',
            id: 'p3-group-by-aggregates-q-order-in-agg',
            prompt: '`string_agg(name, \', \')` without an ORDER BY inside the aggregate returns the names in a guaranteed, repeatable order.',
            answer: false,
            explanation: 'Without `ORDER BY` inside the aggregate the order follows whatever order rows reach the aggregate, which can change with a different plan or after VACUUM. Write `string_agg(name, \', \' ORDER BY name)`.',
            tags: ['sql-aggregates'],
          },
          {
            kind: 'mcq',
            id: 'p3-group-by-aggregates-q-skew',
            prompt: 'Payment amounts are right-skewed. Compared with the median, the average will usually be...',
            options: ['Lower', 'Higher', 'Identical', 'Undefined'],
            answer: 1,
            explanation: 'A few very large payments pull the mean up while barely moving the median, which is why skewed data should be reported with the median and a high percentile.',
            tags: ['sql-aggregates', 'analytics-metrics'],
          },
        ],
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-percentile-by-method',
          title: 'Median and p90 payment per method',
          prompt: md`Using \`payments\`, return one row per payment **method** with the columns **method**, **payments** (row count), **avg_amount**, **median_amount** and **p90_amount** (the 90th percentile, continuous). Round the three amounts to **2 decimals**. Order by method. The starter only reports the average.`,
          starter: `SELECT method,
       count(*) AS payments,
       round(avg(amount), 2) AS avg_amount
FROM payments
GROUP BY method
ORDER BY method;`,
          hints: [
            'The median is the 0.5 percentile; percentile_cont takes the fraction as its argument and the column in WITHIN GROUP (ORDER BY …).',
            'percentile_cont returns double precision; cast the whole aggregate expression to numeric before rounding it.',
            'round((percentile_cont(0.5) WITHIN GROUP (ORDER BY amount))::numeric, 2) AS median_amount, and 0.9 for p90_amount',
          ],
          solution: `SELECT method,
       count(*) AS payments,
       round(avg(amount), 2) AS avg_amount,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY amount))::numeric, 2) AS median_amount,
       round((percentile_cont(0.9) WITHIN GROUP (ORDER BY amount))::numeric, 2) AS p90_amount
FROM payments
GROUP BY method
ORDER BY method;`,
          solutionExplanation: md`There is no \`median()\` in PostgreSQL: the median is \`percentile_cont(0.5)\`, an *ordered-set aggregate* whose sort column goes in \`WITHIN GROUP (ORDER BY amount)\`. It interpolates, so for an even number of rows the median is the midpoint of the two middle values. The result is double precision and has to be cast to \`numeric\` for the two-argument \`round\`. In this data the median is far below the average for every method (for example card: 128.04 vs 185.94) because a handful of large payments pull the mean up; that gap is the reason dashboards for skewed money data should show the median and a high percentile.`,
          difficulty: 'intermediate',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Per-method count, average, median and p90',
              ordered: true,
              expected: `SELECT method, count(*), round(avg(amount), 2), round((percentile_cont(0.5) WITHIN GROUP (ORDER BY amount))::numeric, 2), round((percentile_cont(0.9) WITHIN GROUP (ORDER BY amount))::numeric, 2) FROM payments GROUP BY method ORDER BY method`,
            },
          ],
          tags: ['sql-aggregates', 'sql-percentile', 'sql-ordered-set'],
        },
      },
    ],
    commonMistakes: ['Reporting only the average of a skewed measure (payment value, latency).', 'Aggregating strings or arrays without an ORDER BY inside the aggregate, so output changes between runs.'],
    references: [
      { title: 'PostgreSQL docs: Aggregate Functions (ordered-set aggregates)', url: 'https://www.postgresql.org/docs/current/functions-aggregate.html', publisher: 'PostgreSQL Global Development Group' },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-join-pitfalls-grouping-sets': {
    minutes: 20,
    objectives: ['Join facts to the version of a dimension that was valid at the time (point-in-time join) without fan-out', 'Add a cardinality guard that proves a join is one-to-one before you trust the totals'],
    blocks: [
      {
        type: 'text',
        md: md`
## History tables: the fan-out that looks correct

Dimension data changes: a customer is *basic* in spring and *gold* from July. Warehouses keep every version in a **history table** (a slowly changing dimension, type 2) with a validity range per row:

\`\`\`text
tier_history                                        purchases
customer_id | tier   | valid_from | valid_to        purchase_id | customer_id | purchased_on | amount
1           | basic  | 2025-01-01 | 2025-06-30      3           | 1           | 2025-07-04   | 200
1           | gold   | 2025-06-30 | NULL            …
\`\`\`

The tempting join, \`JOIN tier_history t ON t.customer_id = p.customer_id\`, matches **every version** of the customer, so each purchase is repeated once per tier the customer ever had. This is the fan-out from this lesson in disguise, and it is hard to spot because the query "works": on a sample of eight purchases totalling 640, the wrong join reports 640 for *basic*, 350 for *gold* and 190 for *silver*, adding up to **1,180**: 540 more than was really sold. The fix is a **point-in-time join**: add the validity range to the join condition so each purchase meets exactly the one version that was valid on its date.

\`\`\`sql
SELECT t.tier, count(*) AS purchases, sum(p.amount) AS revenue
FROM purchases p
JOIN tier_history t
  ON  t.customer_id = p.customer_id
  AND p.purchased_on >= t.valid_from
  AND (t.valid_to IS NULL OR p.purchased_on < t.valid_to)   -- half-open range: [from, to)
GROUP BY t.tier;
\`\`\`

Use **half-open ranges** (\`>= valid_from AND < valid_to\`). With a closed range (\`BETWEEN\`), a purchase on the boundary day matches both the old and the new version and is counted twice. The open-ended current version stores \`valid_to IS NULL\` (or \`'infinity'\`), which is why the condition needs the \`IS NULL\` branch.

### Prove the join before trusting it: the cardinality guard

Instead of eyeballing totals, make the assumption executable. The join of facts to dimension must return **exactly one dimension row per fact row**, so count both sides:

\`\`\`sql
SELECT (SELECT count(*) FROM purchases) AS fact_rows,
       count(*)                          AS joined_rows,
       count(*) FILTER (WHERE t.tier IS NULL) AS unmatched
FROM purchases p
LEFT JOIN tier_history t
  ON t.customer_id = p.customer_id
 AND p.purchased_on >= t.valid_from
 AND (t.valid_to IS NULL OR p.purchased_on < t.valid_to);
\`\`\`

If \`joined_rows > fact_rows\` the version ranges overlap (a data bug: fan-out); if \`unmatched > 0\` there are gaps in the history or purchases that predate the first version. In dbt this is a \`unique\` test on the dimension's natural key plus a \`relationships\` test; in plain SQL, run the guard as a scheduled check and **fail the pipeline** when it is not exact, rather than publishing a revenue number that is quietly 84 % too high (as in the sample above).

### Find the overlapping versions at the source

\`\`\`sql
SELECT a.customer_id, a.valid_from, b.valid_from
FROM tier_history a
JOIN tier_history b
  ON  a.customer_id = b.customer_id
  AND a.ctid < b.ctid                                   -- each pair once
  AND a.valid_from < COALESCE(b.valid_to, 'infinity')
  AND b.valid_from < COALESCE(a.valid_to, 'infinity');  -- ranges intersect
\`\`\`

Two ranges overlap exactly when each starts before the other ends. For production tables, PostgreSQL can **forbid** overlaps with an exclusion constraint on a range column (\`EXCLUDE USING gist (customer_id WITH =, validity WITH &&)\`, which needs the \`btree_gist\` extension), which moves the guard from the report to the table.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-join-pitfalls-grouping-sets-q-scd-join',
            prompt: 'Joining purchases to a type-2 history table with only `ON t.customer_id = p.customer_id` produces what?',
            options: ['The correct tier for each purchase', 'One row per purchase per historical version, so totals are inflated', 'An error, because the key is not unique', 'Only purchases of customers with a single version'],
            answer: 1,
            explanation: 'The key matches every version of the customer, so a purchase appears once for each version (a fan-out). The validity range has to be part of the join condition.',
            tags: ['sql-joins', 'sql-fan-out', 'data-modelling'],
          },
          {
            kind: 'truefalse',
            id: 'p3-join-pitfalls-grouping-sets-q-between',
            prompt: 'Using `p.purchased_on BETWEEN t.valid_from AND t.valid_to` is the safest way to match a purchase to a version whose next version starts on the day the previous one ends.',
            answer: false,
            explanation: '`BETWEEN` includes both ends, so on the boundary day the purchase matches both versions and is counted twice. Use the half-open form `>= valid_from AND < valid_to`.',
            tags: ['sql-joins', 'sql-fan-out'],
          },
          {
            kind: 'mcq',
            id: 'p3-join-pitfalls-grouping-sets-q-guard',
            prompt: 'In the cardinality guard, `joined_rows` is larger than `fact_rows`. What does that prove?',
            options: ['Some purchases have no matching version', 'At least one fact row matched more than one dimension row (fan-out)', 'The dimension is missing customers', 'The LEFT JOIN should be an INNER JOIN'],
            answer: 1,
            explanation: 'A LEFT JOIN never loses fact rows, so more output rows than fact rows can only mean some facts matched several dimension rows. Rows with no match show up in the `unmatched` count instead.',
            tags: ['sql-joins', 'sql-fan-out', 'data-quality'],
          },
        ],
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-point-in-time-join',
          title: 'Revenue by the tier valid at purchase time',
          prompt: md`\`tier_history(customer_id, tier, valid_from, valid_to)\` keeps every loyalty tier a customer has had (\`valid_to\` is NULL for the current tier and ranges are half-open: from inclusive, to exclusive). \`purchases(purchase_id, customer_id, purchased_on, amount)\` holds the sales. Return **tier**, **purchases** (count) and **revenue** (sum of amount) using the tier that was **valid on each purchase's date**, ordered by tier. The starter joins on the customer only and over-counts.`,
          starter: `SELECT t.tier, count(*) AS purchases, sum(p.amount) AS revenue
FROM purchases p
JOIN tier_history t ON t.customer_id = p.customer_id
GROUP BY t.tier
ORDER BY t.tier;`,
          setup: `CREATE TABLE tier_history (customer_id int, tier text, valid_from date, valid_to date);
INSERT INTO tier_history VALUES
  (1, 'basic',  '2025-01-01', '2025-06-30'),
  (1, 'gold',   '2025-06-30', NULL),
  (2, 'basic',  '2025-01-01', NULL),
  (3, 'basic',  '2025-01-01', '2025-03-15'),
  (3, 'silver', '2025-03-15', NULL);
CREATE TABLE purchases (purchase_id int, customer_id int, purchased_on date, amount numeric(8,2));
INSERT INTO purchases VALUES
  (1, 1, '2025-02-10', 100), (2, 1, '2025-05-01', 50), (3, 1, '2025-07-04', 200),
  (4, 2, '2025-03-03', 80),  (5, 3, '2025-03-14', 40), (6, 3, '2025-03-15', 60),
  (7, 3, '2025-09-09', 90),  (8, 2, '2025-12-01', 20);`,
          hints: [
            'Run the starter and add the revenue column up: it is larger than the sum of all purchases. Each purchase is repeated once per tier version of its customer.',
            'Put the validity range in the join condition: the purchase date must be on or after valid_from and before valid_to (NULL means still valid).',
            'JOIN tier_history t ON t.customer_id = p.customer_id AND p.purchased_on >= t.valid_from AND (t.valid_to IS NULL OR p.purchased_on < t.valid_to)',
          ],
          solution: `SELECT t.tier, count(*) AS purchases, sum(p.amount) AS revenue
FROM purchases p
JOIN tier_history t
  ON  t.customer_id = p.customer_id
  AND p.purchased_on >= t.valid_from
  AND (t.valid_to IS NULL OR p.purchased_on < t.valid_to)
GROUP BY t.tier
ORDER BY t.tier;`,
          solutionExplanation: md`Matching on the customer alone pairs each purchase with every version of that customer, so the totals add up to more than the 640 actually sold. Adding the validity range makes the join **one-to-one**: each purchase meets exactly the version in force on its date. The half-open range matters on the boundary: purchase 6 happened on 2025-03-15, the day customer 3 became *silver*, and it is counted as silver (the old basic version ended on that date, exclusive). Result: basic 5 purchases / 290, gold 1 / 200, silver 2 / 150. Together that is 8 purchases and 640, matching the fact table, which is the cardinality guard in one line.`,
          difficulty: 'advanced',
          datasets: [],
          checks: [
            {
              type: 'resultMatches',
              name: 'Point-in-time tier revenue',
              ordered: true,
              expected: `SELECT t.tier, count(*), sum(p.amount) FROM purchases p CROSS JOIN LATERAL (SELECT tier FROM tier_history h WHERE h.customer_id = p.customer_id AND h.valid_from <= p.purchased_on ORDER BY h.valid_from DESC LIMIT 1) t GROUP BY t.tier ORDER BY t.tier`,
            },
          ],
          tags: ['sql-joins', 'sql-fan-out', 'sql-scd', 'data-modelling'],
        },
      },
    ],
    commonMistakes: ['Joining facts to a history table on the business key alone, so each fact repeats once per dimension version.', 'Using BETWEEN for validity ranges, which double-counts rows that fall on the boundary date.'],
    references: [
      { title: 'PostgreSQL docs: Range types and exclusion constraints', url: 'https://www.postgresql.org/docs/current/rangetypes.html', publisher: 'PostgreSQL Global Development Group' },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-window-functions': {
    minutes: 10,
    objectives: ['Reuse one window definition with the WINDOW clause and filter on a window result with a CTE'],
    blocks: [
      {
        type: 'text',
        md: md`
## Naming windows, and filtering on a window result

Real queries often use the same \`OVER (PARTITION BY … ORDER BY …)\` several times. Repeating it invites a typo in one copy, and the copies may disagree about the tie-breaker. The **\`WINDOW\` clause** gives the definition a name:

\`\`\`sql
SELECT customer_id, order_id,
       row_number() OVER w AS nth_order,
       count(*)     OVER w AS orders_so_far,
       lag(order_ts) OVER w AS previous_order_ts
FROM orders
WINDOW w AS (PARTITION BY customer_id ORDER BY order_ts, order_id);
\`\`\`

A named window can also be **refined** in the \`OVER\`: \`sum(amount) OVER (w ROWS BETWEEN 1 PRECEDING AND CURRENT ROW)\` reuses the partition and ordering of \`w\` and adds a frame (only if \`w\` itself has no frame). It is also a performance hint in the other direction: PostgreSQL sorts the data **once per distinct window definition**, so functions that share \`w\` share a single \`WindowAgg\` step, while two different \`OVER\` clauses can mean two sorts. Look for repeated \`Sort\` nodes in \`EXPLAIN\` when a query with many window functions is slow.

### "Only the first row per customer" needs a wrapper

Window functions are computed **after** \`WHERE\`, \`GROUP BY\` and \`HAVING\`, so they cannot appear in those clauses:

\`\`\`sql
SELECT order_id FROM orders WHERE row_number() OVER (ORDER BY order_id) = 1;
-- ERROR: window functions are not allowed in WHERE
\`\`\`

Some warehouses (Snowflake, BigQuery, Databricks) add a \`QUALIFY\` clause for this; PostgreSQL does not. Put the window function in a CTE or subquery and filter in the outer query:

\`\`\`sql
WITH ranked AS (
  SELECT customer_id, order_id, order_ts,
         row_number() OVER (PARTITION BY customer_id ORDER BY order_ts, order_id) AS rn
  FROM orders
)
SELECT customer_id, order_id, order_ts FROM ranked WHERE rn = 1;   -- each customer's first order
\`\`\`

Two habits keep these queries correct: always include a **unique tie-breaker** (\`order_id\`) in the window \`ORDER BY\`, otherwise "the first row" is arbitrary when two orders share a timestamp, and always filter on the window result in the **outer** query.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-window-functions-q-where',
            prompt: 'How do you keep only the first order of each customer in PostgreSQL?',
            options: [
              '`WHERE row_number() OVER (PARTITION BY customer_id ORDER BY order_ts) = 1`',
              '`QUALIFY row_number() OVER (…) = 1`',
              'Compute `row_number()` in a CTE or subquery and filter `rn = 1` in the outer query',
              '`HAVING row_number() OVER (…) = 1`',
            ],
            answer: 2,
            explanation: 'Window functions are evaluated after WHERE, GROUP BY and HAVING, so they are rejected there, and PostgreSQL has no QUALIFY clause. A CTE or subquery makes the window result an ordinary column that the outer WHERE can filter.',
            tags: ['sql-window-functions', 'sql-cte'],
          },
          {
            kind: 'truefalse',
            id: 'p3-window-functions-q-named-window',
            prompt: 'With `WINDOW w AS (PARTITION BY customer_id ORDER BY order_ts)`, the query `sum(x) OVER (w ROWS BETWEEN 1 PRECEDING AND CURRENT ROW)` is valid and reuses the partitioning and ordering of `w`.',
            answer: true,
            explanation: 'A named window can be referenced inside OVER and extended with a frame, as long as the named definition does not already specify one.',
            tags: ['sql-window-functions'],
          },
        ],
      },
    ],
    commonMistakes: ['Putting a window function in WHERE or HAVING instead of filtering a CTE or subquery.', 'Ranking without a unique tie-breaker, so "first" or "latest" changes between runs.'],
    references: [
      { title: 'PostgreSQL docs: Window Function Calls (the WINDOW clause)', url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS', publisher: 'PostgreSQL Global Development Group' },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-set-operations': {
    minutes: 15,
    objectives: ['Compare multisets with EXCEPT ALL and INTERSECT ALL and explain why plain EXCEPT can hide duplicate-count differences'],
    blocks: [
      {
        type: 'text',
        md: md`
## Multisets: \`EXCEPT ALL\` and \`INTERSECT ALL\`

\`EXCEPT\` and \`INTERSECT\` first **remove duplicates**, so they compare *sets of distinct rows*. That is wrong for one common job: checking that a load did not drop or duplicate rows. If the source has the same SKU on three lines and the target has it on two, both sides contain "that SKU", and plain \`EXCEPT\` reports **no difference**.

The \`ALL\` forms keep duplicates and compare **counts**: if a row appears *m* times in the first query and *n* times in the second, \`EXCEPT ALL\` returns it \`m − n\` times (if positive) and \`INTERSECT ALL\` returns it \`min(m, n)\` times.

\`\`\`sql
SELECT * FROM (VALUES (1),(1),(1),(2)) a(x) EXCEPT     SELECT * FROM (VALUES (1),(1)) b(x);  --  2
SELECT * FROM (VALUES (1),(1),(1),(2)) a(x) EXCEPT ALL SELECT * FROM (VALUES (1),(1)) b(x);  --  1, 2
SELECT * FROM (VALUES (1),(1),(1),(2)) a(x) INTERSECT ALL
SELECT * FROM (VALUES (1),(1),(2),(2)) b(x);                                                  --  1, 1, 2
\`\`\`

With \`EXCEPT\` the row \`1\` vanishes because it is present on both sides; with \`EXCEPT ALL\` the surplus copy of \`1\` is reported. For a reconciliation, run it in **both directions** (source minus target, target minus source): the first finds rows that were lost, the second rows that were duplicated or invented. \`UNION ALL\` already keeps duplicates, so there are really four ALL forms: \`UNION ALL\`, \`INTERSECT ALL\`, \`EXCEPT ALL\` and, by contrast, the three plain forms that deduplicate.

Two practical notes. The plain forms need a sort or hash step to deduplicate, while \`UNION ALL\` just appends, so prefer \`UNION ALL\` when you know the branches cannot overlap. And when the tables have a key, a \`FULL OUTER JOIN\` on that key tells you *which* row differs and *how* (one side missing, or a changed column); the multiset operators are the right tool when there is **no key**, such as raw event lines.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-set-operations-q-except-all',
            prompt: 'Table A holds the value 7 three times and table B holds it twice. What does `SELECT x FROM a EXCEPT ALL SELECT x FROM b` return for the value 7?',
            options: ['Nothing', 'One row with 7', 'Two rows with 7', 'Three rows with 7'],
            answer: 1,
            explanation: 'EXCEPT ALL subtracts counts: 3 - 2 = 1 copy. Plain EXCEPT would return nothing because 7 exists on both sides after deduplication.',
            tags: ['sql-set-operations', 'data-reconciliation'],
          },
          {
            kind: 'truefalse',
            id: 'p3-set-operations-q-except-both-ways',
            prompt: 'To check that a load neither lost nor duplicated rows, it is enough to run `source EXCEPT ALL target` once.',
            answer: false,
            explanation: 'That query finds rows the source has more often than the target (lost rows). Rows the target has more often (duplicates or invented rows) only appear in `target EXCEPT ALL source`, so reconcile in both directions.',
            tags: ['sql-set-operations', 'data-reconciliation'],
          },
        ],
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-except-all-reconcile',
          title: 'Find rows the load lost, duplicates included',
          prompt: md`\`src_lines(sku)\` is the source export (one row per order line) and \`dst_lines(sku)\` is what a pipeline loaded. Return a column **sku** with every line the **source has more often than the destination**, repeated once per missing copy, ordered by sku. The starter uses plain \`EXCEPT\`, which reports no difference at all.`,
          starter: `SELECT sku FROM src_lines
EXCEPT
SELECT sku FROM dst_lines
ORDER BY sku;`,
          setup: `CREATE TABLE src_lines (sku text);
CREATE TABLE dst_lines (sku text);
INSERT INTO src_lines VALUES ('A'), ('A'), ('A'), ('B'), ('C'), ('C'), ('E'), ('E');
INSERT INTO dst_lines VALUES ('A'), ('A'), ('B'), ('C'), ('C'), ('C'), ('D'), ('E');`,
          hints: [
            'Run the starter: it returns nothing, because after removing duplicates every source SKU also exists in the destination.',
            'You need the operator that keeps duplicates and subtracts their counts.',
            'SELECT sku FROM src_lines EXCEPT ALL SELECT sku FROM dst_lines ORDER BY sku;',
          ],
          solution: `SELECT sku FROM src_lines
EXCEPT ALL
SELECT sku FROM dst_lines
ORDER BY sku;`,
          solutionExplanation: md`\`EXCEPT ALL\` compares counts per value: A appears 3 times in the source and 2 in the destination (1 missing), E appears 2 times and 1 time (1 missing), B and C do not lose anything (C has *more* copies in the destination, which is the other direction), so the result is A and E. Plain \`EXCEPT\` deduplicates both sides first and finds no difference, which would have let a lossy load pass a reconciliation check. To find the surplus (C was loaded 3 times instead of 2, and D should not exist at all) run the same query with the tables swapped.`,
          difficulty: 'intermediate',
          datasets: [],
          checks: [
            {
              type: 'resultMatches',
              name: 'Missing copies per SKU',
              ordered: true,
              expected: `SELECT * FROM (VALUES ('A'), ('E')) v(sku) ORDER BY sku`,
            },
          ],
          tags: ['sql-set-operations', 'data-reconciliation'],
        },
      },
    ],
    commonMistakes: ['Reconciling two tables with plain EXCEPT, which hides differences in how many times a row appears.', 'Checking only one direction of a reconciliation.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-sorting-pagination-distinct': {
    minutes: 10,
    objectives: ['Explain why ORDER BY inside a subquery, view or CTE does not guarantee the final order'],
    blocks: [
      {
        type: 'text',
        md: md`
## Where does the ORDER BY belong?

A frequent pipeline bug: the analyst sorts early and expects the order to survive.

\`\`\`sql
SELECT s.customer_id, s.total, c.country
FROM (SELECT customer_id, sum(amount) AS total FROM payments GROUP BY 1 ORDER BY total DESC) s
JOIN customers c ON c.customer_id = s.customer_id;   -- no guarantee the result is sorted
\`\`\`

SQL tables and subqueries are **unordered sets**. The planner may execute the join with a hash join, which emits rows in an order unrelated to the inner sort, or it may pick a join order that does not preserve the inner order. Nothing in SQL promises that the inner sort survives. The same holds for an \`ORDER BY\` inside a **CTE** and a **view definition**: the sort is only meaningful together with \`LIMIT\` (to decide *which* rows survive) or inside a window or aggregate (\`array_agg(x ORDER BY y)\`). The rule:

- **Put the \`ORDER BY\` on the outermost query**, because that is the only order a client ever sees.
- An inner \`ORDER BY … LIMIT n\` is fine: it picks the top *n*, but you must still sort again outside if the order of those *n* matters.
- Exports (\`COPY (SELECT …) TO\`) and report queries need their own outer \`ORDER BY\` so that two runs of the same file diff cleanly.
- A dbt model or a view with an \`ORDER BY\` inside is wasted work that only slows the build; sort where the data is consumed.

The same thinking applies to **row identity**: without an \`ORDER BY\` a plain \`SELECT\` returns rows in physical order, which changes after \`UPDATE\`, \`VACUUM FULL\` or a parallel scan. A test that asserts on "the first row" of an unordered query is a flaky test.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-sorting-pagination-distinct-q-outer-order',
            prompt: 'A view is defined as `SELECT … FROM sales ORDER BY amount DESC`. A report runs `SELECT * FROM that_view v JOIN regions r USING (region_id)`. What is guaranteed about the result order?',
            options: ['Descending by amount, because the view says so', 'Nothing: only an ORDER BY on the outermost query guarantees order', 'Ascending by region_id', 'The order of the physical table'],
            answer: 1,
            explanation: 'A subquery or view is a set of rows; the join can reorder them freely. Put the ORDER BY in the outer query that the client reads.',
            tags: ['sql-order-by', 'sql-views'],
          },
          {
            kind: 'truefalse',
            id: 'p3-sorting-pagination-distinct-q-order-limit-inner',
            prompt: 'An `ORDER BY … LIMIT 10` inside a subquery is meaningful because it decides which ten rows the outer query receives.',
            answer: true,
            explanation: 'The sort-plus-limit defines the row set. The *order* of those ten rows is still not guaranteed to the outer query unless it sorts again.',
            tags: ['sql-order-by', 'sql-limit'],
          },
        ],
      },
    ],
    commonMistakes: ['Sorting inside a CTE, subquery or view and expecting the order to reach the client.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-inner-outer-joins': {
    minutes: 10,
    objectives: ['Recognise why NATURAL JOIN is unsafe and prefer explicit ON or USING'],
    blocks: [
      {
        type: 'text',
        md: md`
## \`NATURAL JOIN\`: the join that rewrites itself

SQL has a shortcut that joins on **every column with the same name** on both sides: \`a NATURAL JOIN b\`. It looks tidy and is a trap, because the join condition is implicit and changes when someone changes a schema.

\`\`\`sql
CREATE TABLE a (id int, name text);   INSERT INTO a VALUES (1, 'x');
CREATE TABLE b (id int, name text);   INSERT INTO b VALUES (1, 'y');

SELECT * FROM a NATURAL JOIN b;       -- 0 rows: it joined on id AND name, and 'x' <> 'y'
SELECT * FROM a JOIN b USING (id);    -- 1 row:  id, name, name
\`\`\`

The failure story is always the same. A query with \`NATURAL JOIN\` works for months. Then another team adds a \`created_at\` or \`updated_by\` column to both tables as part of a standard audit convention. The query now also requires those two columns to be equal, silently returns far fewer rows (or none), and nothing errors, because "no matching rows" is a valid answer. The reverse also happens: removing a column makes the join looser and fans out.

Use the explicit forms instead: \`ON a.id = b.id\` states exactly the relationship you mean and survives schema changes; \`USING (id)\` is a short, safe version when the key column really has the same name on both sides (and it returns that column once). Many teams ban \`NATURAL\` in code review for the same reason they ban \`SELECT *\` in production views: both make the result depend on columns you did not read.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-inner-outer-joins-q-natural',
            prompt: 'Why is `NATURAL JOIN` considered risky in long-lived queries?',
            options: [
              'It is slower than every other join',
              'It joins on all same-named columns, so adding a column to either table changes the join condition and the result',
              'It always returns a Cartesian product',
              'It cannot be combined with WHERE',
            ],
            answer: 1,
            explanation: 'The join columns are derived from the schema, so an unrelated column added to both tables (an audit column, say) silently becomes part of the condition. Performance is not the issue and there is no Cartesian product.',
            tags: ['sql-joins', 'sql-maintainability'],
          },
        ],
      },
    ],
    commonMistakes: ['Using NATURAL JOIN in queries that outlive the current schema.'],
  },
};
