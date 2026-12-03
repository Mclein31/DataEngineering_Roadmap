import type { Lesson } from '../../types';
import { md } from './md';

const policyJson = md`
{
  "clickstream_raw": {"archive_after_days": 90,   "delete_after_days": 730},
  "orders":          {"archive_after_days": 365,  "delete_after_days": 2555},
  "support_chats":   {"archive_after_days": null, "delete_after_days": 365},
  "dim_date":        {"archive_after_days": null, "delete_after_days": null}
}
`;

const inventoryJson = md`
[
  {"path": "s3://pinecart-lake/clickstream_raw/dt=2026-11-20/part-000.parquet", "dataset": "clickstream_raw", "created": "2026-11-20"},
  {"path": "s3://pinecart-lake/clickstream_raw/dt=2026-06-01/part-000.parquet", "dataset": "clickstream_raw", "created": "2026-06-01"},
  {"path": "s3://pinecart-lake/clickstream_raw/dt=2024-10-15/part-000.parquet", "dataset": "clickstream_raw", "created": "2024-10-15"},
  {"path": "s3://pinecart-lake/orders/2025-11-30.parquet", "dataset": "orders", "created": "2025-11-30"},
  {"path": "s3://pinecart-lake/orders/2026-03-01.parquet", "dataset": "orders", "created": "2026-03-01"},
  {"path": "s3://pinecart-lake/support_chats/2025-12-01.jsonl", "dataset": "support_chats", "created": "2025-12-01"},
  {"path": "s3://pinecart-lake/support_chats/2026-02-10.jsonl", "dataset": "support_chats", "created": "2026-02-10"},
  {"path": "s3://pinecart-lake/dim_date/dim_date.parquet", "dataset": "dim_date", "created": "2019-01-01"},
  {"path": "s3://pinecart-lake/marketing_leads/2026-01-05.csv", "dataset": "marketing_leads", "created": "2026-01-05"}
]
`;

