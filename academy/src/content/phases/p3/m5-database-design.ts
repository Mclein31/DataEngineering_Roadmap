import type { Module } from '../../types';
import { md } from './md';

const NET_LINE = 'oi.quantity * oi.unit_price * (1 - oi.discount)';

/**
 * Grading helper created in exercise setup: grader.rejects(stmt) runs one statement inside a
 * sub-transaction and returns true if the database refused it (constraint violation or any error).
 * Checks pair it with a "valid" control statement so a broken table can't pass by failing everything.
 */
const GRADER = `CREATE SCHEMA IF NOT EXISTS grader;
CREATE OR REPLACE FUNCTION grader.rejects(stmt text) RETURNS boolean LANGUAGE plpgsql AS $fn$
BEGIN
  EXECUTE stmt;
  RETURN false;
EXCEPTION WHEN others THEN
  RETURN true;
END
$fn$;`;

/** A flat "spreadsheet export" of order lines, consistent (no conflicting facts). */
const FLAT_CLEAN = `CREATE TABLE order_lines_flat (
  order_id       int  NOT NULL,
  order_date     date NOT NULL,
  customer_id    int  NOT NULL,
  customer_name  text NOT NULL,
  customer_email text,
  customer_city  text NOT NULL,
  sku            text NOT NULL,
  product_name   text NOT NULL,
  category       text NOT NULL,
  qty            int  NOT NULL,
  unit_price     numeric(10,2) NOT NULL
);
INSERT INTO order_lines_flat VALUES
 (5001, '2025-04-01', 11, 'Ana Costa',    'ana@example.com',   'Porto',   'EL-1003', 'USB-C Charger 65W',   'Electronics', 1, 39.90),
 (5001, '2025-04-01', 11, 'Ana Costa',    'ana@example.com',   'Porto',   'BK-2001', 'Data Pipelines 101',  'Books',       2, 10.00),
 (5002, '2025-04-02', 12, 'Ben Okoro',    'ben@example.com',   'Lagos',   'EL-1003', 'USB-C Charger 65W',   'Electronics', 1, 37.90),
 (5003, '2025-04-02', 11, 'Ana Costa',    'ana@example.com',   'Porto',   'HK-3004', 'Pour-Over Kettle',    'Home & Kitchen', 1, 42.00),
 (5004, '2025-04-03', 13, 'Chloe Martin', NULL,                'Lyon',    'BK-2001', 'Data Pipelines 101',  'Books',       1, 10.00),
 (5004, '2025-04-03', 13, 'Chloe Martin', NULL,                'Lyon',    'TY-5002', 'Wooden Puzzle',       'Toys & Games', 3, 12.50),
 (5005, '2025-04-04', 14, 'Dev Patel',    'dev@example.in',    'Pune',    'EL-1003', 'USB-C Charger 65W',   'Electronics', 2, 39.90),
 (5005, '2025-04-04', 14, 'Dev Patel',    'dev@example.in',    'Pune',    'HK-3004', 'Pour-Over Kettle',    'Home & Kitchen', 1, 40.00),
 (5006, '2025-04-05', 12, 'Ben Okoro',    'ben@example.com',   'Lagos',   'TY-5002', 'Wooden Puzzle',       'Toys & Games', 1, 12.50);`;

/** Same shape, but with the update anomalies a spreadsheet accumulates. */
const FLAT_DIRTY = `CREATE TABLE order_lines_flat (
  order_id int, order_date date, customer_id int, customer_name text, customer_email text,
  customer_city text, sku text, product_name text, category text, qty int, unit_price numeric(10,2)
);
INSERT INTO order_lines_flat VALUES
 (5001, '2025-04-01', 11, 'Ana Costa',    'ana@example.com',     'Porto',  'EL-1003', 'USB-C Charger 65W',  'Electronics', 1, 39.90),
 (5001, '2025-04-01', 11, 'Ana Costa',    'ana@example.com',     'Porto',  'BK-2001', 'Data Pipelines 101', 'Books',       2, 10.00),
 (5002, '2025-04-02', 12, 'Ben Okoro',    'ben@example.com',     'Lagos',  'EL-1003', 'USB-C Charger 65W',  'Electronics', 1, 37.90),
 (5003, '2025-04-09', 11, 'Ana Costa',    'ana.costa@work.example', 'Porto', 'HK-3004', 'Pour-Over Kettle', 'Home & Kitchen', 1, 42.00),
 (5004, '2025-04-03', 13, 'Chloe Martin', NULL,                  'Lyon',   'BK-2001', 'Data Pipelines 101', 'Books',       1, 10.00),
 (5005, '2025-04-04', 14, 'Dev Patel',    'dev@example.in',      'Pune',   'EL-1003', 'USB-C Charger 65W',  'Electronics', 2, 39.90),
 (5006, '2025-04-05', 12, 'Ben Okoro',    'ben@example.com',     'Abuja',  'TY-5002', 'Wooden Puzzle',      'Toys & Games', 1, 12.50),
 (5007, '2025-04-06', 15, 'Eve Smith',    'eve@example.co.uk',   'Leeds',  'TY-5002', 'Wooden Puzzle',      'Toys & Games', 2, 12.50),
 (5008, '2025-04-07', 15, 'Eve Smith',    'eve@example.co.uk',   'Leeds',  'BK-2001', 'Data Pipelines 101', 'Books',       1, 10.00),
 (5009, '2025-04-08', 13, 'Chloe Martin', 'chloe@example.fr',    'Lyon',   'HK-3004', 'Pour-Over Kettle',   'Home & Kitchen', 1, 42.00);`;

const LOSSLESS_FLAT_COLS =
  'order_id, order_date, customer_id, customer_name, customer_email, customer_city, sku, product_name, category, qty, unit_price';
const LOSSLESS_JOIN =
  'SELECT o.order_id, o.order_date, c.customer_id, c.name, c.email, c.city, p.sku, p.name, p.category, l.qty, l.unit_price FROM order_lines l JOIN orders o ON o.order_id = l.order_id JOIN customers c ON c.customer_id = o.customer_id JOIN products p ON p.sku = l.sku';

