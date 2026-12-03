import type { Lesson } from '../../types';
import { md } from './md';

const scdSetup = md`
CREATE TABLE dim_customer (
  customer_key serial PRIMARY KEY,
  customer_id  int  NOT NULL,
  city         text NOT NULL,
  segment      text NOT NULL,
  valid_from   date NOT NULL,
  valid_to     date NOT NULL,
  is_current   boolean NOT NULL
);
INSERT INTO dim_customer (customer_id, city, segment, valid_from, valid_to, is_current) VALUES
  (1, 'Lisbon', 'standard', DATE '2024-01-01', DATE '9999-12-31', true),
  (2, 'Porto',  'standard', DATE '2024-01-01', DATE '9999-12-31', true),
  (3, 'Madrid', 'standard', DATE '2024-01-01', DATE '9999-12-31', true);

CREATE TABLE stg_customer (
  customer_id  int PRIMARY KEY,
  city         text NOT NULL,
  segment      text NOT NULL,
  extracted_on date NOT NULL
);
INSERT INTO stg_customer VALUES
  (1, 'Lisbon',    'standard', DATE '2025-03-01'),
  (2, 'Faro',      'standard', DATE '2025-03-01'),
  (3, 'Madrid',    'premium',  DATE '2025-03-01'),
  (4, 'Barcelona', 'standard', DATE '2025-03-01');
`;

const scdSolution = md`
-- 1) Close the current version of every customer whose attributes changed.
UPDATE dim_customer d
SET valid_to = s.extracted_on,
    is_current = false
FROM stg_customer s
WHERE d.customer_id = s.customer_id
  AND d.is_current
  AND (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment);

-- 2) Insert a new current version for changed AND brand-new customers
--    (anyone with no current row left).
INSERT INTO dim_customer (customer_id, city, segment, valid_from, valid_to, is_current)
SELECT s.customer_id, s.city, s.segment, s.extracted_on, DATE '9999-12-31', true
FROM stg_customer s
WHERE NOT EXISTS (
  SELECT 1 FROM dim_customer d
  WHERE d.customer_id = s.customer_id AND d.is_current
);

SELECT customer_id, city, segment, valid_from, valid_to, is_current
FROM dim_customer ORDER BY customer_id, valid_from;
`;

const scdStarter = md`
-- dim_customer holds history (SCD Type 2). stg_customer is today's extract.
-- Step 1: close the current row of customers whose city or segment changed.
UPDATE dim_customer d
SET valid_to = CURRENT_DATE
WHERE false;   -- <- replace with the real condition

-- Step 2: insert new current versions (changed and brand-new customers).

SELECT * FROM dim_customer ORDER BY customer_id, valid_from;
`;

const asOfSetup = md`
CREATE TABLE dim_customer (
  customer_key serial PRIMARY KEY,
  customer_id  int  NOT NULL,
  city         text NOT NULL,
  valid_from   date NOT NULL,
  valid_to     date NOT NULL
);
INSERT INTO dim_customer (customer_id, city, valid_from, valid_to) VALUES
  (1, 'Lisbon',    DATE '2024-01-01', DATE '9999-12-31'),
  (2, 'Porto',     DATE '2024-01-01', DATE '2025-02-01'),
  (2, 'Faro',      DATE '2025-02-01', DATE '9999-12-31'),
  (3, 'Madrid',    DATE '2024-01-01', DATE '2024-11-15'),
  (3, 'Barcelona', DATE '2024-11-15', DATE '9999-12-31');

CREATE TABLE fact_orders (
  order_id   int PRIMARY KEY,
  customer_id int NOT NULL,
  order_date date NOT NULL,
  amount     numeric(10,2) NOT NULL
);
INSERT INTO fact_orders VALUES
  (101, 1, DATE '2024-06-10',  50.00),
  (102, 2, DATE '2024-12-24',  80.00),
  (103, 2, DATE '2025-03-05', 120.00),
  (104, 3, DATE '2024-10-01',  40.00),
  (105, 3, DATE '2024-12-01',  60.00),
  (106, 1, DATE '2025-01-20',  30.00);
`;

