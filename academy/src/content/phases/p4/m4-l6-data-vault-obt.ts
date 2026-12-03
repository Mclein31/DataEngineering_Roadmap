import type { Lesson } from '../../types';
import { md } from './md';

const vaultSetup = md`
CREATE TABLE stg_customer (
  customer_id text,
  name        text,
  city        text
);
INSERT INTO stg_customer VALUES
  ('C-001',  'Ana Silva', 'Porto'),
  (' c-002', 'Bob Lee',   'Faro'),
  ('C-003',  'Cy Wong',   'Lisbon');

CREATE TABLE hub_customer (
  hub_customer_hk text PRIMARY KEY,         -- hash of the normalised business key
  customer_bk     text NOT NULL,
  load_dts        timestamp NOT NULL,
  record_source   text NOT NULL
);
CREATE TABLE sat_customer (
  hub_customer_hk text NOT NULL REFERENCES hub_customer,
  load_dts        timestamp NOT NULL,
  hashdiff        text NOT NULL,            -- hash of the payload, to detect change
  name            text,
  city            text,
  record_source   text NOT NULL,
  PRIMARY KEY (hub_customer_hk, load_dts)
);
-- State left by yesterday's load (2025-03-01): C-001 lived in Lisbon, C-003 in Lisbon.
INSERT INTO hub_customer VALUES
  (md5('C-001'), 'C-001', TIMESTAMP '2025-03-01 02:00:00', 'shop_db'),
  (md5('C-003'), 'C-003', TIMESTAMP '2025-03-01 02:00:00', 'shop_db');
INSERT INTO sat_customer VALUES
  (md5('C-001'), TIMESTAMP '2025-03-01 02:00:00', md5('Ana Silva|Lisbon'), 'Ana Silva', 'Lisbon', 'shop_db'),
  (md5('C-003'), TIMESTAMP '2025-03-01 02:00:00', md5('Cy Wong|Lisbon'),   'Cy Wong',   'Lisbon', 'shop_db');
`;

const vaultStarter = md`
-- Today's load timestamp is TIMESTAMP '2025-03-02 02:00:00' and the record source is 'shop_db'.
-- 1) INSERT new business keys into hub_customer (never update or delete).
-- 2) INSERT a satellite row only when the payload changed or the customer has no satellite row.

SELECT (SELECT count(*) FROM hub_customer) AS hubs, (SELECT count(*) FROM sat_customer) AS sat_rows;
`;

const vaultSolution = md`
INSERT INTO hub_customer (hub_customer_hk, customer_bk, load_dts, record_source)
SELECT DISTINCT md5(upper(trim(s.customer_id))), upper(trim(s.customer_id)),
       TIMESTAMP '2025-03-02 02:00:00', 'shop_db'
FROM stg_customer s
WHERE NOT EXISTS (
  SELECT 1 FROM hub_customer h
  WHERE h.hub_customer_hk = md5(upper(trim(s.customer_id)))
);

INSERT INTO sat_customer (hub_customer_hk, load_dts, hashdiff, name, city, record_source)
SELECT md5(upper(trim(s.customer_id))), TIMESTAMP '2025-03-02 02:00:00',
       md5(s.name || '|' || s.city), s.name, s.city, 'shop_db'
FROM stg_customer s
WHERE NOT EXISTS (
  SELECT 1 FROM sat_customer t
  WHERE t.hub_customer_hk = md5(upper(trim(s.customer_id)))
    AND t.hashdiff = md5(s.name || '|' || s.city)
    AND t.load_dts = (SELECT max(x.load_dts) FROM sat_customer x WHERE x.hub_customer_hk = t.hub_customer_hk)
);

SELECT (SELECT count(*) FROM hub_customer) AS hubs, (SELECT count(*) FROM sat_customer) AS sat_rows;
`;