const m5: Module = {
  id: 'p3-m5-database-design',
  title: 'Database Design: Keys, Normalization, DDL/DML & Views',
  summary:
    'Design schemas that keep data correct: choose keys, model relationships, enforce rules with constraints, normalise from 1NF to BCNF (and know when to denormalise), write DDL and DML including idempotent upserts, and publish logic through views and materialised views.',
  objectives: [
    'Choose primary keys (natural vs surrogate) and model 1:1, 1:N and M:N relationships with foreign keys',
    'Enforce business rules with NOT NULL, UNIQUE, CHECK, foreign-key actions and partial unique indexes',
    'Recognise update, insert and delete anomalies and normalise a flat table to 3NF/BCNF without losing information',
    'Write DDL (CREATE/ALTER) and DML (INSERT/UPDATE/DELETE/UPSERT) that is safe to re-run',
    'Use views for stable interfaces and materialised views for expensive, refreshable results',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-keys-relationships-constraints',
      title: 'Keys, relationships and constraints',
      summary: 'Make the database itself refuse bad data — the cheapest data-quality tool you will ever use.',
      minutes: 70,
      objectives: [
        'Distinguish candidate, primary, natural, surrogate and composite keys',
        'Model 1:N, 1:1 and M:N relationships with foreign keys and junction tables',
        'Declare NOT NULL, UNIQUE, CHECK and DEFAULT constraints and foreign-key ON DELETE actions',
        'Use a partial unique index for conditional uniqueness rules',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why constraints are a data engineer's best friend

Every data team has a story like this: the dashboard showed revenue 3 % too high for a month because an ingestion bug inserted some orders twice. Or a customer had \`status = 'actve'\`. Or an order pointed at a product that had been deleted. Each of those bugs was **cheap to prevent and expensive to find**.

A relational database can enforce rules *at write time* — **constraints** — so bad rows never get in, no matter which application, script or colleague writes them. Code-level validation is good; database-level constraints are the last line of defence, and they also **document** the data model: anyone can read \`\\d orders\` and know what's guaranteed.

## Keys

A **key** is a set of columns whose values identify a row.

- **Candidate key** — any minimal set of columns that is unique for every row: in \`products\`, both \`product_id\` and \`sku\` are candidates.
- **Primary key (PK)** — the candidate you choose as *the* identifier. It is \`UNIQUE\` and \`NOT NULL\`, and other tables reference it. One per table.
- **Natural key** — a key with business meaning: a SKU, an ISO country code, an email, a VAT number.
- **Surrogate key** — a meaningless generated value: \`integer GENERATED ALWAYS AS IDENTITY\` or a \`uuid\`.
- **Composite key** — several columns together: \`order_items\` is identified by \`(order_id, line_no)\`.

**Natural or surrogate?** Natural keys change more often than people think (emails change, SKUs get re-coded after a merger, "unique" government ids get re-issued), and every foreign key that copied the old value must change too. The common professional pattern is:

> **Surrogate primary key** for references + a **UNIQUE constraint on the natural key** to prevent duplicates.

That is exactly how \`products\` is built: \`product_id\` is the PK, \`sku\` is \`UNIQUE NOT NULL\`. Composite natural keys remain great for **junction** and **line** tables, where the combination *is* the identity.

## Relationships and foreign keys

A **foreign key (FK)** says "this column's value must exist as a key in that table":

\`\`\`sql
CREATE TABLE orders (
  order_id    integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES customers (customer_id),
  order_ts    timestamptz NOT NULL DEFAULT now(),
  status      text NOT NULL DEFAULT 'placed'
              CHECK (status IN ('placed', 'shipped', 'delivered', 'cancelled', 'returned'))
);
\`\`\`

\`\`\`mermaid
erDiagram
  CUSTOMERS ||--o{ ORDERS : places
  ORDERS ||--|{ ORDER_ITEMS : contains
  PRODUCTS ||--o{ ORDER_ITEMS : "sold as"
  ORDERS ||--o{ PAYMENTS : "paid by"
  CUSTOMERS {
    int customer_id PK
    text email
  }
  ORDERS {
    int order_id PK
    int customer_id FK
  }
  ORDER_ITEMS {
    int order_id PK
    int line_no PK
    int product_id FK
  }
  PRODUCTS {
    int product_id PK
    text sku UK
  }
  PAYMENTS {
    int payment_id PK
    int order_id FK
  }
\`\`\`

- **One-to-many (1:N)**: the FK lives on the **many** side (\`orders.customer_id\`).
- **One-to-one (1:1)**: an FK that is also \`UNIQUE\` (e.g. \`customer_profiles.customer_id\`) — used to split rarely-used or sensitive columns into their own table.
- **Many-to-many (M:N)**: a product can be in many campaigns and a campaign has many products. Relational tables can't hold a list in a cell, so you add a **junction table** with two FKs and a composite PK:

\`\`\`sql
CREATE TABLE campaign_products (
  campaign_id  integer REFERENCES campaigns (campaign_id),
  product_id   integer REFERENCES products (product_id),
  discount_pct numeric(5,2) NOT NULL CHECK (discount_pct > 0 AND discount_pct <= 90),
  PRIMARY KEY (campaign_id, product_id)      -- a product appears once per campaign
);
\`\`\`

The junction table is also where attributes **of the relationship** live (the discount belongs to the product *in that campaign*, not to either side alone).
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-fk-side',
              prompt: 'Each order belongs to exactly one customer; a customer can have many orders. Where does the foreign key go?',
              options: [
                '`orders.customer_id` referencing `customers.customer_id`',
                '`customers.order_id` referencing `orders.order_id`',
                'A junction table `customer_orders(customer_id, order_id)`',
                'Both tables reference each other',
              ],
              answer: 0,
              explanation:
                'In a one-to-many relationship the "many" side stores the reference. customers.order_id could hold only one order per customer. A junction table is for many-to-many, and mutual references create a chicken-and-egg insert problem.',
              tags: ['data-modeling', 'sql-keys'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-surrogate-natural',
              prompt: 'When you use a surrogate primary key, you no longer need a UNIQUE constraint on the natural key.',
              answer: false,
              explanation:
                'A surrogate key is unique by construction, so nothing stops two rows with the same SKU or email getting two different ids — the duplicate-customer problem. Keep a UNIQUE constraint on the natural key.',
              tags: ['sql-keys', 'sql-constraints'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## The constraint toolbox

| Constraint | Guarantees | Example |
|---|---|---|
| \`NOT NULL\` | a value is always present | \`email text NOT NULL\` |
| \`UNIQUE\` | no two rows share the value(s) | \`UNIQUE (sku)\` |
| \`PRIMARY KEY\` | UNIQUE + NOT NULL, the row identity | \`PRIMARY KEY (order_id, line_no)\` |
| \`CHECK\` | a boolean rule per row | \`CHECK (ends_on >= starts_on)\` |
| \`FOREIGN KEY\` | the referenced row exists | \`REFERENCES orders (order_id)\` |
| \`DEFAULT\` | value used when the insert omits the column | \`DEFAULT now()\` |
| \`EXCLUDE\` | no two rows "conflict" by an operator (e.g. overlapping ranges) | room bookings |

Details that matter in practice:

- **UNIQUE and NULL**: by default NULLs are *distinct*, so a UNIQUE email column allows many NULLs. PostgreSQL 15+ supports \`UNIQUE NULLS NOT DISTINCT\` when one NULL should be the limit.
- **CHECK is per row.** It can't look at other rows ("at most one default address per customer") — that needs a **partial unique index**:

\`\`\`sql
CREATE UNIQUE INDEX one_default_address_per_customer
  ON customer_addresses (customer_id)
  WHERE is_default;                  -- uniqueness applies only to rows where is_default is true
\`\`\`

- **Name your constraints** (\`CONSTRAINT campaigns_dates_ok CHECK (…)\`) so error messages and migrations are readable.

### What happens on DELETE?

A foreign key also decides what happens to child rows when the parent is deleted (or its key updated):

| Action | Effect on child rows | Use it for |
|---|---|---|
| \`NO ACTION\` / \`RESTRICT\` (default) | the delete is **refused** while children exist | business records: you can't delete a customer with orders |
| \`CASCADE\` | children are **deleted too** | parts that can't exist alone: a customer's saved addresses, an order's lines |
| \`SET NULL\` / \`SET DEFAULT\` | the child's FK is cleared | optional links: a ticket's assigned agent leaves the company |

Use \`CASCADE\` deliberately: one \`DELETE FROM customers\` can silently remove thousands of rows. Also remember that PostgreSQL does **not** automatically index the FK column on the child side — add an index on \`orders(customer_id)\` yourself, or every parent delete/update scans the child table (Module 6).
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-check-cross-row',
              prompt: 'Which rule can a CHECK constraint enforce on its own?',
              options: [
                '`quantity > 0` on each order line',
                'At most one default address per customer',
                'An order\'s customer must exist in customers',
                'No two campaigns may share a code',
              ],
              answer: 0,
              explanation:
                'CHECK evaluates one row at a time, so a per-row rule like quantity > 0 fits. "One default per customer" needs a partial unique index, "customer must exist" is a foreign key, and "no two codes" is a UNIQUE constraint — all of them compare rows with other rows.',
              tags: ['sql-constraints'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-on-delete-default',
              prompt: 'A foreign key was declared as plain `REFERENCES customers (customer_id)`. What happens when you delete a customer who still has orders?',
              options: [
                'The DELETE fails with a foreign-key violation',
                'The customer\'s orders are deleted too',
                'The orders keep the customer_id, now pointing at nothing',
                'The orders\' customer_id is set to NULL',
              ],
              answer: 0,
              explanation:
                'The default action is NO ACTION, which refuses to delete a parent row that children still reference. CASCADE and SET NULL must be requested explicitly, and an enforced foreign key never leaves dangling references.',
              tags: ['sql-constraints'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-mn-campaigns',
            title: 'Model marketing campaigns (M:N)',
            prompt: md`Marketing wants to run discount **campaigns** on sets of **products** (the existing \`products\` table). Create:

1. **campaigns** — \`campaign_id\` integer primary key generated automatically (\`GENERATED ALWAYS AS IDENTITY\` or \`BY DEFAULT\`), \`code\` text **unique** and **not null**, \`starts_on\` date not null, \`ends_on\` date not null, and a CHECK that \`ends_on >= starts_on\`.
2. **campaign_products** — \`campaign_id\` (FK → campaigns), \`product_id\` (FK → products), \`discount_pct\` numeric(5,2) not null with a CHECK that it is **greater than 0 and at most 90**, and a **composite primary key** \`(campaign_id, product_id)\`.

The checks insert test rows to prove each rule is enforced.`,
            starter: `CREATE TABLE campaigns (
  campaign_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        text,
  starts_on   date,
  ends_on     date
);

-- Now add the missing rules to campaigns and create campaign_products.`,
            hints: [
              'code needs NOT NULL and UNIQUE; the dates need NOT NULL; add CHECK (ends_on >= starts_on).',
              'campaign_products: campaign_id integer REFERENCES campaigns (campaign_id), product_id integer REFERENCES products (product_id).',
              'discount_pct numeric(5,2) NOT NULL CHECK (discount_pct > 0 AND discount_pct <= 90), PRIMARY KEY (campaign_id, product_id)',
            ],
            solution: `CREATE TABLE campaigns (
  campaign_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        text NOT NULL UNIQUE,
  starts_on   date NOT NULL,
  ends_on     date NOT NULL,
  CONSTRAINT campaigns_dates_ok CHECK (ends_on >= starts_on)
);

CREATE TABLE campaign_products (
  campaign_id  integer NOT NULL REFERENCES campaigns (campaign_id),
  product_id   integer NOT NULL REFERENCES products (product_id),
  discount_pct numeric(5,2) NOT NULL
               CONSTRAINT campaign_products_discount_ok CHECK (discount_pct > 0 AND discount_pct <= 90),
  PRIMARY KEY (campaign_id, product_id)
);`,
            solutionExplanation: md`\`campaigns\` gets a surrogate identity key plus a UNIQUE natural key (\`code\`), so marketing can't create "BLACKFRIDAY" twice. The CHECK constraint stops impossible date ranges. \`campaign_products\` is the junction table: two foreign keys make orphan links impossible, the composite PK prevents listing a product twice in one campaign, and the discount — an attribute of the *relationship* — lives here with its own range check.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: GRADER,
            checks: [
              {
                type: 'assert',
                name: 'A valid campaign can be inserted without giving an id',
                query: "SELECT NOT grader.rejects($$INSERT INTO campaigns (code, starts_on, ends_on) VALUES ('SPRING25', '2025-03-01', '2025-03-31')$$)",
              },
              {
                type: 'assert',
                name: 'Campaign codes are unique and required',
                query:
                  "SELECT grader.rejects($$INSERT INTO campaigns (code, starts_on, ends_on) VALUES ('SPRING25', '2025-04-01', '2025-04-30')$$) AND grader.rejects($$INSERT INTO campaigns (code, starts_on, ends_on) VALUES (NULL, '2025-04-01', '2025-04-30')$$)",
              },
              {
                type: 'assert',
                name: 'ends_on before starts_on is rejected',
                query: "SELECT grader.rejects($$INSERT INTO campaigns (code, starts_on, ends_on) VALUES ('BACKWARDS', '2025-05-31', '2025-05-01')$$)",
              },
              {
                type: 'assert',
                name: 'campaign_products has a two-column primary key and two foreign keys',
                query:
                  "SELECT (SELECT array_length(conkey, 1) FROM pg_constraint WHERE conrelid = 'campaign_products'::regclass AND contype = 'p') = 2 AND (SELECT count(*) FROM pg_constraint WHERE conrelid = 'campaign_products'::regclass AND contype = 'f') = 2",
              },
              {
                type: 'assert',
                name: 'Discounts must be > 0 and <= 90; unknown products are refused',
                query:
                  "SELECT NOT grader.rejects($$WITH c AS (INSERT INTO campaigns (code, starts_on, ends_on) VALUES ('CHK1', '2025-06-01', '2025-06-30') RETURNING campaign_id) INSERT INTO campaign_products (campaign_id, product_id, discount_pct) SELECT campaign_id, (SELECT min(product_id) FROM products), 20 FROM c$$) AND grader.rejects($$WITH c AS (INSERT INTO campaigns (code, starts_on, ends_on) VALUES ('CHK2', '2025-06-01', '2025-06-30') RETURNING campaign_id) INSERT INTO campaign_products (campaign_id, product_id, discount_pct) SELECT campaign_id, (SELECT min(product_id) FROM products), 95 FROM c$$) AND grader.rejects($$WITH c AS (INSERT INTO campaigns (code, starts_on, ends_on) VALUES ('CHK3', '2025-06-01', '2025-06-30') RETURNING campaign_id) INSERT INTO campaign_products (campaign_id, product_id, discount_pct) SELECT campaign_id, 999999, 10 FROM c$$)",
              },
            ],
            tags: ['sql-constraints', 'sql-keys', 'data-modeling', 'sql-ddl'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-customer-addresses',
            title: 'Saved addresses with cascade and one default',
            prompt: md`Customers can save several delivery addresses, and at most **one** of them may be the default. Create **customer_addresses** with:

- \`address_id\` integer identity primary key,
- \`customer_id\` integer **not null**, FK → \`customers\`, and **ON DELETE CASCADE** (deleting a customer removes their saved addresses),
- \`line1\` text not null, \`city\` text not null,
- \`is_default\` boolean not null, default \`false\`.

Then enforce "at most one default address per customer" with a **partial unique index**. Several non-default addresses per customer must remain possible.`,
            starter: `CREATE TABLE customer_addresses (
  address_id  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id integer REFERENCES customers (customer_id),
  line1       text NOT NULL,
  city        text NOT NULL,
  is_default  boolean NOT NULL DEFAULT false
);`,
            hints: [
              'customer_id needs NOT NULL and the FK needs ON DELETE CASCADE.',
              'A CHECK constraint cannot compare rows; a UNIQUE index with a WHERE clause can.',
              'CREATE UNIQUE INDEX one_default_address ON customer_addresses (customer_id) WHERE is_default;',
            ],
            solution: `CREATE TABLE customer_addresses (
  address_id  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES customers (customer_id) ON DELETE CASCADE,
  line1       text NOT NULL,
  city        text NOT NULL,
  is_default  boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX one_default_address
  ON customer_addresses (customer_id)
  WHERE is_default;`,
            solutionExplanation: md`\`ON DELETE CASCADE\` fits because an address has no meaning without its customer (unlike orders, which must survive for accounting — that FK keeps the default NO ACTION). The partial unique index only indexes rows where \`is_default\` is true, so uniqueness of \`customer_id\` is enforced among default addresses only: a second default is refused, any number of non-default addresses is fine. Switching the default is then an update of two rows, ideally in one transaction (Module 6).`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: GRADER,
            checks: [
              {
                type: 'assert',
                name: 'Foreign key to customers uses ON DELETE CASCADE',
                query: "SELECT confdeltype = 'c' FROM pg_constraint WHERE conrelid = 'customer_addresses'::regclass AND contype = 'f'",
              },
              {
                type: 'assert',
                name: 'customer_id is required',
                query: "SELECT grader.rejects($$INSERT INTO customer_addresses (customer_id, line1, city) VALUES (NULL, 'Rua A 1', 'Porto')$$)",
              },
              {
                type: 'assert',
                name: 'Several non-default addresses are allowed',
                query:
                  "SELECT NOT grader.rejects($$INSERT INTO customer_addresses (customer_id, line1, city) VALUES ((SELECT min(customer_id) FROM customers), 'Rua A 1', 'Porto'), ((SELECT min(customer_id) FROM customers), 'Rua B 2', 'Porto')$$)",
              },
              {
                type: 'assert',
                name: 'One default address is accepted, a second one is refused',
                query:
                  "SELECT NOT grader.rejects($$INSERT INTO customer_addresses (customer_id, line1, city, is_default) VALUES ((SELECT max(customer_id) FROM customers), 'Main St 1', 'Leeds', true)$$) AND grader.rejects($$INSERT INTO customer_addresses (customer_id, line1, city, is_default) VALUES ((SELECT max(customer_id) FROM customers), 'High St 9', 'Leeds', true)$$)",
              },
            ],
            tags: ['sql-constraints', 'sql-indexes', 'sql-ddl'],
          },
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Constraints in analytical warehouses',
          md: md`Snowflake, BigQuery and Redshift let you *declare* primary and foreign keys but mostly **don't enforce** them (they're hints for the optimiser and BI tools). That's why analytics teams add explicit tests — dbt's \`unique\`, \`not_null\` and \`relationships\` tests are exactly PK, NOT NULL and FK checks run after each load. In PostgreSQL you get enforcement for free: use it.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

An e-commerce company's order service writes to PostgreSQL; the data team replicates it into a warehouse every hour. Constraints in the source database mean the data team can **trust** that every \`order_items.order_id\` exists, every status is one of five values, and no SKU appears twice — and their models can skip defensive code for those cases. When a source *doesn't* enforce something (a CSV feed, a NoSQL store, a warehouse table), the team re-creates the same guarantees as **data tests** in the pipeline.

Typical design review questions you'll now be able to ask: *What is the natural key, and is it enforced? What happens to child rows on delete? Which columns can be NULL, and what would NULL mean? Is there an index on every foreign key that's used for joins or parent deletes?*
`,
        },
      ],
      commonMistakes: [
        'Using a surrogate primary key without a UNIQUE constraint on the natural key, allowing silent duplicates.',
        'Using email or name as a primary key that other tables copy — painful when it changes.',
        'Storing lists in a column ("EL-1003,BK-2001") instead of a junction table.',
        'Adding ON DELETE CASCADE to business records (orders, payments) that must survive.',
        'Trying to express cross-row rules ("one default per customer") with CHECK instead of a partial unique index.',
        'Forgetting that UNIQUE allows multiple NULLs unless NULLS NOT DISTINCT is used.',
        'Not indexing foreign-key columns on the child side.',
      ],
      troubleshooting: [
        { problem: 'ERROR: insert or update on table "orders" violates foreign key constraint', fix: 'The referenced parent row does not exist (yet). Insert parents first, or load in dependency order; check for typos in the key value.' },
        { problem: 'ERROR: update or delete on table "customers" violates foreign key constraint … on table "orders"', fix: 'Child rows still reference the parent. Delete or re-point the children first, or reconsider whether the FK should CASCADE or SET NULL.' },
        { problem: 'ERROR: there is no unique constraint matching given keys for referenced table', fix: 'A foreign key must reference a PRIMARY KEY or UNIQUE column (set). Add the UNIQUE constraint on the referenced column first.' },
        { problem: 'ERROR: cannot insert a non-DEFAULT value into column "campaign_id"', fix: 'The column is GENERATED ALWAYS AS IDENTITY. Omit it from the INSERT, or use OVERRIDING SYSTEM VALUE for deliberate data migrations.' },
      ],
      references: [
        { title: 'PostgreSQL: Constraints', url: 'https://www.postgresql.org/docs/current/ddl-constraints.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Identity Columns', url: 'https://www.postgresql.org/docs/current/ddl-identity-columns.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Partial Indexes', url: 'https://www.postgresql.org/docs/current/indexes-partial.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'dbt: Data tests (unique, not_null, relationships)', url: 'https://docs.getdbt.com/docs/build/data-tests', publisher: 'dbt Labs' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-normalization',
      title: 'Normalization from 1NF to BCNF — and when to denormalize',
      summary: 'Remove the redundancy that causes anomalies, prove the decomposition is lossless, then make informed trade-offs for analytics.',
      minutes: 85,
      objectives: [
        'Identify update, insert and delete anomalies in a flat table',
        'Express design rules as functional dependencies',
        'Apply 1NF, 2NF, 3NF and BCNF with worked decompositions',
        'Verify that a decomposition is lossless by joining it back',
        'Explain why and when analytical models deliberately denormalize',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The problem: one big spreadsheet

Data often arrives flat. Here's an export of order lines a finance team maintained in a spreadsheet:

| order_id | order_date | customer_id | customer_name | customer_email | customer_city | sku | product_name | qty | unit_price |
|---|---|---|---|---|---|---|---|---|---|
| 5001 | 2025-04-01 | 11 | Ana Costa | ana@example.com | Porto | EL-1003 | USB-C Charger 65W | 1 | 39.90 |
| 5001 | 2025-04-01 | 11 | Ana Costa | ana@example.com | Porto | BK-2001 | Data Pipelines 101 | 2 | 10.00 |
| 5003 | 2025-04-09 | 11 | Ana Costa | **ana.costa@work.example** | Porto | HK-3004 | Pour-Over Kettle | 1 | 42.00 |

It's convenient to read, but the same facts are stored many times — Ana's name and city on every line she ever bought. Redundancy causes three kinds of **anomalies**:

- **Update anomaly** — Ana changes her email; someone updates one row but not the others. Now the data contradicts itself: which email is right? (Row 3 above.)
- **Insert anomaly** — you can't record a new product until somebody orders it, because every row needs an order.
- **Delete anomaly** — deleting order 5003 (say, a test order) also deletes the only record that the Pour-Over Kettle exists.

**Normalization** is a systematic way to split a table so that **each fact is stored exactly once**. It was formalised by Edgar F. Codd in the 1970s and is still how operational (OLTP) databases are designed.

## Functional dependencies: the language of normalization

A **functional dependency** \`X → Y\` means "if two rows agree on X, they must agree on Y" — X *determines* Y. Writing them down is how you discover the real structure of the data:

- \`customer_id → customer_name, customer_email, customer_city\`
- \`sku → product_name, category\`
- \`order_id → order_date, customer_id\`
- \`(order_id, sku) → qty, unit_price\`

Note the last one: \`unit_price\` depends on the **order line**, not just the product — it is the price *at the time of sale* (the Charger sold for 39.90 and 37.90). Treating it as a product attribute would rewrite history whenever the price changes. Deciding dependencies is a **business question**, not a mechanical one: always ask "can this value differ between two rows that share X?".

The flat table's key is \`(order_id, sku)\`: those two columns together determine everything else.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-fd-violations',
            title: 'Find the update anomalies',
            prompt: md`The finance spreadsheet has been loaded into \`order_lines_flat\`. If the data respected \`customer_id → customer_email, customer_city\`, every customer would have exactly one email and one city across all their rows. Return the **customer_id** of every customer whose rows disagree on **email or city**.

Treat a NULL email and a real email as a disagreement too (it's the same customer, one row just lost the value). The starter only compares non-NULL emails.`,
            starter: `SELECT customer_id
FROM order_lines_flat
GROUP BY customer_id
HAVING count(DISTINCT customer_email) > 1;`,
            hints: [
              'count(DISTINCT x) ignores NULLs, so NULL vs "chloe@example.fr" counts as one value.',
              'Also check the city: OR count(DISTINCT customer_city) > 1.',
              "One way to count NULL as a value: count(DISTINCT coalesce(customer_email, '<null>')) > 1.",
            ],
            solution: `SELECT customer_id
FROM order_lines_flat
GROUP BY customer_id
HAVING count(DISTINCT coalesce(customer_email, '<null>')) > 1
    OR count(DISTINCT customer_city) > 1;`,
            solutionExplanation: md`Grouping by the determinant (\`customer_id\`) and counting distinct values of each dependent column is the standard SQL test for a functional dependency: any group with more than one value is a violation. Three customers break the rule — Ana (two emails), Ben (two cities) and Chloe (NULL vs an email). The same query shape is how you profile a raw source before deciding what its keys really are.`,
            difficulty: 'intermediate',
            datasets: [],
            setup: FLAT_DIRTY,
            checks: [
              {
                type: 'resultMatches',
                name: 'Customers with conflicting email or city',
                expected:
                  'SELECT DISTINCT a.customer_id FROM order_lines_flat a JOIN order_lines_flat b ON a.customer_id = b.customer_id AND (a.customer_email IS DISTINCT FROM b.customer_email OR a.customer_city IS DISTINCT FROM b.customer_city)',
              },
            ],
            tags: ['data-modeling', 'normalization', 'data-quality'],
          },
        },
        {
          type: 'text',
          md: md`
## The normal forms, step by step

### First normal form (1NF): atomic values, no repeating groups

Each column holds **one value** of one type, and each row is identified by a key. Violations look like:

- a list in a cell: \`skus = 'EL-1003,BK-2001'\`
- repeating columns: \`phone1, phone2, phone3\`
- mixed values: \`size = '42 / L'\`

Fix: one row per value (our flat table already has one row per order line) or a child table (\`customer_phones(customer_id, phone)\`). 1NF is what makes \`WHERE sku = 'EL-1003'\` and joins possible at all.

### Second normal form (2NF): no partial dependencies

Applies when the key is **composite**. Every non-key column must depend on the **whole** key, not part of it. In the flat table (key \`(order_id, sku)\`):

- \`qty\`, \`unit_price\` depend on the whole key ✔
- \`order_date\`, \`customer_*\` depend only on \`order_id\` ✘ (partial)
- \`product_name\`, \`category\` depend only on \`sku\` ✘ (partial)

Decompose by moving each partial dependency into its own table:

\`\`\`text
order_lines(order_id, sku, qty, unit_price)                PK (order_id, sku)
orders_wide(order_id, order_date, customer_id, customer_name, customer_email, customer_city)
products(sku, product_name, category)
\`\`\`

### Third normal form (3NF): no transitive dependencies

A non-key column must not depend on **another non-key column**. In \`orders_wide\`: \`order_id → customer_id → customer_email\`. The email depends on the order only *through* the customer — a **transitive** dependency, and the source of Ana's two emails. Split it out:

\`\`\`text
orders(order_id, order_date, customer_id → customers)
customers(customer_id, name, email, city)
\`\`\`

The memorable summary (Bill Kent): every non-key attribute must provide a fact about **the key, the whole key, and nothing but the key**.

\`\`\`mermaid
erDiagram
  CUSTOMERS ||--o{ ORDERS : places
  ORDERS ||--|{ ORDER_LINES : has
  PRODUCTS ||--o{ ORDER_LINES : "appears in"
  CUSTOMERS {
    int customer_id PK
    text name
    text email
    text city
  }
  ORDERS {
    int order_id PK
    date order_date
    int customer_id FK
  }
  ORDER_LINES {
    int order_id PK
    text sku PK
    int qty
    numeric unit_price
  }
  PRODUCTS {
    text sku PK
    text name
    text category
  }
\`\`\`

### Boyce–Codd normal form (BCNF): every determinant is a key

3NF has a loophole when a table has **overlapping candidate keys**. Classic example — tutoring:

| student | subject | tutor |
|---|---|---|
| Ana | SQL | Rui |
| Ben | SQL | Rui |
| Ana | Python | Mia |

Rules: a student has one tutor per subject \`(student, subject) → tutor\`, and each tutor teaches only one subject \`tutor → subject\`. Candidate keys: \`(student, subject)\` and \`(student, tutor)\`. The table is in 3NF (subject is part of a key, so the transitive rule doesn't fire), yet "Rui teaches SQL" is stored twice — an update anomaly. **BCNF** requires that *every* determinant (left side of an FD) is a candidate key; \`tutor\` isn't, so decompose into \`tutors(tutor PK, subject)\` and \`tutoring(student, tutor)\`. The price: the rule "one tutor per student per subject" now spans two tables and can't be a simple constraint. BCNF vs 3NF is a trade-off between **redundancy** and **dependency preservation**; most practical schemas aim for 3NF and fix BCNF violations when they hurt.

### Lossless decomposition

A decomposition is only valid if **joining the pieces back reproduces exactly the original rows** — no rows lost, none invented. It's guaranteed when each split is made on a key (the common column is a key of one of the pieces). In SQL you can *prove* it: \`original EXCEPT rejoined\` and \`rejoined EXCEPT original\` must both be empty.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-2nf-partial',
              prompt: 'Table `enrolment(student_id, course_id, grade, course_title)` has key `(student_id, course_id)`. Which normal form does `course_title` violate, and why?',
              options: [
                '2NF — course_title depends on only part of the key (course_id)',
                '1NF — course_title is not atomic',
                '3NF — course_title depends on grade',
                'BCNF only — the table is otherwise perfect',
              ],
              answer: 0,
              explanation:
                'course_id → course_title is a partial dependency on the composite key: a 2NF violation. The title is atomic (1NF is fine), it does not depend on grade, and since 2NF already fails, 3NF and BCNF fail too.',
              tags: ['normalization'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-price-on-line',
              prompt: 'In a normalized order schema, `unit_price` belongs only in `products`, and order lines should look it up by joining.',
              answer: false,
              explanation:
                'The price paid is a fact about the sale (it can differ from today\'s list price and between orders), so it belongs on the order line. products may additionally hold the current list price — a different fact.',
              tags: ['normalization', 'data-modeling'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-normalize-3nf',
            title: 'Decompose the spreadsheet into 3NF',
            prompt: md`\`order_lines_flat\` (clean version, no conflicts) must become a proper schema. Create and fill these four tables **with exactly these names and columns**:

| table | columns | key |
|---|---|---|
| **customers** | customer_id int, name text, email text, city text | PK customer_id |
| **products** | sku text, name text, category text | PK sku |
| **orders** | order_id int, customer_id int (FK → customers), order_date date | PK order_id |
| **order_lines** | order_id int (FK → orders), sku text (FK → products), qty int, unit_price numeric(10,2) | PK (order_id, sku) |

Fill them from \`order_lines_flat\` with \`INSERT … SELECT DISTINCT\`, parents before children. The checks verify keys, row counts, and that joining the four tables back reproduces the flat table **exactly** (a lossless decomposition).`,
            starter: `CREATE TABLE customers (
  customer_id int PRIMARY KEY,
  name        text NOT NULL,
  email       text,
  city        text NOT NULL
);

INSERT INTO customers (customer_id, name, email, city)
SELECT DISTINCT customer_id, customer_name, customer_email, customer_city
FROM order_lines_flat;

-- Your turn: products, orders and order_lines (with their keys), filled from order_lines_flat.`,
            hints: [
              'products: CREATE TABLE products (sku text PRIMARY KEY, name text NOT NULL, category text NOT NULL); INSERT … SELECT DISTINCT sku, product_name, category …',
              'orders: order_id int PRIMARY KEY, customer_id int NOT NULL REFERENCES customers, order_date date NOT NULL; fill with SELECT DISTINCT order_id, customer_id, order_date.',
              'order_lines: order_id int REFERENCES orders, sku text REFERENCES products, qty int NOT NULL, unit_price numeric(10,2) NOT NULL, PRIMARY KEY (order_id, sku); fill with SELECT order_id, sku, qty, unit_price FROM order_lines_flat.',
            ],
            solution: `CREATE TABLE customers (
  customer_id int PRIMARY KEY,
  name        text NOT NULL,
  email       text,
  city        text NOT NULL
);
CREATE TABLE products (
  sku      text PRIMARY KEY,
  name     text NOT NULL,
  category text NOT NULL
);
CREATE TABLE orders (
  order_id    int PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers (customer_id),
  order_date  date NOT NULL
);
CREATE TABLE order_lines (
  order_id   int NOT NULL REFERENCES orders (order_id),
  sku        text NOT NULL REFERENCES products (sku),
  qty        int NOT NULL,
  unit_price numeric(10,2) NOT NULL,
  PRIMARY KEY (order_id, sku)
);

INSERT INTO customers (customer_id, name, email, city)
SELECT DISTINCT customer_id, customer_name, customer_email, customer_city FROM order_lines_flat;

INSERT INTO products (sku, name, category)
SELECT DISTINCT sku, product_name, category FROM order_lines_flat;

INSERT INTO orders (order_id, customer_id, order_date)
SELECT DISTINCT order_id, customer_id, order_date FROM order_lines_flat;

INSERT INTO order_lines (order_id, sku, qty, unit_price)
SELECT order_id, sku, qty, unit_price FROM order_lines_flat;`,
            solutionExplanation: md`Each table stores one kind of fact: who the customer is, what the product is, who placed which order when, and what was bought at which price. \`SELECT DISTINCT\` collapses the repeated facts; if the source had conflicts (like the dirty version earlier), the PRIMARY KEY on customers would **reject** the load — the anomaly becomes a loud error instead of silent bad data. Every split was made on a key, so joining back reproduces the original exactly, which the checks prove with \`EXCEPT\` in both directions.`,
            difficulty: 'advanced',
            datasets: [],
            setup: FLAT_CLEAN,
            checks: [
              {
                type: 'assert',
                name: 'All four tables have a primary key',
                query:
                  "SELECT count(*) = 4 FROM pg_constraint WHERE contype = 'p' AND conrelid IN ('customers'::regclass, 'products'::regclass, 'orders'::regclass, 'order_lines'::regclass)",
              },
              {
                type: 'assert',
                name: 'order_lines has a 2-column key; orders and order_lines have 3 foreign keys in total',
                query:
                  "SELECT (SELECT array_length(conkey, 1) FROM pg_constraint WHERE conrelid = 'order_lines'::regclass AND contype = 'p') = 2 AND (SELECT count(*) FROM pg_constraint WHERE contype = 'f' AND conrelid IN ('orders'::regclass, 'order_lines'::regclass)) = 3",
              },
              {
                type: 'assert',
                name: 'Each fact stored once (row counts)',
                query:
                  'SELECT (SELECT count(*) FROM customers) = (SELECT count(DISTINCT customer_id) FROM order_lines_flat) AND (SELECT count(*) FROM products) = (SELECT count(DISTINCT sku) FROM order_lines_flat) AND (SELECT count(*) FROM orders) = (SELECT count(DISTINCT order_id) FROM order_lines_flat) AND (SELECT count(*) FROM order_lines) = (SELECT count(*) FROM order_lines_flat)',
              },
              {
                type: 'assert',
                name: 'Joining the tables back reproduces the flat table exactly',
                query: `SELECT NOT EXISTS (SELECT ${LOSSLESS_FLAT_COLS} FROM order_lines_flat EXCEPT ${LOSSLESS_JOIN}) AND NOT EXISTS (${LOSSLESS_JOIN} EXCEPT SELECT ${LOSSLESS_FLAT_COLS} FROM order_lines_flat)`,
              },
            ],
            tags: ['normalization', 'data-modeling', 'sql-ddl', 'sql-dml'],
          },
        },
        {
          type: 'text',
          md: md`
## Denormalization: breaking the rules on purpose

Normalization optimises for **correct writes**: each fact once, no anomalies. Analytics optimises for **fast, simple reads** over huge histories, and there joins across many tables are expensive and hard for business users. So analytical models deliberately **denormalize**:

| | Normalized (3NF) | Denormalized (star schema / wide table) |
|---|---|---|
| Typical system | OLTP: the shop's order service | OLAP: the warehouse, dashboards |
| Writes | many small, concurrent | big batch loads |
| Redundancy | none | intentional (customer city copied into a dimension, totals pre-computed) |
| Who keeps copies consistent? | the schema itself | the **pipeline** that rebuilds the tables |
| Queries | many joins | few joins, simple GROUP BYs |

Common denormalizations:

- **Star schema** (Phase 4): a central *fact* table (order lines with measures) surrounded by *dimension* tables (customer, product, date) that are deliberately wide.
- **Pre-aggregated tables / materialised views**: daily revenue per category, refreshed by the pipeline.
- **Copied attributes**: \`order_lines.product_name_at_sale\` — sometimes a copy is *historically correct* rather than redundant.
- **One big table (OBT)**: everything flattened for a specific dashboard or ML feature set.

The rule: **normalize the system of record; denormalize derived data that a pipeline can rebuild from it.** If a denormalized table can drift and nothing rebuilds or tests it, you've recreated the spreadsheet.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-bcnf-tutor',
              prompt:
                'In `tutoring(student, subject, tutor)` each tutor teaches exactly one subject (`tutor → subject`), and a student has one tutor per subject. Why is the table not in BCNF?',
              options: [
                '`tutor` determines `subject` but is not a candidate key',
                'It has a composite key',
                '`subject` is not atomic',
                'It has no primary key',
              ],
              answer: 0,
              explanation:
                'BCNF requires every determinant to be a candidate key. tutor alone does not identify a row (a tutor has many students), yet it determines subject, so "Rui teaches SQL" is repeated. Composite keys are allowed in every normal form, and the values are atomic.',
              tags: ['normalization'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-star-denorm',
              prompt: 'A star schema in a data warehouse is deliberately denormalized so that analytical queries need fewer joins.',
              answer: true,
              explanation:
                'Dimension tables are kept wide (e.g. a product dimension carries category and brand) to make reporting queries simple and fast. Consistency is maintained by the pipeline that rebuilds them from normalized sources.',
              tags: ['data-modeling'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: '"Normalization is slow, so we skip it"',
          md: md`Joining a handful of well-indexed tables on primary keys is fast in PostgreSQL — milliseconds for typical OLTP queries. Skipping normalization in an operational database trades a non-problem (joins) for a real one (contradictory data). Denormalize where **measurements** show reads are the bottleneck, and usually in a separate analytical layer.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

A data engineer is regularly handed flat files — supplier price lists, CRM exports, survey results — and asked to "put this in the database". The professional workflow mirrors this lesson:

1. **Profile** candidate keys and dependencies with \`GROUP BY … HAVING count(DISTINCT …) > 1\` (the first exercise).
2. **Report** violations to the data owner: which customers have two emails? Which is right?
3. **Design** 3NF tables with keys and constraints for the cleaned data.
4. **Load** parents before children with \`INSERT … SELECT DISTINCT\`, letting constraints reject anything inconsistent.
5. **Prove** the load is lossless with \`EXCEPT\` both ways (or row counts and checksums).
6. **Build** denormalized, analytics-friendly models on top — views now, a star schema in Phase 4.
`,
        },
      ],
      commonMistakes: [
        'Treating price-at-sale as a product attribute, so historical revenue changes when list prices change.',
        'Deriving functional dependencies from today\'s sample data rather than from business rules.',
        'Splitting tables on non-key columns, producing a lossy decomposition that invents rows on re-join.',
        'Denormalizing the system of record instead of a derived, rebuildable layer.',
        'Forgetting that count(DISTINCT col) ignores NULLs when profiling dependencies.',
      ],
      troubleshooting: [
        { problem: 'ERROR: duplicate key value violates unique constraint "customers_pkey" while loading', fix: 'The source has conflicting facts for one key (e.g. two emails for one customer_id). Profile with GROUP BY … HAVING count(DISTINCT …) > 1, decide the correct value with the data owner, and clean before loading.' },
        { problem: 'Re-joined tables return more rows than the original', fix: 'A split was made on a column that is not a key of either piece (lossy decomposition), or a dimension table has duplicate keys. Check the join keys are PRIMARY KEY/UNIQUE.' },
        { problem: 'Insert into order_lines fails with a foreign-key violation', fix: 'Load parents first: customers and products, then orders, then order_lines.' },
      ],
      references: [
        { title: 'PostgreSQL Tutorial: Foreign Keys', url: 'https://www.postgresql.org/docs/current/tutorial-fk.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Combining Queries (UNION, INTERSECT, EXCEPT)', url: 'https://www.postgresql.org/docs/current/queries-union.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Microsoft Learn: Database normalization description', url: 'https://learn.microsoft.com/en-us/office/troubleshoot/access/database-normalization-description', publisher: 'Microsoft' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-ddl-dml',
      title: 'DDL and DML: CREATE, ALTER, INSERT, UPDATE, DELETE and UPSERT',
      summary: 'Change schemas and data safely, and write loads that can be re-run without creating duplicates.',
      minutes: 80,
      objectives: [
        'Choose appropriate PostgreSQL data types for money, time, identifiers and text',
        'Evolve tables with ALTER TABLE without breaking existing data',
        'Write INSERT … SELECT, UPDATE … FROM and DELETE … USING with RETURNING',
        'Make loads idempotent with INSERT … ON CONFLICT (upsert) and know when MERGE fits',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## DDL vs DML

- **DDL** (Data Definition Language) changes **structure**: \`CREATE\`, \`ALTER\`, \`DROP\`, \`TRUNCATE\`.
- **DML** (Data Manipulation Language) changes **rows**: \`INSERT\`, \`UPDATE\`, \`DELETE\`, \`MERGE\`.

In PostgreSQL both are transactional — a failed migration inside \`BEGIN … COMMIT\` rolls back cleanly, which is not true in every database (MySQL commits DDL implicitly).

## Choosing data types

Types are constraints too. Choosing well prevents whole classes of bugs:

| Data | Use | Avoid | Why |
|---|---|---|---|
| Money | \`numeric(12,2)\` | \`real\`/\`double precision\` | floats are binary: \`0.1 + 0.2 = 0.30000000000000004\` |
| Event time | \`timestamptz\` | \`timestamp\` (without zone), text | timestamptz stores an absolute instant; displays in the session time zone |
| Calendar date | \`date\` | text like '01/04/25' | is that April 1 or January 4? |
| Surrogate ids | \`integer\`/\`bigint\` \`GENERATED … AS IDENTITY\`, or \`uuid\` | \`serial\` in new code | identity is the SQL standard; serial is legacy |
| Text | \`text\` (+ CHECK on length if needed) | \`varchar(n)\` "for performance" | same storage in PostgreSQL; arbitrary limits break later |
| Flags | \`boolean\` | 'Y'/'N' text | three-valued logic already exists |
| Variable attributes | \`jsonb\` | — | Module 4 |

## CREATE and ALTER

\`\`\`sql
CREATE TABLE IF NOT EXISTS shipments (
  shipment_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    integer NOT NULL REFERENCES orders (order_id),
  carrier     text NOT NULL,
  shipped_at  timestamptz NOT NULL DEFAULT now()
);
\`\`\`

Schemas evolve. The common \`ALTER TABLE\` operations and their production gotchas:

\`\`\`sql
ALTER TABLE customers ADD COLUMN loyalty_tier text NOT NULL DEFAULT 'standard';  -- instant in PG 11+ (constant default)
ALTER TABLE customers ADD CONSTRAINT loyalty_tier_ok
  CHECK (loyalty_tier IN ('standard', 'silver', 'gold'));                         -- scans the table to validate
ALTER TABLE customers RENAME COLUMN segment TO customer_segment;                  -- breaks every query using the old name!
ALTER TABLE products ALTER COLUMN unit_price TYPE numeric(12,2);                  -- may rewrite the whole table
ALTER TABLE customers DROP COLUMN legacy_code;                                    -- irreversible without a backup
\`\`\`

On big, busy tables, adding a constraint is done in two steps so the table isn't locked during the scan:

\`\`\`sql
ALTER TABLE orders ADD CONSTRAINT orders_channel_ok CHECK (channel IN ('web','mobile','marketplace')) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT orders_channel_ok;   -- checks old rows without blocking writes
\`\`\`

Renames and drops break consumers. Teams use the **expand/contract** pattern: add the new column, write both, migrate readers, then drop the old one in a later release. Schema changes live in version-controlled **migration files** (tools like Flyway, Liquibase, Alembic, or your framework's migrations), never as ad-hoc commands in production.

\`DROP TABLE\` removes the table; \`TRUNCATE\` removes all rows instantly (no per-row work, resets nothing else); \`DELETE\` without WHERE removes rows one by one (slow, but fires triggers and can be filtered).
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-alter-loyalty',
            title: 'Add a loyalty tier to customers',
            prompt: md`The CRM team is launching a loyalty programme. On the existing \`customers\` table:

1. Add a column **loyalty_tier** (text) that is **NOT NULL**, defaults to \`'standard'\` and only allows \`'standard'\`, \`'silver'\` or \`'gold'\` (a CHECK constraint).
2. Promote every customer in the **enterprise** segment to \`'gold'\`.

The starter adds a column that allows anything.`,
            starter: `ALTER TABLE customers ADD COLUMN loyalty_tier text;`,
            hints: [
              "Put the rules in the ADD COLUMN: text NOT NULL DEFAULT 'standard' CHECK (loyalty_tier IN (...)). Existing rows get the default.",
              "Then: UPDATE customers SET loyalty_tier = 'gold' WHERE segment = 'enterprise';",
              "ALTER TABLE customers ADD COLUMN loyalty_tier text NOT NULL DEFAULT 'standard' CONSTRAINT customers_loyalty_tier_ok CHECK (loyalty_tier IN ('standard', 'silver', 'gold'));",
            ],
            solution: `ALTER TABLE customers
  ADD COLUMN loyalty_tier text NOT NULL DEFAULT 'standard'
  CONSTRAINT customers_loyalty_tier_ok CHECK (loyalty_tier IN ('standard', 'silver', 'gold'));

UPDATE customers
SET loyalty_tier = 'gold'
WHERE segment = 'enterprise';`,
            solutionExplanation: md`Adding a NOT NULL column with a constant DEFAULT fills every existing row with \`'standard'\` (instantly in PostgreSQL 11+, without rewriting the table). The CHECK makes typos like \`'gld'\` impossible for every application that writes to the table. The UPDATE then changes exactly the enterprise customers — always run the matching \`SELECT count(*) … WHERE segment = 'enterprise'\` first so you know how many rows to expect.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            setup: GRADER,
            checks: [
              {
                type: 'assert',
                name: 'Enterprise customers are gold, everyone else standard',
                query:
                  "SELECT count(*) FILTER (WHERE segment = 'enterprise' AND loyalty_tier = 'gold') = count(*) FILTER (WHERE segment = 'enterprise') AND count(*) FILTER (WHERE segment <> 'enterprise' AND loyalty_tier = 'standard') = count(*) FILTER (WHERE segment <> 'enterprise') FROM customers",
              },
              {
                type: 'assert',
                name: 'loyalty_tier is NOT NULL with default standard',
                query:
                  "SELECT a.attnotnull AND pg_get_expr(d.adbin, d.adrelid) LIKE '%standard%' FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum WHERE a.attrelid = 'customers'::regclass AND a.attname = 'loyalty_tier'",
              },
              {
                type: 'assert',
                name: 'Unknown tiers are rejected, known tiers accepted',
                query:
                  "SELECT grader.rejects($$UPDATE customers SET loyalty_tier = 'platinum' WHERE customer_id = (SELECT min(customer_id) FROM customers)$$) AND NOT grader.rejects($$UPDATE customers SET loyalty_tier = 'silver' WHERE customer_id = (SELECT min(customer_id) FROM customers WHERE segment <> 'enterprise')$$)",
              },
            ],
            tags: ['sql-ddl', 'sql-constraints', 'sql-dml'],
          },
        },
        {
          type: 'text',
          md: md`
## Writing data: INSERT, UPDATE, DELETE

\`\`\`sql
-- Several rows at once, and get the generated keys back
INSERT INTO shipments (order_id, carrier)
VALUES (1001, 'DHL'), (1002, 'UPS')
RETURNING shipment_id, order_id;

-- Insert the result of a query (the workhorse of ELT)
INSERT INTO daily_sales (day, revenue)
SELECT order_ts::date, sum(amount) FROM payments GROUP BY 1;

-- Update using another table (PostgreSQL's UPDATE … FROM is a join)
UPDATE products p
SET unit_price = f.new_price
FROM price_feed f
WHERE f.sku = p.sku
  AND p.unit_price IS DISTINCT FROM f.new_price;     -- touch only rows that really change

-- Delete using another table
DELETE FROM sessions s
USING users u
WHERE u.user_id = s.user_id AND u.status = 'deleted';
\`\`\`

Habits that prevent disasters:

1. **Write the SELECT first.** Turn \`UPDATE … WHERE x\` into \`SELECT count(*) … WHERE x\`, check the number, then run the update.
2. **Use RETURNING** to see exactly which rows changed (and log them).
3. **Only touch rows that change** (\`IS DISTINCT FROM\`). Needless updates create dead row versions (Module 6), fire triggers and bump \`updated_at\` columns — which downstream incremental pipelines then re-process.
4. **In UPDATE … FROM, the join must be one-to-one.** If several \`f\` rows match one \`p\` row, PostgreSQL applies one of them, unpredictably. Aggregate the source first.
5. Wrap multi-statement changes in a **transaction** (Module 6) so they succeed or fail together.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-update-from-reconcile',
            title: 'Reconcile stock levels with movements',
            prompt: md`In the **inventory** dataset, \`stock_levels.on_hand\` should equal the sum of all \`stock_movements.quantity\` for the same (warehouse_id, item_id). A few rows have drifted. Write **one UPDATE** that sets \`on_hand\` to the movement total **and** \`updated_at\` to \`now()\` — but **only for rows whose value is actually wrong**. Rows that are already correct must keep their original \`updated_at\` (downstream pipelines use it to detect changes).

The starter fixes the values but touches every row.`,
            starter: `UPDATE stock_levels s
SET on_hand = m.total,
    updated_at = now()
FROM (
  SELECT warehouse_id, item_id, sum(quantity) AS total
  FROM stock_movements
  GROUP BY warehouse_id, item_id
) AS m
WHERE m.warehouse_id = s.warehouse_id
  AND m.item_id = s.item_id;`,
            hints: [
              'The join is right; the WHERE clause needs one more condition.',
              'Only rows where the stored value differs from the movement total should be updated.',
              'AND s.on_hand <> m.total  (or IS DISTINCT FROM, which also handles NULLs)',
            ],
            solution: `UPDATE stock_levels s
SET on_hand = m.total,
    updated_at = now()
FROM (
  SELECT warehouse_id, item_id, sum(quantity) AS total
  FROM stock_movements
  GROUP BY warehouse_id, item_id
) AS m
WHERE m.warehouse_id = s.warehouse_id
  AND m.item_id = s.item_id
  AND s.on_hand IS DISTINCT FROM m.total
RETURNING s.warehouse_id, s.item_id, s.on_hand;`,
            solutionExplanation: md`Aggregating movements in a derived table first makes the join one-to-one (one total per stock row) — joining raw movements would match many rows per stock level and apply an arbitrary one. The extra condition limits the update to the four drifted rows, so \`updated_at\` keeps meaning "this row's value changed", and \`RETURNING\` shows exactly what was fixed. In production you would also log those rows: drift means some process is writing stock without a movement.`,
            difficulty: 'intermediate',
            datasets: ['inventory'],
            setup: `CREATE SCHEMA grader;
CREATE TABLE grader.stock_before AS SELECT * FROM stock_levels;`,
            checks: [
              {
                type: 'assert',
                name: 'Every stock level now matches its movements',
                query:
                  'SELECT NOT EXISTS (SELECT 1 FROM stock_levels s JOIN (SELECT warehouse_id, item_id, sum(quantity) AS t FROM stock_movements GROUP BY 1, 2) m USING (warehouse_id, item_id) WHERE s.on_hand <> m.t)',
              },
              {
                type: 'assert',
                name: 'Only the drifted rows got a new updated_at',
                query:
                  'SELECT (SELECT count(*) FROM stock_levels s JOIN grader.stock_before b USING (warehouse_id, item_id) WHERE s.updated_at IS DISTINCT FROM b.updated_at) = (SELECT count(*) FROM grader.stock_before b JOIN (SELECT warehouse_id, item_id, sum(quantity) AS t FROM stock_movements GROUP BY 1, 2) m USING (warehouse_id, item_id) WHERE b.on_hand <> m.t)',
              },
            ],
            tags: ['sql-dml', 'sql-update', 'data-quality'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-money-type',
              prompt: 'Which type should store order amounts in PostgreSQL?',
              options: ['numeric(12,2)', 'double precision', 'real', 'text'],
              answer: 0,
              explanation:
                'numeric is exact decimal arithmetic. Floating-point types are binary approximations (0.1 + 0.2 ≠ 0.3), which makes totals drift by cents; text cannot be summed without casting and accepts garbage.',
              tags: ['sql-ddl', 'sql-data-types'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-update-from-many',
              prompt: 'If `UPDATE t SET x = s.x FROM s WHERE s.id = t.id` matches two rows of `s` for one row of `t`, PostgreSQL raises an error.',
              answer: false,
              explanation:
                'PostgreSQL silently uses one of the matching source rows (which one is unpredictable). Make the source unique per key first (GROUP BY / DISTINCT ON / row_number). MERGE, by contrast, raises an error when a target row matches more than once.',
              tags: ['sql-dml', 'sql-update'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Idempotent loads: INSERT … ON CONFLICT

Pipelines fail and get re-run. A load that creates duplicates on the second run is a bug waiting for a retry. An **idempotent** load gives the same result however many times it runs. PostgreSQL's **upsert** is the core tool:

\`\`\`sql
INSERT INTO products (sku, name, category, unit_price)
SELECT sku, name, category, unit_price
FROM product_feed
ON CONFLICT (sku) DO UPDATE
SET name       = EXCLUDED.name,
    category   = EXCLUDED.category,
    unit_price = EXCLUDED.unit_price
WHERE (products.name, products.category, products.unit_price)
      IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.category, EXCLUDED.unit_price);
\`\`\`

- \`ON CONFLICT (sku)\` names the **conflict target** — a column set with a UNIQUE constraint or unique index. No unique constraint, no upsert.
- \`EXCLUDED\` is the row that *would have been inserted*.
- The optional \`WHERE\` skips no-op updates (same reasoning as before: no dead rows, no false "changed" signals).
- \`ON CONFLICT DO NOTHING\` is the "insert if new" variant, e.g. for event ids already seen.
- One statement cannot touch the same target row twice: deduplicate the source first, or you get *"ON CONFLICT DO UPDATE command cannot affect row a second time"*.

**MERGE** (PostgreSQL 15+, SQL standard, also in Snowflake/BigQuery/Spark/Delta) handles insert, update **and delete** in one statement:

\`\`\`sql
MERGE INTO products p
USING product_feed f ON f.sku = p.sku
WHEN MATCHED AND f.discontinued THEN DELETE
WHEN MATCHED THEN UPDATE SET unit_price = f.unit_price
WHEN NOT MATCHED THEN INSERT (sku, name, category, unit_price) VALUES (f.sku, f.name, f.category, f.unit_price);
\`\`\`

Rule of thumb: \`ON CONFLICT\` for high-concurrency OLTP upserts (it is designed to be safe under concurrent inserts); \`MERGE\` for batch synchronisation where deletes or complex conditions are involved.

\`\`\`mermaid
flowchart LR
  F["product_feed row"] --> Q{"sku already<br/>in products?"}
  Q -- no --> I["INSERT new product"]
  Q -- yes --> C{"values changed?"}
  C -- yes --> U["UPDATE name/category/price"]
  C -- no --> N["do nothing<br/>(no dead row)"]
\`\`\`
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-upsert-products',
            title: 'Upsert the supplier product feed',
            prompt: md`A supplier sends a daily product feed, loaded into \`product_feed(sku, name, category, unit_price)\`. Some SKUs already exist in \`products\` (with new prices or names), others are new. Write **one statement** that:

- inserts new SKUs into \`products\` (\`active\` should be true — the column default),
- updates **name, category and unit_price** of existing SKUs,
- is safe to run again tomorrow with the same feed (no duplicates, no errors).

The starter is a plain INSERT — run it to see why it fails.`,
            starter: `INSERT INTO products (sku, name, category, unit_price)
SELECT sku, name, category, unit_price
FROM product_feed;`,
            hints: [
              'products.sku has a UNIQUE constraint, so it can be the conflict target.',
              'Add ON CONFLICT (sku) DO UPDATE SET … and use EXCLUDED.<column> for the incoming values.',
              'ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, unit_price = EXCLUDED.unit_price',
            ],
            solution: `INSERT INTO products (sku, name, category, unit_price)
SELECT sku, name, category, unit_price
FROM product_feed
ON CONFLICT (sku) DO UPDATE
SET name       = EXCLUDED.name,
    category   = EXCLUDED.category,
    unit_price = EXCLUDED.unit_price
WHERE (products.name, products.category, products.unit_price)
      IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.category, EXCLUDED.unit_price);`,
            solutionExplanation: md`The unique constraint on \`sku\` turns a duplicate insert into a controlled conflict, and \`DO UPDATE\` applies the incoming values from \`EXCLUDED\`. New SKUs get a new \`product_id\` from the identity column and \`active = true\` from the default. The \`WHERE … IS DISTINCT FROM\` clause skips the unchanged SKU, so re-running the load changes nothing at all — the definition of idempotent.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: `CREATE SCHEMA grader;
CREATE TABLE grader.products_before AS SELECT * FROM products;
CREATE TABLE product_feed (sku text PRIMARY KEY, name text NOT NULL, category text, unit_price numeric(10,2) NOT NULL);
INSERT INTO product_feed
SELECT sku, name, category, unit_price + 5 FROM products WHERE product_id = (SELECT min(product_id) FROM products)
UNION ALL
SELECT sku, name || ' (2026 edition)', category, unit_price FROM products WHERE product_id = (SELECT min(product_id) + 1 FROM products)
UNION ALL
SELECT sku, name, category, unit_price FROM products WHERE product_id = (SELECT min(product_id) + 2 FROM products)
UNION ALL
VALUES ('NEW-9001', 'Solar Power Bank 20000mAh', 'Electronics', 54.90),
       ('NEW-9002', 'Bamboo Cutting Board', 'Home & Kitchen', 24.50);`,
            checks: [
              {
                type: 'assert',
                name: 'Exactly the new SKUs were added',
                query:
                  'SELECT (SELECT count(*) FROM products) = (SELECT count(*) FROM grader.products_before) + (SELECT count(*) FROM product_feed f WHERE NOT EXISTS (SELECT 1 FROM grader.products_before b WHERE b.sku = f.sku))',
              },
              {
                type: 'assert',
                name: 'Every feed SKU now has the feed values',
                query:
                  'SELECT count(*) = (SELECT count(*) FROM product_feed) FROM products p JOIN product_feed f ON f.sku = p.sku WHERE p.name = f.name AND p.category IS NOT DISTINCT FROM f.category AND p.unit_price = f.unit_price',
              },
              {
                type: 'assert',
                name: 'New products are active and got a generated id',
                query: "SELECT bool_and(active AND product_id IS NOT NULL) FROM products WHERE sku LIKE 'NEW-%'",
              },
            ],
            tags: ['sql-upsert', 'sql-dml', 'idempotency'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-on-conflict-target',
              prompt: '`INSERT INTO events … ON CONFLICT (event_id) DO NOTHING` fails with "there is no unique or exclusion constraint matching the ON CONFLICT specification". What is missing?',
              options: [
                'A UNIQUE constraint or unique index on events(event_id)',
                'A WHERE clause after DO NOTHING',
                'An explicit transaction around the INSERT',
                'The EXCLUDED keyword',
              ],
              answer: 0,
              explanation:
                'ON CONFLICT needs an arbiter: a unique constraint or unique index on exactly the conflict columns. WHERE is optional, transactions are unrelated, and EXCLUDED is only used in DO UPDATE.',
              tags: ['sql-upsert'],
            },
            {
              kind: 'fill',
              id: 'p3-q-idempotent-word',
              prompt: 'A load that produces the same final table no matter how many times it is run is called ___.',
              answers: [['idempotent']],
              explanation:
                'Idempotent loads (upserts, delete-then-insert of a partition, MERGE) make retries safe — essential for orchestrated pipelines that re-run failed tasks automatically.',
              tags: ['idempotency'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'UPDATE or DELETE without WHERE',
          md: md`\`DELETE FROM orders;\` deletes every order — and in autocommit mode there is no undo. Defensive habits: run destructive statements inside \`BEGIN; … ;\` and check the reported row count before \`COMMIT\` (or \`ROLLBACK\`); many teams configure their SQL clients to require a WHERE clause on UPDATE/DELETE; and production write access is limited to migration and pipeline roles (Module 6).`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

A nightly pipeline at our e-commerce company syncs the supplier catalogue:

1. \`TRUNCATE product_feed;\` then load today's file into the staging table (\`COPY\` in PostgreSQL, Module 6).
2. Validate the staging data (no NULL prices, no duplicate SKUs — deduplicate with \`row_number()\` if needed).
3. **Upsert** into \`products\` with \`ON CONFLICT … DO UPDATE … WHERE … IS DISTINCT FROM\`.
4. Mark SKUs missing from the feed as inactive with \`UPDATE … WHERE NOT EXISTS\` (a "soft delete" that keeps history and foreign keys intact).
5. Log \`RETURNING\` output / row counts to the pipeline's run log.

Because every step is idempotent, the orchestrator (Airflow, Phase 7) can retry the whole task after a failure without any manual cleanup. Schema changes to these tables go through reviewed migration files, using the expand/contract pattern so the pipeline never breaks mid-deploy.
`,
        },
      ],
      commonMistakes: [
        'Storing money in floating-point columns.',
        'Using timestamp without time zone for event times coming from several regions.',
        'Running UPDATE/DELETE without first counting the rows the WHERE clause matches.',
        'Joining an UPDATE to a source with several rows per key, so an arbitrary value is applied.',
        'Updating rows whose values did not change, creating dead tuples and false change signals.',
        'Writing loads as plain INSERTs that duplicate data when a pipeline retries.',
        'Renaming or dropping columns in one step while applications still use them (use expand/contract).',
      ],
      troubleshooting: [
        { problem: 'ERROR: there is no unique or exclusion constraint matching the ON CONFLICT specification', fix: 'The conflict target must have a UNIQUE constraint or unique index. Add one (e.g. ALTER TABLE products ADD UNIQUE (sku)) or target a column set that has it.' },
        { problem: 'ERROR: ON CONFLICT DO UPDATE command cannot affect row a second time', fix: 'The source contains the same key twice. Deduplicate it first (DISTINCT ON / row_number() = 1).' },
        { problem: 'ERROR: column "x" of relation "t" contains null values (when adding NOT NULL)', fix: 'Backfill the column first (UPDATE … SET x = … WHERE x IS NULL), or add it with a DEFAULT, then set NOT NULL.' },
        { problem: 'ERROR: check constraint "…" of relation "…" is violated by some row', fix: 'Existing rows break the new rule. Find them with SELECT … WHERE NOT (condition), fix them, or add the constraint NOT VALID and clean up before VALIDATE CONSTRAINT.' },
      ],
      references: [
        { title: 'PostgreSQL: Data Types', url: 'https://www.postgresql.org/docs/current/datatype.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: ALTER TABLE', url: 'https://www.postgresql.org/docs/current/sql-altertable.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: INSERT (including ON CONFLICT)', url: 'https://www.postgresql.org/docs/current/sql-insert.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: UPDATE', url: 'https://www.postgresql.org/docs/current/sql-update.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: MERGE', url: 'https://www.postgresql.org/docs/current/sql-merge.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Returning Data from Modified Rows', url: 'https://www.postgresql.org/docs/current/dml-returning.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-views-matviews',
      title: 'Views and materialized views',
      summary: 'Publish business logic once behind a stable name, and cache expensive results you can refresh.',
      minutes: 55,
      objectives: [
        'Create views to encapsulate logic and expose stable interfaces',
        'Explain what makes a view updatable and what WITH CHECK OPTION does',
        'Create, index and refresh materialized views (including CONCURRENTLY)',
        'Choose between a view, a materialized view and a pipeline-built table',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The problem: the same logic, copied everywhere

"Net revenue" at our shop means \`quantity × unit_price × (1 − discount)\` over orders that aren't cancelled. If ten dashboards each re-implement that, one of them will forget the discount and another the cancelled orders — and the CEO will see two different revenue numbers. A **view** is a named, stored **query**: define the logic once, and everyone selects from it like a table.

\`\`\`sql
CREATE VIEW order_totals AS
SELECT o.order_id, o.customer_id, o.order_ts, o.status,
       count(*)                                                   AS items,
       round(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_total
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
GROUP BY o.order_id, o.customer_id, o.order_ts, o.status;

SELECT status, sum(net_total) FROM order_totals GROUP BY status;
\`\`\`

What a view is — and isn't:

- **No data is stored.** Each query against the view runs the underlying query (the planner merges it with your query, so filters are pushed down). Always fresh; costs compute on every read.
- **A stable interface.** You can refactor the tables underneath and keep the view's columns the same, so consumers don't break.
- **A security boundary.** Grant analysts access to a view that hides PII columns instead of the base table (Module 6).
- **Dependencies are tracked.** PostgreSQL refuses \`DROP TABLE orders\` while a view uses it (unless \`CASCADE\`). \`CREATE OR REPLACE VIEW\` can only **add** columns at the end, not remove or retype them.

### Updatable views

Simple views — one table, no aggregates, no DISTINCT/GROUP BY/LIMIT — are automatically **updatable**: \`INSERT/UPDATE/DELETE\` on the view hit the base table. \`WITH CHECK OPTION\` refuses changes that would make the row invisible through the view (e.g. inserting a French customer through a \`germany_customers\` view). Complex views (like \`order_totals\`) are read-only.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-view-order-totals',
            title: 'One definition of order value',
            prompt: md`Create a view **order_totals** with one row per order that has at least one item, and the columns **order_id**, **customer_id**, **order_ts**, **status**, **items** (number of order lines) and **net_total** (sum of \`quantity × unit_price × (1 − discount)\`, rounded to 2 decimals).

The checks compare the view's content with the correct result.`,
            starter: `CREATE VIEW order_totals AS
SELECT o.order_id, o.customer_id, o.order_ts, o.status
FROM orders o;`,
            hints: [
              'Join order_items and aggregate per order: GROUP BY o.order_id, o.customer_id, o.order_ts, o.status.',
              'items = count(*); net_total = round(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 2).',
              'If the view already exists from an earlier run, use CREATE OR REPLACE VIEW — or DROP VIEW order_totals first if the columns changed.',
            ],
            solution: `CREATE OR REPLACE VIEW order_totals AS
SELECT o.order_id, o.customer_id, o.order_ts, o.status,
       count(*) AS items,
       round(sum(${NET_LINE}), 2) AS net_total
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
GROUP BY o.order_id, o.customer_id, o.order_ts, o.status;`,
            solutionExplanation: md`The view fixes the grain at one row per order and centralises the net-revenue formula. Every report can now say \`FROM order_totals WHERE status <> 'cancelled'\` instead of repeating the join and the discount logic. Because nothing is stored, a new order is visible in the view the moment it is committed.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'assert',
                name: 'order_totals is a view',
                query: "SELECT EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'order_totals')",
              },
              {
                type: 'assert',
                name: 'View content is one correct row per order with items',
                query: `SELECT NOT EXISTS ((SELECT order_id, customer_id, order_ts, status, items, net_total FROM order_totals) EXCEPT (SELECT o.order_id, o.customer_id, o.order_ts, o.status, count(*), round(sum(${NET_LINE}), 2) FROM orders o JOIN order_items oi ON oi.order_id = o.order_id GROUP BY o.order_id)) AND (SELECT count(*) FROM order_totals) = (SELECT count(DISTINCT order_id) FROM order_items)`,
              },
            ],
            tags: ['sql-views', 'sql-ddl'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p3-q-view-stores',
              prompt: 'A regular (non-materialized) view stores a copy of its result and must be refreshed to see new orders.',
              answer: false,
              explanation:
                'A regular view stores only its query. Every SELECT against it runs that query, so it always reflects committed data. Materialized views are the ones that store results and need REFRESH.',
              tags: ['sql-views'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-view-replace',
              prompt: 'You try `CREATE OR REPLACE VIEW order_totals AS SELECT order_id, net_total FROM …` on a view that had six columns. What happens?',
              options: [
                'An error: OR REPLACE cannot drop columns from an existing view',
                'The view is replaced with two columns',
                'The view keeps six columns and the extra four become NULL',
                'PostgreSQL drops all dependent views automatically',
              ],
              answer: 0,
              explanation:
                'CREATE OR REPLACE VIEW may only add new columns at the end with compatible types. To remove or retype columns, DROP VIEW (and dependants) and CREATE it again — a breaking change for consumers.',
              tags: ['sql-views'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Materialized views: store the result

When the underlying query is expensive (aggregating three years of order lines for a dashboard that loads 500 times a day), recomputing it on every read is wasteful. A **materialized view** runs the query once and **stores the rows** like a table:

\`\`\`sql
CREATE MATERIALIZED VIEW daily_revenue AS
SELECT o.order_ts::date AS day,
       count(DISTINCT o.order_id) AS orders,
       round(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status <> 'cancelled'
GROUP BY 1;

CREATE UNIQUE INDEX daily_revenue_day ON daily_revenue (day);

REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue;   -- re-run the query, swap in the new rows
\`\`\`

- Reads are as fast as reading a small table, and you can **index** it.
- It is **stale** between refreshes — the orders placed after the last refresh are invisible. Someone (a cron job, the orchestrator) must refresh it.
- Plain \`REFRESH MATERIALIZED VIEW\` locks out readers while it runs. \`CONCURRENTLY\` keeps the old contents readable during the refresh, but requires a **unique index** on the materialized view and does more work (it computes a diff).
- PostgreSQL always recomputes the whole query on refresh (no incremental refresh built in).

\`\`\`mermaid
flowchart LR
  T[(orders + order_items)] -->|every query| V["VIEW<br/>always fresh, computed on read"]
  T -->|REFRESH on a schedule| MV["MATERIALIZED VIEW<br/>stored, indexed, stale between refreshes"]
  V --> D1[Ad-hoc analysis]
  MV --> D2[High-traffic dashboard]
\`\`\`

### View, materialized view or table?

| Need | Choose |
|---|---|
| Shared logic, fresh data, query is cheap enough | **view** |
| Expensive aggregate, read often, a few minutes/hours stale is fine | **materialized view** + scheduled refresh |
| Incremental updates, history, tests, lineage, many steps | a **table built by the pipeline** (e.g. a dbt model: \`view\`, \`table\` or \`incremental\` materialization) |

### Views, performance and security in practice

- A view is **not slower** than the query it contains: PostgreSQL inlines the view definition and optimises the combined query, pushing your \`WHERE\` down into it when it can. What makes "view queries" slow is usually the logic inside (aggregating everything before filtering), or views stacked five levels deep so nobody can see the real query any more — read it with \`EXPLAIN\` (Module 6).
- A view runs with the **privileges of its owner** by default, which is what lets you grant an analyst \`SELECT\` on \`customers_public\` without granting the base table. PostgreSQL 15+ adds \`WITH (security_invoker = true)\` for views that should check the *caller's* privileges and row-level-security policies instead.
- A materialized view is a real relation on disk: it takes storage, appears in \`pg_matviews\`, can be indexed and granted, and must be included in your refresh schedule and monitoring ("when did this last refresh?").
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-matview-stale',
              prompt: 'A materialized view was refreshed at 06:00. An order is committed at 06:30. When does the order appear in the materialized view?',
              options: [
                'After the next REFRESH MATERIALIZED VIEW',
                'Immediately, at commit',
                'After the next VACUUM',
                'Never — materialized views only contain data from creation time',
              ],
              answer: 0,
              explanation:
                'A materialized view holds the stored result of its last refresh. New data becomes visible only when the query is re-run by REFRESH. VACUUM does not refresh it, and refreshing does update it beyond creation time.',
              tags: ['sql-materialized-views'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-view-pushdown',
              prompt: 'Selecting from a simple view with a WHERE clause forces PostgreSQL to compute the entire view first and filter afterwards.',
              answer: false,
              explanation:
                'The planner inlines the view definition into your query and can push the filter down to the base tables (and use their indexes). Only some constructs — aggregates over the filtered column, LIMIT, window functions — limit how far filters can be pushed.',
              tags: ['sql-views', 'sql-performance'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-matview-refresh',
            title: 'A refreshable daily revenue cache',
            prompt: md`The homepage dashboard needs daily revenue fast. Do the following in order:

1. Create a materialized view **daily_revenue** with columns **day** (\`order_ts::date\`), **orders** (count of distinct non-cancelled orders) and **revenue** (net revenue rounded to 2 decimals), over orders that are **not cancelled**.
2. Create a **unique index** on \`daily_revenue (day)\`.
3. A late order arrives (the starter contains the two INSERTs — keep them).
4. Refresh the materialized view **without blocking readers**.

The checks confirm the late order's day (2026-12-01) is visible in \`daily_revenue\` and the contents are correct.`,
            starter: `CREATE MATERIALIZED VIEW daily_revenue AS
SELECT o.order_ts::date AS day,
       count(DISTINCT o.order_id) AS orders,
       round(sum(${NET_LINE}), 2) AS revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status <> 'cancelled'
GROUP BY 1;

-- A late order arrives:
INSERT INTO orders (order_id, customer_id, order_ts, status, channel)
VALUES (900001, (SELECT min(customer_id) FROM customers), '2026-12-01 10:00+00', 'placed', 'web');
INSERT INTO order_items (order_id, line_no, product_id, quantity, unit_price, discount)
VALUES (900001, 1, (SELECT min(product_id) FROM products), 2, 25.00, 0);`,
            hints: [
              'Right after creating the materialized view: CREATE UNIQUE INDEX daily_revenue_day ON daily_revenue (day);',
              'A materialized view does not see new rows until it is refreshed.',
              'After the INSERTs: REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue;',
            ],
            solution: `CREATE MATERIALIZED VIEW daily_revenue AS
SELECT o.order_ts::date AS day,
       count(DISTINCT o.order_id) AS orders,
       round(sum(${NET_LINE}), 2) AS revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status <> 'cancelled'
GROUP BY 1;

CREATE UNIQUE INDEX daily_revenue_day ON daily_revenue (day);

-- A late order arrives:
INSERT INTO orders (order_id, customer_id, order_ts, status, channel)
VALUES (900001, (SELECT min(customer_id) FROM customers), '2026-12-01 10:00+00', 'placed', 'web');
INSERT INTO order_items (order_id, line_no, product_id, quantity, unit_price, discount)
VALUES (900001, 1, (SELECT min(product_id) FROM products), 2, 25.00, 0);

REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue;`,
            solutionExplanation: md`The materialized view captured the data at creation time, so the late order was invisible until the refresh. \`REFRESH … CONCURRENTLY\` recomputes the query and applies only the differences, keeping the old rows readable meanwhile — which is why it needs a unique index to match old and new rows. In production the refresh is a scheduled job, and its frequency is a business decision about acceptable staleness.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'assert',
                name: 'daily_revenue is a materialized view with a unique index',
                query:
                  "SELECT EXISTS (SELECT 1 FROM pg_matviews WHERE matviewname = 'daily_revenue') AND EXISTS (SELECT 1 FROM pg_indexes WHERE tablename = 'daily_revenue' AND indexdef LIKE 'CREATE UNIQUE INDEX%')",
              },
              {
                type: 'assert',
                name: 'The late order is visible after the refresh',
                query: "SELECT EXISTS (SELECT 1 FROM daily_revenue WHERE day = DATE '2026-12-01' AND revenue = 50.00 AND orders = 1)",
              },
              {
                type: 'assert',
                name: 'Contents match the defining query',
                query: `SELECT NOT EXISTS ((SELECT day, orders, revenue FROM daily_revenue) EXCEPT (SELECT o.order_ts::date, count(DISTINCT o.order_id), round(sum(${NET_LINE}), 2) FROM orders o JOIN order_items oi ON oi.order_id = o.order_id WHERE o.status <> 'cancelled' GROUP BY 1)) AND (SELECT count(*) FROM daily_revenue) = (SELECT count(DISTINCT o.order_ts::date) FROM orders o JOIN order_items oi ON oi.order_id = o.order_id WHERE o.status <> 'cancelled')`,
              },
            ],
            tags: ['sql-materialized-views', 'sql-views', 'sql-indexes'],
          },
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Name the grain and the freshness',
          md: md`Document every view and materialized view with two facts: its **grain** ("one row per order") and its **freshness** ("refreshed hourly at :05"). \`COMMENT ON MATERIALIZED VIEW daily_revenue IS '…'\` stores it in the catalog where tools like DBeaver and data catalogs can show it.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

A small analytics setup on the shop's PostgreSQL replica often starts exactly like this:

- **Views** for shared business definitions: \`order_totals\`, \`active_customers\`, \`net_revenue_by_day\`. BI tools (Metabase, Superset, Power BI) point at views, not raw tables, so the data team can refactor underneath.
- **Restricted views** for privacy: \`customers_public\` without names and emails, granted to the analyst role.
- **Materialized views** for heavy dashboard queries, refreshed every hour by a scheduled job (\`cron\`, or an Airflow task in Phase 7).

As the team grows, this evolves into a **transformation layer** in a warehouse managed by dbt — where a model's \`materialized\` config chooses exactly the options from this lesson: \`view\`, \`table\`, \`incremental\` or \`materialized_view\`. The thinking is identical; only the tooling changes.
`,
        },
      ],
      commonMistakes: [
        'Expecting a materialized view to update itself when base tables change.',
        'Running REFRESH MATERIALIZED VIEW CONCURRENTLY without a unique index (it fails).',
        'Stacking many layers of views until simple queries become slow and hard to debug.',
        'Using CREATE OR REPLACE VIEW to remove or retype columns.',
        'Putting ORDER BY in a view definition; consumers should sort what they need.',
      ],
      troubleshooting: [
        { problem: 'ERROR: cannot refresh materialized view "daily_revenue" concurrently', fix: 'Create a UNIQUE index on the materialized view (on a column set with no NULLs), or use a plain REFRESH that blocks readers.' },
        { problem: 'ERROR: cannot drop table orders because other objects depend on it', fix: 'Views reference it. List them with \\d+ or pg_depend, drop/recreate them deliberately, or use DROP … CASCADE only if you really mean to remove them.' },
        { problem: 'ERROR: cannot change name of view column', fix: 'CREATE OR REPLACE VIEW cannot rename or remove columns. DROP VIEW and CREATE VIEW again (and recreate dependent objects and grants).' },
      ],
      references: [
        { title: 'PostgreSQL: CREATE VIEW (updatable views, CHECK OPTION)', url: 'https://www.postgresql.org/docs/current/sql-createview.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Materialized Views', url: 'https://www.postgresql.org/docs/current/rules-materializedviews.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: REFRESH MATERIALIZED VIEW', url: 'https://www.postgresql.org/docs/current/sql-refreshmaterializedview.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'dbt: Materializations', url: 'https://docs.getdbt.com/docs/build/materializations', publisher: 'dbt Labs' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p3-q-m5-mn',
      prompt: 'Students can enrol in many courses and courses have many students. How do you model this relationally?',
      options: [
        'A junction table enrolments(student_id FK, course_id FK, PRIMARY KEY (student_id, course_id))',
        'A text column courses = \'SQL,Python\' on students',
        'A course_id foreign key on students',
        'Columns course1, course2, course3 on students',
      ],
      answer: 0,
      explanation: 'Many-to-many needs a junction table with two foreign keys. The text list and numbered columns violate 1NF; a single FK on students allows only one course.',
      tags: ['data-modeling', 'normalization'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m5-unique-nulls',
      prompt: 'By default, a UNIQUE constraint on `email` allows several rows with a NULL email.',
      answer: true,
      explanation: 'NULLs are considered distinct by default. Use NOT NULL, or UNIQUE NULLS NOT DISTINCT (PostgreSQL 15+) if at most one NULL is allowed.',
      tags: ['sql-constraints', 'sql-null'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m5-cascade',
      prompt: 'Which foreign key is the best candidate for ON DELETE CASCADE?',
      options: [
        'order_items.order_id → orders (lines cannot exist without their order)',
        'orders.customer_id → customers',
        'payments.order_id → orders',
        'employees.dept_id → departments',
      ],
      answer: 0,
      explanation: 'Order lines are part of the order. Orders and payments are business/financial records that must not vanish when a parent is deleted, and deleting a department should not delete its employees.',
      tags: ['sql-constraints'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m5-fd',
      prompt: 'A functional dependency written `customer_id → email` means that customer_id ___ email.',
      answers: [['determines', 'functionally determines']],
      explanation: 'If two rows have the same customer_id they must have the same email. Profiling a table with GROUP BY customer_id HAVING count(DISTINCT email) > 1 finds violations.',
      tags: ['normalization'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m5-3nf',
      prompt: '`orders(order_id PK, customer_id, customer_city)` violates which normal form?',
      options: ['3NF — customer_city depends on customer_id, a non-key column (transitive dependency)', '1NF', '2NF', 'None — it is fully normalized'],
      answer: 0,
      explanation: 'order_id → customer_id → customer_city is transitive. The key is a single column, so there can be no partial dependency (2NF holds), and all values are atomic (1NF holds).',
      tags: ['normalization'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m5-bcnf',
      prompt: 'Every table in BCNF is also in 3NF, but not every 3NF table is in BCNF.',
      answer: true,
      explanation: 'BCNF is stricter: every determinant must be a candidate key. 3NF tolerates a non-key determinant when the determined attribute is part of a candidate key (the tutoring example).',
      tags: ['normalization'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m5-denorm',
      prompt: 'Where is deliberate denormalization most appropriate?',
      options: [
        'In derived analytical tables that a pipeline rebuilds from a normalized source',
        'In the system of record that applications write to',
        'Anywhere joins appear in queries',
        'Only in tables without primary keys',
      ],
      answer: 0,
      explanation: 'Denormalized data must be kept consistent by something; a rebuildable pipeline does that. In the system of record, redundancy brings back update anomalies.',
      tags: ['data-modeling'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m5-upsert',
      prompt: 'What does `EXCLUDED` refer to in `INSERT … ON CONFLICT (sku) DO UPDATE SET price = EXCLUDED.price`?',
      options: ['The row that was proposed for insertion', 'The existing row in the table', 'Rows excluded by the WHERE clause', 'The previous version of the row before the update'],
      answer: 0,
      explanation: 'EXCLUDED is the incoming row that conflicted. The existing row is referenced by the table name (products.price).',
      tags: ['sql-upsert'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m5-idempotent',
      prompt: 'A load built as `INSERT … ON CONFLICT (key) DO UPDATE` can be retried after a failure without creating duplicate rows.',
      answer: true,
      explanation: 'Re-running it updates existing keys instead of inserting them again — the load is idempotent, which is what makes automatic retries safe.',
      tags: ['idempotency', 'sql-upsert'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m5-matview',
      prompt: 'What does `REFRESH MATERIALIZED VIEW CONCURRENTLY` require and provide?',
      options: [
        'Requires a unique index on the materialized view; readers can keep querying during the refresh',
        'Requires no index; refreshes only the rows that changed in the base tables',
        'Requires superuser; refreshes in a background worker',
        'Requires a primary key on every base table; makes the view always fresh',
      ],
      answer: 0,
      explanation: 'CONCURRENTLY diffs old and new results using a unique index and avoids blocking reads. It still recomputes the whole query; PostgreSQL has no built-in incremental refresh.',
      tags: ['sql-materialized-views'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m5-returning',
      prompt: 'To get the generated ids of rows you just inserted in PostgreSQL, add a ___ clause to the INSERT.',
      answers: [['RETURNING']],
      explanation: 'INSERT/UPDATE/DELETE … RETURNING columns returns the affected rows, e.g. RETURNING order_id. It avoids a second query and race conditions.',
      tags: ['sql-dml'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m5-type-time',
      prompt: 'Events arrive from users in many time zones. Which column type should store `event_ts`?',
      options: ['timestamptz', 'timestamp without time zone', 'date', 'text in ISO format'],
      answer: 0,
      explanation: 'timestamptz stores an absolute instant (internally UTC) and converts on input/output using the time zone. timestamp without zone loses the offset; date loses the time; text loses validation and sorting guarantees.',
      tags: ['sql-data-types'],
    },
  ],
  assignment: {
    title: 'Design the procurement schema for the inventory system',
    md: md`
The warehouse team re-orders stock from suppliers by hand. You'll add **purchase orders** to the inventory database (this is also the core of the *inventory-db* portfolio project).

**Design** (write it down first, then build it):

- **purchase_orders** — \`po_id\` identity PK; \`supplier_id\` (FK → suppliers, required); \`warehouse_id\` (FK → warehouses, required); \`status\` text, required, default \`'draft'\`, one of \`'draft'\`, \`'sent'\`, \`'received'\`, \`'cancelled'\`; \`created_at\` timestamptz default \`now()\`.
- **purchase_order_lines** — \`po_id\` (FK → purchase_orders, **ON DELETE CASCADE**), \`line_no\` int, \`item_id\` (FK → items, required), \`quantity\` int, required, **> 0**; primary key \`(po_id, line_no)\`; and an item may appear only once per PO (\`UNIQUE (po_id, item_id)\`).

**Load**: create one **draft** PO per **(warehouse, supplier)** pair that has at least one item **below its reorder point** in that warehouse (\`stock_levels.on_hand < items.reorder_point\`; skip items without a supplier). Each low item becomes one line with \`quantity = reorder_point * 2 − on_hand\`, numbered 1, 2, 3… within its PO (\`row_number()\`).

Then, in your notes: draw the ER diagram, list the functional dependencies you relied on, and explain why the lines use \`ON DELETE CASCADE\` while \`supplier_id\` does not.
`,
    exercise: {
      kind: 'sql',
      id: 'p3-ex-m5-assignment-procurement',
      title: 'Purchase orders for low stock',
      prompt: md`Create **purchase_orders** and **purchase_order_lines** exactly as specified in the assignment (names, columns, keys and constraints), then generate the draft purchase orders and their lines for every low-stock item, as described. The checks test the constraints and the generated data.`,
      starter: `CREATE TABLE purchase_orders (
  po_id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  supplier_id  integer NOT NULL REFERENCES suppliers (supplier_id),
  warehouse_id integer NOT NULL REFERENCES warehouses (warehouse_id),
  status       text NOT NULL DEFAULT 'draft'
               CHECK (status IN ('draft', 'sent', 'received', 'cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Next: purchase_order_lines, then the two INSERT … SELECT statements.`,
      hints: [
        'Lines table: po_id integer NOT NULL REFERENCES purchase_orders (po_id) ON DELETE CASCADE, line_no int NOT NULL, item_id integer NOT NULL REFERENCES items (item_id), quantity int NOT NULL CHECK (quantity > 0), PRIMARY KEY (po_id, line_no), UNIQUE (po_id, item_id).',
        'Headers: INSERT INTO purchase_orders (supplier_id, warehouse_id) SELECT DISTINCT i.supplier_id, s.warehouse_id FROM stock_levels s JOIN items i ON i.item_id = s.item_id WHERE s.on_hand < i.reorder_point AND i.supplier_id IS NOT NULL;',
        'Lines: join stock_levels and items to purchase_orders ON po.warehouse_id = s.warehouse_id AND po.supplier_id = i.supplier_id, and number them with row_number() OVER (PARTITION BY po.po_id ORDER BY s.item_id).',
      ],
      solution: `CREATE TABLE purchase_orders (
  po_id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  supplier_id  integer NOT NULL REFERENCES suppliers (supplier_id),
  warehouse_id integer NOT NULL REFERENCES warehouses (warehouse_id),
  status       text NOT NULL DEFAULT 'draft'
               CHECK (status IN ('draft', 'sent', 'received', 'cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purchase_order_lines (
  po_id    integer NOT NULL REFERENCES purchase_orders (po_id) ON DELETE CASCADE,
  line_no  int NOT NULL,
  item_id  integer NOT NULL REFERENCES items (item_id),
  quantity int NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (po_id, line_no),
  UNIQUE (po_id, item_id)
);

INSERT INTO purchase_orders (supplier_id, warehouse_id)
SELECT DISTINCT i.supplier_id, s.warehouse_id
FROM stock_levels s
JOIN items i ON i.item_id = s.item_id
WHERE s.on_hand < i.reorder_point
  AND i.supplier_id IS NOT NULL;

INSERT INTO purchase_order_lines (po_id, line_no, item_id, quantity)
SELECT po.po_id,
       row_number() OVER (PARTITION BY po.po_id ORDER BY s.item_id),
       s.item_id,
       i.reorder_point * 2 - s.on_hand
FROM stock_levels s
JOIN items i ON i.item_id = s.item_id
JOIN purchase_orders po ON po.warehouse_id = s.warehouse_id
                       AND po.supplier_id  = i.supplier_id
WHERE s.on_hand < i.reorder_point
  AND i.supplier_id IS NOT NULL;`,
      solutionExplanation: md`Headers are created first (one per distinct warehouse/supplier pair) so the lines can reference them; joining back on the same pair finds each line's \`po_id\`, and \`row_number()\` numbers lines within a PO. Lines cascade with their PO because they are part of it, while a supplier must never be deletable while POs reference it — that FK keeps the default NO ACTION. The \`quantity > 0\` check also protects against the negative-stock row in this dataset producing nonsense if the formula changes.`,
      difficulty: 'advanced',
      datasets: ['inventory'],
      setup: GRADER,
      checks: [
        {
          type: 'assert',
          name: 'One draft purchase order per (warehouse, supplier) with low stock',
          query:
            "SELECT (SELECT count(*) FROM purchase_orders WHERE status = 'draft') = (SELECT count(*) FROM (SELECT DISTINCT s.warehouse_id, i.supplier_id FROM stock_levels s JOIN items i ON i.item_id = s.item_id WHERE s.on_hand < i.reorder_point AND i.supplier_id IS NOT NULL) x) AND (SELECT count(*) FROM purchase_orders) = (SELECT count(*) FROM purchase_orders WHERE status = 'draft')",
        },
        {
          type: 'assert',
          name: 'One line per low-stock item with the right quantity and PO',
          query:
            'SELECT NOT EXISTS ((SELECT po.warehouse_id, po.supplier_id, l.item_id, l.quantity FROM purchase_order_lines l JOIN purchase_orders po ON po.po_id = l.po_id) EXCEPT (SELECT s.warehouse_id, i.supplier_id, s.item_id, i.reorder_point * 2 - s.on_hand FROM stock_levels s JOIN items i ON i.item_id = s.item_id WHERE s.on_hand < i.reorder_point AND i.supplier_id IS NOT NULL)) AND (SELECT count(*) FROM purchase_order_lines) = (SELECT count(*) FROM stock_levels s JOIN items i ON i.item_id = s.item_id WHERE s.on_hand < i.reorder_point AND i.supplier_id IS NOT NULL)',
        },
        {
          type: 'assert',
          name: 'Lines are numbered 1..n within each purchase order',
          query: 'SELECT bool_and(max_line = n AND min_line = 1) FROM (SELECT po_id, max(line_no) AS max_line, min(line_no) AS min_line, count(*) AS n FROM purchase_order_lines GROUP BY po_id) x',
        },
        {
          type: 'assert',
          name: 'Constraints: quantity > 0, unknown status refused, lines cascade with their PO',
          query:
            "SELECT grader.rejects($$INSERT INTO purchase_order_lines (po_id, line_no, item_id, quantity) SELECT min(po_id), 999, (SELECT min(item_id) FROM items), 0 FROM purchase_orders$$) AND grader.rejects($$INSERT INTO purchase_orders (supplier_id, warehouse_id, status) VALUES ((SELECT min(supplier_id) FROM suppliers), (SELECT min(warehouse_id) FROM warehouses), 'lost')$$) AND (SELECT confdeltype FROM pg_constraint WHERE conrelid = 'purchase_order_lines'::regclass AND confrelid = 'purchase_orders'::regclass AND contype = 'f') = 'c'",
        },
      ],
      tags: ['data-modeling', 'sql-constraints', 'sql-ddl', 'sql-dml', 'sql-window-functions'],
    },
  },
};

export default m5;
