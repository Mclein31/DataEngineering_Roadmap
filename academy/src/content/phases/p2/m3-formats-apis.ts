import type { Module } from '../../types';
import { md } from './md';

const PYDOCS = 'Python Software Foundation';

const ORDERS_CSV = [
  'order_id,customer_email,country,order_date,amount,status',
  '1001, Ana@Example.com ,de,2026-11-01,19.90,shipped',
  '1002,bo@example.com,FR,2026-11-01,"1,250.00",DELIVERED',
  '1003,,es,2026-11-02,5.00,placed',
  '1001, Ana@Example.com ,de,2026-11-01,19.90,shipped',
  '1004,chloe@example.com,DE,2026-11-02,abc,placed',
  '1005,"Dan, Jr <dan@example.com>",it,2026-11-03,42.00,Cancelled',
  '1006,eve@example.com,de,2026-11-03,-3.00,returned',
  '',
].join('\n');

const NESTED_ORDERS = JSON.stringify(
  {
    data: [
      {
        id: 'o-1',
        created_at: '2026-11-01T09:15:00Z',
        customer: { id: 'c-1', address: { country: 'DE', city: 'Berlin' } },
        items: [
          { sku: 'MUG-01', qty: 2, price: 9.5 },
          { sku: 'TEE-02', qty: 1, price: 18.0 },
        ],
      },
      {
        id: 'o-2',
        created_at: '2026-11-01T11:40:00Z',
        customer: { id: 'c-2', address: { country: 'FR' } },
        items: [{ sku: 'CAP-03', qty: 3, price: 12.0 }],
      },
      {
        id: 'o-3',
        created_at: '2026-11-02T08:05:00Z',
        customer: { id: 'c-1', address: { country: 'DE', city: 'Berlin' } },
        items: [],
      },
    ],
    meta: { count: 3, generated_at: '2026-11-02T10:00:00Z' },
  },
  null,
  2,
);

const API_FAKE_CLIENT = md`# --- provided: a fake HTTP client that serves the JSON files in api/ ---------
import json
from pathlib import Path


class FakeResponse:
    def __init__(self, status_code, payload, headers=None):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}

    def json(self):
        return self._payload


class FakeOrdersApi:
    """Behaves like requests.Session().get for https://api.kestrel.example/v1/orders"""

    def __init__(self):
        self.calls = []

    def get(self, url, params=None, timeout=None):
        params = dict(params or {})
        self.calls.append(params)
        cursor = params.get("cursor") or "start"
        page_file = Path("api") / f"orders_{cursor}.json"
        if not page_file.exists():
            return FakeResponse(400, {"error": f"unknown cursor {cursor!r}"})
        return FakeResponse(200, json.loads(page_file.read_text(encoding="utf-8")))
# --------------------------------------------------------------------------
`;

const API_PAGES: Record<string, string> = {
  'api/orders_start.json': JSON.stringify({
    data: [
      { id: 1, status: 'shipped', total: 20.0 },
      { id: 2, status: 'placed', total: 35.5 },
    ],
    next_cursor: 'c2',
  }),
  'api/orders_c2.json': JSON.stringify({
    data: [
      { id: 3, status: 'delivered', total: 12.25 },
      { id: 4, status: 'placed', total: 8.0 },
    ],
    next_cursor: 'c3',
  }),
  'api/orders_c3.json': JSON.stringify({
    data: [{ id: 5, status: 'cancelled', total: 99.0 }],
    next_cursor: null,
  }),
};

