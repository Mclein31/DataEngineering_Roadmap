import { md } from './md';
import type { Deepening } from './deepen';

export const deepenC: Record<string, Deepening> = {
  /* ------------------------------------------------------------------ */
  'p3-database-security': {
    minutes: 25,
    objectives: ['Protect personal data with masking views, least privilege and authentication hygiene', 'Explain encryption in transit and at rest and what each does and does not protect'],
    blocks: [
      {
        type: 'text',
        md: md`
## Defence in depth for a data platform

No single control protects data. Think in **layers**, so that when one fails (a leaked password, a mis-granted role, a misconfigured bucket) another still holds.

\`\`\`mermaid
flowchart TB
  N["Network: private subnet, firewall,<br/>pg_hba.conf allow-list"] --> A["Authentication: SCRAM-SHA-256,<br/>short-lived credentials, no shared logins"]
  A --> R["Authorization: roles, least privilege,<br/>column grants, row-level security"]
  R --> V["Exposure: masking views, aggregates only"]
  V --> E["Encryption: TLS in transit,<br/>disk / backup encryption at rest"]
  E --> L["Audit: logs, pgaudit, access reviews"]
\`\`\`

### Authentication hygiene

- Passwords are stored as **SCRAM-SHA-256** hashes (the default since PostgreSQL 14). The older MD5 scheme is deprecated and newer releases warn when it is still used, so migrate legacy roles by resetting their passwords under \`password_encryption = scram-sha-256\`.
- **One role per person or service**, never a shared "analyst" login: you cannot revoke or audit a shared login. Group privileges in roles (\`NOLOGIN\`) and grant those roles to individuals.
- Prefer **short-lived credentials** (cloud IAM database authentication, Vault-issued passwords) and keep secrets in a secret manager, not in code, notebooks or CI logs. A password committed to Git must be considered public, even after deletion.
- \`pg_hba.conf\` decides *who may connect from where and how*: allow your application subnet, require \`hostssl\`, and never leave \`trust\` authentication on a reachable server.

### Encryption: in transit and at rest

**TLS** protects data on the wire between application and database (set \`sslmode=verify-full\` in clients, so they also check the server certificate). **Encryption at rest** (encrypted volumes, managed-service KMS keys, encrypted backups) protects against stolen disks and backup files. Neither protects against a legitimate login that runs \`SELECT *\` — that is the job of authorization and masking. PostgreSQL has no built-in transparent column encryption; \`pgcrypto\` can encrypt specific values, at the cost that you can no longer index or compare them directly and must manage keys outside the database.

### Masking: expose what the audience needs

Analysts usually need *patterns* (email domain, country) not identities. A **view** gives you a masked interface and combines naturally with privileges:

\`\`\`sql
CREATE VIEW customers_masked AS
SELECT customer_id,
       left(email, 2) || '***@' || split_part(email, '@', 2) AS masked_email,
       country
FROM customers;

REVOKE ALL ON customers FROM analyst;           -- no direct access to PII
GRANT  SELECT ON customers_masked TO analyst;   -- masked view only (owner's rights apply)
\`\`\`

Because the view runs with its **owner's** privileges (the default), \`analyst\` can read the masked columns without access to the table behind them. For irreversible but joinable pseudonyms use a keyed hash (\`encode(hmac(email, 'secret', 'sha256'), 'hex')\`, from \`pgcrypto\`) so analysts can still count distinct customers and join datasets without seeing anyone's address.

### Privacy law in practice (GDPR-style obligations)

- **Minimisation**: do not copy PII into every mart "just in case".
- **Erasure requests**: you must find a person's data in *all* copies (warehouse, backups, derived tables). A deletion strategy designed up front (a customer key used everywhere, retention partitions as in the partitioning lesson) turns a six-week crisis into a scheduled job.
- **Audit**: keep a record of who accessed what (\`log_connections\`, \`pgaudit\` extension, cloud audit logs).

### A review checklist

| Check | Question |
|---|---|
| Surface | Is the database reachable from the internet? It should not be. |
| Identities | Any shared or never-rotated passwords? Any superuser used by an app? |
| Privileges | \`\\dp\` / \`information_schema.role_table_grants\`: does any role hold \`ALL\` or \`PUBLIC\` grants? |
| Data | Which columns are PII, and who can read them? |
| Recovery | Are backups encrypted, and has a restore been tested? |
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-masked-view',
          title: 'A masked view of customers',
          prompt: md`Create a view **customers_masked** with columns **customer_id**, **masked_email** and **country**. \`masked_email\` keeps the **first two characters** of the email, then \`***@\`, then the original **domain**: \`alice@example.com\` becomes \`al***@example.com\`.`,
          starter: `CREATE VIEW customers_masked AS
SELECT customer_id, email AS masked_email, country
FROM customers;`,
          hints: [
            'The starter exposes the raw email. Build the masked text from three parts.',
            "left(email, 2) takes the first two characters; split_part(email, '@', 2) takes the part after the @; join with ||.",
            "left(email, 2) || '***@' || split_part(email, '@', 2) AS masked_email",
          ],
          solution: `CREATE VIEW customers_masked AS
SELECT customer_id,
       left(email, 2) || '***@' || split_part(email, '@', 2) AS masked_email,
       country
FROM customers;`,
          solutionExplanation: md`The expression builds the mask from non-sensitive pieces: a two-character hint, a fixed filler and the domain. Giving analysts \`SELECT\` on the view but not on \`customers\` lets them group by domain or country without seeing a full address. For stronger protection use a keyed hash instead of a hint.`,
          difficulty: 'intermediate',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'assert',
              name: 'Masked emails match the expected pattern for every customer',
              query: `SELECT count(*) = (SELECT count(*) FROM customers) AND NOT EXISTS (SELECT 1 FROM customers_masked m JOIN customers c USING (customer_id) WHERE m.masked_email IS DISTINCT FROM substr(c.email, 1, 2) || '***@' || substr(c.email, strpos(c.email, '@') + 1)) FROM customers_masked`,
            },
            { type: 'assert', name: 'Raw email addresses are not exposed', query: `SELECT NOT EXISTS (SELECT 1 FROM customers_masked m JOIN customers c USING (customer_id) WHERE m.masked_email = c.email)` },
          ],
          tags: ['sql-security', 'sql-views', 'data-privacy'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-tls-vs-rest',
            prompt: 'An analyst with a valid login runs `SELECT * FROM customers` and exports the file to a personal laptop. Which control would NOT have prevented this?',
            options: ['Column-level GRANTs or a masking view', 'Row-level security', 'Disk encryption at rest', 'Least-privilege roles'],
            answer: 2,
            explanation: 'Encryption at rest protects stolen disks and backups; the database decrypts transparently for any authorised session. Preventing over-broad reads is the job of authorisation (privileges, RLS) and masking.',
            tags: ['sql-security', 'data-privacy'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-shared-login',
            prompt: 'A single shared database login for the whole analytics team is acceptable as long as the password is long.',
            answer: false,
            explanation: 'A shared login makes individual access impossible to audit or revoke (when one person leaves, everyone must change the password). Use one role per person or service, with privileges granted via group roles.',
            tags: ['sql-security'],
          },
        ],
      },
    ],
    commonMistakes: ['Treating encryption at rest as protection against over-broad access.', 'Committing database credentials to a repository or a notebook.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-window-patterns': {
    minutes: 45,
    objectives: ['Build a conversion funnel with step counts and step-to-step drop-off', 'Distinguish the "ever did" funnel from a strict ordered funnel', 'Build a monthly retention-cohort table (cohort size, calendar-month offset, retention %) and avoid its three classic pitfalls'],
    blocks: [
      {
        type: 'text',
        md: md`
## Pattern 5 — Conversion funnels

A **funnel** counts how many users reach each step of a journey: *view a product → add to cart → check out → purchase*. Each step loses people, and the product team's job is to find the biggest leak. For a data engineer it is one of the most common deliverables: a funnel table that powers a dashboard.

\`\`\`mermaid
flowchart LR
  A["page_view<br/>600 users"] --> B["add_to_cart<br/>253 users (42 %)"] --> C["checkout<br/>155 users (61 %)"] --> D["purchase<br/>116 users (75 %)"]
\`\`\`

Two numbers matter for each step: the **absolute count** and the **conversion from the previous step**. The previous step's count is exactly what \`LAG()\` provides:

\`\`\`sql
WITH steps(step_no, event_name) AS (
  VALUES (1,'page_view'), (2,'add_to_cart'), (3,'checkout'), (4,'purchase')
),
counts AS (
  SELECT s.step_no, s.event_name AS step, count(DISTINCT e.user_id) AS users
  FROM steps s
  JOIN events e ON e.event_name = s.event_name
  GROUP BY s.step_no, s.event_name
)
SELECT step,
       users,
       round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1) AS pct_of_previous
FROM counts
ORDER BY step_no;
\`\`\`

Notice the design: the **step list is data** (a \`VALUES\` list with an explicit order), so the order of steps is not accidentally alphabetical; \`count(DISTINCT user_id)\` counts people, not events (a user who views 40 pages is one user); and \`LAG\` turns the previous row's count into the denominator. The first row has no previous step, so \`pct_of_previous\` is NULL there — correct, not a bug.

### Which funnel is this?

The query above is an **"ever did" funnel**: a user counts at the purchase step if they purchased *at any time*, even if their purchase happened before the page view. It is cheap and a good first look, but it can show more purchasers than cart-adders if people buy via a different path (a reorder link, say). A **strict funnel** requires the steps to happen **in order**, ideally within one session or time window. Typical implementations:

1. Take each user's **first** event time per step (\`min(event_ts) … GROUP BY user_id\`, pivoted with \`FILTER\`).
2. Keep users whose step-2 time is **after** their step-1 time, step-3 after step-2, and so on.
3. Count the survivors per step.

\`\`\`sql
SELECT count(*) FILTER (WHERE t_view IS NOT NULL)                                                       AS viewed,
       count(*) FILTER (WHERE t_cart > t_view)                                                          AS then_carted,
       count(*) FILTER (WHERE t_buy  > t_cart AND t_cart > t_view)                                      AS then_bought
FROM (
  SELECT user_id,
         min(event_ts) FILTER (WHERE event_name = 'page_view')   AS t_view,
         min(event_ts) FILTER (WHERE event_name = 'add_to_cart') AS t_cart,
         min(event_ts) FILTER (WHERE event_name = 'purchase')    AS t_buy
  FROM events
  GROUP BY user_id
) per_user;
\`\`\`

### Retention cohorts, briefly

A **cohort** groups users by when they first appeared (signup month); **retention** asks what share of each cohort is still active N months later. The funnel is the shape of one journey; retention is the shape of coming back. The full recipe, its three classic pitfalls and a graded exercise follow below the funnel exercise.

### Industry notes

- Product analytics tools (Amplitude, Mixpanel, GA4) generate exactly these queries; in a warehouse you own them. dbt models usually materialise a daily \`fct_funnel_steps\` table so dashboards stay cheap.
- Agree on **definitions** with product: the window (24 h? 7 days?), whether steps must be in one session, and how bots and internal users are excluded. Two teams with different definitions will produce two "conversion rates" and a very long meeting.
- Validate the top of the funnel against an independent number (distinct users in the date range) before trusting the drop-offs.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-funnel-steps',
          title: 'Funnel with step-to-step conversion',
          prompt: md`Using \`events\`, return a funnel with columns **step**, **users** and **pct_of_previous** for the steps **page_view → add_to_cart → checkout → purchase** (in that order). \`users\` is the number of **distinct users** who ever performed the step; \`pct_of_previous\` is \`100 * users / users of the previous step\` rounded to **1 decimal** (NULL for the first step).`,
          starter: `SELECT event_name AS step,
       count(DISTINCT user_id) AS users
FROM events
WHERE event_name IN ('page_view', 'add_to_cart', 'checkout', 'purchase')
GROUP BY event_name
ORDER BY users DESC;`,
          hints: [
            'Counting per event_name is right, but the output lacks the third column and the step order comes from sorting by size.',
            'Put the steps with an explicit number in a VALUES list, join to events, then use lag(users) OVER (ORDER BY step_no) as the denominator.',
            'WITH steps(step_no, event_name) AS (VALUES (1,…),…), counts AS (…GROUP BY step_no, event_name) SELECT step, users, round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1) FROM counts ORDER BY step_no',
          ],
          solution: `WITH steps(step_no, event_name) AS (
  VALUES (1, 'page_view'), (2, 'add_to_cart'), (3, 'checkout'), (4, 'purchase')
),
counts AS (
  SELECT s.step_no, s.event_name AS step, count(DISTINCT e.user_id) AS users
  FROM steps s
  JOIN events e ON e.event_name = s.event_name
  GROUP BY s.step_no, s.event_name
)
SELECT step,
       users,
       round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1) AS pct_of_previous
FROM counts
ORDER BY step_no;`,
          solutionExplanation: md`The \`VALUES\` list defines the step order explicitly. The \`counts\` CTE produces one row per step, and \`lag(users)\` in the final query reads the previous step's count so the ratio can be computed without a self-join. The window is evaluated *after* grouping, which is why it lives in the outer query. The first step has no predecessor, so \`lag\` returns NULL and the percentage is NULL.`,
          difficulty: 'advanced',
          datasets: ['analytics'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Funnel counts and conversion',
              ordered: true,
              expected: `SELECT step, users, CASE WHEN prev IS NULL THEN NULL ELSE round(100.0 * users / prev, 1) END FROM (SELECT step, users, lag(users) OVER (ORDER BY n) AS prev, n FROM (SELECT 1 AS n, 'page_view' AS step, count(DISTINCT user_id) AS users FROM events WHERE event_name = 'page_view' UNION ALL SELECT 2, 'add_to_cart', count(DISTINCT user_id) FROM events WHERE event_name = 'add_to_cart' UNION ALL SELECT 3, 'checkout', count(DISTINCT user_id) FROM events WHERE event_name = 'checkout' UNION ALL SELECT 4, 'purchase', count(DISTINCT user_id) FROM events WHERE event_name = 'purchase') a) b ORDER BY n`,
            },
          ],
          tags: ['sql-window-functions', 'sql-lag', 'sql-funnel'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-funnel-denominator',
            prompt: 'In a funnel table, what should the conversion percentage of step 3 (checkout) be divided by?',
            options: ['Total users of the product', 'The number of users at step 2', 'The number of events at step 3', 'The users at step 4'],
            answer: 1,
            explanation: 'Step-to-step conversion divides by the previous step. (Dividing by step 1 gives overall conversion, a useful second column.) Counting events instead of distinct users would let one busy user inflate a step.',
            tags: ['sql-funnel', 'sql-lag'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-ever-did-funnel',
            prompt: 'A funnel that counts a user at "purchase" if they purchased at any time guarantees that the user first viewed and carted in the correct order.',
            answer: false,
            explanation: 'The "ever did" funnel ignores order and time. A strict funnel compares each user\'s first timestamp per step (or uses a session window) to enforce the sequence.',
            tags: ['sql-funnel'],
          },
        ],
      },
      {
        type: 'text',
        md: md`
## Retention cohorts in full

The funnel asks "how far through one journey do people get?". **Retention** asks a different question: *of the people who joined in month M, how many are still coming back in month M + k?* The answer is a triangle-shaped table: one row per **cohort** (signup month), one column per **month offset** (0 = the signup month itself, 1 = the next calendar month, …). Product teams read it left to right to see how fast a cohort decays, and top to bottom to see whether newer cohorts decay more slowly than older ones.

\`\`\`mermaid
flowchart LR
  U["users<br/>cohort_month = date_trunc('month', signup_ts)"] --> S["size<br/>users per cohort<br/>(the denominator)"]
  U --> A["active<br/>distinct (cohort, user, month_offset)<br/>from events"]
  S --> G["grid<br/>every cohort x every offset<br/>(generate_series)"]
  G --> J["LEFT JOIN active<br/>count(user) / cohort_size"]
  A --> J
\`\`\`

The query is four small CTEs, each answering one question. This version counts a user as retained in a month if they logged in at least once, and looks at the first three cohorts and offsets 0 to 2:

\`\`\`sql
WITH cohort AS (                                   -- 1. which month did each user join?
  SELECT user_id, date_trunc('month', signup_ts) AS cohort_month
  FROM users
  WHERE signup_ts >= '2024-01-01' AND signup_ts < '2024-04-01'
),
size AS (                                          -- 2. the denominator: everyone who joined
  SELECT cohort_month, count(*) AS cohort_size
  FROM cohort
  GROUP BY cohort_month
),
active AS (                                        -- 3. distinct (user, calendar-month offset) pairs
  SELECT DISTINCT c.cohort_month, c.user_id,
         (extract(year  FROM age(date_trunc('month', e.event_ts), c.cohort_month)) * 12
        + extract(month FROM age(date_trunc('month', e.event_ts), c.cohort_month)))::int AS month_offset
  FROM cohort c
  JOIN events e ON e.user_id = c.user_id AND e.event_name = 'login'
),
grid AS (                                          -- 4. every cohort x every offset, even empty cells
  SELECT s.cohort_month, s.cohort_size, o AS month_offset
  FROM size s CROSS JOIN generate_series(0, 2) AS o
)
SELECT g.cohort_month::date, g.month_offset, g.cohort_size,
       count(a.user_id) AS active_users,
       round(100.0 * count(a.user_id) / g.cohort_size, 1) AS retention_pct
FROM grid g
LEFT JOIN active a ON a.cohort_month = g.cohort_month AND a.month_offset = g.month_offset
GROUP BY g.cohort_month, g.month_offset, g.cohort_size
ORDER BY g.cohort_month, g.month_offset;
\`\`\`

On the Kestrel analytics data the last cohort in that window comes out as \`2024-03-01 | 0 | 11 | 9 | 81.8\`, then \`1 | 11 | 3 | 27.3\`, then \`2 | 11 | 0 | 0.0\`: 11 people joined in March 2024, 9 of them logged in during March, 3 in April and none in May.

### Three pitfalls that produce a plausible but wrong table

1. **The wrong denominator.** Divide by the **cohort size** from \`users\` (step 2), never by the number of users active that month and never by the previous column. If you divide by "active users in that cell", every cell is 100 %. The cohort size does not depend on \`events\` at all, which is why it comes from its own CTE.
2. **A month offset that is not a calendar-month difference.** \`extract(month FROM event_ts) - extract(month FROM signup_ts)\` works until a cohort crosses New Year: for a December signup who logs in during January it gives 1 - 12 = **-11**, not 1. Run it on the November 2024 to January 2025 cohorts and you get offsets such as -10 and -11 next to the correct ones. Truncate both dates to the month and take \`age()\` in months (as above), or compute \`(year_a - year_b) * 12 + month_a - month_b\`. Do **not** use \`30 * k\`-day windows when the report is labelled "month k": a 30-day window is a different metric (N-day retention) and the two must never share a column name.
3. **Cells and users with no activity.** A user who never returns has *no event rows* in later months, so an \`INNER JOIN\` from \`users\` to \`events\` silently drops them and, with them, the whole cell when nobody in the cohort came back. That cell then vanishes from the table instead of showing **0 %**, and any chart built on it connects the wrong points. Build the grid first (\`CROSS JOIN generate_series\`) and \`LEFT JOIN\` activity onto it, and keep the cohort size independent of activity.

### Reading the table honestly

- **Retention here is not a survival curve.** Because "active" means *any* login in that calendar month, a user can be inactive in month 1 and back in month 2, so a row need not fall monotonically (the February 2024 cohort above goes 57 % → 86 % → 29 %). This is called *unbounded* or "any-return" retention. If product defines it as "still a customer" (subscriptions, \`cancelled_on IS NULL\`), the active set is different and the curve is monotone.
- **Young cohorts are not zero.** A cohort that joined last month has no month-3 data yet. Showing 0 % there is wrong: it is *unknown*. Filter the grid to offsets that have fully elapsed (\`cohort_month + o * interval '1 month' < date_trunc('month', now())\`) so those cells are NULL or absent. The exercise below uses 2025 cohorts, whose offsets are all complete.
- **Time zones decide who counts in which month.** \`date_trunc('month', timestamptz)\` uses the session time zone. An event at 23:30 UTC on the 31st is in the next month for a user in Tokyo. State the reporting zone (for example \`date_trunc('month', event_ts AT TIME ZONE 'UTC')\`) and keep it identical in the cohort and activity CTEs.
- **Check the invariants.** Offset 0 should be at most 100 %, the sum of \`cohort_size\` over cohorts must equal the user count in the window, and the number of rows must equal cohorts × offsets. Those three checks catch most join bugs before a dashboard shows them.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-window-patterns-q-ret-denominator',
            prompt: 'In a retention table, month-2 retention of the January cohort is computed as active users in month 2 divided by...',
            options: ['The number of users active in month 1', 'The number of users who were active in month 2', 'The number of users who signed up in January (the cohort size)', 'The number of events the cohort produced in month 2'],
            answer: 2,
            explanation: 'The cohort size is the fixed group of people being followed, so every cell of a row shares one denominator. Dividing by month-1 actives gives a month-over-month rate (a different metric), dividing by the active users of the same cell is always 100 %, and counting events measures activity volume, not people.',
            tags: ['sql-retention', 'sql-cohort'],
          },
          {
            kind: 'mcq',
            id: 'p3-window-patterns-q-ret-offset',
            prompt: 'A user signs up on 20 December 2024 and logs in on 5 January 2025. Which calculation gives the correct calendar-month offset 1?',
            options: [
              '`extract(month FROM login_ts) - extract(month FROM signup_ts)`',
              '`(login_ts - signup_ts) / 30` rounded down',
              '`extract(year FROM age(date_trunc(\'month\', login_ts), date_trunc(\'month\', signup_ts))) * 12 + extract(month FROM age(date_trunc(\'month\', login_ts), date_trunc(\'month\', signup_ts)))`',
              '`extract(day FROM login_ts) - extract(day FROM signup_ts)`',
            ],
            answer: 2,
            explanation: 'Truncating both timestamps to the month and measuring the age in whole months gives 1. Subtracting month numbers gives 1 - 12 = -11 across a year boundary; dividing days by 30 is N-day retention (16 days gives 0 here, which is the wrong bucket for a "month 1" column); subtracting day numbers has no meaning at all.',
            tags: ['sql-retention', 'sql-date-math'],
          },
          {
            kind: 'truefalse',
            id: 'p3-window-patterns-q-ret-empty-cells',
            prompt: 'If nobody from a cohort is active in month 3, an INNER JOIN of users to events produces a row with 0 % for that cell.',
            answer: false,
            explanation: 'An inner join produces no row at all, because there are no matching events to join to. The cell silently disappears and charts skip it. Generate the cohort x offset grid first and LEFT JOIN the activity onto it so an empty cell is reported as 0 (or NULL when the month has not happened yet).',
            tags: ['sql-retention', 'sql-joins'],
          },
        ],
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-retention-cohorts',
          title: 'Monthly retention cohorts',
          prompt: md`Build the retention table for the users who signed up between **2025-01-01 and 2025-06-30** (use \`users.signup_ts\`). A user is **active** in a calendar month if they have at least one event in \`events\` whose \`event_name\` is **not** \`'signup'\`.

Return one row for **every cohort month (January to June 2025) × every month offset 0, 1, 2, 3**, so 24 rows, with the columns:

- **cohort_month** (date, the first day of the signup month)
- **month_offset** (integer, calendar months after the signup month; 0 = signup month)
- **cohort_size** (all users who signed up that month)
- **active_users** (distinct users of the cohort active in that offset month; 0 when nobody was)
- **retention_pct** (\`100 * active_users / cohort_size\`, rounded to 1 decimal)

Order by cohort_month, then month_offset.`,
          starter: `-- This draft looks reasonable but is wrong in three ways: it counts events, divides by the wrong
-- thing, and produces no row for empty cells. Fix it so it matches the specification.
SELECT date_trunc('month', u.signup_ts)::date AS cohort_month,
       (extract(month FROM e.event_ts) - extract(month FROM u.signup_ts))::int AS month_offset,
       count(*) AS active_users,
       100.0 AS retention_pct
FROM users u
JOIN events e ON e.user_id = u.user_id
WHERE u.signup_ts >= '2025-01-01' AND u.signup_ts < '2025-07-01'
GROUP BY 1, 2
ORDER BY 1, 2;`,
          hints: [
            'Start with the denominator: a CTE that counts users per cohort month straight from `users`, with no join to `events`.',
            'Build the list of (user, month_offset) pairs with SELECT DISTINCT so a user with ten events in a month counts once. Use a calendar-month difference, not a subtraction of month numbers and not days / 30.',
            'To get a row for empty cells, CROSS JOIN the cohort sizes with generate_series(0, 3) and LEFT JOIN the activity pairs onto that grid; count(a.user_id) gives 0 for the empty cells.',
            'Final shape: WITH cohorts AS (…), sizes AS (… count(*) …), activity AS (SELECT DISTINCT cohort_month, user_id, month_offset … e.event_name <> \'signup\'), grid AS (sizes CROSS JOIN generate_series(0,3)) SELECT g.cohort_month, g.month_offset, g.cohort_size, count(a.user_id), round(100.0 * count(a.user_id) / g.cohort_size, 1) FROM grid g LEFT JOIN activity a ON … GROUP BY … ORDER BY …',
          ],
          solution: `WITH cohorts AS (
  SELECT user_id, date_trunc('month', signup_ts)::date AS cohort_month
  FROM users
  WHERE signup_ts >= '2025-01-01' AND signup_ts < '2025-07-01'
),
sizes AS (
  SELECT cohort_month, count(*) AS cohort_size
  FROM cohorts
  GROUP BY cohort_month
),
activity AS (
  SELECT DISTINCT c.cohort_month, c.user_id,
         ((extract(year FROM e.event_ts) - extract(year FROM c.cohort_month)) * 12
          + extract(month FROM e.event_ts) - extract(month FROM c.cohort_month))::int AS month_offset
  FROM cohorts c
  JOIN events e ON e.user_id = c.user_id AND e.event_name <> 'signup'
),
grid AS (
  SELECT s.cohort_month, s.cohort_size, o AS month_offset
  FROM sizes s
  CROSS JOIN generate_series(0, 3) AS o
)
SELECT g.cohort_month,
       g.month_offset,
       g.cohort_size,
       count(a.user_id) AS active_users,
       round(100.0 * count(a.user_id) / g.cohort_size, 1) AS retention_pct
FROM grid g
LEFT JOIN activity a ON a.cohort_month = g.cohort_month AND a.month_offset = g.month_offset
GROUP BY g.cohort_month, g.month_offset, g.cohort_size
ORDER BY g.cohort_month, g.month_offset;`,
          solutionExplanation: md`Each CTE answers one question. \`sizes\` is the denominator and never touches \`events\`, so it cannot be distorted by activity. \`activity\` reduces the events to *distinct (cohort, user, offset)* pairs with \`DISTINCT\`, so ten events by one user in a month still count once; the offset is \`(year difference) * 12 + month difference\`, which stays correct across New Year, unlike a plain month-number subtraction (that is the bug in the starter). \`grid\` produces all 6 × 4 = 24 cells with \`generate_series\`, and the \`LEFT JOIN\` keeps cells with no active user: the April cohort at offset 3 and the May cohort at offset 2 have nobody active, and with an inner join those two rows would be missing. \`count(a.user_id)\` counts only non-NULL ids, so an empty cell is 0, not 1 (\`count(*)\` would report 1 for the unmatched grid row). Finally the percentage uses \`cohort_size\`, so month 0 is the share of the cohort that did anything after the signup event (on this data every 2025 cohort is 100 % at month 0, because each of those users has some non-signup event in the signup month).`,
          difficulty: 'advanced',
          datasets: ['analytics'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Cohort x offset table with retention percentages',
              ordered: true,
              expected: `WITH c AS (SELECT user_id, date_trunc('month', signup_ts) AS m FROM users WHERE signup_ts >= '2025-01-01' AND signup_ts < '2025-07-01'), s AS (SELECT m, count(*) AS n FROM c GROUP BY m), a AS (SELECT DISTINCT c.m, c.user_id, (extract(year FROM age(date_trunc('month', e.event_ts), c.m)) * 12 + extract(month FROM age(date_trunc('month', e.event_ts), c.m)))::int AS k FROM c JOIN events e ON e.user_id = c.user_id WHERE e.event_name <> 'signup') SELECT s.m::date, g.k, s.n, count(a.user_id), round(100.0 * count(a.user_id) / s.n, 1) FROM s CROSS JOIN generate_series(0, 3) AS g(k) LEFT JOIN a ON a.m = s.m AND a.k = g.k GROUP BY s.m, g.k, s.n ORDER BY s.m, g.k`,
            },
          ],
          tags: ['sql-retention', 'sql-cohort', 'sql-cte', 'sql-generate-series'],
        },
      },
    ],
    commonMistakes: ['Counting events instead of distinct users in a funnel.', 'Sorting funnel steps alphabetically or by size instead of an explicit step number.', 'Reporting an "ever did" funnel as if it enforced the order of steps.', 'Dividing retention by the users active in that month instead of the cohort size (every cell becomes 100 %).', 'Computing the month offset as a difference of month numbers, which breaks across a year boundary, or as days / 30, which is a different metric.', 'Joining users to events with an inner join so that empty cohort cells vanish instead of showing 0 %.'],
    references: [{ title: 'PostgreSQL docs: Set Returning Functions (generate_series)', url: 'https://www.postgresql.org/docs/current/functions-srf.html', publisher: 'PostgreSQL Global Development Group' }, { title: 'PostgreSQL docs: Date/Time Functions (date_trunc, age, extract)', url: 'https://www.postgresql.org/docs/current/functions-datetime.html', publisher: 'PostgreSQL Global Development Group' }],
  },

  /* ------------------------------------------------------------------ */
  'p3-transactions-isolation': {
    minutes: 15,
    objectives: ['Build a safe job queue with FOR UPDATE SKIP LOCKED'],
    blocks: [
      {
        type: 'text',
        md: md`
## Work queues in a table: \`FOR UPDATE SKIP LOCKED\`

Many data platforms need "several workers, each takes the next unit of work, never the same one": email jobs, files to ingest, rows to enrich. A table can be the queue, but naive code races:

\`\`\`sql
-- Two workers both run this and BOTH get job 17
SELECT job_id FROM jobs WHERE status = 'pending' ORDER BY job_id LIMIT 1;
UPDATE jobs SET status = 'running' WHERE job_id = 17;
\`\`\`

\`SELECT … FOR UPDATE\` locks the chosen row until the transaction ends, but the second worker then **waits** for the first, so the "parallel" workers run one after another. \`SKIP LOCKED\` says *"ignore rows someone else has locked, give me the next free one"*:

\`\`\`sql
BEGIN;
WITH next AS (
  SELECT job_id
  FROM jobs
  WHERE status = 'pending'
  ORDER BY job_id
  LIMIT 1
  FOR UPDATE SKIP LOCKED
)
UPDATE jobs j
SET status = 'running', started_at = now()
FROM next
WHERE j.job_id = next.job_id
RETURNING j.*;
-- … do the work …, then:
UPDATE jobs SET status = 'done' WHERE job_id = $1;
COMMIT;
\`\`\`

Each worker locks a different row, no job is processed twice, and nobody waits. If a worker crashes, its transaction rolls back and the row is released automatically (the lock lives only as long as the transaction), so the job returns to the queue. Variants of this pattern power Postgres-backed queues such as \`pgmq\`, Oban and Solid Queue.

Caveats: \`SKIP LOCKED\` gives an **inconsistent view on purpose** (fine for queues, wrong for reports), long-held transactions create bloat (see the VACUUM lesson), and at very high throughput a dedicated broker such as Kafka or SQS is the better tool. The PGlite engine in this course has one connection, so you can read this pattern but not race two workers; try it in two \`psql\` windows on a local server.

### Lock modes at a glance

| Clause | Blocks | Use |
|---|---|---|
| \`FOR UPDATE\` | other updaters and lockers | read-then-modify the row |
| \`FOR NO KEY UPDATE\` | same, but allows foreign-key checks to reference the row | normal UPDATE uses this |
| \`FOR SHARE\` | writers | "this row must not change while I read it" |
| \`NOWAIT\` | error instead of waiting | fail fast |
| \`SKIP LOCKED\` | nothing: skips locked rows | queues |
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-skip-locked',
            prompt: 'Two workers run `SELECT … WHERE status = \'pending\' LIMIT 1 FOR UPDATE SKIP LOCKED` at the same moment. What happens?',
            options: ['The second worker waits until the first commits', 'Both receive the same row', 'Each receives a different pending row', 'The second worker gets an error'],
            answer: 2,
            explanation: 'The second worker skips the row the first has locked and takes the next free one. Without SKIP LOCKED it would block; with NOWAIT it would raise an error.',
            tags: ['sql-locking', 'sql-transactions'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-lock-release',
            prompt: 'If a worker holding a `FOR UPDATE` row lock crashes, the row stays locked until an administrator intervenes.',
            answer: false,
            explanation: 'Row locks are released when the transaction ends, including when the connection dies and PostgreSQL rolls the transaction back, so the job becomes available again.',
            tags: ['sql-locking', 'sql-transactions'],
          },
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-oltp-olap-engines': {
    minutes: 15,
    objectives: ['Use CAP and PACELC to compare distributed databases honestly'],
    blocks: [
      {
        type: 'text',
        md: md`
## CAP and PACELC: what distributed stores trade away

Once a database spreads across several machines, **network partitions** (machines that cannot reach each other) are a fact of life. The **CAP theorem** says that during a partition a system must choose between:

- **Consistency (C)**: every read sees the latest write (or an error);
- **Availability (A)**: every request gets an answer, possibly stale.

You cannot have both during a partition, so the real choice is "CP or AP". A single PostgreSQL primary is consistent but, if it is down, unavailable; a Cassandra or DynamoDB cluster configured for eventual consistency keeps answering from whichever replicas it can reach.

CAP only describes the rare failure moment. Most of the time there is no partition, and the interesting trade-off is **latency versus consistency**. **PACELC** completes the picture: *if there is a **P**artition, choose **A** or **C**; **E**lse (normal operation), choose **L**atency or **C**onsistency.*

| System (typical configuration) | During a partition | Normally | Class |
|---|---|---|---|
| Single PostgreSQL primary + sync replica | consistent (may refuse writes) | consistent, extra commit latency | PC/EC |
| PostgreSQL with async replicas read from replicas | consistent writes, stale replica reads | low latency, lag | PC/EL |
| DynamoDB (eventually consistent reads) / Cassandra (ONE) | available | low latency, stale reads possible | PA/EL |
| Spanner, CockroachDB | consistent | pays cross-region latency for it | PC/EC |

Two practical conclusions for a data engineer:

1. **"NoSQL is faster" is really "weaker consistency is faster".** The speed comes from skipping coordination, and you pay in application complexity (conflict handling, read-your-writes problems, idempotent writers).
2. Replication lag explains many "ghost" bugs: a pipeline reads from a replica one second behind the primary and misses a row it just wrote. Read from the primary (or make the reader wait until the replica has replayed your write) when you need read-your-writes.

**How to choose in an interview or design doc:** start from the access pattern and consistency need, not from a product name. Money and inventory counts want strong consistency (PostgreSQL); a shopping-cart session store or a user-activity feed tolerates eventual consistency (key-value or wide-column stores); relationships-as-queries (fraud rings, recommendations) suggest a graph; analytics wants columns (a warehouse), as the previous section showed.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-pacelc',
            prompt: 'What does the "ELC" part of PACELC describe?',
            options: [
              'Behaviour during a network partition',
              'The trade-off between latency and consistency when there is no partition',
              'Which languages the database supports',
              'How data is encrypted',
            ],
            answer: 1,
            explanation: '"Else" (no partition): choose Latency or Consistency. Even a healthy distributed database must coordinate replicas to be strongly consistent, and that costs time.',
            tags: ['nosql', 'cap-theorem'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-cap-choice',
            prompt: 'According to CAP, a system can offer both full consistency and full availability even while the network is partitioned.',
            answer: false,
            explanation: 'During a partition you must sacrifice either consistency (answer from possibly stale replicas) or availability (refuse some requests). That is the content of the theorem.',
            tags: ['nosql', 'cap-theorem'],
          },
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-ddl-dml': {
    minutes: 20,
    objectives: ['Recognise the modern PostgreSQL 17–19 features data engineers meet in current code: MERGE … RETURNING, JSON_TABLE, uuidv7, virtual generated columns'],
    blocks: [
      {
        type: 'text',
        md: md`
## Modern PostgreSQL features worth knowing

PostgreSQL ships a major version every year, and each adds things that replace awkward older idioms. The practice database here reports **PostgreSQL 19**; production servers typically run 16–18, so know *when* a feature arrived before relying on it.

| Feature | Since | What it replaces |
|---|---|---|
| \`MERGE\` | 15 | hand-written "update, else insert" logic (\`INSERT … ON CONFLICT\` still wins for simple key upserts) |
| \`MERGE … RETURNING\` and \`merge_action()\` | 17 / 17 | a second query to learn which rows were inserted, updated or deleted |
| \`JSON_TABLE\` | 17 | a pile of \`jsonb_array_elements\` + \`->>\` extractions to turn JSON into rows and typed columns |
| \`uuidv7()\` | 18 | random v4 UUID keys that fragment indexes |
| Virtual generated columns (now the default) | 18 | views or triggers that compute derived values on read |
| Asynchronous I/O (\`io_method\`) | 18 | synchronous reads that left disks idle during large scans |
| \`REPACK\` | 19 | \`VACUUM FULL\` and the external \`pg_repack\` tool |

### MERGE with RETURNING

\`\`\`sql
MERGE INTO products p
USING staging_products s ON p.sku = s.sku
WHEN MATCHED AND p.unit_price <> s.unit_price THEN UPDATE SET unit_price = s.unit_price
WHEN NOT MATCHED THEN INSERT (sku, name, unit_price) VALUES (s.sku, s.name, s.unit_price)
RETURNING merge_action() AS action, p.sku;
\`\`\`

The result lists one row per affected product with the word \`INSERT\`, \`UPDATE\` or \`DELETE\`. Pipelines log these rows as an audit trail ("42 inserted, 7 updated"), which is far better than a bare "MERGE 49".

### JSON_TABLE

\`\`\`sql
SELECT jt.*
FROM events e,
     JSON_TABLE(e.properties, '$' COLUMNS (
        product_id int  PATH '$.product_id',
        price      numeric PATH '$.price'
     )) AS jt
WHERE e.event_name = 'add_to_cart';
\`\`\`

\`JSON_TABLE\` is the SQL-standard way to project a JSON document onto typed columns in one declaration; it also handles nested arrays with \`NESTED PATH\`. It complements, not replaces, the \`->\`/\`->>\` operators from the JSONB lesson.

### Choosing keys: serial, identity, uuidv7

For a new table prefer \`bigint GENERATED ALWAYS AS IDENTITY\` (the SQL-standard replacement for \`serial\`) when one database issues ids. When ids are created by many services before reaching the database, use UUIDs; **version 7** UUIDs start with a millisecond timestamp, so new rows land at the right-hand edge of the B-tree index like a sequence would, instead of scattering across all pages the way random v4 values do.

### Generated columns

\`\`\`sql
ALTER TABLE order_items
  ADD COLUMN net_amount numeric GENERATED ALWAYS AS (quantity * unit_price * (1 - discount)) VIRTUAL;  -- PG 18 default
-- STORED computes at write time and uses disk; VIRTUAL computes at read time and uses none
\`\`\`

A single, database-owned definition of "net amount" prevents the copy-pasted formula that ends up slightly different in five dashboards. Choose \`STORED\` if you need to index the column or the calculation is expensive; \`VIRTUAL\` otherwise.

**Rule for portable code:** check \`SELECT version();\` on every environment you deploy to, and keep migrations compatible with the *oldest* server in the path.
`,
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-merge-returning',
            prompt: 'Which function tells you, per returned row, whether `MERGE … RETURNING` inserted, updated or deleted it?',
            options: ['row_action()', 'merge_action()', 'tg_op', 'changed()'],
            answer: 1,
            explanation: '`merge_action()` (PostgreSQL 17+) returns INSERT, UPDATE or DELETE for each row the MERGE touched. tg_op is a trigger variable, the others do not exist.',
            tags: ['sql-merge', 'postgres-versions'],
          },
          {
            kind: 'mcq',
            id: 'p3-q-uuidv7',
            prompt: 'Why is `uuidv7()` usually a better primary key than a random version-4 UUID on a large table?',
            options: [
              'It is shorter',
              'Its leading timestamp makes new keys increase over time, so index inserts stay in cache instead of hitting random pages',
              'It cannot collide',
              'It needs no index',
            ],
            answer: 1,
            explanation: 'Time-ordered keys append to the right edge of the B-tree, giving fewer page splits and better cache behaviour than uniformly random keys. Both are 128-bit and both rely on an index.',
            tags: ['postgres-versions', 'sql-keys'],
          },
        ],
      },
    ],
    references: [
      { title: 'PostgreSQL: MERGE', url: 'https://www.postgresql.org/docs/current/sql-merge.html', publisher: 'PostgreSQL Global Development Group' },
      { title: 'PostgreSQL: JSON_TABLE and SQL/JSON functions', url: 'https://www.postgresql.org/docs/current/functions-json.html', publisher: 'PostgreSQL Global Development Group' },
      { title: 'PostgreSQL: Generated Columns', url: 'https://www.postgresql.org/docs/current/ddl-generated-columns.html', publisher: 'PostgreSQL Global Development Group' },
      { title: 'PostgreSQL: Versioning policy and supported releases', url: 'https://www.postgresql.org/support/versioning/', publisher: 'PostgreSQL Global Development Group' },
    ],
  },
};
