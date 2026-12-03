import type { Module } from '../../types';
import { md } from './md';

const m1: Module = {
  id: 'p3-m1-database-fundamentals',
  title: 'Database Fundamentals',
  summary:
    'Why databases exist, how the relational model and PostgreSQL work under the hood, and how to choose between OLTP, OLAP, SQL, NoSQL, PostgreSQL, SQLite, DuckDB and the in-browser PGlite you practise on.',
  objectives: [
    'Explain what a DBMS provides that a folder of CSV files cannot',
    'Describe the relational model (relations, tuples, attributes, keys) and the SQL sub-languages',
    'Sketch PostgreSQL’s process, memory and storage architecture, including the write-ahead log',
    'Query the system catalog to discover tables, columns, sizes and settings',
    'Choose between OLTP and OLAP systems, SQL and NoSQL stores, and PostgreSQL, SQLite, DuckDB and PGlite for a given job',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-why-databases',
      title: 'From files to a DBMS: why databases exist',
      summary: 'What breaks when a business keeps its data in files, what a database management system adds, and the relational model behind SQL.',
      minutes: 40,
      objectives: [
        'List the problems a DBMS solves: concurrency, integrity, durability, efficient access, security',
        'Define relation, tuple, attribute, domain and key in plain language',
        'Name the SQL sub-languages (DDL, DML, DQL, DCL, TCL) and give one statement from each',
        'Run your first query and read the database’s own description of itself in information_schema',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The story we will follow all phase

You have just joined the data team at **ShopFlow**, a mid-sized online shop. ShopFlow sells products to customers, takes payments, ships parcels from warehouses and runs a mobile app that emits clickstream events. Throughout this phase you will query ShopFlow's systems: the **ecommerce** database (customers, products, orders, order items, payments) plus sister datasets for banking, inventory, employees, analytics, sales and logistics. Every exercise runs on a real PostgreSQL engine inside your browser.

Before writing a single query, it is worth understanding *why* the company keeps this data in a database at all.

## Life before the database

Imagine ShopFlow's first year. Orders live in \`orders.csv\` on a shared drive. The website appends a line per order; the finance person opens the file in a spreadsheet to reconcile payments; the warehouse script reads it every hour to print packing slips. It works — until it doesn't:

| Problem | What happens with plain files |
|---|---|
| **Concurrent writers** | The website appends an order while finance saves the spreadsheet. Finance's save overwrites the file and the new order vanishes. |
| **Crashes mid-write** | The server loses power halfway through writing a line. The file now ends with half an order that every reader chokes on. |
| **No rules** | Someone types \`12/03\` in the date column, someone else types \`March 12\`. A product price of \`-5\` is accepted. Nothing stops an order for a customer who doesn't exist. |
| **Slow lookups** | "Show me order 918 274" means reading the whole file from the top, every time. |
| **Combining data** | Answering "revenue per country" means writing a program that loads three files and matches rows by hand. |
| **Security** | Everyone who can open the file can read every credit-card-adjacent column and edit any row. |
| **History and recovery** | Yesterday's file is gone unless someone remembered to copy it. |

Every one of these problems is solved, once and for all, by a **database management system** (DBMS): a program whose whole job is to store data safely and answer questions about it.

## What a DBMS gives you

A DBMS such as PostgreSQL bundles several subsystems:

- **Storage engine** — lays data out on disk in fixed-size pages so it can find and update rows without rewriting whole files.
- **Query processor** — parses your SQL, plans the cheapest way to execute it, and runs the plan.
- **Transaction manager** — lets many users read and write at the same time without seeing half-finished work, and guarantees a committed change survives a crash (the famous **ACID** properties, covered in Module 6).
- **Catalog** — the database's description of itself: which tables exist, their columns, types, constraints and indexes. The catalog is itself queryable with SQL.
- **Integrity enforcement** — data types, \`NOT NULL\`, \`UNIQUE\`, \`CHECK\` and foreign-key constraints reject bad data at the door.
- **Access control** — users and roles with precise privileges (\`GRANT SELECT ON orders TO analyst\`).
- **Recovery** — a write-ahead log lets the database replay or undo work after a crash, and backups let you restore yesterday.

\`\`\`mermaid
flowchart LR
  app["Website / app"] -->|SQL| qp
  analyst["Analyst / dbt / BI"] -->|SQL| qp
  subgraph dbms["DBMS (PostgreSQL)"]
    qp["Query processor<br/>parse, plan, execute"] --> tm["Transaction manager<br/>locks, MVCC, ACID"]
    tm --> se["Storage engine<br/>pages, indexes"]
    cat["Catalog<br/>tables, types, constraints"] --- qp
    se --> wal["Write-ahead log"]
  end
  se --> disk[("Data files on disk")]
  wal --> disk
\`\`\`

The key idea: **applications describe *what* they want; the DBMS decides *how***. Your query says "orders placed this week with their customer's country". It does not say which file to open, which index to use or how to match rows. That separation — the **declarative** model — is why SQL written in 1995 still runs on hardware from 2026, and why the same query can get faster when someone adds an index without anyone rewriting it.
`,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'When a database is NOT the answer',
          md: md`Databases are not free: they need a running server (or an embedded library), schema design, backups and upgrades. A one-off analysis of a 2 MB CSV is fine in pandas or DuckDB on your laptop; immutable raw files that nobody updates (logs, exports) usually live more cheaply in object storage such as S3 as Parquet. Reach for a DBMS when data is **shared, updated, queried repeatedly, or must be correct**.`,
        },
        {
          type: 'text',
          md: md`
## The relational model in plain language

In 1970 Edgar F. Codd, a researcher at IBM, proposed organising data as **relations** — what we call tables. The vocabulary is worth knowing because documentation and interviewers use it:

| Formal term | Everyday term | ShopFlow example |
|---|---|---|
| Relation | Table | \`customers\` |
| Tuple | Row (record) | the row for customer 17, Ana Silva |
| Attribute | Column (field) | \`country\` |
| Domain | Data type + allowed values | \`signup_date\` is a \`date\` |
| Candidate key | A column set that uniquely identifies a row | \`customer_id\`, maybe \`email\` |
| Primary key | The candidate key you chose as the official identifier | \`customer_id\` |
| Foreign key | A column that refers to another table's key | \`orders.customer_id\` → \`customers.customer_id\` |

Three ideas from the model shape everything you will do in SQL:

1. **Rows have no inherent order.** A table is a *set* (strictly, SQL tables are *bags* — duplicates are allowed unless a key forbids them). If you need an order you must ask for it with \`ORDER BY\`; otherwise the database may return rows in any order and that order can change between runs.
2. **Every value is atomic.** A cell holds one value of its type — one email, not a comma-separated list of emails. (PostgreSQL bends this with arrays and JSONB, and you will learn when that is reasonable.)
3. **Relationships are expressed by values, not pointers.** An order does not "contain" its customer; it stores the customer's key, and a **join** matches them at query time. This is why the same customer can be updated in one place and every order sees the change.

## SQL and its sub-languages

**SQL** (Structured Query Language, pronounced "S-Q-L" or "sequel") is the standard language for relational databases. It is grouped into sub-languages:

| Sub-language | Purpose | Examples |
|---|---|---|
| **DDL** — Data Definition | Create and change structure | \`CREATE TABLE\`, \`ALTER TABLE\`, \`DROP TABLE\`, \`CREATE INDEX\` |
| **DML** — Data Manipulation | Change rows | \`INSERT\`, \`UPDATE\`, \`DELETE\`, \`MERGE\` |
| **DQL** — Data Query | Read rows | \`SELECT\` |
| **DCL** — Data Control | Permissions | \`GRANT\`, \`REVOKE\` |
| **TCL** — Transaction Control | Group work atomically | \`BEGIN\`, \`COMMIT\`, \`ROLLBACK\`, \`SAVEPOINT\` |

As a data engineer you will write DQL every day, DDL whenever you design tables or pipelines, DML in every load job, and TCL/DCL when you make pipelines safe and secure.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-dbms-problem',
              prompt: 'Finance saves a spreadsheet copy of `orders.csv` while the website is appending a new order, and the new order disappears. Which DBMS capability prevents this?',
              options: ['The query planner', 'Concurrency control in the transaction manager', 'The catalog', 'Column data types'],
              answer: 1,
              explanation:
                'Lost updates between simultaneous writers are a concurrency problem. The transaction manager (locks + MVCC in PostgreSQL) lets both writes happen safely. The planner chooses execution strategies, the catalog describes structure, and data types validate values — none of them coordinate simultaneous writers.',
              tags: ['db-fundamentals'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-row-order',
              prompt: 'If you run `SELECT * FROM customers` twice without `ORDER BY`, PostgreSQL guarantees the rows come back in the same order both times.',
              answer: false,
              explanation:
                'Tables are unordered sets of rows. Without `ORDER BY` the order is whatever the chosen plan produces; it often looks stable but can change after updates, VACUUM, parallel query or a different plan. Always use `ORDER BY` when order matters.',
              tags: ['db-relational-model'],
            },
            {
              kind: 'fill',
              id: 'p3-q-sublanguages',
              prompt: '`GRANT` and `REVOKE` belong to ___ (abbreviation), while `CREATE TABLE` belongs to ___.',
              answers: [['DCL', 'data control language'], ['DDL', 'data definition language']],
              explanation: 'DCL (Data Control Language) manages permissions; DDL (Data Definition Language) creates and changes structure such as tables and indexes.',
              tags: ['db-relational-model'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Your first query

The editor below is connected to a fresh PostgreSQL database seeded with ShopFlow's **ecommerce** dataset. The tables are:

- \`customers(customer_id, first_name, last_name, email, country, city, signup_date, segment)\`
- \`products(product_id, sku, name, category, unit_price, active)\`
- \`orders(order_id, customer_id, order_ts, status, channel)\`
- \`order_items(order_id, line_no, product_id, quantity, unit_price, discount)\`
- \`payments(payment_id, order_id, paid_ts, method, amount)\`

The simplest query reads chosen columns from one table:

\`\`\`sql
SELECT first_name, email
FROM customers;
\`\`\`

Read it as: *from the customers table, give me the first_name and email of every row*. \`SELECT *\` returns all columns — handy for exploring, but in pipelines and saved queries list the columns you need: it documents intent, moves less data and doesn't break silently when someone adds a column.

**How grading works here:** you write SQL, press *Run* to see results, and *Submit* to grade. The grader runs your SQL in a fresh copy of the database and compares the result of your **last statement** with the expected result (row order is ignored unless the task says it matters). Column *names* don't matter, but the number and order of columns do.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-first-select',
            title: 'Your first SELECT',
            prompt: md`The marketing team wants a contact sheet. Return **first_name**, **last_name** and **country** for **every** customer (in that column order).`,
            starter: `-- Return first_name, last_name and country for every customer\nSELECT first_name\nFROM customers;`,
            hints: [
              'You need three columns from one table: list them after SELECT, separated by commas.',
              'Column order matters for grading: first_name, then last_name, then country.',
              'SELECT first_name, last_name, country FROM customers;',
            ],
            solution: `SELECT first_name, last_name, country\nFROM customers;`,
            solutionExplanation: md`A \`SELECT\` list chooses columns (the relational *projection* operation); \`FROM\` names the table. With no \`WHERE\` clause every row is returned. Naming the columns instead of using \`*\` keeps the result stable if someone later adds a column to \`customers\`.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'All customers with first name, last name, country', expected: 'SELECT first_name, last_name, country FROM customers' }],
            tags: ['sql-select'],
          },
        },
        {
          type: 'text',
          md: md`
## The database describes itself: the catalog

How do you know which tables and columns exist when nobody gave you a diagram? You ask the database. Every PostgreSQL database contains two families of metadata views:

- **\`information_schema\`** — defined by the SQL standard, so the same queries work on PostgreSQL, SQL Server, MySQL, Snowflake and others. Key views: \`information_schema.tables\`, \`information_schema.columns\`, \`information_schema.table_constraints\`.
- **\`pg_catalog\`** — PostgreSQL's native, more detailed catalog: \`pg_class\` (every table, index, view), \`pg_attribute\` (columns), \`pg_index\`, \`pg_stat_user_tables\` (activity statistics), \`pg_settings\` (configuration).

\`\`\`sql
-- Which tables exist in my schema?
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

-- What does the payments table look like?
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'payments'
ORDER BY ordinal_position;
\`\`\`

\`ordinal_position\` is the column's position in the table definition (1, 2, 3…). Sorting by it shows columns in the order they were declared.

Data engineers lean on the catalog constantly: generating documentation, detecting schema drift (a source system added or renamed a column), building generic ingestion code that loops over tables, or checking that a migration created the index it promised.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-catalog-columns',
            title: 'Read the orders table’s schema from the catalog',
            prompt: md`A new teammate asks what the \`orders\` table looks like. Using \`information_schema.columns\`, return **column_name** and **data_type** for the \`orders\` table in the \`public\` schema, **ordered by the column's position** in the table (this order is checked).`,
            starter: `-- Add the data type, the schema filter and the right ordering\nSELECT column_name\nFROM information_schema.columns\nWHERE table_name = 'orders';`,
            hints: [
              'information_schema.columns has one row per column of every table; filter it to the table you want.',
              'Add the schema filter too (table_schema = \'public\') and sort with ORDER BY on the column that stores the position.',
              "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' ORDER BY ordinal_position;",
            ],
            solution: `SELECT column_name, data_type\nFROM information_schema.columns\nWHERE table_schema = 'public'\n  AND table_name = 'orders'\nORDER BY ordinal_position;`,
            solutionExplanation: md`\`information_schema.columns\` is a standard view, so this query is portable across databases. Filtering on \`table_schema\` matters in real databases where the same table name can exist in several schemas (\`staging.orders\`, \`analytics.orders\`). \`ordinal_position\` gives declaration order; without \`ORDER BY\` the catalog returns columns in no guaranteed order.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Columns of orders in declaration order',
                expected: "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' ORDER BY ordinal_position",
                ordered: true,
              },
            ],
            tags: ['db-catalog', 'sql-order-by'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-infoschema-portable',
              prompt: 'You are writing a schema-drift check that must run on both PostgreSQL and Snowflake. Which metadata source should you query?',
              options: ['`pg_class`', '`information_schema.columns`', '`pg_stat_user_tables`', 'The table’s CSV header'],
              answer: 1,
              explanation:
                '`information_schema` is defined by the SQL standard and implemented by most relational databases, so the same query is portable. `pg_class` and `pg_stat_user_tables` are PostgreSQL-specific; a CSV header is not the database’s schema at all.',
              tags: ['db-catalog'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-select-star',
              prompt: 'In a production pipeline, `SELECT *` is preferred because it automatically picks up new columns.',
              answer: false,
              explanation:
                'Silently picking up new columns is exactly the problem: downstream code may break or leak sensitive data when a column appears. Explicit column lists document intent, move less data and fail loudly when a column you rely on is removed.',
              tags: ['sql-select'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## How a data team uses this at work

At ShopFlow the ecommerce PostgreSQL database is the **source of truth** for the business — it is what the website writes to. The data team rarely queries it directly in production (heavy analytical queries would slow down checkout). Instead:

1. A **read replica** or a **change-data-capture (CDC)** stream copies changes out of the source database.
2. Ingestion jobs land those rows in a **warehouse** or **lakehouse** (Phase 6–7).
3. Transformations (often dbt, Phase 7) build clean, modelled tables.
4. Analysts and dashboards query the modelled tables with — you guessed it — SQL.

So SQL is the common language at every step: you read source schemas through the catalog, extract with \`SELECT\`, load with \`INSERT\`/\`MERGE\`, transform with joins, aggregations and window functions, and secure with \`GRANT\`. That is why this phase is the largest in the academy.
`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common beginner mistake: assuming the spreadsheet mental model',
          md: md`Spreadsheets have row numbers, visible order and cells that can hold anything. Tables have none of these: there is no "row 5", order exists only with \`ORDER BY\`, and every column has a type. Thinking in **sets of rows that satisfy conditions** — not "go to row 5 and look right" — is the single biggest mindset shift in learning SQL.`,
        },
      ],
      commonMistakes: [
        'Relying on the order rows happen to come back in instead of writing ORDER BY.',
        'Using SELECT * in saved queries and pipelines, which breaks or leaks data when columns change.',
        'Storing several values in one column (comma-separated lists), which breaks the atomic-value rule and makes filtering painful.',
        'Forgetting the schema filter (table_schema) when querying information_schema in databases with several schemas.',
      ],
      troubleshooting: [
        { problem: 'ERROR: relation "customer" does not exist', fix: 'Check the exact table name in information_schema.tables — the table is `customers` (plural). PostgreSQL folds unquoted identifiers to lower case, so `Customers` also works, but `"Customers"` in double quotes does not.' },
        { problem: 'My query returns the right rows but grading fails', fix: 'Compare the number and order of columns with the task. The grader ignores column names but not column order or extra columns.' },
      ],
      references: [
        { title: 'PostgreSQL Tutorial: Concepts', url: 'https://www.postgresql.org/docs/current/tutorial-concepts.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'SELECT', url: 'https://www.postgresql.org/docs/current/sql-select.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'The Information Schema', url: 'https://www.postgresql.org/docs/current/information-schema.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-postgres-architecture',
      title: 'Inside PostgreSQL: processes, memory, pages and the WAL',
      summary: 'How PostgreSQL turns your SQL into disk reads and writes: the process model, shared buffers, 8 KB pages, MVCC row versions and the write-ahead log.',
      minutes: 45,
      objectives: [
        'Describe the PostgreSQL process model and why connection pooling exists',
        'Explain shared buffers, work_mem and the OS page cache',
        'Explain how tables are stored as 8 KB pages of row versions (tuples)',
        'Explain what the write-ahead log (WAL) is for: durability, crash recovery, replication and CDC',
        'Inspect sizes and configuration through pg_catalog functions and pg_settings',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why a data engineer needs to know the internals

You can write SQL for years without knowing how PostgreSQL stores a row. But the moment you run pipelines against real databases you meet problems that only make sense with a mental model of the engine:

- "Our ingestion job opened 200 connections and the website went down." → the **process-per-connection** model.
- "The nightly load is slow but the same query is fast at noon." → **cache** (shared buffers) state.
- "We deleted half the table but the disk didn't shrink." → **MVCC** row versions and **VACUUM**.
- "Debezium (a CDC tool) needs \`wal_level = logical\`." → the **write-ahead log**.
- "The replica is 10 minutes behind." → **WAL shipping and replay**.

This lesson builds that model at the level a data engineer needs — enough to reason, not enough to hack the source code.

## The process model

PostgreSQL is a **client/server** database. Clients (psql, your Python script, a BI tool) connect over TCP (port 5432 by default) or a Unix socket.

- A supervisor process, historically called the **postmaster**, listens for connections.
- For **every connection** it starts a dedicated **backend process**. That backend parses, plans and executes every query from that client.
- **Background processes** do housekeeping: the **checkpointer**, **background writer**, **WAL writer**, **autovacuum launcher** and workers, the **stats** machinery and, on replicas, **WAL receivers**.

\`\`\`mermaid
flowchart TB
  c1["psql"] --> pm
  c2["Airflow task"] --> pm
  c3["Website"] --> pm
  pm["postmaster<br/>listens on 5432"] -->|fork| b1["backend 1"]
  pm -->|fork| b2["backend 2"]
  pm -->|fork| b3["backend 3"]
  subgraph shm["Shared memory"]
    sb["shared_buffers<br/>cached 8 KB pages"]
    wb["WAL buffers"]
  end
  b1 --- shm
  b2 --- shm
  b3 --- shm
  bg["checkpointer · bgwriter · walwriter · autovacuum"] --- shm
  shm --> files[("data files")]
  wb --> wal[("WAL segments<br/>pg_wal/")]
\`\`\`

A process per connection is robust (one crashing backend doesn't corrupt others) but each one costs memory (several MB) and setup time. That's why \`max_connections\` defaults to 100 and why production systems put a **connection pooler** such as PgBouncer in front: thousands of application clients share a few dozen real connections. As a data engineer: never open one connection per row or per thread without a pool, and close connections your jobs don't need.

## Memory: shared buffers, work_mem and the OS cache

- **\`shared_buffers\`** — a cache of table and index pages shared by all backends (commonly about 25 % of RAM on a dedicated server; 128 MB by default). Reading a page that's already in shared buffers is a "buffer hit"; otherwise PostgreSQL asks the operating system, which may have it in **its own page cache**, or must read it from disk.
- **\`work_mem\`** — memory *per sort or hash operation* in a query (4 MB by default). A big \`ORDER BY\` or hash join that exceeds it spills to temporary files on disk. Because one query can run several such operations, and many queries run at once, raising it globally is risky; analysts' sessions often raise it locally with \`SET work_mem = '256MB'\`.
- **\`maintenance_work_mem\`** — memory for \`CREATE INDEX\`, \`VACUUM\`, and similar maintenance.

You'll see buffer hits and reads in \`EXPLAIN (ANALYZE, BUFFERS)\` output in Module 6 — that is this cache at work.

## Storage: files, pages and tuples

Each table and index is stored as one or more files in the data directory. Files are divided into **pages** (also called blocks) of **8 KB**. A table page holds a header, an array of pointers, and the **tuples** — PostgreSQL's word for a stored row version.

Every tuple carries hidden **system columns** you can select explicitly:

| System column | Meaning |
|---|---|
| \`ctid\` | Physical location: (page number, item number), e.g. \`(0,1)\` |
| \`xmin\` | ID of the transaction that created this row version |
| \`xmax\` | ID of the transaction that deleted or replaced it (0 if still live) |

\`\`\`sql
SELECT ctid, xmin, xmax, order_id, status
FROM orders
ORDER BY order_id
LIMIT 3;
\`\`\`

### MVCC: updates create new versions

PostgreSQL uses **multi-version concurrency control (MVCC)**. An \`UPDATE\` does not overwrite the row in place; it writes a **new tuple** and marks the old one's \`xmax\`. A \`DELETE\` just marks \`xmax\`. Readers use \`xmin\`/\`xmax\` and their transaction snapshot to decide which version they may see. The benefit is huge: **readers never block writers and writers never block readers**.

The cost: old versions ("dead tuples") pile up until **VACUUM** marks their space reusable. Autovacuum does this in the background. A table that is updated heavily without enough vacuuming suffers **bloat** — more pages to read for the same live rows. You'll practise this in Module 6.

Large values (long text, big JSONB) don't fit comfortably in an 8 KB page, so PostgreSQL compresses them and/or moves them into a side table — this is called **TOAST** ("The Oversized-Attribute Storage Technique"). You rarely touch it, but it explains why \`pg_total_relation_size\` can be much bigger than \`pg_relation_size\`.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-connection-pool',
              prompt: 'An ingestion job spawns 300 parallel workers, each opening its own PostgreSQL connection. What is the most likely consequence?',
              options: [
                'Nothing — PostgreSQL uses lightweight threads, so connections are free',
                'Connections beyond `max_connections` are refused and each backend process consumes memory, starving the server',
                'The WAL becomes corrupted',
                'Queries automatically become parallel and faster',
              ],
              answer: 1,
              explanation:
                'PostgreSQL forks one backend process per connection. With the default `max_connections = 100`, most of those workers would be refused, and the ones that connect each use memory. Use a pool (PgBouncer, or a client-side pool) and a sensible worker count. The WAL is unaffected, and extra connections do not make individual queries parallel.',
              tags: ['db-postgres-architecture'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-mvcc-update',
              prompt: 'In PostgreSQL, an UPDATE overwrites the existing row bytes in place on the page.',
              answer: false,
              explanation:
                'Under MVCC an UPDATE writes a new tuple version and marks the old one as replaced via its `xmax`. The old version becomes a dead tuple once no transaction can see it, and VACUUM later reclaims its space.',
              tags: ['db-mvcc'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## The write-ahead log (WAL)

Writing every changed 8 KB page straight to its data file on every commit would be slow (random writes all over the disk). Instead PostgreSQL follows one rule: **before a change to a data page is written to disk, a description of the change must be safely written to the write-ahead log.**

1. Your transaction changes pages **in memory** (shared buffers) and appends **WAL records** describing those changes.
2. On \`COMMIT\`, PostgreSQL flushes the WAL up to your commit record to disk (\`fsync\`). That sequential write is fast. *Now* your commit is durable.
3. The changed data pages ("dirty pages") are written to their files later, lazily, by the background writer and at **checkpoints**.
4. If the server crashes, on restart it **replays** the WAL from the last checkpoint, re-applying any change that hadn't reached the data files.

\`\`\`mermaid
sequenceDiagram
  participant T as Transaction
  participant B as Shared buffers
  participant W as WAL on disk
  participant D as Data files
  T->>B: modify page in memory
  T->>W: append WAL record
  T->>W: COMMIT = flush WAL (fsync)
  Note over T,W: commit is now durable
  B-->>D: later: checkpoint / bgwriter writes dirty pages
  Note over W,D: after a crash, replay WAL since last checkpoint
\`\`\`

The WAL turns out to be useful far beyond crash recovery — and this is where data engineering lives:

- **Replication** — standby servers stream and replay the primary's WAL to stay in sync (physical replication).
- **Point-in-time recovery** — a base backup plus archived WAL lets you restore the database to, say, 14:31:59 just before someone ran a bad \`DELETE\`.
- **Logical decoding / CDC** — with \`wal_level = logical\`, the WAL can be decoded into row-level change events (insert/update/delete). Tools such as **Debezium** stream these into Kafka. This is how many companies feed their warehouse in near real time without hammering the source with \`SELECT\` queries. You'll meet it again in the streaming phase.

## Looking at it from SQL

You can inspect a lot of this without leaving SQL:

\`\`\`sql
-- Configuration values (the same as SHOW shared_buffers;)
SELECT name, setting, unit
FROM pg_settings
WHERE name IN ('shared_buffers', 'work_mem', 'max_connections', 'wal_level');

-- How big is each table, including its indexes and TOAST data?
SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC;
\`\`\`

\`pg_stat_user_tables\` has one row per user table (\`relid\` is the table's internal OID, \`relname\` its name). \`pg_total_relation_size\` returns bytes; \`pg_size_pretty\` turns bytes into "152 kB".
`,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'About the engine in your browser',
          md: md`The exercises run on **PGlite**: the real PostgreSQL source code compiled to WebAssembly, running in a Web Worker in your tab, with the database held in memory. It runs in PostgreSQL's *single-user mode*: there is no postmaster and only **one connection** — your tab. Settings like \`shared_buffers\` exist and report values, the WAL and MVCC work exactly as described, but there is no network listener, no replication and no second session. Run \`SELECT version();\` to see which PostgreSQL version your PGlite build contains.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-table-sizes',
            title: 'Which tables use the most space?',
            prompt: md`Capacity planning starts with knowing where the bytes are. Using \`pg_stat_user_tables\` (columns \`relid\` and \`relname\`) and \`pg_total_relation_size()\`, return **relname** and the **total size in bytes** (a number, not pretty-printed) for every table in the ecommerce database, largest first.`,
            starter: `SELECT relname\nFROM pg_stat_user_tables;`,
            hints: [
              'pg_total_relation_size(relid) returns the size in bytes of a table plus its indexes and TOAST data.',
              'Add it as a second column and sort by it in descending order.',
              'SELECT relname, pg_total_relation_size(relid) AS total_bytes FROM pg_stat_user_tables ORDER BY total_bytes DESC;',
            ],
            solution: `SELECT relname, pg_total_relation_size(relid) AS total_bytes\nFROM pg_stat_user_tables\nORDER BY total_bytes DESC;`,
            solutionExplanation: md`\`pg_stat_user_tables\` lists user tables (not system catalogs). \`pg_total_relation_size\` includes indexes and TOAST, unlike \`pg_relation_size\` which counts only the main table file. In real capacity reviews you'd wrap it in \`pg_size_pretty()\` for humans — but keep the raw number for sorting, because sorting pretty strings sorts "9 MB" after "10 GB".`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'Every table with its total size in bytes', expected: 'SELECT relname, pg_total_relation_size(relid) FROM pg_stat_user_tables' }],
            tags: ['db-catalog', 'db-postgres-architecture'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-pg-settings',
            title: 'Read the server configuration',
            prompt: md`Before tuning anything, record the current settings. From \`pg_settings\`, return **name**, **setting** and **unit** for exactly these four parameters: \`shared_buffers\`, \`work_mem\`, \`max_connections\`, \`wal_level\` — sorted by name (order is checked).`,
            starter: `SELECT name, setting, unit\nFROM pg_settings;`,
            hints: [
              'Filter pg_settings with WHERE name IN (...) listing the four parameter names as text literals.',
              'Sort alphabetically with ORDER BY name.',
              "SELECT name, setting, unit FROM pg_settings WHERE name IN ('shared_buffers','work_mem','max_connections','wal_level') ORDER BY name;",
            ],
            solution: `SELECT name, setting, unit\nFROM pg_settings\nWHERE name IN ('shared_buffers', 'work_mem', 'max_connections', 'wal_level')\nORDER BY name;`,
            solutionExplanation: md`\`pg_settings\` is the queryable form of \`SHOW\`. Note the **unit** column: \`shared_buffers\` is reported as a number of 8 kB pages (16384 × 8 kB = 128 MB), \`work_mem\` in kB. Reading settings this way lets you snapshot configuration into a table and diff it after an upgrade — a common operational check.`,
            difficulty: 'beginner',
            datasets: [],
            checks: [
              {
                type: 'resultMatches',
                name: 'Four settings sorted by name',
                expected: "SELECT name, setting, unit FROM pg_settings WHERE name IN ('shared_buffers','work_mem','max_connections','wal_level') ORDER BY name",
                ordered: true,
              },
            ],
            tags: ['db-postgres-architecture', 'sql-where'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-wal-commit',
              prompt: 'At the moment a PostgreSQL `COMMIT` returns successfully, what is guaranteed to be on durable storage?',
              options: [
                'Every modified data page of the transaction',
                'The WAL records of the transaction, up to and including its commit record',
                'A full backup of the database',
                'Nothing until the next checkpoint',
              ],
              answer: 1,
              explanation:
                'Write-ahead logging makes a commit durable by flushing WAL, not data pages. Dirty data pages are written later by the background writer and checkpoints; after a crash the WAL is replayed to restore them. Backups are a separate process.',
              tags: ['db-wal'],
            },
            {
              kind: 'fill',
              id: 'p3-q-cdc-wal-level',
              prompt: 'To stream row-level change events with a CDC tool like Debezium, PostgreSQL must run with `wal_level = ___`.',
              answers: [['logical']],
              explanation: '`logical` adds the information needed to decode WAL into row-level changes (logical decoding). The default `replica` level supports physical replication and backups only.',
              tags: ['db-wal'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Real-world application

A typical week for a data engineer touches these internals more than you'd think:

- **Sizing a replica for analytics** — you check \`pg_total_relation_size\` of the big tables to decide whether a nightly full extract is feasible or you need incremental/CDC extraction.
- **Onboarding a CDC pipeline** — you ask the DBA to set \`wal_level = logical\`, create a replication slot and a publication, and you monitor that the slot doesn't fall behind (an unconsumed slot keeps WAL on disk until the disk fills up!).
- **Debugging a slow load** — you notice the job does row-by-row \`INSERT\`s each in its own transaction: every commit waits for a WAL flush. Batching thousands of rows per transaction (or using \`COPY\`) is often 10–100× faster.
- **Explaining disk growth** — an hourly job updates every row of a staging table; dead tuples accumulate faster than autovacuum cleans them. Switching to \`TRUNCATE\` + reload, or tuning autovacuum for that table, fixes it.
`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Batch your writes',
          md: md`Each commit costs at least one WAL flush. Loading 100 000 rows with 100 000 autocommitted \`INSERT\`s means 100 000 flushes; loading them in one transaction, or with multi-row \`INSERT … VALUES (…), (…)\` or \`COPY\`, needs only a handful. This is the single cheapest performance win in ingestion code.`,
        },
      ],
      commonMistakes: [
        'Opening a new connection per row or per thread without a pool, exhausting max_connections.',
        'Raising work_mem globally to fix one slow query; it applies per sort/hash per query and can exhaust RAM.',
        'Assuming DELETE shrinks the table file immediately; space is reclaimed for reuse by VACUUM, not returned to the OS.',
        'Leaving an unused logical replication slot behind, which makes PostgreSQL retain WAL until the disk fills.',
        'Sorting by pg_size_pretty() text instead of the raw byte count.',
      ],
      troubleshooting: [
        { problem: 'FATAL: sorry, too many clients already', fix: 'You hit max_connections. Close idle connections, add a connection pool (PgBouncer or your driver’s pool) and reduce job parallelism.' },
        { problem: 'Disk usage keeps growing on a frequently updated table', fix: 'Check n_dead_tup in pg_stat_user_tables and last_autovacuum; tune autovacuum for that table or redesign the job to avoid rewriting every row.' },
      ],
      references: [
        { title: 'Architectural Fundamentals', url: 'https://www.postgresql.org/docs/current/tutorial-arch.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Write-Ahead Logging (WAL)', url: 'https://www.postgresql.org/docs/current/wal-intro.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Database Page Layout', url: 'https://www.postgresql.org/docs/current/storage-page-layout.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Resource Consumption (shared_buffers, work_mem)', url: 'https://www.postgresql.org/docs/current/runtime-config-resource.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PGlite documentation', url: 'https://pglite.dev/docs/', publisher: 'ElectricSQL' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-oltp-olap-engines',
      title: 'OLTP vs OLAP, SQL vs NoSQL, and choosing an engine',
      summary: 'Transactional versus analytical workloads, row versus column storage, the NoSQL families, and when to use PostgreSQL, SQLite, DuckDB or PGlite.',
      minutes: 40,
      objectives: [
        'Distinguish OLTP and OLAP workloads by their query shapes and storage needs',
        'Explain why columnar storage speeds up analytics',
        'Describe the four main NoSQL families and when each is a good fit',
        'Choose between PostgreSQL, SQLite, DuckDB and PGlite for a given situation',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Two very different jobs

ShopFlow's databases serve two kinds of users with opposite needs.

**OLTP — Online Transaction Processing.** The website and apps. Thousands of tiny operations per second: *insert this order*, *read customer 17*, *decrement stock for SKU-0042*. Each touches a handful of rows found through a key, must finish in milliseconds and must never lose a committed write. PostgreSQL, MySQL, SQL Server and Oracle are classic OLTP engines.

**OLAP — Online Analytical Processing.** The data team, BI dashboards, finance. Few but heavy questions: *revenue per country per month for three years*, *conversion rate by acquisition channel*. Each scans millions of rows but only a few columns, aggregates them, and returns a small result. Snowflake, BigQuery, Redshift, Databricks SQL, ClickHouse and DuckDB are OLAP engines.

| | OLTP | OLAP |
|---|---|---|
| Typical query | Point lookup or small update by key | Scan + aggregate over many rows |
| Rows touched per query | 1–100 | Millions to billions |
| Columns touched | Most of a row | A few of many |
| Latency goal | Milliseconds | Seconds to minutes |
| Concurrency | Thousands of users | Tens of analysts and jobs |
| Schema style | Normalized (3NF) — Module 5 | Denormalized star schemas — Phase 4 |
| Storage layout | Row-oriented | Column-oriented |

\`\`\`sql
-- OLTP: fetch one order by primary key (an index lookup, ~1 page read)
SELECT * FROM orders WHERE order_id = 1042;

-- OLAP: aggregate the whole table (reads every row of two columns)
SELECT status, count(*) AS orders
FROM orders
GROUP BY status;
\`\`\`

(\`GROUP BY\` collapses rows sharing a value into one output row per group, and \`count(*)\` counts rows per group. You'll master it in Module 3 — here, notice the *shape* of the work.)

## Row stores vs column stores

A **row store** keeps all columns of a row together on the same page. Perfect for OLTP: reading order 1042 fetches one page containing the whole row.

A **column store** keeps each column's values together. To sum \`amount\` over 100 million payments it reads only the \`amount\` column — perhaps 5 % of the table's bytes — and similar values sitting next to each other compress extremely well (run-length encoding, dictionaries). Engines then process values in batches ("vectorised execution") using modern CPU instructions.

\`\`\`mermaid
flowchart LR
  subgraph row["Row store (PostgreSQL heap)"]
    r1["1 | Ana | DE | 120.00"]
    r2["2 | Ben | US | 75.50"]
    r3["3 | Chloe | FR | 42.00"]
  end
  subgraph col["Column store (Parquet, DuckDB, Snowflake)"]
    c1["id: 1, 2, 3"]
    c2["name: Ana, Ben, Chloe"]
    c3["country: DE, US, FR"]
    c4["amount: 120.00, 75.50, 42.00"]
  end
\`\`\`

The trade-off: a column store makes single-row inserts and updates expensive (one write per column file), which is why analytical systems load data in **batches** and why OLTP stays on row stores.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-oltp-olap-classify',
              prompt: 'Which query is the best fit for a column-oriented OLAP engine?',
              options: [
                'Update the shipping address of order 918274',
                'Insert one new payment row when a customer pays',
                'Average order value per country per month over the last three years',
                'Fetch customer 17 to render their profile page',
              ],
              answer: 2,
              explanation:
                'Aggregating a few columns across many rows is the OLAP pattern that column stores accelerate. The other three are OLTP operations touching single rows by key, which row stores handle best.',
              tags: ['db-oltp-olap'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-columnar-inserts',
              prompt: 'Column stores are ideal for high-frequency single-row inserts and updates.',
              answer: false,
              explanation: 'Each row is spread across one file or segment per column, so single-row writes are expensive. Column stores prefer large batched loads; OLTP traffic belongs in row stores.',
              tags: ['db-oltp-olap'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-oltp-point-lookup',
            title: 'OLTP: a primary-key lookup',
            prompt: md`The customer-service tool needs one product's details. Return **every column** of the product whose \`product_id\` is **7**.`,
            starter: `SELECT *\nFROM products;`,
            hints: [
              'Keep SELECT * — the task asks for every column — but restrict the rows.',
              'Use a WHERE clause comparing the primary key to 7.',
              'SELECT * FROM products WHERE product_id = 7;',
            ],
            solution: `SELECT *\nFROM products\nWHERE product_id = 7;`,
            solutionExplanation: md`A predicate on the **primary key** lets PostgreSQL walk the primary-key index straight to one row — the archetypal OLTP access path. In Module 6 you'll confirm with \`EXPLAIN\` that this uses an *Index Scan* instead of reading the whole table.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'Exactly product 7', expected: 'SELECT * FROM products WHERE product_id = 7' }],
            tags: ['sql-where', 'db-oltp-olap'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-olap-preview',
            title: 'OLAP: totals per payment method',
            prompt: md`Finance wants an analytical summary of the \`payments\` table: for each **method**, return the method, the **number of payments** and the **sum of amount**. (This previews \`GROUP BY\`: put the grouping column in both the SELECT list and the GROUP BY clause.)`,
            starter: `SELECT method, count(*)\nFROM payments;`,
            hints: [
              'count(*) and sum(amount) are aggregate functions: they need a GROUP BY when mixed with a plain column.',
              'Add GROUP BY method at the end and a third column sum(amount).',
              'SELECT method, count(*) AS payments, sum(amount) AS total FROM payments GROUP BY method;',
            ],
            solution: `SELECT method, count(*) AS payments, sum(amount) AS total_amount\nFROM payments\nGROUP BY method;`,
            solutionExplanation: md`Without \`GROUP BY\`, PostgreSQL refuses to mix a plain column with aggregates (*column "payments.method" must appear in the GROUP BY clause*). With it, rows are bucketed by method and each bucket collapses to one output row. Note that refunds (negative amounts) reduce the sum — a reminder to always understand sign conventions before reporting revenue.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'One row per method with count and sum', expected: 'SELECT method, count(*), sum(amount) FROM payments GROUP BY method' }],
            tags: ['sql-group-by', 'db-oltp-olap'],
          },
        },
        {
          type: 'text',
          md: md`
## SQL vs NoSQL

"NoSQL" is an umbrella for non-relational stores that became popular around 2009 for workloads where a single relational server struggled: huge write volumes, flexible schemas, global distribution. The main families:

| Family | Data shape | Examples | Good for |
|---|---|---|---|
| **Key-value** | key → opaque value | Redis, DynamoDB (also document-ish) | Caches, sessions, counters, feature lookups |
| **Document** | key → JSON-like document | MongoDB, Couchbase, Firestore | Self-contained records with varied fields, read/written as a whole |
| **Wide-column** | row key → sparse columns, partitioned | Cassandra, ScyllaDB, Bigtable | Massive write throughput, time series, known access patterns |
| **Graph** | nodes and edges | Neo4j, Amazon Neptune | Relationships many hops deep: fraud rings, recommendations |

NoSQL systems trade away some relational features — joins, ad-hoc queries, multi-row transactions, strict schemas — for scale or flexibility. You usually **design the tables around the queries** you'll run, and accept duplication.

Today the line is blurry: PostgreSQL stores and indexes JSON documents (\`jsonb\`, Module 4), MongoDB has multi-document transactions, and distributed SQL databases (CockroachDB, Spanner, YugabyteDB) scale horizontally with full SQL.

**A data engineer's rule of thumb:** default to a relational database for systems of record; choose NoSQL for a specific, measured need. And whatever the source, you will often *extract from* NoSQL systems into a relational or lakehouse warehouse — so expect to flatten JSON documents into tables.

## PostgreSQL vs SQLite vs DuckDB vs PGlite

| | PostgreSQL | SQLite | DuckDB | PGlite |
|---|---|---|---|---|
| Architecture | Client/server, process per connection | Embedded library inside your app | Embedded library inside your app/notebook | PostgreSQL compiled to WebAssembly, embedded in a browser or Node.js |
| Workload | OLTP (and decent analytics) | OLTP for one app/device | OLAP (columnar, vectorised) | OLTP-style, single user |
| Concurrency | Many readers and writers | Many readers, one writer at a time | Single process; one writer | One connection |
| Storage | Data directory on a server | One \`.db\` file | One \`.duckdb\` file, or query Parquet/CSV directly | Memory or browser storage (IndexedDB/OPFS) |
| Typical use | Production apps, source systems, small warehouses | Mobile apps, desktop apps, tests, edge devices | Local analytics, data engineering on a laptop, pipelines on files | Teaching, in-browser apps, tests, prototypes |
| SQL dialect | PostgreSQL | SQLite (dynamically typed) | PostgreSQL-flavoured | Exactly PostgreSQL |

Things to remember:

- **SQLite** is the most deployed database in the world (it's inside every phone). Its type system is *dynamic*: by default a column declared \`integer\` will happily store \`'hello'\` unless you declare the table \`STRICT\`. Great for application storage; not for shared multi-writer servers.
- **DuckDB** is "SQLite for analytics". It reads Parquet and CSV files directly (\`SELECT … FROM 'orders/*.parquet'\`) and is often the fastest way to analyse gigabytes on a laptop — including the 8 GB Linux machine. You'll use it heavily in Phases 4 and 7.
- **PGlite** is what powers this academy. Because it *is* PostgreSQL, everything you learn here — syntax, functions, planner behaviour, MVCC — transfers directly to a real server. Its limits are about *environment*, not SQL: one connection (so no real concurrency demos), no network clients, no \`pg_dump\` binary, and authentication isn't meaningful. The local-setup lesson in Module 6 shows you how to run a full PostgreSQL server on macOS and Linux for the parts that need one.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-engine-choice',
              prompt: 'You have 6 GB of Parquet files on an 8 GB laptop and need to compute monthly revenue for a one-off analysis. Which engine fits best?',
              options: ['A new PostgreSQL server with the files loaded via INSERT', 'SQLite', 'DuckDB querying the Parquet files directly', 'A Neo4j graph database'],
              answer: 2,
              explanation:
                'DuckDB is an embedded columnar OLAP engine that reads Parquet in place and streams through data larger than memory. Loading into PostgreSQL row-by-row is slow and unnecessary for a one-off; SQLite is row-oriented and not built for this; a graph database solves relationship traversal, not aggregation.',
              tags: ['db-engines'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-nosql-family',
              prompt: 'A fraud team needs to find accounts connected to a known fraudster through up to five hops of shared devices, cards and addresses. Which NoSQL family is designed for this?',
              options: ['Key-value', 'Document', 'Wide-column', 'Graph'],
              answer: 3,
              explanation:
                'Multi-hop relationship traversal is the core strength of graph databases. In SQL you can do it with recursive CTEs (Module 4), but key-value, document and wide-column stores would require many round trips.',
              tags: ['db-nosql'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Real-world application: a typical ShopFlow data platform

\`\`\`mermaid
flowchart LR
  web["Website & apps"] --> pg[("PostgreSQL<br/>OLTP source")]
  app["Mobile app"] --> redis[("Redis<br/>sessions, cart cache")]
  app --> mongo[("MongoDB<br/>product reviews")]
  pg -->|CDC via WAL| kafka["Kafka"]
  mongo -->|batch export| lake[("Object storage<br/>Parquet / Iceberg")]
  kafka --> lake
  lake --> wh[("Warehouse / lakehouse<br/>OLAP")]
  wh --> bi["Dashboards & analysts"]
  lake --> duck["DuckDB on a laptop<br/>ad-hoc analysis"]
\`\`\`

Each engine does what it is best at: PostgreSQL keeps orders correct, Redis serves carts in microseconds, MongoDB stores free-form reviews, and the analytical layer answers business questions without touching production. Your job as a data engineer is to move data reliably between them — and SQL is the language you use at almost every hop.
`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Running heavy analytics on the production OLTP database',
          md: md`A "quick" three-year revenue query on the primary database competes with checkout traffic for CPU, I/O and shared buffers, and a long transaction holds back VACUUM. Run analytics on a **read replica** or, better, on an analytical copy of the data.`,
        },
      ],
      commonMistakes: [
        'Running large analytical scans on the production OLTP primary instead of a replica or warehouse.',
        'Choosing NoSQL "for scale" without a measured need, then rebuilding joins and transactions in application code.',
        'Assuming SQLite enforces declared column types (it does not unless the table is STRICT).',
        'Loading files into a database row by row for a one-off analysis that DuckDB could run on the files directly.',
      ],
      troubleshooting: [
        { problem: 'ERROR: column "payments.method" must appear in the GROUP BY clause or be used in an aggregate function', fix: 'Every non-aggregated column in the SELECT list must be listed in GROUP BY.' },
      ],
      references: [
        { title: 'Aggregate Functions', url: 'https://www.postgresql.org/docs/current/functions-aggregate.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Appropriate Uses For SQLite', url: 'https://www.sqlite.org/whentouse.html', publisher: 'SQLite' },
        { title: 'Why DuckDB', url: 'https://duckdb.org/why_duckdb', publisher: 'DuckDB Foundation' },
        { title: 'PGlite documentation', url: 'https://pglite.dev/docs/', publisher: 'ElectricSQL' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p3-q-m1-acid-owner',
      prompt: 'Which DBMS subsystem guarantees that a committed order survives a power cut one millisecond later?',
      options: ['The catalog', 'The query planner', 'The transaction manager with the write-ahead log', 'information_schema'],
      answer: 2,
      explanation: 'Durability comes from flushing WAL records at commit and replaying them after a crash. The catalog and information_schema describe structure; the planner chooses execution strategies.',
      tags: ['db-wal', 'db-fundamentals'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m1-foreign-key',
      prompt: 'A foreign key stores a pointer to the physical location of the referenced row.',
      answer: false,
      explanation: 'Relationships in the relational model are expressed by values: a foreign key stores the referenced row’s key value (e.g. customer_id = 17), and joins match values at query time. Physical locations (ctid) change when rows are updated.',
      tags: ['db-relational-model'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m1-tuple',
      prompt: 'In PostgreSQL terminology, what is a "tuple"?',
      options: ['A column', 'A stored version of a row', 'An index page', 'A transaction ID'],
      answer: 1,
      explanation: 'A tuple is a physical row version on a heap page. Because of MVCC, one logical row can have several tuples (versions) until VACUUM removes dead ones.',
      tags: ['db-mvcc'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m1-page-size',
      prompt: 'PostgreSQL stores tables and indexes in pages of ___ KB by default.',
      answers: [['8']],
      explanation: 'The default block size is 8 KB. EXPLAIN BUFFERS output and many sizing calculations count in these 8 KB pages.',
      tags: ['db-postgres-architecture'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m1-work-mem',
      prompt: 'A large ORDER BY spills to disk. Which setting controls the memory available to that sort?',
      options: ['shared_buffers', 'work_mem', 'max_connections', 'wal_level'],
      answer: 1,
      explanation: 'work_mem is the memory per sort/hash operation; above it, PostgreSQL writes temporary files. shared_buffers caches pages, max_connections limits clients, and wal_level controls how much information the WAL records.',
      tags: ['db-postgres-architecture'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m1-readers-writers',
      prompt: 'Under PostgreSQL’s MVCC, a long SELECT does not block concurrent UPDATEs of the rows it is reading.',
      answer: true,
      explanation: 'Readers see a snapshot of committed row versions; writers create new versions. Readers never block writers and writers never block readers (writers can still block other writers of the same row).',
      tags: ['db-mvcc'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m1-pglite-limit',
      prompt: 'Which of these can you NOT demonstrate with the in-browser PGlite engine?',
      options: ['MVCC system columns xmin and xmax', 'Two separate sessions blocking each other on a row lock', 'EXPLAIN ANALYZE', 'Creating roles and granting privileges'],
      answer: 1,
      explanation: 'PGlite runs PostgreSQL in single-user mode with exactly one connection, so you cannot open a second concurrent session to observe blocking. System columns, EXPLAIN ANALYZE, roles and GRANT all work because it is real PostgreSQL.',
      tags: ['db-engines'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m1-wide-column',
      prompt: 'Which store is designed for very high write throughput of time-series data with known access patterns, at the cost of ad-hoc joins?',
      options: ['Cassandra (wide-column)', 'Neo4j (graph)', 'SQLite (embedded relational)', 'DuckDB (embedded OLAP)'],
      answer: 0,
      explanation: 'Wide-column stores like Cassandra partition data by row key across many nodes and excel at massive writes for queries designed up front. Graph stores optimise traversals, SQLite targets single-app storage, DuckDB targets local analytics.',
      tags: ['db-nosql'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m1-catalog-view',
      prompt: 'The SQL-standard view listing every column of every table is `information_schema.___`.',
      answers: [['columns']],
      explanation: 'information_schema.columns has one row per column with table_schema, table_name, column_name, ordinal_position, data_type and is_nullable.',
      tags: ['db-catalog'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m1-duckdb-parquet',
      prompt: 'DuckDB can query Parquet files directly without loading them into tables first.',
      answer: true,
      explanation: 'DuckDB reads Parquet and CSV files in place (for example `SELECT * FROM \'orders/*.parquet\'`), which makes it a favourite tool for local data engineering work.',
      tags: ['db-engines'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m1-checkpoint',
      prompt: 'What does a checkpoint do?',
      options: [
        'Takes a full logical backup with pg_dump',
        'Writes all dirty pages from shared buffers to data files so WAL before that point is no longer needed for crash recovery',
        'Kills idle connections',
        'Rebuilds every index',
      ],
      answer: 1,
      explanation: 'At a checkpoint all modified pages are flushed to the data files; crash recovery then only needs to replay WAL written after the checkpoint. It is not a backup, does not manage connections, and does not rebuild indexes.',
      tags: ['db-wal'],
    },
  ],
  assignment: {
    title: 'Map ShopFlow’s ecommerce schema',
    md: md`
Write a one-page **data map** of the ecommerce database for a new teammate. Use only queries against the catalog — no guessing.

1. List every table and its column count (the graded query below).
2. For each table, note its primary key (\`information_schema.table_constraints\` where \`constraint_type = 'PRIMARY KEY'\`) and its foreign keys.
3. Record each table's total size with \`pg_total_relation_size\`.
4. Classify each table as *entity* (customers, products) or *event/transaction* (orders, order_items, payments) and write one sentence on how it is likely to grow.
5. Add a short paragraph: which of these queries are OLTP-style and which OLAP-style, and where you would run each in production.

Keep the document in your notes — you'll extend it into an ER diagram in Module 5.
`,
    exercise: {
      kind: 'sql',
      id: 'p3-ex-m1-assignment-column-counts',
      title: 'Column count per table',
      prompt: md`Return **table_name** and the **number of columns** for every table in the \`public\` schema, using \`information_schema.columns\`.`,
      starter: `SELECT table_name\nFROM information_schema.columns\nWHERE table_schema = 'public';`,
      hints: [
        'You need one output row per table: that is a GROUP BY on table_name.',
        'count(*) counts the column rows in each group.',
        "SELECT table_name, count(*) FROM information_schema.columns WHERE table_schema = 'public' GROUP BY table_name;",
      ],
      solution: `SELECT table_name, count(*) AS column_count\nFROM information_schema.columns\nWHERE table_schema = 'public'\nGROUP BY table_name;`,
      solutionExplanation: md`Each row of \`information_schema.columns\` is one column, so grouping by \`table_name\` and counting gives the column count. Filtering to \`public\` excludes the hundreds of catalog columns in \`pg_catalog\` and \`information_schema\` themselves.`,
      difficulty: 'beginner',
      datasets: ['ecommerce'],
      checks: [{ type: 'resultMatches', name: 'One row per table with its column count', expected: "SELECT table_name, count(*) FROM information_schema.columns WHERE table_schema = 'public' GROUP BY table_name" }],
      tags: ['db-catalog', 'sql-group-by'],
    },
  },
};

export default m1;
