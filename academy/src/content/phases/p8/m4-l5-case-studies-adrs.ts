import type { Lesson } from '../../types';

export const m4L5CaseStudiesAdrs: Lesson = {
  id: 'p8-m4-l5-case-studies-adrs',
  title: 'System Design Case Studies & Architecture Decision Records',
  summary:
    'A repeatable method for designing data platforms under interview or real-world constraints, three worked case studies with numbers, and how to record and defend decisions in short ADRs.',
  minutes: 60,
  tier: 'browser',
  objectives: [
    'Apply a five-step design method: requirements, numbers, components, failure modes, cost.',
    'Walk through three canonical designs: e-commerce CDC to lakehouse, real-time clickstream, and multi-tenant SaaS analytics.',
    'Write an Architecture Decision Record with context, options, decision and honest consequences.',
    'Defend trade-offs by naming what you gave up, not only what you gained.',
  ],
  blocks: [
    {
      type: 'text',
      md: `## Why design skills matter more than tool knowledge

Tools change every few years; the ability to take a vague request ("we need real-time analytics") and turn it into a defensible design does not. System design is also what separates mid-level engineers from juniors in hiring loops and in daily work: someone has to decide *whether* to build a streaming pipeline before anyone writes Spark code.

### A five-step method that fits any data problem

1. **Clarify requirements.** Ask for *numbers*, not adjectives. Who consumes the output? What freshness (seconds, minutes, daily)? What correctness (approximate dashboard vs. financial ledger)? What is the retention and compliance regime (GDPR, PCI)? Write down non-goals too.
2. **Do the capacity math.** Events per second, bytes per event, daily and yearly volume, peak-to-average ratio, replication factor (previous lessons). Numbers decide architecture: 2 GB/day is a single DuckDB job; 5 TB/day is a distributed system.
3. **Sketch components along the data flow.** Source → ingest → store → transform → serve → govern. Choose the *simplest* option meeting the numbers, then state what would make you change your mind.
4. **Walk the failure modes.** Source schema changes, duplicate delivery, late data, a consumer that is slow, a region outage, a bad backfill. For each: detection (what alert fires), blast radius, recovery (runbook), and RPO/RTO.
5. **Estimate cost and operations.** Storage, compute, egress, and *people*: who is on call? A design that needs a five-person platform team is wrong for a two-person team.

State assumptions out loud. In an interview and in a design review the assumptions are the argument: if one is wrong, the design must change, and everyone should see which one.`,
    },
    {
      type: 'text',
      md: `## Case study A: e-commerce orders, CDC to lakehouse

**Request:** *"Analysts need orders, payments and refunds from the production PostgreSQL database in the lakehouse, fresh within 5 minutes, without slowing checkout."*

**Numbers:** 3 million orders/day, about 35 writes/s average, peak 400/s on a sale. Roughly 6 change events per order (create, payment, status updates) = 18 M events/day. At 1 KB each, that is 18 GB/day raw, about 4 GB/day compressed Parquet, or 1.5 TB/year.

\`\`\`mermaid
flowchart LR
  PG[("PostgreSQL OLTP")] -->|WAL, logical decoding| DBZ["Debezium on Kafka Connect"]
  DBZ --> K[("Kafka: orders.cdc, payments.cdc")]
  SR["Schema Registry (BACKWARD)"] -.-> DBZ
  K --> SS["Spark Structured Streaming (1-min trigger)"]
  SS --> B[("Bronze: raw change log, Iceberg")]
  B --> M["MERGE into Silver current-state tables"]
  M --> G[("Gold marts: dbt")]
  G --> BI["BI + data products"]
  K --> DLQ["Dead letter topic for poison messages"]
\`\`\`

**Key decisions and why:**
- **Log-based CDC over polling \`updated_at\`.** Polling misses hard deletes and hammers the OLTP database; reading the WAL adds almost no load and captures every change in order per key.
- **Bronze keeps the full change log; Silver holds current state.** Replays and audits come from Bronze; analysts query Silver. A bad merge is repaired by replaying Bronze.
- **Idempotent MERGE keyed by primary key and \`source.lsn\`.** Duplicates and replays become harmless (the Kafka lesson's upsert pattern).
- **5-minute freshness means micro-batch is enough.** No need for Flink.

**Failure modes:** a connector stopped for a weekend fills the replication slot (monitor retained WAL); a breaking column rename is rejected by the Schema Registry gate; a sale doubles lag (autoscale consumers, partitions sized for 2x peak); GDPR erasure needs a physical delete in Silver and Bronze (crypto-shredding or rewrite, from the governance lesson).

**Cost sketch:** storage about $35/month for a year of data; the real cost is a small Kafka cluster (3 brokers) plus one Spark job. A cheaper alternative for smaller companies is a managed CDC service (for example an ingestion SaaS or AWS DMS) into the warehouse. Say so: *build vs buy* is a legitimate design answer.

## Case study B: real-time clickstream telemetry

**Request:** *"Product wants live conversion funnels and a 10-second 'active users' counter; data science wants all raw events for 2 years."*

**Numbers:** 60,000 events/s peak, 20,000 average, 500 bytes each = 10 MB/s avg, 864 GB/day raw, about 150 GB/day in Parquet+zstd, 55 TB/year. Kafka retention 3 days at replication 3: 864 GB x 3 days x 3 = 7.8 TB of broker disk.

**Design:** SDK/collector → Kafka (48 partitions, key by \`session_id\`, so events of a session stay ordered) → **two consumers**: (1) a low-latency aggregator (Flink or Spark Real-time Mode) maintaining 10-second counters in a serving store such as Redis or ClickHouse; (2) a lakehouse writer producing hourly-partitioned Iceberg with compaction for data science. Late events (mobile apps offline) are handled with a watermark of 10 minutes for the counters; the lakehouse copy is authoritative and corrected later.

**Trade-offs to name:** the approximate real-time counter and the exact batch numbers will differ slightly: say so and let product choose which one the dashboard shows. Client-side deduplication by \`event_id\` is cheaper than exactly-once end to end. Bots can double volume: filter at the collector.

## Case study C: multi-tenant SaaS analytics

**Request:** *"We are a B2B SaaS with 2,000 customers. Each wants dashboards over only its own data; a few enterprise customers want SQL access."*

**Options considered:** (1) one database per tenant: strongest isolation, but 2,000 schemas to migrate and idle cost; (2) shared tables with a \`tenant_id\` column and **row-level security** (previous lessons): cheapest, simplest operations, isolation depends on correct policies; (3) hybrid: shared tables for the long tail, dedicated warehouse/schema for the top 20 customers who pay for isolation or have data-residency rules.

**Decision:** hybrid. All pipelines partition and cluster by \`tenant_id\`; RLS plus a mandatory \`tenant_id\` predicate in the BI layer protects the shared tier; enterprise tenants get their own Iceberg namespace and a read-only SQL endpoint with a quota. **Noisy neighbour** protection is explicit: per-tenant query timeouts, per-tenant concurrency limits and a separate compute pool for the largest tenants. Cost attribution tags every query with the tenant so the pricing team can see who is unprofitable.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p8-m4-l5-q1',
          prompt: 'In the e-commerce CDC design, why keep a raw change log (Bronze) in addition to the current-state Silver tables?',
          options: ['Because Silver cannot be stored in Iceberg', 'So bad merges, bugs and audits can be repaired by replaying the immutable history', 'To make queries slower', 'Because Kafka cannot keep data'],
          answer: 1,
          explanation: 'An append-only change log is the system of record for what happened. If Silver logic is wrong, you rebuild Silver from Bronze instead of re-extracting from the source.',
          tags: ['system-design', 'cdc'],
        },
        {
          kind: 'mcq',
          id: 'p8-m4-l5-q2',
          prompt: 'A 2,000-customer SaaS wants isolation without 2,000 separate databases. Which approach fits best?',
          options: [
            'One database per tenant for everyone',
            'Shared tables with a tenant_id and row-level security for the long tail, plus dedicated resources for a few large enterprise tenants',
            'No isolation; filter in the dashboard only',
            'Export CSVs to each customer',
          ],
          answer: 1,
          explanation: 'A hybrid balances cost and operations (shared tier with RLS) against isolation and residency requirements (dedicated tier for tenants who need it).',
          tags: ['system-design', 'multi-tenancy'],
        },
      ],
    },
    {
      type: 'text',
      md: `## Architecture Decision Records (ADRs)

Six months after a design review nobody remembers *why* the team chose Kafka over a managed queue, or why Iceberg and not Delta. The people have changed jobs, the diagram has no reasons on it, and the next engineer either reverses a good decision or defends a bad one out of fear. An **Architecture Decision Record** is a short, dated, version-controlled document capturing **one** decision and its reasoning. The format popularised by Michael Nygard has five parts:

| Section | Answers | Common failure |
|---|---|---|
| **Title** | a short noun phrase, numbered (\`ADR-014: Use Iceberg for the lakehouse\`) | vague titles |
| **Status** | Proposed, Accepted, Deprecated, or Superseded by ADR-NNN | never updated |
| **Context** | the forces: requirements, numbers, constraints, team skills | copying a technology brochure |
| **Decision** | what we will do, in active voice ("We will use...") | hedging |
| **Consequences** | what becomes easier **and what becomes harder** | listing only benefits |

Two additions make an ADR genuinely useful: an **Options considered** list (with the reason each was rejected; this is the part reviewers read first) and a **revisit trigger** ("re-evaluate if daily volume exceeds 5 TB or if the team grows beyond 10 engineers").

### A worked example

\`\`\`markdown
# ADR-007: Micro-batch Spark for orders ingestion (not Flink)

Status: Accepted (2026-12-01)

## Context
Orders arrive at 35/s (400/s peak). Analysts need 5-minute freshness. The team has
three engineers who know Spark and none who know Flink. Checkout latency must not change.

## Options considered
1. Spark Structured Streaming, 1-minute trigger: reuses skills, one engine for batch and streaming.
2. Apache Flink: lower latency, richer event-time tooling, but a new runtime to operate.
3. Warehouse-native ingestion (managed CDC): least work, higher per-GB cost, less control.

## Decision
We will use Spark Structured Streaming with a 1-minute trigger writing to Iceberg.

## Consequences
+ One codebase for backfills and streaming; the team can run it on call from day one.
+ 5-minute freshness is met with margin.
- Latency cannot go below roughly 1 minute without Real-time Mode or a Flink migration.
- We carry state-store and checkpoint operations (see runbook RB-12).
Revisit if: a use case needs under 10 seconds end to end.
\`\`\`

Notice the honest minus signs. A decision with no stated downside tells the reader you have not understood it.

### Defending trade-offs in review or interview

- Lead with the **requirement** the decision serves, not with the technology.
- Name the strongest alternative and the exact condition under which you would pick it.
- Quantify: "Flink would cut p99 latency from 60 s to 2 s; nobody asked for that, and it costs one more on-call rotation."
- Welcome being wrong: a revisit trigger shows you planned for it. ADRs are cheap to supersede; unrecorded decisions are expensive to rediscover.`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Keep ADRs in the repository, next to the code',
      md: 'Store them as `docs/adr/0007-micro-batch-spark.md` and review them in the same pull request as the change. A superseded ADR is **never deleted**; its status changes and it links to its replacement, so the history of reasoning survives.',
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p8-m4-l5-q3',
          prompt: 'Which part of an ADR is most often missing, and why does its absence hurt?',
          options: [
            'The title, because it is hard to name documents',
            'The negative consequences and options considered, so readers cannot tell what was traded away or whether alternatives were evaluated',
            'The date',
            'The author\'s email',
          ],
          answer: 1,
          explanation: 'Documenting only benefits hides the costs and makes later reversal or defence guesswork. Rejected options and downsides are the information future readers need most.',
          tags: ['adr', 'communication'],
        },
        {
          kind: 'fill',
          id: 'p8-m4-l5-q4',
          prompt: 'When a decision is replaced, its ADR status becomes "______ by ADR-NNN" instead of being deleted.',
          answers: [['Superseded', 'superseded']],
          explanation: 'Superseding preserves the history of reasoning while pointing readers to the current decision.',
          tags: ['adr'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p8-m4-l5-ex1',
        title: 'ADR linter: enforce a decision record standard',
        difficulty: 'intermediate',
        tags: ['adr', 'documentation', 'system-design'],
        prompt: `Teams enforce ADR quality in CI. Implement \`lint_adr(text: str) -> dict\` for a Markdown ADR using this standard.

Required level-2 headings (exact text, case-sensitive): \`## Context\`, \`## Options considered\`, \`## Decision\`, \`## Consequences\`. The document must start with a level-1 heading matching \`# ADR-<number>: <title>\` and contain a line \`Status: <word>\` where the status word is one of \`Proposed\`, \`Accepted\`, \`Deprecated\`, \`Superseded\`.

Return a dict with:
- \`"missing_sections"\`: list of required headings absent, in the order listed above
- \`"valid_title"\`: bool
- \`"status"\`: the status word (str) or \`None\` if the line is missing or the word is not allowed
- \`"options_count"\`: number of numbered list items (lines matching \`^\\d+\\. \`) found between \`## Options considered\` and the next \`## \` heading (0 if the section is absent)
- \`"has_downside"\`: True if the Consequences section (up to the next \`## \` heading or the end) contains at least one line starting with \`-\` (a downside bullet)
- \`"passes"\`: True only if nothing is missing, title valid, status valid, \`options_count >= 2\` and \`has_downside\``,
        starter: `import re


def lint_adr(text: str) -> dict:
    # TODO: parse headings, status line, options and consequences
    raise NotImplementedError
`,
        hints: [
          'Split the document into sections by lines starting with "## ". A dict {heading_line: [lines]} makes the checks easy.',
          'Title: re.match(r"^# ADR-\\d+: .+", first_line). Status: re.search(r"^Status:\\s*(\\w+)", text, re.M) then check membership in the allowed set.',
          'Count options with re.match(r"\\d+\\. ", line) inside the Options considered section; downsides are lines in the Consequences section that start with "-".',
        ],
        solution: `import re

REQUIRED = ["## Context", "## Options considered", "## Decision", "## Consequences"]
STATUSES = {"Proposed", "Accepted", "Deprecated", "Superseded"}


def lint_adr(text: str) -> dict:
    lines = text.splitlines()
    sections = {}
    current = None
    for line in lines:
        if line.startswith("## "):
            current = line.strip()
            sections[current] = []
        elif current is not None:
            sections[current].append(line)

    missing = [h for h in REQUIRED if h not in sections]
    first = lines[0] if lines else ""
    valid_title = re.match(r"^# ADR-\\d+: .+", first) is not None

    m = re.search(r"^Status:\\s*(\\w+)", text, re.M)
    status = m.group(1) if m and m.group(1) in STATUSES else None

    options_count = sum(1 for l in sections.get("## Options considered", []) if re.match(r"\\d+\\. ", l))
    has_downside = any(l.lstrip().startswith("-") for l in sections.get("## Consequences", []))

    passes = not missing and valid_title and status is not None and options_count >= 2 and has_downside
    return {
        "missing_sections": missing,
        "valid_title": valid_title,
        "status": status,
        "options_count": options_count,
        "has_downside": has_downside,
        "passes": passes,
    }
`,
        solutionExplanation: `The linter treats an ADR as structured text: headings define sections, and each rule is a small check over one section. The two checks that encode *quality* rather than formatting are \`options_count >= 2\` (a decision with one option is not a decision) and \`has_downside\` (every real choice gives something up). Running this in CI makes "write the downside" a reviewable, automatic expectation instead of a style preference. Note the use of \`re.M\` so \`^\` matches at every line start when searching for the status line.`,
        tests: [
          {
            name: 'accepts a complete ADR',
            code: `good = """# ADR-007: Micro-batch Spark for orders
Status: Accepted

## Context
Five minute freshness.

## Options considered
1. Spark micro-batch
2. Flink

## Decision
We will use Spark.

## Consequences
+ One codebase.
- Latency floor of about one minute.
"""
r = lint_adr(good)
assert r["missing_sections"] == [], r
assert r["valid_title"] is True and r["status"] == "Accepted", r
assert r["options_count"] == 2 and r["has_downside"] is True and r["passes"] is True, r`,
          },
          {
            name: 'reports every problem in a weak ADR',
            code: `bad = """ADR about Kafka
Status: Maybe

## Context
Stuff.

## Decision
Use Kafka.

## Consequences
+ Fast.
"""
r = lint_adr(bad)
assert r["missing_sections"] == ["## Options considered"], r
assert r["valid_title"] is False, r
assert r["status"] is None, r
assert r["options_count"] == 0 and r["has_downside"] is False and r["passes"] is False, r`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Jumping to a technology before stating requirements and doing the numbers.',
    'Designing for peak scale you do not have; the simplest design that meets today\'s numbers plus a revisit trigger is usually right.',
    'Presenting a design with no failure modes, recovery plan or on-call story.',
    'ADRs that list only benefits, omit rejected options, or are written after the fact and never updated.',
    'Ignoring team skills and operational cost when choosing a technology.',
  ],
  troubleshooting: [
    {
      problem: 'In a design interview you freeze after the first question.',
      fix: 'Fall back to the five-step method out loud: restate requirements, ask for numbers, do the capacity arithmetic on the whiteboard, then draw source to serve. Interviewers grade structure and trade-off reasoning more than the final box diagram.',
    },
    {
      problem: 'Nobody reads the ADRs.',
      fix: 'Keep them short (one page), link them from the code and runbooks they affect, require one for any change that is expensive to reverse, and review them in the same pull request as the change.',
    },
  ],
  references: [
    { title: 'Documenting Architecture Decisions (Michael Nygard)', url: 'https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions', publisher: 'Cognitect' },
    { title: 'Architectural Decision Records (ADR GitHub organisation)', url: 'https://adr.github.io/', publisher: 'adr.github.io' },
    { title: 'AWS Well-Architected Framework: Data Analytics Lens', url: 'https://docs.aws.amazon.com/wellarchitected/latest/analytics-lens/analytics-lens.html', publisher: 'Amazon Web Services' },
    { title: 'Debezium documentation', url: 'https://debezium.io/documentation/', publisher: 'Red Hat / Debezium' },
  ],
};