const lesson: Lesson = {
  id: 'p4-data-vault-and-one-big-table',
  title: 'Alternative methodologies: Data Vault 2.0, one big table, and when Kimball still wins',
  summary:
    'Understand hubs, links and satellites, load them insert-only and idempotently, compare them with star schemas and one-big-table designs, and choose by team and requirements.',
  minutes: 85,
  objectives: [
    'Describe hubs, links and satellites and what each stores',
    'Load a hub and a satellite insert-only and idempotently using normalised business keys and a hashdiff',
    'Explain why the Data Vault is usually a layer under star-schema marts, not a replacement for them',
    'Build a one-big-table (OBT) from a star and name its failure modes (fan-out, restatement, PII spread)',
    'Choose between 3NF, star schema, Data Vault and OBT from team size, source count, audit needs and change rate',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## When the star schema starts to hurt

A star schema bakes decisions into the load: the grain, which attributes are Type 1 or Type 2, how sources are merged into one \`dim_customer\`. That is exactly what makes it pleasant to query, and exactly what hurts in three situations:

- **Many sources, one customer.** The shop database, the CRM and the support tool each have a "customer". Merging them into one dimension means resolving conflicts *before loading*, and every new source reopens the dimension design.
- **Audit and regulation.** "Show us exactly what the CRM sent on 12 March, even though you have since corrected it." A dimension that overwrote or merged the data cannot.
- **Big teams, constant change.** If the customer dimension's load is one giant job, five engineers wait on each other, and a source change breaks it.

**Data Vault 2.0** (Dan Linstedt) is a modeling method built for those pressures. It separates *what exists* (business keys), *how things relate* and *what we know about them over time*, and it never updates or deletes. Business rules are applied later, in layers on top.

## The three building blocks

| Table | Stores | Key columns | Changes? |
|---|---|---|---|
| **Hub** | The **unique list of business keys** of one entity (customer ids, order numbers) | hash key, business key, \`load_dts\`, \`record_source\` | Insert only, when a *new* key is first seen |
| **Link** | A **relationship** between two or more hubs (customer placed order) | hash of the combined keys, the hub keys, \`load_dts\`, \`record_source\` | Insert only, when a new relationship appears |
| **Satellite** | The **descriptive attributes** of a hub or link, with their history | hub/link hash key + \`load_dts\`, \`hashdiff\`, the payload columns, \`record_source\` | Insert only: a new row when the payload changes |

\`\`\`mermaid
erDiagram
  HUB_CUSTOMER ||--o{ SAT_CUSTOMER : "descriptive history"
  HUB_CUSTOMER ||--o{ LINK_CUSTOMER_ORDER : "placed"
  HUB_ORDER ||--o{ LINK_CUSTOMER_ORDER : "belongs to"
  HUB_ORDER ||--o{ SAT_ORDER : "descriptive history"
  HUB_CUSTOMER {
    text hub_customer_hk PK
    text customer_bk
    timestamp load_dts
    text record_source
  }
  SAT_CUSTOMER {
    text hub_customer_hk FK
    timestamp load_dts
    text hashdiff
    text name
    text city
  }
\`\`\`

A few conventions you will see everywhere:

- **Hash keys** (\`hub_customer_hk = md5(...)\` or a SHA family hash) replace sequence-generated surrogate keys. They can be computed independently by any loader, in parallel, without a lookup against the hub. AutomateDV, the main dbt package for Data Vault 2.0, describes the hub's primary key as "usually a hashed representation of the natural key".
- **Normalise before hashing.** \`'C-001'\`, \`' c-001'\` and \`'C-001 '\` must hash to the *same* key, so apply \`upper(trim(...))\` (and a documented rule for NULLs and for the delimiter in compound keys) first. If you skip this, the same customer enters the hub twice and nothing complains.
- **\`hashdiff\`** is a hash of the payload columns. To see whether a customer changed, compare one hash to the latest satellite row's hash instead of comparing every column.
- **\`load_dts\` and \`record_source\`** make every row traceable: when did we learn this, and from which system.

Because every table is insert-only, the vault is a complete, auditable history of *what each source told us, when*. Satellites are also split by source or by rate of change (a \`sat_customer_crm\`, a \`sat_customer_shop\`), which is how two teams load the same customer without touching each other.

> **The vault is not what analysts query.** Raw hubs, links and satellites need many joins and point-in-time logic. Teams build **information marts** (star schemas, or OBTs) on top of the vault as views or tables. The vault is the integration and audit layer; the marts are the serving layer. In the medallion vocabulary you will see in the next lessons, a raw vault sits roughly at silver with the audit properties of bronze.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-dv-where-history',
          prompt: 'In a Data Vault, where does a customer\'s changing `city` live, and how is a change recorded?',
          options: [
            'In the hub, by updating the row',
            'In a satellite, by inserting a new row when the payload (hashdiff) changes',
            'In a link, by deleting the old relationship',
            'In the fact table, as a Type 1 overwrite',
          ],
          answer: 1,
          explanation:
            'Hubs only hold the business key. Descriptive attributes live in satellites, and a change appends a new satellite row with a new `load_dts` and `hashdiff`. Nothing is updated or deleted, which is what makes the vault auditable.',
          tags: ['data-vault', 'satellite'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-dv-normalise',
          prompt: 'Why is the business key normalised (for example `upper(trim(key))`) BEFORE it is hashed into the hub key?',
          options: [
            'To make the hash shorter',
            'So that the same real-world key written differently by two sources produces the same hash and does not create duplicate hub rows',
            'Because MD5 only accepts upper-case input',
            'To encrypt the key',
          ],
          answer: 1,
          explanation:
            'Hashes differ completely for `C-001` and ` c-001`. Without a documented normalisation rule the same customer is inserted into the hub twice and later joins silently split the history.',
          tags: ['data-vault', 'hash-keys'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Loading a hub and a satellite: insert-only and idempotent

Both loads are "insert what is new" statements, which is why they are naturally safe to retry.

**Hub:** insert the normalised business keys that are not yet in the hub.

\`\`\`sql
INSERT INTO hub_customer (hub_customer_hk, customer_bk, load_dts, record_source)
SELECT DISTINCT md5(upper(trim(s.customer_id))), upper(trim(s.customer_id)), :load_dts, 'shop_db'
FROM stg_customer s
WHERE NOT EXISTS (SELECT 1 FROM hub_customer h WHERE h.hub_customer_hk = md5(upper(trim(s.customer_id))));
\`\`\`

**Satellite:** insert a row only when the staged payload hash differs from the **latest** satellite row for that key (or no row exists yet).

\`\`\`sql
INSERT INTO sat_customer (...)
SELECT ... FROM stg_customer s
WHERE NOT EXISTS (
  SELECT 1 FROM sat_customer t
  WHERE t.hub_customer_hk = md5(upper(trim(s.customer_id)))
    AND t.hashdiff = md5(s.name || '|' || s.city)
    AND t.load_dts = (SELECT max(x.load_dts) FROM sat_customer x WHERE x.hub_customer_hk = t.hub_customer_hk)
);
\`\`\`

Run either statement twice and the second run inserts nothing. Comparing with the **latest** row (not with *any* row) matters: if a customer moves Lisbon → Porto → Lisbon, the third state must be inserted even though a "Lisbon" row exists in the history.

The business keys of your loaded rows are what links to the downstream star: \`dim_customer\` becomes a view over \`hub_customer\` joined to the latest (or, for Type 2, all) rows of the satellites, with \`valid_from = load_dts\` and \`valid_to = lead(load_dts)\`.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-vault-hub-satellite-load',
        title: 'Load a hub and a satellite insert-only, from a staging extract',
        difficulty: 'advanced',
        tags: ['data-vault', 'hub', 'satellite', 'idempotency', 'hash-keys'],
        datasets: [],
        setup: vaultSetup,
        prompt: md`
\`stg_customer\` is today's extract. \`hub_customer\` and \`sat_customer\` contain yesterday's load. Write the two \`INSERT\` statements for today's load (load timestamp \`TIMESTAMP '2025-03-02 02:00:00'\`, record source \`'shop_db'\`):

1. **Hub:** the normalised business key is \`upper(trim(customer_id))\`, and the hub key is \`md5(<normalised key>)\`. Insert only keys that are not in the hub yet.
2. **Satellite:** \`hashdiff = md5(name || '|' || city)\`. Insert a row for a customer only if their latest satellite row has a different \`hashdiff\`, or they have no satellite row.

Do **not** update or delete anything. (Staged \`' c-002'\` is a new customer, \`C-001\` moved from Lisbon to Porto, \`C-003\` is unchanged.) Finish with a \`SELECT\` of your choice.
`,
        starter: vaultStarter,
        hints: [
          'Hub: `INSERT INTO hub_customer (...) SELECT DISTINCT md5(upper(trim(s.customer_id))), upper(trim(s.customer_id)), TIMESTAMP \'2025-03-02 02:00:00\', \'shop_db\' FROM stg_customer s WHERE NOT EXISTS (...)`.',
          'The hub\'s `NOT EXISTS` compares `h.hub_customer_hk` with `md5(upper(trim(s.customer_id)))`. Without the normalisation, `\' c-002\'` would not match and could even duplicate.',
          'Satellite: insert from `stg_customer s WHERE NOT EXISTS (SELECT 1 FROM sat_customer t WHERE t.hub_customer_hk = <key> AND t.hashdiff = <new hashdiff> ...)`.',
          'To compare only with the LATEST satellite row, add `AND t.load_dts = (SELECT max(x.load_dts) FROM sat_customer x WHERE x.hub_customer_hk = t.hub_customer_hk)` inside the `NOT EXISTS`.',
        ],
        solution: vaultSolution,
        solutionExplanation: md`
The hub statement inserts only the key that is new after normalisation (\`C-002\`: the staged value \`' c-002'\` becomes \`C-002\` before hashing, so it cannot collide with or duplicate an existing key). \`C-001\` and \`C-003\` are already there and are skipped.

The satellite statement keeps a staged row only when *no* latest satellite row carries the same \`hashdiff\`. \`C-001\` moved (Lisbon → Porto), so the hashes differ and a new row is appended; \`C-002\` has no satellite row yet, so it is added; \`C-003\` matches its latest row and is skipped. Yesterday's rows are untouched, so the vault still answers "where did C-001 live on 1 March?", and running both statements again inserts nothing.
`,
        checks: [
          { type: 'assert', name: 'Hub has three business keys, normalised', query: "SELECT count(*) = 3 AND count(*) FILTER (WHERE customer_bk = 'C-002') = 1 AND count(*) FILTER (WHERE customer_bk <> upper(trim(customer_bk))) = 0 FROM hub_customer" },
          { type: 'assert', name: 'Hub key is the md5 of the normalised key', query: "SELECT hub_customer_hk = md5('C-002') FROM hub_customer WHERE customer_bk = 'C-002'" },
          { type: 'assert', name: 'Satellite has 4 rows: 2 old + C-001 change + C-002 new', query: "SELECT count(*) = 4 FROM sat_customer" },
          { type: 'assert', name: 'History was not rewritten', query: "SELECT count(*) = 1 FROM sat_customer WHERE hub_customer_hk = md5('C-001') AND city = 'Lisbon' AND load_dts = TIMESTAMP '2025-03-01 02:00:00'" },
          { type: 'assert', name: 'C-001 has a new current row in Porto; C-003 did not get a duplicate', query: "SELECT (SELECT city FROM sat_customer WHERE hub_customer_hk = md5('C-001') ORDER BY load_dts DESC LIMIT 1) = 'Porto' AND (SELECT count(*) FROM sat_customer WHERE hub_customer_hk = md5('C-003')) = 1" },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## What it costs, and when it is worth it

Data Vault trades **query simplicity** for **load flexibility and auditability**:

- **More tables and joins.** A customer with two satellites needs a hub and two satellites joined on key and time. Teams add **PIT** (point-in-time) and **bridge** tables to make marts cheap to build.
- **A second modeling step.** You still need the star (or OBT) on top for analysts, so you build two models.
- **Discipline.** Hash and normalisation rules, naming, and satellite-splitting rules must be written down and followed by everyone, which is why teams usually rely on a code generator (AutomateDV for dbt, or in-house templates).

It pays off with **many source systems, strict audit or lineage requirements, large teams loading in parallel, and sources that change often**. It does not pay off for a five-person team with one PostgreSQL source and a dozen dashboards: a star schema (and an honest staging layer) is faster to build and to explain.

## One big table (OBT)

At the other end is the **one big table**: a wide, fully denormalised table, one row per fact grain, with every dimension attribute copied into it. In a columnar warehouse repeated text compresses well, scans read only the columns they need, and analysts never write a join.

\`\`\`sql
CREATE VIEW obt_sales AS
SELECT f.order_id, f.line_no, f.quantity, f.net_amount,
       d.year_month, c.country, c.segment, p.category, p.brand
FROM fact_sales f
JOIN dim_date d USING (date_key)
JOIN dim_customer c USING (customer_key)
JOIN dim_product p USING (product_key);
\`\`\`

OBT is strong for **one well-understood domain feeding BI or ML features**. Its failure modes are the ones this lesson's other patterns exist to prevent:

1. **Fan-out.** Flattening a multivalued dimension (several tags per product) repeats the fact row once per tag, so \`sum(net_amount)\` is inflated. The grain must still be declared and defended.
2. **Restating history.** If \`segment\` changes, do you rewrite millions of rows, or keep the as-of value (Type 2 thinking) and lose "current"? The wide table forces the SCD decision into the build.
3. **Two OBTs, two definitions of revenue.** Without a shared fact and conformed dimensions underneath, each OBT quietly re-implements the logic.
4. **PII everywhere.** A copied email or address column is in every row, in every copy, and retention rules must reach all of them.
5. **Column sprawl.** Hundreds of columns with unclear owners.

The practical rule: **build the OBT from the star as a view or a derived table, not instead of it.** You keep conformed dimensions and the grain in the star, and you give consumers the convenience of the flat shape.

### Choosing

| | 3NF (source-shaped) | Star schema (Kimball) | Data Vault 2.0 | One big table |
|---|---|---|---|---|
| **Best for** | Application writes | Understandable analytics on conformed dimensions | Integrating many sources with full audit | One domain, BI or ML, simplest queries |
| **Query effort** | Many joins | Few joins | Many joins, so build marts | None |
| **Handles source change** | Poorly | Moderately (changes the load) | Well (new satellite or hub) | Poorly (rebuilds the table) |
| **History / audit** | Only current state | Via SCD choices | Complete by design | Whatever the build keeps |
| **Typical team** | App developers | Most analytics teams | Larger or regulated organisations | Small or domain teams |

You are not choosing a religion: many platforms land raw data (bronze), integrate it in a vault or an integrated silver layer, expose stars in gold, and publish OBTs for specific dashboards or feature stores.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'truefalse',
          id: 'p4-q-dv-insert-only',
          prompt: 'In a Data Vault load, when a source attribute changes, the existing satellite row is updated in place so that the table always shows one row per business key.',
          answer: false,
          explanation:
            'Vault tables are insert-only. A change appends a new satellite row with a new `load_dts`. The "one row per key" current view is a query (latest row per key), not the stored shape.',
          tags: ['data-vault', 'insert-only'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-obt-fanout',
          prompt: 'A one-big-table is built by joining `fact_sales` to a product dimension that lists SEVERAL tags per product. Total revenue from the OBT is 1.8 times the real figure. What happened?',
          options: [
            'Compression changed the numbers',
            'The multivalued tag attribute repeated each fact row once per tag (fan-out), so revenue is summed several times',
            'The OBT used a different time zone',
            'OBTs cannot contain revenue',
          ],
          answer: 1,
          explanation:
            'Flattening a one-to-many attribute multiplies the fact rows. Either keep tags out of the OBT, store them as an array that is never unnested for sums, or use a bridge with weights in the star underneath.',
          tags: ['one-big-table', 'fan-out', 'grain'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-model-choice',
          prompt: 'A 4-person team has one PostgreSQL source, no audit requirement and twelve dashboards. Which modeling approach is the best default?',
          options: [
            'A full Data Vault 2.0 with PIT and bridge tables',
            'A star schema (with a clear grain and conformed dimensions), optionally exposing a flat view for specific dashboards',
            'Query the 3NF source tables directly forever',
            'One OBT per dashboard, each with its own revenue logic',
          ],
          answer: 1,
          explanation:
            'The vault\'s benefits (many sources, audit, parallel teams) do not apply and its cost does. A star schema is quick to build and explain; a flat view on top gives convenience without redefining metrics per dashboard.',
          tags: ['data-modeling', 'trade-offs'],
        },
      ],
    },
  ],
  commonMistakes: [
    'Hashing business keys without normalising case, whitespace and NULLs, so one customer becomes several hub rows.',
    'Updating satellite rows in place and destroying the audit trail that justified the vault.',
    'Comparing a staged row with any historical satellite row instead of the latest one, so a return to an older value is never recorded.',
    'Letting analysts query raw hubs and satellites instead of building marts.',
    'Adopting the vault for a small single-source project because it sounds rigorous.',
    'Replacing the star with an OBT, so conformed dimensions and the grain disappear and every team defines revenue differently.',
    'Joining a multivalued attribute into an OBT without checking `count(*)` and `sum()` before and after.',
  ],
  troubleshooting: [
    {
      problem: 'The hub contains the same customer twice.',
      fix: 'The business key was hashed before normalisation (case, spaces, leading zeros) or by different rules in different loaders. Fix the rule in one shared function, rebuild the keys and add a test that compares `count(*)` with `count(DISTINCT customer_bk)`.',
    },
    {
      problem: 'Re-running the satellite load inserts the same rows again.',
      fix: 'The load compares against all rows or against the wrong column set. Compare `hashdiff` with the latest row of that key only, and make sure the payload used for the hash is identical in staging and in the load.',
    },
    {
      problem: 'Revenue in the OBT does not match the fact table.',
      fix: 'A join fanned out. Compare `count(*)` of the OBT with the fact, find the dimension with more than one row per key, and fix it (bridge, aggregate or drop the attribute).',
    },
  ],
  references: [
    { title: 'AutomateDV: Hubs (structure of a Data Vault 2.0 hub)', url: 'https://automate-dv.readthedocs.io/en/latest/tutorial/tut_hubs/', publisher: 'Datavault Ltd' },
    { title: 'AutomateDV: Satellites (hashdiff, payload, load date, record source)', url: 'https://automate-dv.readthedocs.io/en/latest/tutorial/tut_satellites/', publisher: 'Datavault Ltd' },
    { title: 'Data Vault Alliance', url: 'https://datavaultalliance.com/', publisher: 'Data Vault Alliance' },
    { title: 'Kimball Group: Dimensional Modeling Techniques', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/', publisher: 'Kimball Group' },
    { title: 'PostgreSQL: md5() and other string functions', url: 'https://www.postgresql.org/docs/current/functions-string.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: Subquery expressions (NOT EXISTS)', url: 'https://www.postgresql.org/docs/current/functions-subquery.html', publisher: 'PostgreSQL Global Development Group' },
  ],
};

export default lesson;