const lesson: Lesson = {
  id: 'p4-roles-and-data-lifecycle',
  title: 'The data team, the data lifecycle and data management',
  summary:
    'Who the data engineer works with, what each role needs, and how data is created, used, archived and destroyed under a retention policy.',
  minutes: 65,
  objectives: [
    'Distinguish data engineer, data analyst, analytics engineer, data scientist, ML engineer and platform engineer by what each owns',
    'Describe what each neighbouring role needs from a data engineer',
    'Explain the data lifecycle (create, store, use, share, archive, destroy) and how it differs from the data engineering lifecycle',
    'Explain retention policies, storage tiers and why legal rules such as GDPR shape them',
    'Implement a retention planner in Python that decides which files to keep, archive, delete or send for review',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why roles matter

In the previous lesson PineCart's CEO wanted revenue by channel. Suppose the company hires one "data person" to deliver it. Within six months that person is asked to fix broken loads at 3 a.m., define what "active customer" means, build a churn prediction model, design every dashboard, and answer GDPR deletion requests. Nobody can do all of that well, so data teams split the work into roles.

Knowing the roles is practical, not bureaucratic:

- **Requests make sense.** When an analyst asks "can you add a column?", you know whether they need a new *source field* (your job), a new *business definition* (theirs and the business's), or a change in a *dashboard* (theirs).
- **Hand-offs are cleaner.** Most data incidents happen at boundaries: between the app team and ingestion, or between your tables and someone's model. Clear ownership makes boundaries explicit.
- **You can grow on purpose.** Many people move between these roles; knowing them lets you choose.

Titles vary a lot between companies, so focus on **what each role owns**, not on the name.
`,
    },
    {
      type: 'text',
      md: md`
## The roles around a data engineer

| Role | Owns | Typical tools | What they need from you |
|---|---|---|---|
| **Software / backend engineer** | The source applications and their databases, events and APIs | Application code, PostgreSQL, Kafka | Clear asks: which fields, how to signal deletes, what *not* to change without warning |
| **Data engineer** | Ingestion, storage, pipelines, orchestration, platform reliability and cost | Python, SQL, Airflow, Spark, Kafka, cloud services, Terraform | — |
| **Analytics engineer** | The modeled, tested, documented transformation layer (facts, dimensions, metrics) | SQL, dbt, Git | Reliable raw/staged tables that land on time, with lineage and freshness information |
| **Data analyst** | Answering business questions; dashboards and reports | SQL, BI tools, spreadsheets | Trusted, easy-to-query tables with clear definitions; fast queries |
| **Data scientist** | Experiments, statistical analysis, prototype models | Python, notebooks, SQL | Historical, granular, well-documented data; reproducible training sets |
| **ML engineer** | Putting models into production: feature pipelines, training and serving infrastructure, monitoring | Python, feature stores, MLOps tooling | Fresh, consistent features in batch *and* online; point-in-time-correct history |
| **Data platform engineer** | Shared infrastructure for all data teams (clusters, warehouses, CI, access management) | Kubernetes, Terraform, cloud IAM | Requirements: workloads, volumes, SLAs |
| **Data owner / steward** | Business accountability for a dataset: meaning, quality expectations, who may access it | Data catalog, policies | Visibility: lineage, quality results, access logs |

Two of these are often confused with data engineering:

- An **analytics engineer** sits between data engineering and analysis. The role became common with dbt: analysts who write production-quality, tested SQL models. Roughly: the data engineer makes sure data *arrives* reliably; the analytics engineer makes it *meaningful* (the models that encode business logic). In small teams one person does both.
- An **ML engineer** is to a data scientist what a data engineer is to an analyst: the person who makes the prototype run reliably every day. ML engineers depend heavily on data engineers for feature pipelines.

\`\`\`mermaid
flowchart LR
  SWE["Software engineers<br/>own sources"] -->|"events, tables, APIs"| DE["Data engineers<br/>ingest, store, operate"]
  DE -->|"raw + staged tables"| AE["Analytics engineers<br/>model and test"]
  AE -->|"facts, dimensions, metrics"| DA["Data analysts<br/>dashboards, answers"]
  DE -->|"feature pipelines"| MLE["ML engineers<br/>production models"]
  AE -->|"curated history"| DS["Data scientists<br/>experiments"]
  DS -->|"prototype model"| MLE
  MLE -->|"predictions"| SWE
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-role-analytics-engineer',
          prompt:
            'At PineCart, someone writes and tests the dbt SQL models that define `fct_orders` and the "active customer" metric, on top of raw tables a colleague ingests. Which role best describes them?',
          options: ['Data platform engineer', 'Analytics engineer', 'ML engineer', 'Backend software engineer'],
          answer: 1,
          explanation:
            'Owning the modeled, tested transformation layer with business logic is the core of the **analytics engineer** role. A platform engineer runs shared infrastructure, an ML engineer productionises models, and a backend engineer owns the source application.',
          tags: ['de-roles'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-role-metric-definition',
          prompt: 'The data engineer should decide alone what counts as an "active customer", because they write the pipeline that computes it.',
          answer: false,
          explanation:
            'Metric definitions are business decisions agreed with stakeholders, analysts and analytics engineers (and recorded, e.g. in a semantic layer or documentation). The data engineer implements the agreed definition consistently and flags data that cannot support it.',
          tags: ['de-roles'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## The data lifecycle (not the same as the DE lifecycle)

The **data engineering lifecycle** describes what *systems* do: generate, ingest, store, transform, serve. The **data lifecycle** describes what happens to a *piece of data* over its whole life — and especially how it ends. It is a data-management concept, and the phases are:

1. **Create / collect** — a customer places an order; a sensor emits a reading. *Decide here* what you actually need to collect (collecting less is the cheapest privacy and cost control there is).
2. **Store** — the data is written somewhere, with an owner and a classification.
3. **Use** — it is queried, transformed, fed to models.
4. **Share** — it is exported to partners, other teams, or business tools.
5. **Archive** — it is rarely used but must be kept (e.g. for accounting audits), so it moves to cheaper, slower storage.
6. **Destroy** — it is deleted when it is no longer needed or legally must not be kept.

Beginners focus on 1–4. Professionals also plan 5 and 6, because they are where cost and legal risk accumulate.

### Retention policies

A **retention policy** states how long each dataset is kept and what happens after. Three forces shape it:

- **Legal and regulatory.** Tax and accounting rules often require keeping transaction records for years (the exact period depends on the country). Privacy laws push the other way: the EU's **GDPR** includes the *storage limitation* principle — personal data must not be kept longer than necessary for its purpose — and gives people a *right to erasure* in many situations.
- **Business value.** Raw clickstream is valuable for a few months of analysis; after aggregation, the raw events add little.
- **Cost.** Storage looks cheap per gigabyte, but terabytes kept forever, copied into several layers and backed up, add up.

### Storage tiers

Cloud object stores offer tiers with different prices for storing versus reading. **Hot** (standard) storage is cheap to read but more expensive to keep; **cold/archive** storage is very cheap to keep but slow and costly to read back. Amazon S3, Google Cloud Storage and Azure Blob all support **lifecycle rules** that automatically move objects to colder tiers after N days and delete them after M days — the same logic you will implement by hand below.

A sample PineCart policy:

| Dataset | Contains PII? | Archive after | Delete after | Why |
|---|---|---|---|---|
| \`clickstream_raw\` | Yes (IP, user id) | 90 days | 2 years | Valuable for recent analysis; aggregates kept longer |
| \`orders\` | Yes | 1 year | 7 years | Accounting/tax obligations (check your jurisdiction) |
| \`support_chats\` | Yes (free text!) | — | 1 year | Little analytical value, high privacy risk |
| \`dim_date\` | No | — | never | Tiny reference table |
`,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Not legal advice — but you are part of the answer',
      md: md`
Retention periods are set by legal, compliance and business owners, and differ by country and industry. The data engineer's job is to **implement** the agreed policy reliably (automated, tested, logged), to know **where every copy lives** (raw, staging, backups, exports, laptops), and to raise a flag when a dataset has *no* policy. Data without an owner or policy should be reviewed, never silently kept forever or silently deleted.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-data-lifecycle-phase',
          prompt:
            'Orders older than one year are moved from standard object storage to an archive tier, but kept for seven years in total. Which data lifecycle phase is the move?',
          options: ['Create', 'Use', 'Archive', 'Destroy'],
          answer: 2,
          explanation:
            'Moving rarely-used data that must still be retained to cheaper, slower storage is **archiving**. Destroy happens later, after seven years.',
          tags: ['data-lifecycle', 'retention'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-unknown-dataset-delete',
          prompt: 'If a dataset has no retention policy, the safest default for an automated cleanup job is to delete it, since nobody claimed it.',
          answer: false,
          explanation:
            'Unclassified data should be sent for **review** to find its owner and obligations. Deleting it might break legal retention requirements; keeping it forever might break privacy rules. Automation should surface it, not decide.',
          tags: ['data-lifecycle', 'retention', 'data-governance'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Data management in one page

**Data management** is the umbrella for everything that keeps data understandable, trustworthy and compliant over time. The pieces you will meet repeatedly:

- **Metadata** — data about data: schema, owner, description, freshness, row counts. *Technical* metadata comes from systems; *business* metadata (what does \`net_revenue\` mean?) comes from people.
- **Data catalog** — a searchable inventory of datasets and their metadata (open-source examples: DataHub, OpenMetadata; cloud examples: AWS Glue Data Catalog, Google Dataplex, Microsoft Purview).
- **Ownership** — every dataset has a named owner who answers questions and approves access.
- **Classification** — a sensitivity label such as *public*, *internal*, *confidential*, *restricted*. It drives who may access the data and how it must be protected.
- **Lineage** — upstream and downstream dependencies (you met it in the undercurrents).
- **Data quality** — rules and monitoring (Module 4 goes deep).
- **Lifecycle and retention** — what you just learned.

### Worked example: deciding what happens to a file

Retention jobs boil down to a small decision per object: *how old is it, and what does the policy say?* The core logic, in Python:

\`\`\`python
from datetime import date

def age_in_days(created: str, today: date) -> int:
    return (today - date.fromisoformat(created)).days

rule = {"archive_after_days": 90, "delete_after_days": 730}
age = age_in_days("2026-06-01", date(2026, 12, 1))   # 183

if rule["delete_after_days"] is not None and age >= rule["delete_after_days"]:
    action = "delete"
elif rule["archive_after_days"] is not None and age >= rule["archive_after_days"]:
    action = "archive"
else:
    action = "keep"
print(age, action)   # 183 archive
\`\`\`

Three details make this production-grade rather than a toy:

1. **Check delete before archive.** A 3-year-old file is past both thresholds; it must be deleted, not archived.
2. **\`None\` means "no rule".** Not every dataset is archived or deleted; treat a missing threshold as "never", not as zero.
3. **\`today\` is a parameter.** Passing the date in (instead of calling \`date.today()\` inside) makes the function deterministic and testable — a habit you want in every pipeline.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-retention-planner',
        title: 'Plan a retention run',
        difficulty: 'beginner',
        tags: ['data-lifecycle', 'retention', 'python-json', 'python-dates'],
        files: {
          'data/policy.json': policyJson,
          'data/inventory.json': inventoryJson,
        },
        prompt: md`
PineCart's lake has an inventory of files (\`data/inventory.json\`) and a retention policy per dataset (\`data/policy.json\`, thresholds in days; \`null\` means "no rule").

Write \`plan_retention(inventory, policy, today)\` that returns a dict with four lists of **paths**, each in the same order as the inventory:

- \`"delete"\` — age ≥ \`delete_after_days\` (checked first)
- \`"archive"\` — otherwise, age ≥ \`archive_after_days\`
- \`"keep"\` — the dataset has a policy but neither threshold is reached (or both are \`null\`)
- \`"review"\` — the dataset is **not in the policy at all** (never delete what you cannot classify)

Age is \`(today - created).days\`, with \`created\` parsed from the \`YYYY-MM-DD\` string. Also write \`load_json(path)\` that reads and returns a JSON file. The tests call your functions with \`today = date(2026, 12, 1)\`.
`,
        starter: md`
import json
from datetime import date


def load_json(path):
    # Read the JSON file at "path" and return the parsed object
    pass


def plan_retention(inventory, policy, today):
    plan = {"keep": [], "archive": [], "delete": [], "review": []}
    for item in inventory:
        # 1. unknown dataset -> review
        # 2. compute the age in days from item["created"]
        # 3. delete if past delete_after_days, else archive if past archive_after_days, else keep
        pass
    return plan


if __name__ == "__main__":
    plan = plan_retention(load_json("data/inventory.json"), load_json("data/policy.json"), date(2026, 12, 1))
    for action, paths in plan.items():
        print(action, len(paths))
`,
        hints: [
          'Load files with `with open(path) as f: return json.load(f)`.',
          'Look up the rule with `rule = policy.get(item["dataset"])`; if it is `None`, append the path to `plan["review"]` and `continue`.',
          'Age: `(today - date.fromisoformat(item["created"])).days`. Remember a threshold may be `None` — test `rule["delete_after_days"] is not None and age >= rule["delete_after_days"]`.',
          'Order matters: check delete, then archive, else keep. Append `item["path"]` (not the whole dict).',
        ],
        solution: md`
import json
from datetime import date


def load_json(path):
    with open(path) as f:
        return json.load(f)


def plan_retention(inventory, policy, today):
    plan = {"keep": [], "archive": [], "delete": [], "review": []}
    for item in inventory:
        rule = policy.get(item["dataset"])
        if rule is None:
            plan["review"].append(item["path"])
            continue
        age = (today - date.fromisoformat(item["created"])).days
        delete_after = rule.get("delete_after_days")
        archive_after = rule.get("archive_after_days")
        if delete_after is not None and age >= delete_after:
            plan["delete"].append(item["path"])
        elif archive_after is not None and age >= archive_after:
            plan["archive"].append(item["path"])
        else:
            plan["keep"].append(item["path"])
    return plan


if __name__ == "__main__":
    plan = plan_retention(load_json("data/inventory.json"), load_json("data/policy.json"), date(2026, 12, 1))
    for action, paths in plan.items():
        print(action, len(paths))
`,
        solutionExplanation: md`
The function is a pure decision table: inputs in, plan out, **no side effects**. That makes it safe to test and to run in "dry-run" mode first — real retention jobs print the plan, get it reviewed, and only then call the storage API to move or delete objects.

Walking through the inventory with \`today = 2026-12-01\`:

- clickstream 2026-11-20 (11 days) → keep; 2026-06-01 (183 days) → archive; 2024-10-15 (777 days ≥ 730) → **delete**.
- orders 2025-11-30 (366 days ≥ 365) → archive; 2026-03-01 (275 days) → keep.
- support_chats 2025-12-01 (exactly 365 days) → **delete**: the boundary is inclusive (\`>=\`), a detail worth agreeing on with the policy owner.
- dim_date has two \`null\` thresholds → keep forever.
- marketing_leads is not in the policy → **review**.

Using \`rule.get(...)\` and explicit \`is not None\` checks avoids the classic bug where \`0\` or \`None\` thresholds are treated the same.
`,
        tests: [
          {
            name: 'load_json reads the policy file',
            code: md`
p = load_json("data/policy.json")
assert isinstance(p, dict), "load_json should return the parsed JSON object (a dict for policy.json)"
assert p["orders"]["delete_after_days"] == 2555, "policy.json was not parsed correctly"
`,
          },
          {
            name: 'files past delete_after_days are deleted (boundary inclusive)',
            code: md`
from datetime import date
plan = plan_retention(load_json("data/inventory.json"), load_json("data/policy.json"), date(2026, 12, 1))
assert plan is not None and "delete" in plan, "plan_retention must return a dict with a 'delete' list"
assert plan["delete"] == [
    "s3://pinecart-lake/clickstream_raw/dt=2024-10-15/part-000.parquet",
    "s3://pinecart-lake/support_chats/2025-12-01.jsonl",
], f"wrong delete list: {plan['delete']}"
`,
          },
          {
            name: 'archive, keep and review buckets are correct',
            code: md`
from datetime import date
plan = plan_retention(load_json("data/inventory.json"), load_json("data/policy.json"), date(2026, 12, 1))
assert plan["archive"] == [
    "s3://pinecart-lake/clickstream_raw/dt=2026-06-01/part-000.parquet",
    "s3://pinecart-lake/orders/2025-11-30.parquet",
], f"wrong archive list: {plan['archive']}"
assert plan["keep"] == [
    "s3://pinecart-lake/clickstream_raw/dt=2026-11-20/part-000.parquet",
    "s3://pinecart-lake/orders/2026-03-01.parquet",
    "s3://pinecart-lake/support_chats/2026-02-10.jsonl",
    "s3://pinecart-lake/dim_date/dim_date.parquet",
], f"wrong keep list: {plan['keep']}"
assert plan["review"] == ["s3://pinecart-lake/marketing_leads/2026-01-05.csv"], "datasets without a policy must go to review"
`,
          },
          {
            name: 'today is respected (no hidden date.today())',
            code: md`
from datetime import date
inv = [{"path": "x", "dataset": "support_chats", "created": "2026-01-01"}]
pol = {"support_chats": {"archive_after_days": None, "delete_after_days": 365}}
assert plan_retention(inv, pol, date(2026, 6, 1))["keep"] == ["x"], "with today=2026-06-01 the file is 151 days old and must be kept"
assert plan_retention(inv, pol, date(2027, 1, 1))["delete"] == ["x"], "with today=2027-01-01 the file is 365 days old and must be deleted"
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## How this looks at work

- **Requests arrive as tickets.** "Add the \`coupon_code\` field to orders" is a data-engineering ticket (ingestion + schema change). "Revenue should exclude gift cards" is an analytics-engineering/business ticket (a definition change). "The churn model needs daily features" is shared with ML engineering. Learning to route requests correctly saves weeks.
- **Retention is automated.** Object-storage lifecycle rules handle the simple cases (move after N days, delete after M days). Warehouse tables use partition expiration or scheduled \`DELETE\` jobs. Privacy deletion requests ("forget customer 17") need pipelines that find every copy — easiest when you designed for it, painful when you did not.
- **Data products.** Many teams treat important datasets as products with an owner, documentation, quality guarantees and versioned changes. You will formalise this with *data contracts* in Module 4.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Ask "who owns this?" before building',
      md: md`
Before ingesting a new source, write down three names: the **source owner** (who to call when it breaks), the **data owner** (who decides access and meaning), and the **main consumer** (who you are building for). If you cannot fill in all three, you have found your first task.
`,
    },
  ],
  commonMistakes: [
    'Treating every data request as a data-engineering ticket instead of routing definition questions to analysts/analytics engineers and the business.',
    'Confusing the data engineering lifecycle (what systems do) with the data lifecycle (what happens to data from creation to destruction).',
    'Planning collection and use but never archival and deletion, so data and risk accumulate forever.',
    'Treating a missing (`None`) retention threshold as zero, which deletes data that should be kept forever.',
    'Calling `date.today()` inside business logic, which makes behaviour untestable and non-reproducible.',
    'Forgetting copies: deleting a customer from the warehouse but not from raw files, exports or backups.',
  ],
  troubleshooting: [
    {
      problem: "TypeError: '>=' not supported between instances of 'int' and 'NoneType'",
      fix: 'A threshold is `null` in the policy. Check `threshold is not None` before comparing.',
    },
    {
      problem: "TypeError: unsupported operand type(s) for -: 'datetime.date' and 'str'",
      fix: 'Parse the string first: `date.fromisoformat(item["created"])`.',
    },
    {
      problem: 'FileNotFoundError: data/policy.json',
      fix: 'Use the relative path exactly as given (`data/policy.json`); the exercise files are mounted relative to the working directory.',
    },
  ],
  references: [
    { title: 'datetime — Basic date and time types', url: 'https://docs.python.org/3/library/datetime.html', publisher: 'Python Software Foundation' },
    { title: 'json — JSON encoder and decoder', url: 'https://docs.python.org/3/library/json.html', publisher: 'Python Software Foundation' },
    {
      title: 'Managing the lifecycle of objects (Amazon S3 User Guide)',
      url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html',
      publisher: 'Amazon Web Services',
    },
    { title: 'Object Lifecycle Management (Cloud Storage)', url: 'https://cloud.google.com/storage/docs/lifecycle', publisher: 'Google Cloud' },
    {
      title: 'GDPR guidelines, recommendations and best practices (storage limitation, erasure, data protection by design)',
      url: 'https://www.edpb.europa.eu/our-work-tools/general-guidance/gdpr-guidelines-recommendations-best-practices_en',
      publisher: 'European Data Protection Board',
    },
  ],
};

export default lesson;