export const m3FormatsApis: Module = {
  id: 'p2-m3-formats-apis',
  title: 'Working with Data Formats and APIs',
  summary:
    'Read and write CSV and JSON correctly, tame dates and time zones, extract data from paginated, rate-limited HTTP APIs with retries, and stream large files with generators.',
  objectives: [
    'Read and write CSV with the csv module, handling quoting, BOMs and type conversion',
    'Parse nested JSON and flatten it into tabular rows',
    'Work with timezone-aware datetimes and store timestamps in UTC',
    'Extract every page from a paginated API, retrying transient failures with exponential backoff and honouring rate limits',
    'Process files larger than memory with generator pipelines',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p2-csv-json',
      title: 'CSV and JSON: reading, cleaning, flattening and writing',
      summary:
        'The two formats every data engineer handles daily: their traps (quoting, encodings, everything-is-a-string, nesting) and the standard-library tools to handle them properly.',
      minutes: 70,
      objectives: [
        'Explain why CSV parsing must not be done with str.split(",")',
        'Read CSV with csv.DictReader and write with csv.DictWriter, using newline="" and explicit encodings',
        'Convert, validate and deduplicate CSV rows into a clean output plus a reject file',
        'Load, navigate and safely access nested JSON',
        'Flatten (normalise) nested JSON into one row per child record',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why these two formats

**CSV** (comma-separated values) is the lingua franca of exports: spreadsheets, legacy systems, partner SFTP drops, database dumps. **JSON** (JavaScript Object Notation) is the language of web APIs and event streams. Most pipelines you build in the next year will start by reading one of them.

Both look trivially simple, and that is the trap. CSV has no types (everything is text), no single standard (delimiters, quoting and encodings vary), and fields may legally contain commas and even newlines. JSON is nested and loosely shaped — a field present in one record is missing in the next. A careful parser plus explicit validation is what separates a reliable ingestion job from one that corrupts data quietly.

## CSV: never split on commas

\`\`\`text
order_id,customer,amount
1002,"Dan, Jr",1250.00
\`\`\`

\`line.split(",")\` gives four fields for the second line — \`'"Dan'\`, \`' Jr"'\` — and every column after it shifts. The CSV format uses **quoting**: a field wrapped in double quotes may contain the delimiter, and a literal quote inside is doubled (\`""\`). The \`csv\` module implements all of that:

`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-csv-split',
              prompt: 'Why should you use the `csv` module instead of `line.split(",")`?',
              options: [
                'split() is slower',
                'Fields may be quoted and contain commas, doubled quotes or even newlines, which split() cannot handle',
                'split() removes whitespace',
                'The csv module converts numbers automatically',
              ],
              answer: 1,
              explanation:
                'The csv module implements quoting rules (RFC 4180-style). It does **not** convert types — every field is still a string.',
              tags: ['python-csv'],
            },
          ],
        },
        {
          type: 'text',
          md: md`\`\`\`python
import csv
from pathlib import Path

with open(Path("data/raw/orders.csv"), newline="", encoding="utf-8-sig") as f:
    reader = csv.DictReader(f)          # uses the first row as field names
    print(reader.fieldnames)            # ['order_id', 'customer_email', ...]
    for row in reader:                  # each row is a dict of str -> str
        print(row["order_id"], row["amount"])
\`\`\`

Three details that matter:

- \`newline=""\` — lets the csv module see the raw line endings, so quoted fields containing newlines and Windows \`\r\n\` endings are handled correctly. The docs require it for both reading and writing.
- \`encoding="utf-8-sig"\` — strips an Excel BOM if present (Module 2).
- **Every value is a string.** \`row["amount"]\` is \`"19.90"\`, not \`19.9\`; an empty cell is \`""\`, not \`None\`. Converting and validating types is *your* job.

Other dialects: \`csv.reader(f, delimiter=";")\` for semicolon files (common in Europe, where the comma is the decimal separator); \`delimiter="\t"\` for TSV.

`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p2-q-csv-types',
              prompt: '`csv.DictReader` returns an empty cell as `None`.',
              answer: false,
              explanation: 'Empty cells are empty strings `""`. (`None` only appears for missing trailing fields via `restval`, or extra fields under `restkey`.) Convert `""` to `None` yourself if that is what "missing" means in your pipeline.',
              tags: ['python-csv'],
            },
          ],
        },
        {
          type: 'text',
          md: md`### Writing CSV

\`\`\`python
fieldnames = ["order_id", "email", "amount"]
with open("data/clean/orders.csv", "w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerow({"order_id": 1001, "email": "ana@example.com", "amount": 19.9})
    writer.writerows(more_rows)          # quoting is applied automatically when needed
\`\`\`

Without \`newline=""\` on Windows you get blank lines between rows; on all platforms you risk mangled embedded newlines.`,
        },
        {
          type: 'text',
          md: md`## The cleaning loop: parse, validate, deduplicate, quarantine

A production CSV cleaner follows a fixed shape:

\`\`\`mermaid
flowchart LR
  R[raw CSV] --> P["parse row<br/>(strip, convert types)"]
  P --> V{valid?}
  V -- no --> Q["rejects.csv<br/>+ reason"]
  V -- yes --> D{"duplicate key?"}
  D -- yes --> X[count duplicate]
  D -- no --> C[clean CSV]
  C --> S["stats: read / written / rejected / duplicates"]
\`\`\`

The invariant you should always be able to check is **read = written + rejected + duplicates**. If those numbers do not add up, rows were lost — the first thing a reviewer asks about.

Example of a row parser for Kestrel Goods' order export:

\`\`\`python
from datetime import date

VALID_STATUSES = {"placed", "shipped", "delivered", "cancelled", "returned"}

def parse_order(row: dict[str, str]) -> tuple[dict | None, str | None]:
    """Return (clean_row, None) or (None, reason)."""
    email = row["customer_email"].strip().lower()
    if not email:
        return None, "missing email"
    try:
        amount = float(row["amount"].replace(",", ""))
    except ValueError:
        return None, "bad amount"
    if amount < 0:
        return None, "negative amount"
    status = row["status"].strip().lower()
    if status not in VALID_STATUSES:
        return None, "unknown status"
    return {
        "order_id": int(row["order_id"]),
        "email": email,
        "country": row["country"].strip().upper(),
        "order_date": date.fromisoformat(row["order_date"].strip()).isoformat(),
        "amount": round(amount, 2),
        "status": status,
    }, None
\`\`\`

Returning \`(value, reason)\` keeps the validation rules in one testable function, and the caller decides where rejected rows go.

## JSON: nested data from APIs

\`\`\`python
import json

text = '{"id": "o-1", "customer": {"id": "c-1", "address": {"country": "DE"}}, "items": [{"sku": "MUG-01", "qty": 2}]}'
order = json.loads(text)              # str -> Python objects
order["customer"]["address"]["country"]   # 'DE'
order["items"][0]["sku"]                  # 'MUG-01'
json.dumps(order, indent=2)           # Python -> str (pretty)
with open("order.json", encoding="utf-8") as f:
    data = json.load(f)               # file -> Python
\`\`\`

JSON → Python mapping: object → \`dict\`, array → \`list\`, string → \`str\`, number → \`int\`/\`float\`, \`true/false\` → \`True/False\`, \`null\` → \`None\`. Note that JSON has no date type (dates are strings) and no decimal type (use \`json.loads(text, parse_float=Decimal)\` for money).

### Missing keys in nested data

APIs omit optional fields. Chain \`.get()\` with defaults so a missing intermediate object does not crash:

\`\`\`python
city = order.get("customer", {}).get("address", {}).get("city")   # None if any level is missing
\`\`\`

But only for **optional** fields — required fields should use \`[]\` and fail loudly.

### Flattening (normalising) nested JSON

Warehouses and DataFrames want **flat tables**. An order with a list of items becomes **one row per item**, repeating the parent's fields — exactly what a SQL join of \`orders\` and \`order_items\` would produce:

\`\`\`python
rows = []
for o in payload["data"]:
    for item in o["items"]:
        rows.append({
            "order_id": o["id"],
            "customer_id": o["customer"]["id"],
            "country": o["customer"]["address"]["country"],
            "sku": item["sku"],
            "qty": item["qty"],
            "line_total": round(item["qty"] * item["price"], 2),
        })
\`\`\`

Decide explicitly what happens to an order with an **empty** items list: dropped from the line table (it has no lines) but still present in an orders table — otherwise it vanishes from "number of orders" metrics. pandas offers \`pd.json_normalize(data, record_path="items", meta=[...])\` for the same job (Module 4).

### JSON Lines

For large outputs, write **JSON Lines** (\`.jsonl\`): one JSON object per line. It can be appended to and streamed line by line, unlike one giant array:

\`\`\`python
with open("lines.jsonl", "w", encoding="utf-8") as f:
    for r in rows:
        f.write(json.dumps(r) + "\n")
\`\`\`

### Real-world use

Kestrel Goods' marketplace partner drops a CSV on SFTP every hour, and the storefront's API returns nested JSON. The ingestion layer turns both into the same flat, typed \`order_lines\` table. The reject files are reviewed weekly with the partner — the reasons column (\`bad amount\`, \`missing email\`) turns an argument into a fix on their side.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-csv-cleaner',
            title: 'Clean the order export: valid rows, rejects and stats',
            difficulty: 'intermediate',
            tags: ['python-csv', 'python-files', 'python-validation'],
            files: { 'data/raw/orders.csv': ORDERS_CSV },
            prompt: md`Clean \`data/raw/orders.csv\` (open it to look at it — it contains a duplicate, a quoted amount with a thousands separator, a missing email, a bad amount, a negative amount and mixed-case values).

Write \`clean_orders(src, dst, rejects)\` that:

1. reads \`src\` with \`csv.DictReader\` (\`newline=""\`, UTF-8),
2. for each row: strips and lower-cases \`customer_email\` and \`status\`, upper-cases \`country\`, parses \`amount\` (remove \`,\`) to a float rounded to 2 decimals;
3. **rejects** a row (writing it to \`rejects\` with all original columns **plus** a \`reason\` column) when: email is empty → \`"missing email"\`, amount does not parse → \`"bad amount"\`, amount < 0 → \`"negative amount"\`;
4. drops later duplicates of an already-written \`order_id\` (counts them, does not reject them);
5. writes valid rows to \`dst\` with header \`order_id,email,country,order_date,amount,status\`;
6. returns a dict \`{"read": n, "written": n, "rejected": n, "duplicates": n}\`.

Create output folders if needed. Then call it with \`data/clean/orders.csv\` and \`data/quarantine/orders_rejects.csv\`.`,
            starter: md`import csv
from pathlib import Path


def clean_orders(src, dst, rejects):
    stats = {"read": 0, "written": 0, "rejected": 0, "duplicates": 0}
    with open(src) as f:
        for line in f:
            fields = line.split(",")
            stats["read"] += 1
    return stats


stats = clean_orders(
    Path("data/raw/orders.csv"),
    Path("data/clean/orders.csv"),
    Path("data/quarantine/orders_rejects.csv"),
)
print(stats)
`,
            hints: [
              'Open all three files in one `with` statement: `with open(src, newline="", encoding="utf-8") as fin, open(dst, "w", newline="", encoding="utf-8") as fout, open(rejects, ...) as frej:` — after `mkdir(parents=True, exist_ok=True)` on both parents.',
              'Create `reader = csv.DictReader(fin)`, `writer = csv.DictWriter(fout, fieldnames=[...])`, and `rej_writer = csv.DictWriter(frej, fieldnames=reader.fieldnames + ["reason"])`; call `writeheader()` on both writers.',
              'Write a helper that returns `(clean_row, None)` or `(None, reason)`. On a reason: `rej_writer.writerow({**row, "reason": reason})`.',
              'Track written ids in a `seen = set()`; if `clean["order_id"] in seen`, increment duplicates and `continue`.',
            ],
            solution: md`import csv
from pathlib import Path

OUT_FIELDS = ["order_id", "email", "country", "order_date", "amount", "status"]


def parse_row(row):
    email = row["customer_email"].strip().lower()
    if not email:
        return None, "missing email"
    try:
        amount = round(float(row["amount"].strip().replace(",", "")), 2)
    except ValueError:
        return None, "bad amount"
    if amount < 0:
        return None, "negative amount"
    return {
        "order_id": row["order_id"].strip(),
        "email": email,
        "country": row["country"].strip().upper(),
        "order_date": row["order_date"].strip(),
        "amount": amount,
        "status": row["status"].strip().lower(),
    }, None


def clean_orders(src, dst, rejects):
    dst, rejects = Path(dst), Path(rejects)
    dst.parent.mkdir(parents=True, exist_ok=True)
    rejects.parent.mkdir(parents=True, exist_ok=True)
    stats = {"read": 0, "written": 0, "rejected": 0, "duplicates": 0}
    seen = set()
    with open(src, newline="", encoding="utf-8") as fin, \
         open(dst, "w", newline="", encoding="utf-8") as fout, \
         open(rejects, "w", newline="", encoding="utf-8") as frej:
        reader = csv.DictReader(fin)
        writer = csv.DictWriter(fout, fieldnames=OUT_FIELDS)
        rej_writer = csv.DictWriter(frej, fieldnames=reader.fieldnames + ["reason"])
        writer.writeheader()
        rej_writer.writeheader()
        for row in reader:
            stats["read"] += 1
            clean, reason = parse_row(row)
            if reason:
                rej_writer.writerow({**row, "reason": reason})
                stats["rejected"] += 1
                continue
            if clean["order_id"] in seen:
                stats["duplicates"] += 1
                continue
            seen.add(clean["order_id"])
            writer.writerow(clean)
            stats["written"] += 1
    return stats


stats = clean_orders(
    Path("data/raw/orders.csv"),
    Path("data/clean/orders.csv"),
    Path("data/quarantine/orders_rejects.csv"),
)
print(stats)
`,
            solutionExplanation: md`The \`csv\` module correctly reads \`"1,250.00"\` and \`"Dan, Jr <dan@example.com>"\` as single fields — a \`split(",")\` version would have shifted every column of those rows.

The parsing rules live in \`parse_row\`, returning \`(clean, None)\` or \`(None, reason)\`. Rejected rows are written **with their original values** plus a reason, so the producer can recognise and fix them. Deduplication uses a set of written IDs (O(1) checks) and happens *after* validation, so a bad first copy does not block a good second one.

Finally, the stats satisfy \`read == written + rejected + duplicates\` (7 = 3 + 3 + 1) — the reconciliation that proves no row was silently lost.`,
            tests: [
              {
                name: 'returns reconciled stats',
                code: md`s = clean_orders(Path("data/raw/orders.csv"), Path("data/clean/orders.csv"), Path("data/quarantine/orders_rejects.csv"))
assert s == {"read": 7, "written": 3, "rejected": 3, "duplicates": 1}, f"got {s}"
assert s["read"] == s["written"] + s["rejected"] + s["duplicates"], "stats do not reconcile"`,
              },
              {
                name: 'clean file has the right header and normalised rows',
                code: md`import csv
with open("data/clean/orders.csv", newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
assert rows and list(rows[0].keys()) == ["order_id", "email", "country", "order_date", "amount", "status"], "wrong or missing header"
assert [r["order_id"] for r in rows] == ["1001", "1002", "1005"], f"got ids {[r['order_id'] for r in rows]}"
by_id = {r["order_id"]: r for r in rows}
assert by_id["1001"]["email"] == "ana@example.com" and by_id["1001"]["country"] == "DE", f"row 1001: {by_id['1001']}"
assert float(by_id["1002"]["amount"]) == 1250.0 and by_id["1002"]["status"] == "delivered", f"row 1002: {by_id['1002']}"
assert by_id["1005"]["email"] == "dan, jr <dan@example.com>", "the quoted field with a comma must stay one field"`,
              },
              {
                name: 'rejects file keeps original columns plus a reason',
                code: md`import csv
with open("data/quarantine/orders_rejects.csv", newline="", encoding="utf-8") as f:
    rej = list(csv.DictReader(f))
got = [(r["order_id"], r["reason"]) for r in rej]
assert got == [("1003", "missing email"), ("1004", "bad amount"), ("1006", "negative amount")], f"got {got}"
assert rej[1]["amount"] == "abc", "reject rows must keep the ORIGINAL raw values"`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-flatten-json',
            title: 'Flatten nested API orders into line rows',
            difficulty: 'intermediate',
            tags: ['python-json', 'python-normalization'],
            files: { 'api/orders.json': NESTED_ORDERS },
            prompt: md`\`api/orders.json\` holds a page of nested orders (look at it first). Write:

1. \`flatten(payload)\` → list of dicts, **one per item**, with keys \`order_id\`, \`created_at\`, \`customer_id\`, \`country\`, \`city\` (\`None\` if the address has no city), \`sku\`, \`qty\`, \`line_total\` (\`qty * price\`, rounded to 2 decimals). Orders with no items produce no rows.
2. \`orders_without_items(payload)\` → list of order IDs that have no items (so they are not silently lost).
3. \`write_jsonl(rows, path)\` → writes one JSON object per line (UTF-8), creating folders.

Then flatten the file and write \`out/order_lines.jsonl\`.`,
            starter: md`import json
from pathlib import Path


def flatten(payload):
    return []


def orders_without_items(payload):
    return []


def write_jsonl(rows, path):
    pass


payload = json.loads(Path("api/orders.json").read_text(encoding="utf-8"))
write_jsonl(flatten(payload), Path("out/order_lines.jsonl"))
`,
            hints: [
              'Loop `for o in payload["data"]:` and inside `for item in o["items"]:` — an empty list simply produces no iterations.',
              'City is optional: `o["customer"]["address"].get("city")`. Country and ids are required: use `[]`.',
              '`orders_without_items` is a comprehension: `[o["id"] for o in payload["data"] if not o["items"]]`.',
              'For JSON Lines: `f.write(json.dumps(row) + "\\n")` inside `with open(path, "w", encoding="utf-8") as f:` after `path.parent.mkdir(parents=True, exist_ok=True)`.',
            ],
            solution: md`import json
from pathlib import Path


def flatten(payload):
    rows = []
    for o in payload["data"]:
        address = o["customer"]["address"]
        for item in o["items"]:
            rows.append({
                "order_id": o["id"],
                "created_at": o["created_at"],
                "customer_id": o["customer"]["id"],
                "country": address["country"],
                "city": address.get("city"),
                "sku": item["sku"],
                "qty": item["qty"],
                "line_total": round(item["qty"] * item["price"], 2),
            })
    return rows


def orders_without_items(payload):
    return [o["id"] for o in payload["data"] if not o["items"]]


def write_jsonl(rows, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row) + "\n")


payload = json.loads(Path("api/orders.json").read_text(encoding="utf-8"))
write_jsonl(flatten(payload), Path("out/order_lines.jsonl"))
print(orders_without_items(payload))
`,
            solutionExplanation: md`Flattening is a nested loop: the outer loop walks parents (orders), the inner loop walks children (items), and each output row **repeats** the parent's fields — the same shape a SQL join produces.

Required fields use \`[]\` so a malformed payload fails loudly; the optional \`city\` uses \`.get()\` and becomes \`None\` (JSON \`null\`). Order \`o-3\` has no items, so it produces no line rows — \`orders_without_items\` makes that visible instead of letting it disappear from order counts.

JSON Lines writes one object per line, so downstream tools can stream it without loading a giant array.`,
            tests: [
              {
                name: 'flatten produces one row per item with parent fields repeated',
                code: md`payload = json.loads(Path("api/orders.json").read_text(encoding="utf-8"))
rows = flatten(payload)
assert len(rows) == 3, f"expected 3 line rows, got {len(rows)}"
assert rows[0] == {"order_id": "o-1", "created_at": "2026-11-01T09:15:00Z", "customer_id": "c-1", "country": "DE", "city": "Berlin", "sku": "MUG-01", "qty": 2, "line_total": 19.0}, f"first row: {rows[0]}"`,
              },
              {
                name: 'missing optional city becomes None and totals are computed',
                code: md`rows = flatten(json.loads(Path("api/orders.json").read_text(encoding="utf-8")))
fr = [r for r in rows if r["order_id"] == "o-2"]
assert len(fr) == 1 and fr[0]["city"] is None, f"o-2 should have city None: {fr}"
assert fr[0]["line_total"] == 36.0, f"3 * 12.0 = 36.0, got {fr[0]['line_total']}"`,
              },
              {
                name: 'orders without items are reported',
                code: md`assert orders_without_items(json.loads(Path("api/orders.json").read_text(encoding="utf-8"))) == ["o-3"]`,
              },
              {
                name: 'write_jsonl writes one JSON object per line',
                code: md`lines = Path("out/order_lines.jsonl").read_text(encoding="utf-8").splitlines()
assert len(lines) == 3, f"expected 3 lines, got {len(lines)}"
assert json.loads(lines[2])["sku"] == "CAP-03", "each line must be a standalone JSON object"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Splitting CSV lines on commas instead of using the csv module.',
        'Opening CSV files without `newline=""`, producing blank lines or broken multi-line fields.',
        'Assuming CSV values are typed — "19.90" is a string and "" is not None.',
        'Dropping invalid rows without counting or quarantining them.',
        'Using `.get()` on required JSON fields, turning a broken payload into silent `None` values.',
        'Losing parent records that have no children when flattening.',
      ],
      troubleshooting: [
        { problem: '`KeyError: \'order_id\'` although the column exists', fix: 'The header probably has a BOM (`\\ufefforder_id`) or spaces. Print `reader.fieldnames`; open with `encoding="utf-8-sig"` and strip header names if needed.' },
        { problem: '`json.decoder.JSONDecodeError: Expecting value: line 1 column 1`', fix: 'The text is empty or not JSON (often an HTML error page from an API). Log the first 200 characters of the response before parsing.' },
        { problem: '`_csv.Error: field larger than field limit (131072)`', fix: 'A quoting problem makes the parser read across many lines, or a field is huge. Check the delimiter/quote character; raise the limit with `csv.field_size_limit()` only if the data is genuinely large.' },
      ],
      references: [
        { title: 'csv — CSV File Reading and Writing', url: 'https://docs.python.org/3/library/csv.html', publisher: PYDOCS },
        { title: 'json — JSON encoder and decoder', url: 'https://docs.python.org/3/library/json.html', publisher: PYDOCS },
        { title: 'RFC 4180 — Common Format and MIME Type for CSV Files', url: 'https://www.rfc-editor.org/rfc/rfc4180', publisher: 'IETF' },
        { title: 'JSON Lines', url: 'https://jsonlines.org/', publisher: 'jsonlines.org' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p2-dates-timezones',
      title: 'Dates, times and time zones',
      summary:
        'Naive vs aware datetimes, ISO 8601, storing everything in UTC, converting for display, and the arithmetic data teams need for SLAs and daily partitions.',
      minutes: 50,
      objectives: [
        'Distinguish date, datetime, timedelta, naive and aware datetimes',
        'Parse ISO 8601 strings and custom formats with fromisoformat and strptime',
        'Normalise timestamps with different offsets to UTC',
        'Compute durations and bucket events into days without off-by-one errors',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why time is the hardest "simple" data type

Questions like "how many orders did we take *yesterday*?" sound trivial. But yesterday where? Kestrel Goods sells in Berlin (UTC+1, UTC+2 in summer) and New York (UTC−5/−4). An order placed at 23:30 in New York is already "tomorrow" in UTC. Daylight-saving changes create a day with 23 hours and one with 25. Source systems send timestamps with offsets, without offsets, as epoch seconds, or as \`"11/02/2026"\` (is that 2 November or 11 February?).

The industry-standard rule: **store and compute in UTC, convert to a local zone only for display or for business definitions that are explicitly local** ("a store's business day").

## The building blocks

\`\`\`python
from datetime import date, datetime, timedelta, timezone

date(2026, 11, 2)                                   # a calendar day, no time
datetime(2026, 11, 2, 14, 30)                       # NAIVE: no zone information
datetime(2026, 11, 2, 14, 30, tzinfo=timezone.utc)  # AWARE: an exact instant
timedelta(hours=36)                                  # a duration
\`\`\`

- A **naive** datetime has no time zone. It is ambiguous: "14:30" — but where?
- An **aware** datetime carries a \`tzinfo\` and represents one exact instant.
- Python refuses to compare or subtract naive and aware datetimes (\`TypeError: can't compare offset-naive and offset-aware datetimes\`) — a helpful guard.

### ISO 8601: the format to standardise on

\`2026-11-02T14:30:00+01:00\` — date, \`T\`, time, offset (\`Z\` means UTC, "Zulu"). It sorts correctly as text and is unambiguous.

\`\`\`python
ts = datetime.fromisoformat("2026-11-02T14:30:00+01:00")
ts.tzinfo                     # UTC+01:00
ts.astimezone(timezone.utc)   # 2026-11-02 13:30:00+00:00
datetime.fromisoformat("2026-11-02T13:30:00Z")   # 'Z' accepted since Python 3.11
\`\`\`

### Other formats: strptime / strftime

\`\`\`python
datetime.strptime("02/11/2026 14:30", "%d/%m/%Y %H:%M")   # parse with an explicit format
ts.strftime("%Y-%m-%d")                                    # format: '2026-11-02'
datetime.fromtimestamp(1793626200, tz=timezone.utc)        # epoch seconds -> aware UTC
\`\`\`

Always write the format explicitly; never let a library *guess* whether \`02/11\` is day-first or month-first. Agree on it with the data producer and document it.

### Named time zones: zoneinfo

Fixed offsets (\`+01:00\`) do not know about daylight saving. For real places use IANA zone names via the standard library's \`zoneinfo\`:

\`\`\`python
from zoneinfo import ZoneInfo
berlin = ZoneInfo("Europe/Berlin")
datetime(2026, 7, 1, 12, 0, tzinfo=berlin).utcoffset()   # 2:00:00 (summer)
datetime(2026, 12, 1, 12, 0, tzinfo=berlin).utcoffset()  # 1:00:00 (winter)
utc_ts.astimezone(berlin)                                  # convert for display
\`\`\`

\`zoneinfo\` reads the operating system's time-zone database (on macOS and Linux it is built in; on Windows or minimal containers install the \`tzdata\` package). The browser sandbox in this course has no such database, so the exercises use fixed offsets — the logic is identical.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-naive-aware',
              prompt: 'What is the main problem with storing `datetime(2026, 11, 2, 23, 30)` (no tzinfo) in an order table that receives orders from several countries?',
              options: [
                'It uses too much storage',
                'It is naive: the same value could mean different instants, so ordering and daily totals become wrong',
                'Python cannot format it as text',
                'It cannot be compared with other naive datetimes',
              ],
              answer: 1,
              explanation: 'Without a zone, 23:30 in New York and 23:30 in Berlin look identical although they are six hours apart. Store aware UTC timestamps.',
              tags: ['python-datetime'],
            },
            {
              kind: 'fill',
              id: 'p2-q-iso-z',
              prompt: 'In the ISO 8601 timestamp `2026-11-02T13:30:00Z`, the trailing `Z` means the offset is ___.',
              answers: [['UTC', '+00:00', 'zero', '0']],
              explanation: '"Z" ("Zulu") is UTC, equivalent to `+00:00`.',
              tags: ['python-datetime'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Arithmetic: durations, SLAs and day buckets

\`\`\`python
placed    = datetime.fromisoformat("2026-11-01T22:10:00+00:00")
delivered = datetime.fromisoformat("2026-11-03T09:40:00+01:00")
lead = delivered - placed                 # timedelta(days=1, seconds=37800)
lead.total_seconds() / 3600               # 34.5 hours — use total_seconds(), not .seconds!
lead > timedelta(hours=48)                # SLA breached?
placed + timedelta(days=2)                # promised delivery
\`\`\`

\`timedelta.seconds\` is only the seconds *component* (0–86399) without the days — a classic bug in SLA reports. Always use \`total_seconds()\`.

### Bucketing into days

To count orders per UTC day, convert to UTC first, then take \`.date()\`:

\`\`\`python
utc_day = ts.astimezone(timezone.utc).date().isoformat()   # '2026-11-02'
\`\`\`

Taking \`.date()\` of the *local* time first gives a different (wrong for UTC reporting) day for anything near midnight.

For date ranges, use **half-open intervals** — \`start <= ts < end\` — so midnight belongs to exactly one day and no event is counted twice or dropped. This is also how partitioned tables in warehouses are queried.

\`\`\`mermaid
flowchart LR
  A["source timestamps<br/>mixed offsets / formats"] --> B["parse with explicit format<br/>(fromisoformat / strptime)"]
  B --> C{"aware?"}
  C -- "no" --> D["attach the producer's documented zone"]
  C -- "yes" --> E["astimezone(UTC)"]
  D --> E
  E --> F["store ISO-8601 UTC"]
  F --> G["display: astimezone(ZoneInfo('Europe/Berlin'))"]
\`\`\`

### Real-world use

Kestrel Goods' carrier API returns delivery scans with local offsets, while the order system stores UTC. The data team's "on-time delivery" metric converts both to UTC, computes \`delivered - promised\` with \`total_seconds()\`, and buckets by the UTC day of the promise. When finance asked for revenue by *Berlin business day*, that became an explicit, documented conversion to \`Europe/Berlin\` in one place — not an accident of whichever server ran the job.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'datetime.now() without a zone',
          md: md`\`datetime.now()\` returns the **server's local time, naive**. The same job gives different results on your Mac (Europe/Berlin) and on a cloud server (UTC). Use \`datetime.now(timezone.utc)\` everywhere in pipeline code. (\`datetime.utcnow()\` is deprecated because it returns a *naive* value.)`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-timestamps-utc',
            title: 'Normalise delivery timestamps and measure SLAs',
            difficulty: 'intermediate',
            tags: ['python-datetime', 'python-timezones'],
            prompt: md`The carrier sends delivery events with timestamps in different shapes. Implement:

1. \`to_utc(text)\` → an **aware** UTC \`datetime\`. Accept: ISO 8601 with an offset (\`2026-11-02T14:30:00+01:00\`), ISO with \`Z\`, and the legacy format \`02/11/2026 14:30\` (day/month/year, **documented by the carrier as UTC**). Raise \`ValueError\` for anything else, including ISO text *without* an offset (it is ambiguous).
2. \`lead_time_hours(placed, delivered)\` → hours between two timestamp strings as a float rounded to 1 decimal.
3. \`late(events, promise_hours=48)\` → list of \`order_id\`s whose lead time exceeds \`promise_hours\`.
4. \`deliveries_per_utc_day(events)\` → dict \`"YYYY-MM-DD" → count\` using the UTC day of \`delivered\`.`,
            starter: md`from datetime import datetime, timedelta, timezone

events = [
    {"order_id": 1, "placed": "2026-11-01T22:10:00Z", "delivered": "2026-11-03T09:40:00+01:00"},
    {"order_id": 2, "placed": "2026-11-01T08:00:00+00:00", "delivered": "04/11/2026 10:00"},
    {"order_id": 3, "placed": "2026-11-02T23:30:00-05:00", "delivered": "2026-11-03T00:15:00Z"},
]


def to_utc(text):
    return datetime.fromisoformat(text)


def lead_time_hours(placed, delivered):
    return (to_utc(delivered) - to_utc(placed)).seconds / 3600


def late(events, promise_hours=48):
    return []


def deliveries_per_utc_day(events):
    return {}
`,
            hints: [
              'Try ISO first: `dt = datetime.fromisoformat(text)` inside try/except ValueError. If it parsed but `dt.tzinfo is None`, raise `ValueError("timestamp without offset")`.',
              'If ISO parsing failed, try `datetime.strptime(text, "%d/%m/%Y %H:%M").replace(tzinfo=timezone.utc)` — the carrier documents it as UTC.',
              'Always finish with `.astimezone(timezone.utc)`. For hours use `.total_seconds() / 3600`, never `.seconds`.',
              'For per-day counts: `to_utc(e["delivered"]).date().isoformat()` as the key of a Counter or defaultdict(int).',
            ],
            solution: md`from collections import Counter
from datetime import datetime, timedelta, timezone

events = [
    {"order_id": 1, "placed": "2026-11-01T22:10:00Z", "delivered": "2026-11-03T09:40:00+01:00"},
    {"order_id": 2, "placed": "2026-11-01T08:00:00+00:00", "delivered": "04/11/2026 10:00"},
    {"order_id": 3, "placed": "2026-11-02T23:30:00-05:00", "delivered": "2026-11-03T00:15:00Z"},
]

LEGACY_FORMAT = "%d/%m/%Y %H:%M"  # documented by the carrier as UTC


def to_utc(text):
    text = text.strip()
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        dt = datetime.strptime(text, LEGACY_FORMAT).replace(tzinfo=timezone.utc)
    if dt.tzinfo is None:
        raise ValueError(f"timestamp without offset is ambiguous: {text!r}")
    return dt.astimezone(timezone.utc)


def lead_time_hours(placed, delivered):
    return round((to_utc(delivered) - to_utc(placed)).total_seconds() / 3600, 1)


def late(events, promise_hours=48):
    return [e["order_id"] for e in events
            if lead_time_hours(e["placed"], e["delivered"]) > promise_hours]


def deliveries_per_utc_day(events):
    return dict(Counter(to_utc(e["delivered"]).date().isoformat() for e in events))


print([lead_time_hours(e["placed"], e["delivered"]) for e in events], late(events))
`,
            solutionExplanation: md`\`to_utc\` is the single gate through which every timestamp passes: ISO first (replacing \`Z\` keeps it working on older Pythons too), the documented legacy format second, and a hard \`ValueError\` for naive ISO text — guessing a zone would silently shift data by hours. If the legacy format does not match either, \`strptime\` raises \`ValueError\` itself.

Order 1 takes 34.5 h; order 2 takes 74 h (late); order 3 was placed at 04:30 UTC on 3 November and delivered at 00:15 UTC the same day, so its lead time is **negative** (−4.2 h). That is a real data-quality signal (clock skew or wrong offset at the source); a production job would flag it. Using \`.seconds\` instead of \`total_seconds()\` would have hidden it completely by returning a large positive number.`,
            tests: [
              {
                name: 'to_utc handles offsets, Z and the legacy format',
                code: md`assert to_utc("2026-11-02T14:30:00+01:00") == datetime(2026, 11, 2, 13, 30, tzinfo=timezone.utc)
assert to_utc("2026-11-02T13:30:00Z") == datetime(2026, 11, 2, 13, 30, tzinfo=timezone.utc)
assert to_utc("02/11/2026 14:30") == datetime(2026, 11, 2, 14, 30, tzinfo=timezone.utc), "legacy format is day/month/year in UTC"
assert to_utc("2026-11-02T14:30:00+01:00").utcoffset() == timedelta(0), "result must be expressed in UTC"`,
              },
              {
                name: 'to_utc rejects naive ISO text and garbage',
                code: md`for bad in ["2026-11-02T14:30:00", "yesterday"]:
    try:
        to_utc(bad)
    except ValueError:
        pass
    else:
        raise AssertionError(f"to_utc({bad!r}) should raise ValueError")`,
              },
              {
                name: 'lead times use total_seconds (including negative values)',
                code: md`got = [lead_time_hours(e["placed"], e["delivered"]) for e in events]
assert got == [34.5, 74.0, -4.2], f"got {got}"`,
              },
              {
                name: 'late orders and per-day counts',
                code: md`assert late(events) == [2], f"got {late(events)}"
assert late(events, promise_hours=24) == [1, 2], f"got {late(events, promise_hours=24)}"
assert deliveries_per_utc_day(events) == {"2026-11-03": 2, "2026-11-04": 1}, f"got {deliveries_per_utc_day(events)}"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-timedelta-seconds',
              prompt: 'For `d = timedelta(days=2, hours=3)`, what is `d.seconds`?',
              options: ['183600', '10800', '3', '2'],
              answer: 1,
              explanation: '`.seconds` is only the seconds component *after* removing whole days: 3 h = 10,800 s. The full duration is `d.total_seconds()` = 183,600.',
              tags: ['python-datetime'],
            },
            {
              kind: 'truefalse',
              id: 'p2-q-half-open',
              prompt: 'Filtering a day with `start <= ts < next_day_start` (half-open interval) guarantees an event exactly at midnight is counted in exactly one day.',
              answer: true,
              explanation: 'Half-open intervals tile time without gaps or overlaps; `<=` on both ends would count midnight twice.',
              tags: ['python-datetime'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Storing naive datetimes or local times in a multi-region dataset.',
        'Using `datetime.now()` / `utcnow()` instead of `datetime.now(timezone.utc)`.',
        'Using `timedelta.seconds` instead of `total_seconds()`.',
        'Guessing whether `02/11/2026` is day-first or month-first.',
        'Taking `.date()` before converting to UTC.',
        'Using fixed offsets for places with daylight saving time instead of `zoneinfo`.',
      ],
      troubleshooting: [
        { problem: "`TypeError: can't subtract offset-naive and offset-aware datetimes`", fix: 'One side has no tzinfo. Make every timestamp aware at the parsing boundary (`to_utc`), never mix inside the pipeline.' },
        { problem: "`ValueError: time data '2026-11-02' does not match format '%d/%m/%Y'`", fix: 'The format string must match the text exactly. Print the raw value with `repr()` to see hidden spaces, and check the directive table in the docs.' },
        { problem: '`ZoneInfoNotFoundError: No time zone found with key Europe/Berlin`', fix: 'The system has no tz database (Windows, slim containers). Install `tzdata` (`uv add tzdata`).' },
      ],
      references: [
        { title: 'datetime — Basic date and time types', url: 'https://docs.python.org/3/library/datetime.html', publisher: PYDOCS },
        { title: 'strftime() and strptime() Format Codes', url: 'https://docs.python.org/3/library/datetime.html#strftime-and-strptime-format-codes', publisher: PYDOCS },
        { title: 'zoneinfo — IANA time zone support', url: 'https://docs.python.org/3/library/zoneinfo.html', publisher: PYDOCS },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p2-http-apis',
      title: 'Extracting data from HTTP APIs: pagination, retries and rate limits',
      summary:
        'How REST APIs deliver data in pages, how to fetch all of it exactly once, and how to survive timeouts, 5xx errors and 429 rate limits with exponential backoff.',
      minutes: 70,
      objectives: [
        'Explain HTTP requests, status codes and JSON responses as used by data APIs',
        'Implement offset, page-number and cursor pagination without gaps, duplicates or infinite loops',
        'Classify failures as retryable (timeouts, 429, 5xx) or permanent (400, 401, 404)',
        'Implement exponential backoff with jitter and honour Retry-After',
        'Structure extraction code so it is testable without a network',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why API extraction is its own skill

A large share of the data a company cares about lives in other companies' systems: payment providers, CRMs, ad platforms, shipping carriers. They expose it through **HTTP APIs**, and a data engineer's job is to copy it reliably into the company's own storage. "Reliably" is the hard part: APIs return data in pages, limit how fast you may call them, fail intermittently, and change under you.

### HTTP in five minutes

A client sends a **request** — method (\`GET\` to read, \`POST\` to create), URL, query parameters, headers (e.g. \`Authorization: Bearer <token>\`) — and receives a **response**: a status code, headers and a body (usually JSON).

| Status | Meaning | What your extractor should do |
|---|---|---|
| 200 OK | success | parse the body |
| 400 Bad Request | your parameters are wrong | fail — retrying will not help |
| 401 / 403 | not authenticated / not allowed | fail — fix credentials |
| 404 Not Found | wrong URL or object gone | fail (or skip that object, by design) |
| **429 Too Many Requests** | rate limit hit | **wait** (honour \`Retry-After\`), then retry |
| **500, 502, 503, 504** | server-side / gateway problem | **retry** with backoff |
| timeout / connection error | network trouble | **retry** with backoff |

### The requests pattern

In real projects you use the third-party \`requests\` library (or \`httpx\`, its modern async-capable cousin) inside your virtual environment:

\`\`\`python
import requests

session = requests.Session()                       # reuses TCP connections (faster)
session.headers["Authorization"] = f"Bearer {token}"   # token from an env var, never hard-coded
resp = session.get(
    "https://api.example.com/v1/orders",
    params={"updated_since": "2026-11-01T00:00:00Z", "limit": 100},
    timeout=(5, 30),                                # ALWAYS set a timeout (connect, read)
)
resp.raise_for_status()                             # raises for 4xx/5xx
payload = resp.json()
\`\`\`

Without \`timeout=\`, \`requests\` can wait **forever** on a stuck connection, and your nightly job hangs until someone notices.

> The browser sandbox has no network access, so the exercises use a small fake client with the same shape (\`.get(url, params=..., timeout=...)\` returning an object with \`.status_code\`, \`.headers\` and \`.json()\`) that serves JSON files. Writing extractors against such an interface is good practice anyway: it makes them testable without the real API.

## Pagination: getting *all* the data

APIs never return a million records in one response. They split results into **pages**:

1. **Offset/limit**: \`?offset=200&limit=100\`. Simple, but if records are inserted while you page, items shift and you get duplicates or gaps.
2. **Page number**: \`?page=3&per_page=100\` — the same weakness.
3. **Cursor (keyset)**: the response contains an opaque \`next_cursor\` token; you pass it back to get the next page; \`null\` means you are done. Stable under concurrent writes, and the most common style in modern APIs.

\`\`\`python
def fetch_all(client, url):
    records, cursor = [], None
    while True:
        params = {"limit": 100}
        if cursor:
            params["cursor"] = cursor
        resp = client.get(url, params=params, timeout=30)
        resp.raise_for_status()
        page = resp.json()
        records.extend(page["data"])
        cursor = page.get("next_cursor")
        if not cursor:                    # null / missing -> last page
            return records
\`\`\`

Guard rails professionals add: a **maximum page count** (so a buggy API that always returns a cursor cannot loop forever), and a check that the cursor actually **changed** between pages.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-retryable',
              prompt: 'Which response should an extractor retry automatically?',
              options: ['401 Unauthorized', '404 Not Found', '503 Service Unavailable', '400 Bad Request'],
              answer: 2,
              explanation: '503 is a temporary server-side condition — retrying later may succeed. 400/401/404 are caused by the request itself; retrying the same request just wastes quota and delays the real fix.',
              tags: ['python-apis', 'python-retries'],
            },
            {
              kind: 'truefalse',
              id: 'p2-q-requests-timeout',
              prompt: 'By default, `requests.get(url)` gives up after 30 seconds if the server does not respond.',
              answer: false,
              explanation: '`requests` has **no default timeout**; without `timeout=` a stuck connection can block forever. Always pass one.',
              tags: ['python-apis'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-cursor-pagination',
            title: 'Fetch every page from a cursor-paginated API',
            difficulty: 'intermediate',
            tags: ['python-apis', 'python-pagination'],
            files: API_PAGES,
            prompt: md`The code at the top of the editor provides \`FakeOrdersApi\`, which behaves like a \`requests.Session\` for Kestrel's orders API: \`client.get(url, params={"cursor": ...})\` returns a response whose \`.json()\` has \`data\` (a list of orders) and \`next_cursor\` (a string, or \`None\` on the last page). Do not modify the provided part.

Write \`fetch_all_orders(client, url, max_pages=100)\` that:

- starts **without** a cursor, then passes the previous page's \`next_cursor\` as the \`cursor\` parameter;
- raises \`RuntimeError\` if a response has a status code other than 200;
- stops when \`next_cursor\` is \`None\`;
- raises \`RuntimeError\` if more than \`max_pages\` pages would be fetched (protection against an API that never ends);
- returns all orders in order.`,
            starter:
              API_FAKE_CLIENT +
              md`

URL = "https://api.kestrel.example/v1/orders"


def fetch_all_orders(client, url, max_pages=100):
    resp = client.get(url)
    return resp.json()["data"]


orders = fetch_all_orders(FakeOrdersApi(), URL)
print(len(orders))
`,
            hints: [
              'Loop with `for page_number in range(max_pages):` and build `params = {}` each time, adding `params["cursor"] = cursor` only when you have one.',
              'After each call: `if resp.status_code != 200: raise RuntimeError(...)`, then `body = resp.json()`, `orders.extend(body["data"])`, `cursor = body["next_cursor"]`.',
              'Return as soon as `cursor is None`. If the `for` loop finishes without returning, raise `RuntimeError("too many pages")` after the loop.',
            ],
            solution:
              API_FAKE_CLIENT +
              md`

URL = "https://api.kestrel.example/v1/orders"


def fetch_all_orders(client, url, max_pages=100):
    orders, cursor = [], None
    for _ in range(max_pages):
        params = {}
        if cursor is not None:
            params["cursor"] = cursor
        resp = client.get(url, params=params, timeout=30)
        if resp.status_code != 200:
            raise RuntimeError(f"GET {url} {params} failed with HTTP {resp.status_code}")
        body = resp.json()
        orders.extend(body["data"])
        cursor = body.get("next_cursor")
        if cursor is None:
            return orders
    raise RuntimeError(f"more than {max_pages} pages — refusing to loop forever")


orders = fetch_all_orders(FakeOrdersApi(), URL)
print(len(orders))
`,
            solutionExplanation: md`A \`for ... in range(max_pages)\` loop is a \`while True\` with a built-in safety limit: the normal exit is the \`return\` when the cursor is \`None\`; falling out of the loop means the API kept sending cursors, which is an error worth failing on.

Every non-200 response raises with the URL, parameters and status in the message — the three things you need to debug an extraction failure. Passing \`timeout=\` is a habit worth keeping even with a fake client: the real one would hang without it. Because the client is a **parameter**, the tests can pass different fakes (an infinite API, a failing API) — this is dependency injection, and it is why the function is testable without a network.`,
            tests: [
              {
                name: 'fetches all orders across pages, in order',
                code: md`api = FakeOrdersApi()
orders = fetch_all_orders(api, URL)
assert [o["id"] for o in orders] == [1, 2, 3, 4, 5], f"got ids {[o['id'] for o in orders]}"`,
              },
              {
                name: 'uses the cursor from the previous page and makes exactly 3 calls',
                code: md`api = FakeOrdersApi()
fetch_all_orders(api, URL)
cursors = [c.get("cursor") for c in api.calls]
assert cursors == [None, "c2", "c3"], f"cursors sent: {cursors}"`,
              },
              {
                name: 'raises on a non-200 response',
                code: md`class BrokenApi:
    def get(self, url, params=None, timeout=None):
        return FakeResponse(500, {"error": "boom"})
try:
    fetch_all_orders(BrokenApi(), URL)
except RuntimeError:
    pass
else:
    raise AssertionError("an HTTP 500 must raise RuntimeError")`,
              },
              {
                name: 'stops an API that never ends',
                code: md`class EndlessApi:
    def __init__(self):
        self.n = 0
    def get(self, url, params=None, timeout=None):
        self.n += 1
        return FakeResponse(200, {"data": [{"id": self.n}], "next_cursor": f"x{self.n}"})
endless = EndlessApi()
try:
    fetch_all_orders(endless, URL, max_pages=5)
except RuntimeError:
    assert endless.n == 5, f"should stop after 5 pages, made {endless.n} calls"
else:
    raise AssertionError("must raise RuntimeError after max_pages")`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## Retries with exponential backoff

Transient failures (timeouts, 5xx, 429) usually go away if you wait. But *how* you wait matters:

- **Immediate retries** hammer a struggling server and make the outage worse.
- **Fixed delays** of, say, 1 s make all your workers retry in lockstep.
- **Exponential backoff** doubles the wait after each failure: 0.5 s, 1 s, 2 s, 4 s… giving the server room to recover.
- **Jitter** (a random component, e.g. \`delay * random.uniform(0.5, 1.5)\` or "full jitter" \`random.uniform(0, delay)\`) spreads retries from many clients apart so they do not all return at the same instant — the *thundering herd* problem.
- A **maximum number of attempts** (and often a maximum delay) — after that, fail loudly.

### Rate limits

APIs cap how many calls you may make per time window. When you exceed it you get **429**, often with a \`Retry-After\` header (seconds to wait). Honour it: it is the server telling you exactly how long to back off. Many APIs also send \`X-RateLimit-Remaining\` so a polite client can slow down *before* hitting the limit.

\`\`\`mermaid
sequenceDiagram
  participant E as Extractor
  participant A as API
  E->>A: GET /orders?cursor=c7
  A-->>E: 503 Service Unavailable
  Note over E: attempt 1 failed → sleep 0.5 s (+ jitter)
  E->>A: GET /orders?cursor=c7
  A-->>E: 429 Too Many Requests (Retry-After: 3)
  Note over E: honour Retry-After → sleep 3 s
  E->>A: GET /orders?cursor=c7
  A-->>E: 200 OK + next_cursor=c8
\`\`\`

\`\`\`python
import random, time

RETRYABLE = {429, 500, 502, 503, 504}

def get_with_retry(client, url, params, max_attempts=5, base_delay=0.5, sleep=time.sleep):
    for attempt in range(1, max_attempts + 1):
        resp = client.get(url, params=params, timeout=30)
        if resp.status_code == 200:
            return resp
        if resp.status_code not in RETRYABLE or attempt == max_attempts:
            raise RuntimeError(f"HTTP {resp.status_code} after {attempt} attempt(s)")
        retry_after = resp.headers.get("Retry-After")
        delay = float(retry_after) if retry_after else base_delay * 2 ** (attempt - 1)
        sleep(delay * random.uniform(0.8, 1.2))   # jitter
\`\`\`

Note the \`sleep=time.sleep\` parameter: tests pass a fake that records delays instead of really waiting. Libraries such as \`tenacity\`, or \`urllib3.Retry\` mounted on a \`requests\` session, provide the same behaviour off the shelf — but you should understand what they do.

### Idempotency: why retries are safe for GET

A request is **idempotent** if doing it twice has the same effect as once. \`GET\` is idempotent, so retrying it is safe. Retrying a \`POST\` that creates a payment might create two payments — that is why payment APIs accept an idempotency key. The same idea applies to your own pipelines: re-running a load for 2026-11-01 must *replace* that day, not append a second copy (Phase 4).

### Real-world use

Kestrel Goods extracts the payment provider's API every 15 minutes, using \`updated_since\` = the last successful run's high-water mark, cursor pagination, and retries with jittered backoff. Raw pages are saved to storage *before* transformation, so a bug in the transform can be fixed and replayed without calling the API again — and without burning the rate limit.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-retry-backoff',
            title: 'Retry transient failures with exponential backoff',
            difficulty: 'advanced',
            tags: ['python-apis', 'python-retries'],
            prompt: md`Implement \`get_with_retry(client, url, params=None, max_attempts=4, base_delay=0.5, sleep=time.sleep)\`:

- returns the response as soon as one has status **200**;
- retries on **429, 500, 502, 503, 504**; any other status raises \`RuntimeError\` **immediately** (no retry, no sleep);
- before each retry it calls \`sleep(delay)\`: if the response has a \`Retry-After\` header, \`delay = float(that value)\`; otherwise \`delay = base_delay * 2 ** (attempt - 1)\` (0.5, 1.0, 2.0, …);
- after \`max_attempts\` failed attempts it raises \`RuntimeError\` (do **not** sleep after the last attempt).

For this exercise **do not add random jitter** — the tests check the exact delays (in production you would multiply by a random factor). The tests use fake clients and a fake \`sleep\`, so nothing really waits.`,
            starter: md`import time


class Response:
    def __init__(self, status_code, headers=None):
        self.status_code = status_code
        self.headers = headers or {}


def get_with_retry(client, url, params=None, max_attempts=4, base_delay=0.5, sleep=time.sleep):
    return client.get(url, params=params, timeout=30)
`,
            hints: [
              'Loop `for attempt in range(1, max_attempts + 1):`, call the client, and `return resp` on 200.',
              'If the status is not in `{429, 500, 502, 503, 504}`, raise `RuntimeError` straight away. If `attempt == max_attempts`, also raise — before sleeping.',
              'Compute the delay: `ra = resp.headers.get("Retry-After")`; `delay = float(ra) if ra is not None else base_delay * 2 ** (attempt - 1)`; then `sleep(delay)`.',
            ],
            solution: md`import time

RETRYABLE = {429, 500, 502, 503, 504}


class Response:
    def __init__(self, status_code, headers=None):
        self.status_code = status_code
        self.headers = headers or {}


def get_with_retry(client, url, params=None, max_attempts=4, base_delay=0.5, sleep=time.sleep):
    for attempt in range(1, max_attempts + 1):
        resp = client.get(url, params=params, timeout=30)
        if resp.status_code == 200:
            return resp
        if resp.status_code not in RETRYABLE:
            raise RuntimeError(f"GET {url} failed with non-retryable HTTP {resp.status_code}")
        if attempt == max_attempts:
            raise RuntimeError(f"GET {url} still failing after {max_attempts} attempts (HTTP {resp.status_code})")
        retry_after = resp.headers.get("Retry-After")
        delay = float(retry_after) if retry_after is not None else base_delay * 2 ** (attempt - 1)
        sleep(delay)
`,
            solutionExplanation: md`The loop counts attempts from 1, so the backoff formula reads naturally: attempt 1 → \`base_delay\`, attempt 2 → \`2 × base_delay\`, and so on.

The order of checks encodes the policy: success first; then **permanent** errors fail immediately (retrying a 404 just wastes time and quota); then the **last attempt** fails without a pointless final sleep; otherwise sleep and try again. A \`Retry-After\` header overrides the computed backoff because the server knows its own limits.

Injecting \`sleep\` (defaulting to \`time.sleep\`) keeps production behaviour unchanged while making the function testable in milliseconds — the same trick applies to clocks (\`now=\`) and random generators.`,
            tests: [
              {
                name: 'returns immediately on success without sleeping',
                code: md`class OkClient:
    def get(self, url, params=None, timeout=None):
        return Response(200)
slept = []
r = get_with_retry(OkClient(), "u", sleep=slept.append)
assert r.status_code == 200 and slept == [], f"slept={slept}"`,
              },
              {
                name: 'retries 5xx with exponential backoff then succeeds',
                code: md`class Flaky:
    def __init__(self, codes):
        self.codes = list(codes)
        self.calls = 0
    def get(self, url, params=None, timeout=None):
        self.calls += 1
        return Response(self.codes.pop(0))
slept = []
c = Flaky([503, 502, 200])
r = get_with_retry(c, "u", sleep=slept.append)
assert r.status_code == 200, "should return the successful response"
assert c.calls == 3, f"expected 3 calls, got {c.calls}"
assert slept == [0.5, 1.0], f"expected delays [0.5, 1.0], got {slept}"`,
              },
              {
                name: 'honours Retry-After on 429',
                code: md`class Limited:
    def __init__(self):
        self.calls = 0
    def get(self, url, params=None, timeout=None):
        self.calls += 1
        return Response(429, {"Retry-After": "3"}) if self.calls == 1 else Response(200)
slept = []
get_with_retry(Limited(), "u", sleep=slept.append)
assert slept == [3.0], f"expected to sleep exactly 3.0 s from Retry-After, got {slept}"`,
              },
              {
                name: 'gives up after max_attempts without a final sleep',
                code: md`class Down:
    def __init__(self):
        self.calls = 0
    def get(self, url, params=None, timeout=None):
        self.calls += 1
        return Response(500)
slept, d = [], Down()
try:
    get_with_retry(d, "u", max_attempts=4, sleep=slept.append)
except RuntimeError:
    pass
else:
    raise AssertionError("should raise RuntimeError after 4 failed attempts")
assert d.calls == 4, f"expected 4 attempts, got {d.calls}"
assert slept == [0.5, 1.0, 2.0], f"expected 3 sleeps [0.5, 1.0, 2.0], got {slept}"`,
              },
              {
                name: 'does not retry non-retryable errors',
                code: md`class NotFound:
    def __init__(self):
        self.calls = 0
    def get(self, url, params=None, timeout=None):
        self.calls += 1
        return Response(404)
slept, nf = [], NotFound()
try:
    get_with_retry(nf, "u", sleep=slept.append)
except RuntimeError:
    pass
else:
    raise AssertionError("404 must raise RuntimeError")
assert nf.calls == 1 and slept == [], f"404 must not be retried (calls={nf.calls}, slept={slept})"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-jitter',
              prompt: 'Why add random jitter to exponential backoff?',
              options: [
                'To make retries faster',
                'So that many clients that failed at the same moment do not all retry at the same moment',
                'Because servers require a random delay',
                'To avoid needing a maximum number of attempts',
              ],
              answer: 1,
              explanation: 'Without jitter, clients that failed together retry together, recreating the overload ("thundering herd"). Jitter spreads them out. You still need a max attempts limit.',
              tags: ['python-retries'],
            },
            {
              kind: 'mcq',
              id: 'p2-q-cursor-vs-offset',
              prompt: 'Why is cursor pagination preferred over offset pagination for data that changes while you extract it?',
              options: [
                'Cursors are shorter strings',
                'Inserted or deleted records shift offsets, causing duplicates or gaps; a cursor marks a stable position',
                'Offset pagination is not allowed by HTTP',
                'Cursor pagination returns all data in one page',
              ],
              answer: 1,
              explanation: 'With offsets, a record inserted on page 1 while you read page 2 pushes another record onto page 2 a second time (duplicate) — or deletions make you skip one. Cursors avoid that.',
              tags: ['python-pagination'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Calling an API without a timeout.',
        'Retrying every error, including 400/401/404, or retrying immediately in a tight loop.',
        'Ignoring `Retry-After` and getting the API key blocked.',
        'Pagination loops with no maximum, which run forever when an API misbehaves.',
        'Hard-coding API tokens in code or notebooks instead of environment variables / a secret manager.',
        'Transforming data before saving the raw response, so a bug forces a full re-extraction.',
      ],
      troubleshooting: [
        { problem: 'The extractor returns the same page again and again', fix: 'You are not passing the new cursor (or the API expects it under a different parameter name). Log the params of each call and check the API docs.' },
        { problem: '`requests.exceptions.ReadTimeout`', fix: 'The server is slow; treat it as retryable with backoff. If it is consistent, request smaller pages (`limit`).' },
        { problem: 'HTTP 429 even with backoff', fix: 'Your overall request rate is too high (maybe several jobs share one key). Honour `Retry-After`, add a client-side rate limiter, and stagger schedules.' },
      ],
      references: [
        { title: 'HTTP response status codes', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status', publisher: 'MDN Web Docs' },
        { title: 'Retry-After header', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After', publisher: 'MDN Web Docs' },
        { title: 'Requests: Quickstart (timeouts, errors)', url: 'https://requests.readthedocs.io/en/latest/user/quickstart/', publisher: 'Python Software Foundation / Requests' },
        { title: 'HTTPX documentation', url: 'https://www.python-httpx.org/', publisher: 'Encode' },
        { title: 'urllib.request (standard-library HTTP client)', url: 'https://docs.python.org/3/library/urllib.request.html', publisher: PYDOCS },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p2-generators-large-files',
      title: 'Generators and streaming large files',
      summary:
        'Process files bigger than your RAM by streaming records through lazy generator pipelines, batching them, and never building giant lists.',
      minutes: 50,
      objectives: [
        'Explain iterables, iterators and lazy evaluation',
        'Write generator functions with `yield` and generator expressions',
        'Chain generators into an extract → filter → transform pipeline with constant memory',
        'Batch a stream with itertools.batched / islice for bulk writes',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why streaming matters

The Linux laptop in your study setup has 8 GB of RAM. Kestrel Goods' web-server log for one day is 12 GB. \`open(path).readlines()\` tries to load all 12 GB into a list of strings (which needs *more* than 12 GB in Python objects) and the machine starts swapping or the process is killed.

Yet one line at a time, the job needs only a few kilobytes. **Streaming** — processing records one by one as they flow past — makes memory use independent of file size. Python's tool for streaming is the **generator**.

## Iterables, iterators and laziness

- An **iterable** is anything you can loop over (\`list\`, \`dict\`, file, \`range\`).
- An **iterator** is the object that actually hands out the items one at a time (\`next(it)\`), remembering where it is. It is exhausted after one pass.
- **Lazy** evaluation means producing the next item only when it is asked for.

A file object is already a lazy iterator over lines:

\`\`\`python
with open("access.log", encoding="utf-8") as f:
    for line in f:              # reads one buffered chunk at a time, never the whole file
        ...
\`\`\`

## Generator functions

A function containing \`yield\` becomes a **generator function**: calling it does not run the body, it returns a generator object. Each \`next()\` runs the body until the next \`yield\`, hands out the value, and **pauses** there with all local variables intact.

\`\`\`python
def read_lines(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            yield line.rstrip("\n")

def parse(lines):
    for line in lines:
        parts = line.split(" ")
        if len(parts) < 3:
            continue                      # skip malformed lines
        yield {"ts": parts[0], "status": int(parts[1]), "path": parts[2]}

def errors_only(records):
    return (r for r in records if r["status"] >= 500)   # generator expression

pipeline = errors_only(parse(read_lines("access.log")))   # nothing has been read yet!
for rec in pipeline:                                         # now data flows, one line at a time
    print(rec)
\`\`\`

\`\`\`mermaid
flowchart LR
  F[("12 GB log file")] -->|"one line"| A["read_lines()<br/>yield line"]
  A -->|"one str"| B["parse()<br/>yield dict"]
  B -->|"one dict"| C["errors_only()<br/>filter"]
  C -->|"one dict"| D["consumer<br/>count / write batch"]
  D -. "next()" .-> C
\`\`\`

Only **one record** is in flight at any moment. The consumer *pulls* values through the chain; each stage does a little work and passes the item on.

### Generator expressions vs list comprehensions

\`[f(x) for x in data]\` builds the whole list now; \`(f(x) for x in data)\` builds nothing until iterated. When you only need to consume once — \`sum(...)\`, \`max(...)\`, writing to a file — the generator expression is the memory-safe choice:

\`\`\`python
total_bytes = sum(r["bytes"] for r in parse(read_lines("access.log")))
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-generator-call',
              prompt: md`What happens when this line runs?

\`\`\`python
gen = read_lines("huge.log")   # read_lines contains 'yield'
\`\`\``,
              options: [
                'The whole file is read into memory',
                'The first line is read',
                'Nothing is read yet; a generator object is returned',
                'A SyntaxError, because the function has no return',
              ],
              answer: 2,
              explanation: 'Calling a generator function only creates the generator. The body (including `open`) starts running on the first `next()` — i.e. when you start iterating.',
              tags: ['python-generators'],
            },
            {
              kind: 'truefalse',
              id: 'p2-q-generator-exhausted',
              prompt: 'You can iterate over the same generator object twice to get the data twice.',
              answer: false,
              explanation: 'Generators are single-pass iterators. After exhaustion they yield nothing. Re-create the generator (call the function again) for a second pass.',
              tags: ['python-generators'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Batching a stream

Databases and APIs are much faster with **bulk** operations: inserting 1,000 rows in one statement beats 1,000 single inserts by an order of magnitude. So pipelines stream records *and* group them into batches:

\`\`\`python
from itertools import batched, islice   # batched: Python 3.12+

for batch in batched(records, 1000):    # tuples of up to 1000 items; the last may be shorter
    insert_many(batch)

first_ten = list(islice(records, 10))  # take a slice of an iterator lazily (great for peeking)
\`\`\`

On Python < 3.12 you write \`batched\` yourself with \`islice\` in a loop — a classic interview exercise.

### Useful itertools for streams

- \`islice(it, n)\` — first *n* items without consuming the rest.
- \`chain.from_iterable(files)\` — concatenate several streams (e.g. all hourly files of a day).
- \`groupby(it, key)\` — group **consecutive** items with the same key (sort first, or rely on the file already being sorted).

### When NOT to stream

- When you need random access or several passes over small data — just load it.
- When you need a global sort or a join of two large files — use a tool built for it (DuckDB, Polars, SQL), which spills to disk efficiently.
- Streaming code is a bit harder to debug; use it where size demands it.

### Measuring memory

\`tracemalloc\` (standard library) reports peak Python memory, which is a good way to prove a pipeline streams:

\`\`\`python
import tracemalloc
tracemalloc.start()
count = sum(1 for _ in errors_only(parse(read_lines("access.log"))))
print(tracemalloc.get_traced_memory())   # (current, peak) in bytes — peak stays tiny
\`\`\`

### Real-world use

Kestrel Goods' clickstream job processes 30 days of gzipped logs on a small VM. \`gzip.open(path, "rt", encoding="utf-8")\` is also a lazy line iterator, so the same generator chain reads compressed files directly; records are written to the warehouse in batches of 5,000. Peak memory stays under 100 MB whatever the size of the month.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-generator-pipeline',
            title: 'A lazy log-processing pipeline',
            difficulty: 'intermediate',
            tags: ['python-generators', 'python-iterators', 'python-files'],
            files: {
              'logs/access.log':
                '2026-11-02T10:00:01Z GET /products 200 512\n2026-11-02T10:00:02Z GET /cart 500 0\n# comment line\n2026-11-02T10:00:03Z POST /checkout 503 0\nmalformed\n2026-11-02T10:00:04Z GET /products/7 200 2048\n2026-11-02T10:00:05Z GET /search 504 0\n2026-11-02T10:00:06Z GET / 200 128\n',
            },
            prompt: md`Each line of \`logs/access.log\` is \`TIMESTAMP METHOD PATH STATUS BYTES\`. Build a **lazy** pipeline of generator functions:

1. \`read_lines(path)\` — yields lines without the trailing newline, skipping empty lines and lines starting with \`#\`.
2. \`parse(lines)\` — takes *any* iterable of strings and yields dicts \`{"ts", "method", "path", "status": int, "bytes": int}\`; lines that do not have exactly 5 fields are skipped.
3. \`server_errors(records)\` — yields only records with status ≥ 500.
4. \`batches(items, size)\` — yields **lists** of up to \`size\` items (implement it yourself with \`itertools.islice\`; do not build the whole list first).

All four must be generator functions (use \`yield\`). The tests check laziness by feeding \`parse\` a very long stream that fails the test if it is consumed completely.`,
            starter: md`from itertools import islice


def read_lines(path):
    return open(path).read().splitlines()


def parse(lines):
    return [line.split() for line in lines]


def server_errors(records):
    return [r for r in records if r["status"] >= 500]


def batches(items, size):
    items = list(items)
    return [items[i:i + size] for i in range(0, len(items), size)]
`,
            hints: [
              '`read_lines`: `with open(path, encoding="utf-8") as f:` then `for line in f: line = line.rstrip("\\n")` and `yield` it unless it is empty or starts with "#".',
              '`parse`: `parts = line.split()`; `if len(parts) != 5: continue`; unpack `ts, method, path, status, size = parts` and `yield {...}` with `int()` conversions.',
              '`server_errors` can be one loop with `if r["status"] >= 500: yield r`.',
              '`batches`: make an iterator `it = iter(items)`, then `while True: chunk = list(islice(it, size))`; `if not chunk: return`; `yield chunk`.',
            ],
            solution: md`from itertools import islice


def read_lines(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n")
            if not line or line.startswith("#"):
                continue
            yield line


def parse(lines):
    for line in lines:
        parts = line.split()
        if len(parts) != 5:
            continue
        ts, method, path, status, size = parts
        yield {"ts": ts, "method": method, "path": path, "status": int(status), "bytes": int(size)}


def server_errors(records):
    for r in records:
        if r["status"] >= 500:
            yield r


def batches(items, size):
    it = iter(items)
    while True:
        chunk = list(islice(it, size))
        if not chunk:
            return
        yield chunk


for batch in batches(server_errors(parse(read_lines("logs/access.log"))), 2):
    print([r["path"] for r in batch])
`,
            solutionExplanation: md`Every stage is a generator function, so the chain \`batches(server_errors(parse(read_lines(...))), 2)\` holds at most one batch in memory regardless of file size.

\`batches\` turns its input into an iterator once (\`iter(items)\`) so that each \`islice\` continues where the previous one stopped; an empty chunk signals exhaustion. Calling \`list(items)\` first — as the starter did — would defeat streaming: on a truly infinite stream it would never finish.

The laziness test feeds \`parse\` an endless \`itertools.cycle\` of lines and takes only 3 records: with a list-based version the program would never return.`,
            tests: [
              {
                name: 'all four functions are generator functions',
                code: md`import inspect
for fn in (read_lines, parse, server_errors, batches):
    assert inspect.isgeneratorfunction(fn), f"{fn.__name__} must use 'yield'"`,
              },
              {
                name: 'read_lines + parse handle comments and malformed lines',
                code: md`recs = list(parse(read_lines("logs/access.log")))
assert len(recs) == 6, f"expected 6 parsed records, got {len(recs)}"
assert recs[0] == {"ts": "2026-11-02T10:00:01Z", "method": "GET", "path": "/products", "status": 200, "bytes": 512}, f"got {recs[0]}"`,
              },
              {
                name: 'server_errors keeps status >= 500 only',
                code: md`paths = [r["path"] for r in server_errors(parse(read_lines("logs/access.log")))]
assert paths == ["/cart", "/checkout", "/search"], f"got {paths}"`,
              },
              {
                name: 'parse is lazy (never consumes the whole stream)',
                code: md`from itertools import islice as _islice
def endless():
    for i in range(100_000):
        yield "t GET /a 503 1" if i % 2 == 0 else "t GET /b 200 2"
    raise AssertionError("parse/server_errors consumed the whole stream: they must be lazy generators")
first = list(_islice(server_errors(parse(endless())), 3))
assert [r["path"] for r in first] == ["/a", "/a", "/a"], f"got {first}"`,
              },
              {
                name: 'batches yields lists lazily, last one shorter',
                code: md`assert list(batches(range(5), 2)) == [[0, 1], [2, 3], [4]], f"got {list(batches(range(5), 2))}"
def counting():
    yield from range(100_000)
    raise AssertionError("batches consumed the whole input first: it must be lazy")
assert next(batches(counting(), 3)) == [0, 1, 2], "batches must not consume the whole (infinite) input first"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Using `readlines()` / `read()` on files that may be large.',
        'Wrapping a generator in `list()` "to be safe", which loads everything into memory.',
        'Iterating a generator twice and getting nothing the second time.',
        'Returning a list from a function that was supposed to stream.',
        'Using `itertools.groupby` on unsorted data and getting many small groups.',
      ],
      troubleshooting: [
        { problem: 'Second loop over the results prints nothing', fix: 'The generator is exhausted after the first pass. Call the generator function again, or materialise with `list()` if the data is small.' },
        { problem: 'Process is killed / laptop freezes on a big file', fix: 'Something builds a full list (`readlines`, list comprehension, `list(gen)`, pandas `read_csv` without chunks). Replace it with a generator chain or a chunked reader.' },
        { problem: '`ValueError: I/O operation on closed file` when consuming a generator', fix: 'The generator was created inside a `with` block that closed before iteration. Open the file inside the generator function, as `read_lines` does.' },
      ],
      references: [
        { title: 'Generators (tutorial)', url: 'https://docs.python.org/3/tutorial/classes.html#generators', publisher: PYDOCS },
        { title: 'Functional Programming HOWTO — iterators and generators', url: 'https://docs.python.org/3/howto/functional.html', publisher: PYDOCS },
        { title: 'itertools — Functions creating iterators for efficient looping', url: 'https://docs.python.org/3/library/itertools.html', publisher: PYDOCS },
        { title: 'tracemalloc — Trace memory allocations', url: 'https://docs.python.org/3/library/tracemalloc.html', publisher: PYDOCS },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p2-m3-quiz-1',
      prompt: 'Which `open()` arguments are correct for reading a CSV file that may come from Excel?',
      options: ['`open(p)`', '`open(p, newline="", encoding="utf-8-sig")`', '`open(p, "rb")`', '`open(p, encoding="ascii")`'],
      answer: 1,
      explanation: '`newline=""` is required by the csv module, and `utf-8-sig` strips the BOM Excel often writes.',
      tags: ['python-csv'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m3-quiz-2',
      prompt: 'JSON has a native date type that `json.loads` converts to `datetime`.',
      answer: false,
      explanation: 'JSON has strings, numbers, booleans, null, arrays and objects only. Dates are strings that you parse yourself.',
      tags: ['python-json'],
    },
    {
      kind: 'mcq',
      id: 'p2-m3-quiz-3',
      prompt: 'An order with 3 items is flattened "one row per item". How many rows does it produce, and what happens to its customer fields?',
      options: ['1 row; customer fields dropped', '3 rows; customer fields repeated on each', '3 rows; customer fields only on the first', '4 rows; one extra header row'],
      answer: 1,
      explanation: 'Flattening repeats parent attributes on every child row, like a SQL join result.',
      tags: ['python-normalization'],
    },
    {
      kind: 'fill',
      id: 'p2-m3-quiz-4',
      prompt: 'To get the full length of a `timedelta` in seconds, call its ___() method.',
      answers: [['total_seconds']],
      explanation: '`.seconds` is only the within-day component; `total_seconds()` includes days.',
      tags: ['python-datetime'],
    },
    {
      kind: 'mcq',
      id: 'p2-m3-quiz-5',
      prompt: 'Which is the correct way to get the current time in pipeline code?',
      options: ['`datetime.now()`', '`datetime.utcnow()`', '`datetime.now(timezone.utc)`', '`time.time()` formatted as local time'],
      answer: 2,
      explanation: 'It returns an aware UTC datetime. `now()` is server-local and naive; `utcnow()` is naive and deprecated.',
      tags: ['python-datetime'],
    },
    {
      kind: 'mcq',
      id: 'p2-m3-quiz-6',
      prompt: 'With base delay 1 s and pure exponential backoff, how long does the extractor wait before the 4th attempt?',
      options: ['1 s', '3 s', '4 s', '8 s'],
      answer: 2,
      explanation: 'Delays before attempts 2, 3, 4 are 1, 2, 4 seconds (base × 2^(n−1) for the n-th failure).',
      tags: ['python-retries'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m3-quiz-7',
      prompt: 'An HTTP 429 response with `Retry-After: 30` means the client should wait about 30 seconds before trying again.',
      answer: true,
      explanation: '429 is a rate-limit response and `Retry-After` gives the wait in seconds (or an HTTP date).',
      tags: ['python-apis'],
    },
    {
      kind: 'mcq',
      id: 'p2-m3-quiz-8',
      prompt: 'Which response should end pagination?',
      options: ['A page with fewer items than `limit` AND a non-null cursor', 'A response whose `next_cursor` is null/absent', 'Any 429 response', 'The first page'],
      answer: 1,
      explanation: 'For cursor APIs the documented stop signal is the missing cursor. A short page alone is not reliable for every API; a 429 means wait and retry.',
      tags: ['python-pagination'],
    },
    {
      kind: 'fill',
      id: 'p2-m3-quiz-9',
      prompt: 'A function that contains the keyword ___ returns a generator when called.',
      answers: [['yield']],
      explanation: 'Any `yield` in the body turns the function into a generator function.',
      tags: ['python-generators'],
    },
    {
      kind: 'mcq',
      id: 'p2-m3-quiz-10',
      prompt: 'Which expression sums a column of a 20 GB file with constant memory?',
      options: [
        '`sum([int(l.split()[4]) for l in open(p)])`',
        '`sum(int(l.split()[4]) for l in open(p))`',
        '`sum(map(int, open(p).readlines()))`',
        '`sum(int(x) for x in open(p).read().split())`',
      ],
      answer: 1,
      explanation: 'The generator expression pulls lines lazily from the file iterator. The others build a full list or read the whole file.',
      tags: ['python-generators'],
    },
    {
      kind: 'mcq',
      id: 'p2-m3-quiz-11',
      prompt: 'Why should an extractor save raw API responses before transforming them?',
      options: [
        'Raw data is smaller',
        'A transform bug can be fixed and replayed without calling the (rate-limited) API again',
        'APIs require it',
        'It makes the transform faster',
      ],
      answer: 1,
      explanation: 'Landing raw data first decouples extraction from transformation: you can reprocess history at will, and you have evidence of what the source actually sent.',
      tags: ['python-apis'],
    },
  ],
  assignment: {
    title: 'Incremental API extraction to JSON Lines',
    md: md`Combine pagination, retries and file writing into one small extractor — the core of the **api-extraction** project.

The provided fake API sometimes answers **503** before succeeding. Write \`extract(client, url, out_path, sleep)\` that:

- fetches every page (cursor pagination, starting without a cursor),
- retries each page request on 429/5xx up to 4 attempts with backoff \`0.5 * 2 ** (attempt - 1)\` (use the provided \`sleep\` — do not call \`time.sleep\` directly),
- writes every order as one JSON line to \`out_path\` (creating folders),
- returns the number of orders written.`,
    exercise: {
      kind: 'python',
      id: 'p2-m3-assignment',
      title: 'Paginated, retrying extractor',
      difficulty: 'advanced',
      tags: ['python-apis', 'python-pagination', 'python-retries', 'python-json'],
      files: API_PAGES,
      prompt: md`Implement \`extract(client, url, out_path, sleep)\` as described in the assignment. \`FlakyOrdersApi\` (provided) fails with HTTP 503 on the first request for each page.`,
      starter:
        API_FAKE_CLIENT +
        md`

class FlakyOrdersApi(FakeOrdersApi):
    """Fails once with 503 for every page before serving it."""

    def __init__(self):
        super().__init__()
        self.failed = set()

    def get(self, url, params=None, timeout=None):
        key = (params or {}).get("cursor")
        if key not in self.failed:
            self.failed.add(key)
            self.calls.append(dict(params or {}))
            return FakeResponse(503, {})
        return super().get(url, params=params, timeout=timeout)


URL = "https://api.kestrel.example/v1/orders"


def extract(client, url, out_path, sleep):
    return 0
`,
      hints: [
        'Write a helper `get_page(client, url, params, sleep)` with the retry loop from the lesson, then a pagination loop that calls it.',
        'Build params fresh each page: `{}` first, then `{"cursor": cursor}`.',
        'Open the output once: `with open(out_path, "w", encoding="utf-8") as f:` and write `json.dumps(order) + "\\n"` for each order as pages arrive.',
        'Return the count you wrote; with the flaky API you should see exactly 3 sleeps of 0.5 s (one per page).',
      ],
      solution:
        API_FAKE_CLIENT +
        md`

class FlakyOrdersApi(FakeOrdersApi):
    """Fails once with 503 for every page before serving it."""

    def __init__(self):
        super().__init__()
        self.failed = set()

    def get(self, url, params=None, timeout=None):
        key = (params or {}).get("cursor")
        if key not in self.failed:
            self.failed.add(key)
            self.calls.append(dict(params or {}))
            return FakeResponse(503, {})
        return super().get(url, params=params, timeout=timeout)


URL = "https://api.kestrel.example/v1/orders"
RETRYABLE = {429, 500, 502, 503, 504}


def get_page(client, url, params, sleep, max_attempts=4, base_delay=0.5):
    for attempt in range(1, max_attempts + 1):
        resp = client.get(url, params=params, timeout=30)
        if resp.status_code == 200:
            return resp.json()
        if resp.status_code not in RETRYABLE or attempt == max_attempts:
            raise RuntimeError(f"GET {url} {params}: HTTP {resp.status_code} after {attempt} attempt(s)")
        retry_after = resp.headers.get("Retry-After")
        sleep(float(retry_after) if retry_after is not None else base_delay * 2 ** (attempt - 1))


def extract(client, url, out_path, sleep, max_pages=1000):
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    written, cursor = 0, None
    with open(out_path, "w", encoding="utf-8") as f:
        for _ in range(max_pages):
            params = {} if cursor is None else {"cursor": cursor}
            page = get_page(client, url, params, sleep)
            for order in page["data"]:
                f.write(json.dumps(order) + "\n")
                written += 1
            cursor = page.get("next_cursor")
            if cursor is None:
                return written
    raise RuntimeError("too many pages")


import time
print(extract(FlakyOrdersApi(), URL, Path("out/orders.jsonl"), sleep=time.sleep))
`,
      solutionExplanation: md`Retrying is a concern of **one request**, pagination a concern of **the whole extraction**, so they live in two functions: \`get_page\` knows nothing about cursors and \`extract\` knows nothing about status codes.

Writing each page as it arrives (instead of collecting everything first) keeps memory flat for big extractions. \`sleep\` is injected, so the tests run instantly while production passes \`time.sleep\`. In the real project you would also write to a temporary file and rename it on success (Module 2) so a crash never leaves a partial file behind.`,
      tests: [
        {
          name: 'extracts all 5 orders despite 503s',
          code: md`slept = []
n = extract(FlakyOrdersApi(), URL, Path("out/t1/orders.jsonl"), sleep=slept.append)
assert n == 5, f"expected 5 orders written, got {n}"`,
        },
        {
          name: 'writes valid JSON Lines in order',
          code: md`extract(FlakyOrdersApi(), URL, Path("out/t2/orders.jsonl"), sleep=lambda s: None)
lines = Path("out/t2/orders.jsonl").read_text(encoding="utf-8").splitlines()
assert [json.loads(l)["id"] for l in lines] == [1, 2, 3, 4, 5], f"got {lines}"`,
        },
        {
          name: 'retries once per page with 0.5 s backoff',
          code: md`slept = []
api = FlakyOrdersApi()
extract(api, URL, Path("out/t3/orders.jsonl"), sleep=slept.append)
assert slept == [0.5, 0.5, 0.5], f"expected one 0.5 s backoff per page, got {slept}"
assert [c.get("cursor") for c in api.calls] == [None, None, "c2", "c2", "c3", "c3"], f"calls: {api.calls}"`,
        },
      ],
    },
  },
};