const lesson: Lesson = {
  id: 'p4-slowly-changing-dimensions',
  title: 'Slowly changing dimensions: keeping history correct (Types 1 and 2)',
  summary:
    'What to do when a customer moves city or a product changes category: overwrite (Type 1) or keep versions with validity dates (Type 2), implemented in SQL.',
  minutes: 80,
  objectives: [
    'Explain the problem slowly changing dimensions (SCDs) solve using a concrete before/after example',
    'Implement SCD Type 1 (overwrite) and know when losing history is acceptable',
    'Implement SCD Type 2 (versioned rows with valid_from, valid_to, is_current) in PostgreSQL',
    'Run an idempotent two-step close-and-insert merge from a staging table',
    'Join facts to the dimension version that was valid when the event happened (point-in-time join)',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why dimensions change, and why it matters

Customer 2, Ana, lived in Porto and placed an order in December. In February she moved to Faro. Your \`dim_customer\` has a \`city\` column. What should it say now?

- If it says **Faro**, then a "revenue by city" report for December now credits Faro with an order that was shipped to Porto. **History has been rewritten**, and last quarter's numbers no longer match what you reported last quarter.
- If it still says **Porto**, current reports (where does Ana live *today*, for the marketing mailing?) are wrong.

Both answers are right for different questions. Dimension attributes change *slowly* (unlike facts, which arrive constantly), and how you handle the change is a **business decision** about which questions must keep returning stable answers. The classic names for the choices are **SCD types** (the numbering comes from Kimball):

| Type | Behaviour | History kept? | Typical use |
|---|---|---|---|
| **0** | Never change after first load | n/a | Birth date, original signup channel |
| **1** | Overwrite the old value | No | Typo fixes, attributes nobody analyses historically |
| **2** | Add a new row per version | Full | City, segment, price tier, sales territory |
| 3 | Add a "previous value" column | Only one step back | Rare; "old vs new region" comparisons |
| 6 | Hybrid of 1+2+3 | Full + current | Rare; see the vault note on advanced SCDs |

This lesson implements the two that cover most real needs: **Type 1 and Type 2**.
`,
    },
    {
      type: 'text',
      md: md`
## Type 1: overwrite

Type 1 is just an \`UPDATE\`:

\`\`\`sql
UPDATE dim_customer
SET email = 'ana.silva@example.com'
WHERE customer_id = 2;
\`\`\`

Choose it when the old value was **wrong** (a misspelled name) or **doesn't matter** (a marketing opt-in flag). It is simple, uses no extra storage and queries need no date logic.

Its danger is invisible: any *previously published* number grouped by that attribute changes retroactively. Never pick Type 1 for an attribute that appears in a report that must stay reproducible (finance, regulatory).

## Type 2: one row per version

Type 2 never updates the attribute in place. Each **version** of the customer is its own row with a validity window:

| customer_key | customer_id | city | valid_from | valid_to | is_current |
|---|---|---|---|---|---|
| 11 | 2 | Porto | 2024-01-01 | 2025-02-01 | false |
| 27 | 2 | Faro | 2025-02-01 | 9999-12-31 | true |

Design rules worth memorising:

1. **Surrogate key per version** (\`customer_key\`) — the fact table stores the *version's* key, so an old order automatically points at the Porto row.
2. **\`valid_from\` inclusive, \`valid_to\` exclusive** (a half-open interval \`[from, to)\`). The new version starts exactly where the old one ended, with no gap and no overlap, and "\`date >= valid_from AND date < valid_to\`" matches exactly one row.
3. **Open-ended current row** uses a far-future sentinel (\`9999-12-31\`) rather than \`NULL\`, so range comparisons need no special case. \`is_current\` is a convenience flag so "current state" queries are trivial.
4. **Only track attributes that matter.** If *any* column change creates a version, noisy columns (such as \`last_login\`) explode the dimension. Decide a list of tracked columns.

\`\`\`mermaid
flowchart LR
  S[("stg_customer<br/>today's extract")] --> C{Compare to current<br/>version}
  C -->|unchanged| N[Do nothing]
  C -->|changed| U["1. UPDATE old row<br/>valid_to = extract date<br/>is_current = false"]
  U --> I["2. INSERT new row<br/>valid_from = extract date<br/>valid_to = 9999-12-31<br/>is_current = true"]
  C -->|new customer| I
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-scd-which-type',
          prompt: 'The finance team must be able to reproduce last quarter\'s "revenue by sales territory" exactly, even though customers have since been reassigned to new territories. Which approach to the `territory` attribute fits?',
          options: ['SCD Type 0 on every column', 'SCD Type 1 (overwrite)', 'SCD Type 2 (versioned rows)', 'Delete and reload the dimension nightly'],
          answer: 2,
          explanation:
            'Only Type 2 preserves the territory that applied when each sale happened. Type 1 would restate old reports; a nightly delete-and-reload would lose history unless the history is stored elsewhere.',
          tags: ['scd', 'dimensional-modeling'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-scd-half-open',
          prompt: 'In a Type 2 dimension, using `valid_from` inclusive and `valid_to` exclusive means a given date matches at most one version of an entity.',
          answer: true,
          explanation:
            'With half-open intervals `[valid_from, valid_to)`, version A ends exactly where version B begins, so there is no instant covered by both. With inclusive-inclusive ranges an event exactly on the boundary could match two rows.',
          tags: ['scd', 'sql-dates'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## The Type 2 load, step by step

Each day the pipeline lands a snapshot of the source customers in a **staging table** (\`stg_customer\`). The load must be done in two statements, in this order:

**Step 1 — close changed versions.** Find current dimension rows whose tracked attributes differ from staging, and end them on the extract date:

\`\`\`sql
UPDATE dim_customer d
SET valid_to = s.extracted_on, is_current = false
FROM stg_customer s
WHERE d.customer_id = s.customer_id
  AND d.is_current
  AND (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment);
\`\`\`

\`IS DISTINCT FROM\` is the NULL-safe comparison: \`NULL <> 'x'\` is *unknown* (not true) in SQL, so a plain \`<>\` would silently miss changes to or from NULL. Comparing tuples with \`IS DISTINCT FROM\` handles every column at once.

**Step 2 — insert new current versions.** After step 1, every customer that changed has *no* current row, and so does every customer who is brand new. One statement covers both:

\`\`\`sql
INSERT INTO dim_customer (customer_id, city, segment, valid_from, valid_to, is_current)
SELECT s.customer_id, s.city, s.segment, s.extracted_on, DATE '9999-12-31', true
FROM stg_customer s
WHERE NOT EXISTS (
  SELECT 1 FROM dim_customer d
  WHERE d.customer_id = s.customer_id AND d.is_current
);
\`\`\`

### Idempotency and transactions

Run the pair again with the same staging data and **nothing happens**: step 1 finds no differences, step 2 finds everyone has a current row. That is **idempotency** — a pipeline can be retried safely after a crash. Run both steps inside one transaction (\`BEGIN; ... COMMIT;\`) so a failure between them cannot leave customers with no current row.

Other things a production job handles: customers **deleted** at the source (close the current row, or add a \`is_deleted\` flag), **late-arriving** changes (an update that happened last week arriving today, which would require splitting a historical version), and **hashing** the tracked columns into a \`row_hash\` so comparisons stay fast on wide dimensions. Tools such as dbt (\`snapshot\`) and \`MERGE\` automate this, but you should know what they do under the hood.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-scd2-load',
        title: 'Load a Type 2 customer dimension from a staging extract',
        difficulty: 'intermediate',
        tags: ['scd', 'sql-update', 'sql-insert', 'idempotency'],
        datasets: [],
        setup: scdSetup,
        prompt: md`
\`dim_customer\` is a Type 2 dimension (tracked columns: \`city\`, \`segment\`). \`stg_customer\` is today's extract (\`extracted_on = 2025-03-01\`):

- customer 1 is unchanged;
- customer 2 moved to Faro;
- customer 3 became a premium customer;
- customer 4 is new.

Write the SQL that performs the load:

1. close the current version of changed customers (\`valid_to = extracted_on\`, \`is_current = false\`);
2. insert new current versions (\`valid_from = extracted_on\`, \`valid_to = 9999-12-31\`, \`is_current = true\`) for changed **and** new customers.

Customer 1 must not get a new row. Finish with a \`SELECT\` of the dimension if you like.
`,
        starter: scdStarter,
        hints: [
          'Use `UPDATE ... FROM stg_customer s WHERE d.customer_id = s.customer_id AND d.is_current AND ...` to close rows.',
          'The change test: `(d.city, d.segment) IS DISTINCT FROM (s.city, s.segment)`.',
          'After the update, changed customers have no current row. Insert from staging `WHERE NOT EXISTS (SELECT 1 FROM dim_customer d WHERE d.customer_id = s.customer_id AND d.is_current)`.',
          'Insert `s.extracted_on` as valid_from, `DATE \'9999-12-31\'` as valid_to and `true` as is_current. Do not insert `customer_key`; it is generated.',
        ],
        solution: scdSolution,
        solutionExplanation: md`
The two statements encode the whole algorithm. The \`UPDATE\` only touches *current* rows that differ from the staged values (tuple \`IS DISTINCT FROM\`, NULL-safe), ending them on the extract date. The \`INSERT ... WHERE NOT EXISTS\` then adds a current version for everybody who now lacks one — customers 2 and 3 (just closed) and customer 4 (never existed) — and skips customer 1, who still has a current row.

Because the second statement is defined by *absence of a current row*, re-running the script is harmless: that is the idempotency property you want for retried pipeline runs.
`,
        checks: [
          { type: 'assert', name: 'Six rows after load (3 old + 2 new versions + 1 new customer)', query: 'SELECT count(*) = 6 FROM dim_customer' },
          { type: 'assert', name: 'Exactly one current row per customer', query: 'SELECT (SELECT count(*) FROM (SELECT customer_id FROM dim_customer WHERE is_current GROUP BY customer_id HAVING count(*) <> 1) x) = 0 AND (SELECT count(DISTINCT customer_id) FROM dim_customer WHERE is_current) = 4' },
          { type: 'assert', name: 'Unchanged customer 1 was left alone', query: 'SELECT count(*) = 1 FROM dim_customer WHERE customer_id = 1' },
          { type: 'assert', name: 'Old versions closed on the extract date', query: "SELECT count(*) = 2 FROM dim_customer WHERE NOT is_current AND valid_to = DATE '2025-03-01' AND customer_id IN (2, 3)" },
          { type: 'assert', name: 'New versions start where the old ones ended', query: "SELECT count(*) = 3 FROM dim_customer WHERE is_current AND valid_from = DATE '2025-03-01' AND valid_to = DATE '9999-12-31' AND customer_id IN (2, 3, 4)" },
          { type: 'assert', name: 'Customer 2 now lives in Faro', query: "SELECT city = 'Faro' FROM dim_customer WHERE customer_id = 2 AND is_current" },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Using a Type 2 dimension: current vs point-in-time

Two query styles, both common:

**Current state** — "where do customers live today?":

\`\`\`sql
SELECT customer_id, city FROM dim_customer WHERE is_current;
\`\`\`

**Point-in-time (as-of)** — "what was true when the order was placed?":

\`\`\`sql
SELECT o.order_id, o.order_date, d.city
FROM fact_orders o
JOIN dim_customer d
  ON d.customer_id = o.customer_id
 AND o.order_date >= d.valid_from
 AND o.order_date <  d.valid_to;
\`\`\`

Because the intervals are half-open and contiguous, each order matches exactly **one** version. In a mature warehouse you resolve this at **load time**: the fact stores the version's \`customer_key\`, found by this same range join while the fact is being built. Queries then use a plain equality join, and the history question is answered once.
`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Overlapping or gapped validity windows',
      md: md`
If the old row ends on 2025-02-01 and the new one starts on 2025-02-02, orders on 2025-02-01 match nothing and vanish from joins. Use the **same date** as the boundary with a half-open interval. If you use inclusive-inclusive ranges, a boundary event can match two rows and be double counted. Add an automated test: for each customer the windows must be contiguous and non-overlapping.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-scd2-asof-join',
        title: 'Point-in-time join: revenue by the city the customer lived in',
        difficulty: 'intermediate',
        tags: ['scd', 'sql-joins', 'sql-dates', 'point-in-time'],
        datasets: [],
        setup: asOfSetup,
        prompt: md`
\`dim_customer\` already holds full Type 2 history, and \`fact_orders\` has orders. Write one query that returns, **per city the customer lived in at the time of the order**, the number of orders and the total amount:

\`city, orders, revenue\`

ordered by \`city\`. (Ana, customer 2, moved from Porto to Faro on 2025-02-01; customer 3 moved from Madrid to Barcelona on 2024-11-15.)
`,
        starter: md`
SELECT d.city, count(*) AS orders, sum(o.amount) AS revenue
FROM fact_orders o
JOIN dim_customer d ON d.customer_id = o.customer_id
GROUP BY d.city
ORDER BY d.city;
`,
        hints: [
          'The starter joins on the business key only, so every order matches every version of its customer. Orders get duplicated!',
          'Add a date condition to the join so that exactly one version matches.',
          'Half-open interval: `o.order_date >= d.valid_from AND o.order_date < d.valid_to`.',
        ],
        solution: md`
SELECT d.city, count(*) AS orders, sum(o.amount) AS revenue
FROM fact_orders o
JOIN dim_customer d
  ON d.customer_id = o.customer_id
 AND o.order_date >= d.valid_from
 AND o.order_date <  d.valid_to
GROUP BY d.city
ORDER BY d.city;
`,
        solutionExplanation: md`
Without the date condition, a customer with two versions matches each order twice — the fan-out trap from the previous lesson. The range predicate picks the single version whose half-open window contains the order date, so December's order from Ana (102) is credited to Porto and March's (103) to Faro, and customer 3's two orders are split by the move on 2024-11-15.
`,
        checks: [
          {
            type: 'resultMatches',
            name: 'Revenue per as-of city is correct',
            ordered: true,
            expected: `SELECT city, count(*) AS orders, sum(amount) AS revenue FROM (
  SELECT o.order_id, o.amount,
         (SELECT d.city FROM dim_customer d WHERE d.customer_id = o.customer_id
            AND d.valid_from <= o.order_date AND o.order_date < d.valid_to) AS city
  FROM fact_orders o) t
GROUP BY city ORDER BY city`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Real-world application

At an e-commerce company the SCD2 customer dimension feeds cohort and territory reporting; the product dimension (price tier, category) is tracked because merchandising reorganises categories every season; the *sales rep → territory* mapping is the textbook case, because commissions are computed on the territory owner at the time of the sale.

In practice you rarely hand-write the two statements: \`dbt snapshot\` generates exactly this pattern (\`dbt_valid_from\`, \`dbt_valid_to\`), and cloud warehouses offer \`MERGE\`. But the *decisions* stay yours: which columns are tracked, what the sentinel end date is, how deletes and late arrivals behave, and how facts resolve to the right version. Document them next to the model.

**Cost note:** Type 2 dimensions grow with every change. A dimension with 50 million customers and a volatile tracked column can reach billions of rows, which is a sign you are tracking too many columns or that the volatile attribute belongs in a *mini-dimension* or in the fact table itself.
`,
    },
  ],
  commonMistakes: [
    'Using plain `<>` to detect changes, which misses changes to or from NULL — use `IS DISTINCT FROM`.',
    'Closing the old row but forgetting to insert the new version (the customer vanishes from "current" queries).',
    'Inserting new versions without first closing the old ones, leaving two current rows and fanning out every join.',
    'Tracking noisy columns (last_login, updated_at) as versioned attributes.',
    'Using inclusive end dates and creating overlap or gaps at the boundary.',
    'Joining facts to the dimension on the business key only, which duplicates rows for every historical version.',
  ],
  troubleshooting: [
    {
      problem: 'A customer has two rows with is_current = true.',
      fix: 'The load inserted a new version without closing the old one (or ran concurrently). Run steps 1 and 2 inside one transaction and add a uniqueness guard: `CREATE UNIQUE INDEX ON dim_customer (customer_id) WHERE is_current;`.',
    },
    {
      problem: 'Re-running the load creates duplicate versions.',
      fix: 'Step 2 must be conditional on "no current row exists" (or on the tracked attributes being different), never an unconditional insert from staging.',
    },
    {
      problem: 'Orders disappear after joining to the dimension.',
      fix: 'Your windows have a gap, or the order is dated before the first version. Check contiguity and use the earliest known date as the first row\'s `valid_from`.',
    },
  ],
  references: [
    { title: 'PostgreSQL: Comparison functions and operators (IS DISTINCT FROM)', url: 'https://www.postgresql.org/docs/current/functions-comparison.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: UPDATE ... FROM', url: 'https://www.postgresql.org/docs/current/sql-update.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: INSERT', url: 'https://www.postgresql.org/docs/current/sql-insert.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: Partial indexes', url: 'https://www.postgresql.org/docs/current/indexes-partial.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'dbt: Snapshots', url: 'https://docs.getdbt.com/docs/build/snapshots', publisher: 'dbt Labs' },
  ],
};

export default lesson;
