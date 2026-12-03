import type { Lesson } from '../../types';

export const m3L4CatalogSharing: Lesson = {
  id: 'p8-m3-l4-catalog-federation-sharing',
  title: 'Catalog Federation & Zero-Copy Data Sharing',
  summary:
    'Share governed datasets with other teams, partners and clouds without copying them: Delta Sharing, warehouse sharing, OneLake shortcuts, and Iceberg REST catalog federation, plus the cost and governance traps.',
  minutes: 55,
  tier: 'browser',
  objectives: [
    'Explain why copy-based data sharing (exports, nightly replication) creates cost, staleness and governance problems.',
    'Compare zero-copy mechanisms: Delta Sharing, Snowflake secure sharing, BigQuery Analytics Hub, Microsoft Fabric/OneLake shortcuts and Iceberg REST catalog federation.',
    'Decide what to share (views and columns, never raw tables with PII) and who pays for compute and egress.',
    'Audit a sharing inventory for PII exposure and estimate the cost of keeping copies.',
  ],
  blocks: [
    {
      type: 'text',
      md: `## Why this problem exists

At Northstar Commerce the logistics partner *Parcelo* needs daily order and shipment data. The first solution everyone reaches for is an **export**: a nightly job writes Parquet or CSV into the partner's bucket. It works on day one. By month six you own:

- **A second copy of the data** that you pay to store (and to move across regions or clouds, which is billed as **egress**).
- **Staleness**: the partner sees yesterday's numbers; when you correct an order the partner's copy is wrong until the next run.
- **Lost governance**: the moment a file leaves your platform, your row-level security, masking rules and audit log no longer apply. If a GDPR erasure request arrives (previous lesson), you cannot reach the partner's copy.
- **N x M pipelines**: five partners x eight tables = forty export jobs to monitor.

**Zero-copy sharing** inverts the model: the data stays in *one* governed place and the consumer gets *access* (a read-only pointer, credential or catalog entry) rather than a duplicate. "Zero-copy" does not mean free: the consumer still reads bytes and somebody pays for compute and network. It means there is one source of truth, so permissions, revocation and lineage keep working.

> **When NOT to share live.** If the consumer needs a *frozen* snapshot for audit or a regulator (the report as filed on 31 March), a copy is the correct tool. If the consumer cannot reach your cloud at all (air-gapped network), export. Sharing is for the many cases where a live, governed view is better.`,
    },
    {
      type: 'text',
      md: `## The four mechanisms you will meet

\`\`\`mermaid
flowchart LR
  subgraph Provider["Provider: Northstar lakehouse (one copy)"]
    T["Iceberg / Delta tables in object storage"]
    V["Governed views: columns & rows filtered"]
    C["Catalog + access policies"]
  end
  T --> V --> C
  C -->|"1. Delta Sharing (REST + short-lived URLs)"| R1["Any client: Spark, pandas, Power BI"]
  C -->|"2. Warehouse share / Analytics Hub listing"| R2["Consumer's own Snowflake / BigQuery account"]
  C -->|"3. OneLake shortcut"| R3["Fabric workspace in another team"]
  C -->|"4. Iceberg REST catalog federation"| R4["Trino, Spark, DuckDB, Snowflake"]
\`\`\`

### 1. Delta Sharing (open protocol)
**Delta Sharing** is an open REST protocol for sharing live tables across organisations and platforms. A provider defines a *share* (a set of tables, optionally with partition or row filters). A recipient receives a credential (a profile file or an identity-based grant) and a client such as Spark, pandas or Power BI asks the sharing server for the table's file list. The server answers with **short-lived pre-signed URLs** for the underlying Parquet files, and the client reads them directly from object storage. Properties worth remembering: the recipient does not need to run Databricks or Delta at all, access is read-only, revocation takes effect when URLs expire and new ones are refused, and the provider pays storage and (cross-region) egress, so keep recipients in the same region where possible.

### 2. Warehouse-native sharing
**Snowflake secure data sharing** and **BigQuery Analytics Hub** let one account publish objects (tables, secure views) that another account queries *as if local*, with **no data movement**. In BigQuery a publisher creates an *exchange* and *listings*; a subscriber creates a *linked dataset* that points at the publisher's data. The decisive economic fact: **the consumer pays for the compute** (slots or bytes scanned) while the provider pays only for storage. That is why a provider can share widely without its bill scaling with consumer behaviour, and why consumers should be warned before running \`SELECT *\` over a 20 TB shared table.

### 3. OneLake shortcuts (Microsoft Fabric)
A **shortcut** is a symbolic link in OneLake pointing at data elsewhere: another workspace, ADLS Gen2, Amazon S3 or Google Cloud Storage. Queries through the shortcut read the data in place. Use them to give a team a convenient namespace over data that lives in a different workspace or cloud without building copy pipelines; remember that reads from S3 or GCS through a shortcut still incur those clouds' egress charges.

### 4. Iceberg REST catalog federation
Because Iceberg metadata is an open spec and the **REST catalog API** is standard, several engines can attach to *one* catalog (Apache Polaris, Unity Catalog's Iceberg REST endpoint, AWS Glue's Iceberg REST endpoint). A consumer configures \`catalog.type=rest\` with a URI and credentials, and sees the same tables as the provider's engines. Catalogs can also **federate**: Polaris, for instance, can register an *external* catalog so its tables appear under one namespace without migrating them. The catalog **vends scoped, short-lived storage credentials** per table (previous module), so a consumer never receives a long-lived bucket key. The caveat is write conflicts: only one engine/catalog should be the *writer* of record for a given table; everyone else reads.

\`\`\`python
# a consumer reading a federated Iceberg table with PyIceberg (no copy, no bucket key)
from pyiceberg.catalog import load_catalog
cat = load_catalog("northstar", type="rest", uri="https://catalog.northstar.example/api/catalog",
                   credential="client_id:client_secret", warehouse="prod")
table = cat.load_table("shared.parcelo_shipments")
df = table.scan(row_filter="ship_date >= '2026-12-01'", selected_fields=("order_id", "status")).to_arrow()
\`\`\``,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p8-m3-l4-q1',
          prompt: 'In a BigQuery Analytics Hub or Snowflake secure share, who normally pays for the compute used by the consumer\'s queries?',
          options: ['The provider, always', 'The consumer (their own account/slots), while the provider pays storage', 'Nobody, queries on shared data are free', 'Google/Snowflake absorb it'],
          answer: 1,
          explanation: 'Shared data is queried by the subscriber\'s own compute. The provider pays to store the data once; consumer query cost lands on the consumer\'s bill.',
          tags: ['data-sharing', 'finops'],
        },
        {
          kind: 'truefalse',
          id: 'p8-m3-l4-q2',
          prompt: 'Zero-copy sharing means the consumer\'s reads cost nothing and no network transfer ever occurs.',
          answer: false,
          explanation: 'Zero-copy removes the duplicate dataset, not the cost of reading. Bytes are still scanned, and cross-region or cross-cloud reads still incur egress.',
          tags: ['data-sharing', 'egress'],
        },
      ],
    },
    {
      type: 'text',
      md: `## What you share matters more than how you share it

Every mechanism above shares *whatever you point it at*. Most real incidents are not protocol failures but **over-sharing**: someone adds the raw \`customers\` table to a share and the partner can now read e-mail addresses.

### A safe-by-default workflow

1. **Share a contract, not a table.** Create a dedicated schema (\`shared_parcelo\`) containing *views* that select only the columns the partner needs and filter to their rows (\`WHERE carrier = 'PARCELO'\`). The previous lesson's RLS and masking policies apply to the underlying tables; the view makes the contract explicit and versionable.
2. **Classify before you publish.** Join the share definition against your catalog's PII tags (column-level tags from the metadata lesson). A share containing any column tagged \`pii\` or \`pci\` to an **external** recipient is blocked in CI.
3. **Name an owner and an expiry.** Every share gets an owning team, a business reason and a review date. Shares without a review date accumulate forever.
4. **Log access.** Delta Sharing, Snowflake and BigQuery all provide access history. Ship it to the same audit store as the rest of the platform so "who read the shipments table last month?" has an answer.
5. **Plan revocation.** Test it: remove the recipient and confirm queries fail (negative test, as in the RLS lesson). With pre-signed URLs there is a window until expiry; set it short (minutes to an hour).

### Cost model, with numbers

Parcelo wants 2 TB of shipment history refreshed daily across clouds.

| Approach | Storage | Transfer | Operations |
|---|---|---|---|
| Daily copy to partner bucket (other cloud) | 2 TB x $0.023 = $46/mo (second copy) | full refresh 2 TB x 30 x $0.02 = $1,200/mo egress | 1 job to maintain, staleness 24 h |
| Incremental copy (50 GB/day changes) | $46/mo | 1.5 TB x $0.02 = $30/mo | merge logic, drift risk |
| Zero-copy share, same region | $0 extra | $0 (same region) + consumer scans | none, always current |
| Zero-copy share, cross-cloud | $0 extra | consumer reads ~100 GB/mo x $0.02 = $2/mo | none |

The surprise in this table is that **naive full-refresh copying is the most expensive option by two orders of magnitude**, and the cheap options are the ones that move *only what is read*. Compute the numbers for your own share before choosing.

### Federation pitfalls

- **Two writers, one table.** If two catalogs both think they own a table, commits can overwrite each other. Declare one *system of record*.
- **Permissions drift.** Policies defined in catalog A (Unity tags) are not automatically enforced by engine B reading the same files through the open REST endpoint. Prefer sharing governed *views* and credential vending over handing out bucket access.
- **Format surprises.** A consumer engine may support Iceberg v2 but not v3 features (deletion vectors, variant). Check engine support before upgrading a shared table's format version; the Iceberg lesson in this phase covers the upgrade path.
- **Latency of metadata.** Catalog federation caches metadata; a consumer may see a snapshot a few minutes old. Document the freshness contract in the share description.`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Sharing the table instead of the view',
      md: 'The fastest way to cause a privacy incident is `ALTER SHARE parcelo ADD TABLE prod.customers`. Share a purpose-built view with only the needed columns and filtered rows, and make "no PII columns for external recipients" an automated check, not a reviewer\'s memory.',
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p8-m3-l4-q3',
          prompt: 'Which approach best limits the blast radius of sharing order data with an external logistics partner?',
          options: [
            'Grant the partner read access to the raw orders and customers tables',
            'Share a governed view exposing only needed columns, filtered to the partner\'s rows, with an owner and expiry',
            'E-mail a weekly CSV',
            'Give them the bucket access key',
          ],
          answer: 1,
          explanation: 'A purpose-built view is an explicit, versioned contract. Raw table access over-shares, and bucket keys or e-mailed files leave your governance boundary entirely.',
          tags: ['data-sharing', 'governance'],
        },
        {
          kind: 'fill',
          id: 'p8-m3-l4-q4',
          prompt: 'Delta Sharing gives recipients short-lived ______ URLs to the Parquet files so they read directly from object storage.',
          answers: [['pre-signed', 'presigned', 'signed']],
          explanation: 'The sharing server authenticates the recipient and returns pre-signed (time-limited) URLs; no long-lived storage keys are handed out.',
          tags: ['delta-sharing'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p8-m3-l4-ex1',
        title: 'Audit a sharing inventory for PII exposure and copy cost',
        difficulty: 'intermediate',
        tags: ['data-sharing', 'governance', 'finops'],
        prompt: `Northstar keeps its sharing inventory in \`data/shares.json\` and its catalog PII tags in \`data/pii_tags.json\` (\`{"table": ["pii_column", ...]}\`).

Each share entry has: \`share\` (name), \`table\`, \`recipient\`, \`recipient_type\` (\`"internal"\` or \`"external"\`), \`mode\` (\`"copy"\` or \`"zero_copy"\`), \`columns\` (list of exposed columns), \`size_gb\`, \`refreshes_per_month\`, \`cross_region\` (bool).

Implement \`audit_shares(shares_path, pii_path) -> dict\` returning:
- \`"pii_violations"\`: sorted list of share names where \`recipient_type == "external"\` and at least one exposed column is tagged PII for that table.
- \`"copy_monthly_cost_usd"\`: for every share with \`mode == "copy"\`: storage \`size_gb * 0.023\` plus, if \`cross_region\`, egress \`size_gb * refreshes_per_month * 0.02\`. Sum, rounded to 2 decimals.
- \`"convert_to_zero_copy"\`: sorted share names that are currently \`"copy"\` **and** not in \`pii_violations\` (safe candidates to convert).`,
        files: {
          'data/shares.json': JSON.stringify(
            [
              { share: 'parcelo_shipments', table: 'shipments', recipient: 'Parcelo', recipient_type: 'external', mode: 'copy', columns: ['order_id', 'status', 'ship_date'], size_gb: 2000, refreshes_per_month: 30, cross_region: true },
              { share: 'parcelo_customers', table: 'customers', recipient: 'Parcelo', recipient_type: 'external', mode: 'copy', columns: ['customer_id', 'email', 'city'], size_gb: 100, refreshes_per_month: 30, cross_region: true },
              { share: 'finance_orders', table: 'orders', recipient: 'Finance', recipient_type: 'internal', mode: 'copy', columns: ['order_id', 'amount', 'customer_id'], size_gb: 500, refreshes_per_month: 4, cross_region: false },
              { share: 'ads_events', table: 'events', recipient: 'AdsCo', recipient_type: 'external', mode: 'zero_copy', columns: ['event_id', 'ip_address'], size_gb: 800, refreshes_per_month: 0, cross_region: false },
              { share: 'bi_marts', table: 'daily_kpis', recipient: 'BI', recipient_type: 'internal', mode: 'zero_copy', columns: ['day', 'revenue'], size_gb: 5, refreshes_per_month: 0, cross_region: false },
            ],
            null,
            2,
          ),
          'data/pii_tags.json': JSON.stringify(
            { customers: ['email', 'phone'], events: ['ip_address'], shipments: [], orders: ['customer_id'], daily_kpis: [] },
            null,
            2,
          ),
        },
        starter: `import json


def audit_shares(shares_path: str, pii_path: str) -> dict:
    # TODO: load both files, find external PII exposures, price the copies,
    # and list copy-mode shares that are safe to convert to zero-copy.
    raise NotImplementedError
`,
        hints: [
          'Load both JSON files first. For each share, \`pii = set(pii_tags.get(share["table"], []))\`; a violation needs \`recipient_type == "external"\` and \`pii & set(share["columns"])\` to be non-empty.',
          'Compute the cost only for \`mode == "copy"\`: \`size_gb * 0.023\`, plus \`size_gb * refreshes_per_month * 0.02\` when \`cross_region\` is true. Round only the final sum.',
          'A copy share can be converted when it is a copy and its name is not in the violations list. Note that internal shares may expose internally-tagged columns without violating the *external* rule.',
        ],
        solution: `import json


def audit_shares(shares_path: str, pii_path: str) -> dict:
    with open(shares_path, "r", encoding="utf-8") as f:
        shares = json.load(f)
    with open(pii_path, "r", encoding="utf-8") as f:
        pii_tags = json.load(f)

    violations = []
    cost = 0.0
    copies = []
    for s in shares:
        pii = set(pii_tags.get(s["table"], []))
        if s["recipient_type"] == "external" and pii & set(s["columns"]):
            violations.append(s["share"])
        if s["mode"] == "copy":
            copies.append(s["share"])
            cost += s["size_gb"] * 0.023
            if s["cross_region"]:
                cost += s["size_gb"] * s["refreshes_per_month"] * 0.02

    violations = sorted(violations)
    return {
        "pii_violations": violations,
        "copy_monthly_cost_usd": round(cost, 2),
        "convert_to_zero_copy": sorted(n for n in copies if n not in violations),
    }
`,
        solutionExplanation: `Two shares break the external-PII rule: \`parcelo_customers\` exposes \`email\`, and \`ads_events\` exposes \`ip_address\` (even though it is already zero-copy: **zero-copy does not make over-sharing safe**). The copy bill is dominated by the cross-region shipment export: 2,000 GB x 30 refreshes x $0.02 = $1,200 of egress plus storage, which is exactly the cost zero-copy sharing removes. Only \`parcelo_shipments\` and \`finance_orders\` are safe conversion candidates; \`parcelo_customers\` must first be redesigned as a view without \`email\`.`,
        tests: [
          {
            name: 'finds external PII exposure',
            code: `r = audit_shares("data/shares.json", "data/pii_tags.json")
assert r["pii_violations"] == ["ads_events", "parcelo_customers"], f"got {r['pii_violations']}"`,
          },
          {
            name: 'prices copies including cross-region egress',
            code: `r = audit_shares("data/shares.json", "data/pii_tags.json")
assert r["copy_monthly_cost_usd"] == 1319.8, f"got {r['copy_monthly_cost_usd']}"`,
          },
          {
            name: 'lists safe conversion candidates',
            code: `r = audit_shares("data/shares.json", "data/pii_tags.json")
assert r["convert_to_zero_copy"] == ["finance_orders", "parcelo_shipments"], f"got {r['convert_to_zero_copy']}"`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Sharing raw tables (with PII columns) instead of purpose-built, filtered views.',
    'Assuming zero-copy means free: cross-region and cross-cloud reads are still billed as egress, and consumers pay for their own compute.',
    'Letting two catalogs or engines write to the same Iceberg table, causing lost commits.',
    'No owner, review date or access logging on shares, so nobody can answer who can see what.',
    'Using long-lived bucket keys for partners instead of vended, short-lived credentials.',
  ],
  troubleshooting: [
    {
      problem: 'A Delta Sharing recipient gets 403 errors when reading files that worked yesterday.',
      fix: 'Pre-signed URLs expire. Make sure the client re-requests the file list for each query (do not cache URLs), check that the share and recipient still exist, and confirm the bucket policy has not changed.',
    },
    {
      problem: 'A federated Iceberg table shows data that is several minutes old to a consumer engine.',
      fix: 'The consumer is using a cached metadata pointer. Reduce the catalog cache TTL or refresh the table (for example REFRESH TABLE) and document the freshness contract for the share.',
    },
  ],
  references: [
    { title: 'Delta Sharing protocol', url: 'https://github.com/delta-io/delta-sharing/blob/main/PROTOCOL.md', publisher: 'Delta Lake / Linux Foundation' },
    { title: 'Introduction to BigQuery sharing (Analytics Hub)', url: 'https://cloud.google.com/bigquery/docs/analytics-hub-introduction', publisher: 'Google Cloud' },
    { title: 'OneLake shortcuts', url: 'https://learn.microsoft.com/en-us/fabric/onelake/onelake-shortcuts', publisher: 'Microsoft' },
    { title: 'Apache Iceberg REST Catalog specification', url: 'https://iceberg.apache.org/rest-catalog-spec/', publisher: 'Apache Software Foundation' },
  ],
};
