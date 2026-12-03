/**
 * Sample data for the practice playgrounds. Generated deterministically (seeded PRNG, fixed clock), so every
 * learner sees the same files and the same numbers. Deliberately a little messy, like real extracts:
 * duplicate rows, blank emails, inconsistent country spelling, missing prices, anonymous and late events.
 */

/* ------------------------------------------------------------------ */
/* Deterministic helpers                                               */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const int = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const isoDate = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const isoTs = (d: Date) => `${isoDate(d)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`;
const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (header: string[], rows: (string | number)[][]) => `${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')}\n`;

const DAY = 86_400_000;
const START = Date.UTC(2026, 9, 1); // 2026-10-01

/* ------------------------------------------------------------------ */
/* Customers (also served as a paginated "API")                        */
/* ------------------------------------------------------------------ */

const FIRST = ['Amara', 'Lukas', 'Sofia', 'Mateo', 'Hannah', 'Noah', 'Lea', 'Jonas', 'Mila', 'Elias', 'Zoe', 'Finn', 'Ines', 'Ravi', 'Chloe', 'Tomás', 'Yuki', 'Omar', 'Freya', 'Pieter', 'Ana', 'Mehmet', 'Clara', 'Dmitri', 'Leila', 'Sven', 'Marta', 'Kofi', 'Eva', 'Hugo'];
const LAST = ['Okafor', 'Schmidt', 'Rossi', 'García', 'Müller', 'Jansen', 'Dubois', 'Nowak', 'Silva', 'Novak', 'Bakker', 'Larsen', 'Costa', 'Patel', 'Martin', 'Yilmaz', 'Berg', 'Kowalski', 'Moreau', 'Visser', 'Fischer', 'Romero', 'Andersen', 'Weber', 'Lopez'];
const PLACES: { country: string; code: string; cities: string[] }[] = [
  { country: 'Germany', code: 'DE', cities: ['Berlin', 'Hamburg', 'Munich', 'Cologne', 'Leipzig'] },
  { country: 'Netherlands', code: 'NL', cities: ['Amsterdam', 'Rotterdam', 'Utrecht', 'Eindhoven'] },
  { country: 'France', code: 'FR', cities: ['Paris', 'Lyon', 'Marseille', 'Nantes'] },
  { country: 'Spain', code: 'ES', cities: ['Madrid', 'Barcelona', 'Valencia', 'Seville'] },
  { country: 'Italy', code: 'IT', cities: ['Milan', 'Rome', 'Turin', 'Bologna'] },
  { country: 'Poland', code: 'PL', cities: ['Warsaw', 'Kraków', 'Gdańsk'] },
];
const SEGMENTS = ['consumer', 'consumer', 'consumer', 'small_business', 'enterprise'] as const;

export interface SampleCustomer {
  id: number;
  name: string;
  email: string | null;
  segment: (typeof SEGMENTS)[number];
  signup_date: string;
  marketing_opt_in: boolean;
  address: { city: string; country: string; country_code: string; postcode: string };
}

function makeCustomers(): SampleCustomer[] {
  const rng = mulberry32(20261001);
  const out: SampleCustomer[] = [];
  for (let id = 1; id <= 80; id++) {
    const first = pick(rng, FIRST);
    const last = pick(rng, LAST);
    const place = pick(rng, PLACES);
    const signup = new Date(Date.UTC(2024, 0, 1) + int(rng, 0, 640) * DAY);
    const local = `${first}.${last}`.toLowerCase().normalize('NFKD').replace(/[^a-z.]/g, '');
    out.push({
      id,
      name: `${first} ${last}`,
      email: id % 17 === 0 ? null : `${local}${id % 5 === 0 ? id : ''}@${pick(rng, ['mail.example', 'post.example', 'inbox.example'])}`,
      segment: pick(rng, SEGMENTS),
      signup_date: isoDate(signup),
      marketing_opt_in: rng() < 0.42,
      address: { city: pick(rng, place.cities), country: place.country, country_code: place.code, postcode: String(int(rng, 10000, 99999)) },
    });
  }
  return out;
}

export const sampleCustomers: SampleCustomer[] = makeCustomers();

/** A paginated REST response, as `GET /v1/customers?page=N&per_page=50` would return it. */
function apiPage(page: number, perPage = 50): string {
  const total = sampleCustomers.length;
  const pages = Math.ceil(total / perPage);
  const data = sampleCustomers.slice((page - 1) * perPage, page * perPage).map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email,
    segment: c.segment,
    signup_date: c.signup_date,
    marketing_opt_in: c.marketing_opt_in,
    address: c.address,
  }));
  return `${JSON.stringify(
    {
      data,
      pagination: { page, per_page: perPage, total, total_pages: pages, next_page: page < pages ? page + 1 : null },
      request_id: `req_${(91_200 + page * 37).toString(16)}`,
      fetched_at: '2026-12-01T06:00:04Z',
    },
    null,
    2,
  )}\n`;
}

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

const PRODUCTS: [string, string, number][] = [
  ['Wireless Earbuds Pro', 'Electronics', 79.99],
  ['USB-C Charger 65W', 'Electronics', 39.9],
  ['Mechanical Keyboard', 'Electronics', 119.0],
  ['Ergonomic Mouse', 'Electronics', 49.5],
  ['Standing Desk Mat', 'Office', 34.0],
  ['Notebook A5 Dotted', 'Office', 8.9],
  ['Fountain Pen', 'Office', 24.5],
  ['Pour-Over Coffee Set', 'Kitchen', 42.0],
  ['Cast Iron Skillet', 'Kitchen', 54.95],
  ['Chef Knife 20cm', 'Kitchen', 69.0],
  ['Yoga Mat', 'Sports', 29.99],
  ['Running Socks (3 pack)', 'Sports', 14.5],
  ['Insulated Bottle 750ml', 'Sports', 22.0],
  ['Merino Beanie', 'Apparel', 27.0],
  ['Rain Jacket', 'Apparel', 129.0],
];
const STATUSES = ['delivered', 'delivered', 'delivered', 'delivered', 'shipped', 'shipped', 'placed', 'cancelled', 'returned'] as const;
const CHANNELS = ['web', 'web', 'web', 'app', 'app', 'marketplace'] as const;

function messyCountry(rng: Rng, country: string, code: string): string {
  const r = rng();
  if (r < 0.06) return country.toLowerCase();
  if (r < 0.1) return ` ${country}`;
  if (r < 0.14) return code;
  return country;
}

export interface SampleOrderRow {
  order_id: number;
  order_date: string;
  customer_id: number;
  customer_email: string;
  country: string;
  product: string;
  category: string;
  quantity: number;
  unit_price: string;
  status: string;
  channel: string;
}

function makeOrders(): SampleOrderRow[] {
  const rng = mulberry32(4242);
  const rows: SampleOrderRow[] = [];
  for (let i = 0; i < 156; i++) {
    const c = sampleCustomers[int(rng, 0, sampleCustomers.length - 1)];
    const [product, category, price] = pick(rng, PRODUCTS);
    const day = new Date(START + Math.floor((i / 156) * 61) * DAY + int(rng, 0, 23) * 3_600_000);
    rows.push({
      order_id: 10_001 + i,
      order_date: isoDate(day),
      customer_id: c.id,
      customer_email: c.email && rng() > 0.05 ? (rng() < 0.08 ? c.email.toUpperCase() : c.email) : '',
      country: messyCountry(rng, c.address.country, c.address.country_code),
      product,
      category,
      quantity: rng() < 0.7 ? 1 : int(rng, 2, 4),
      unit_price: i % 41 === 7 ? '' : price.toFixed(2),
      status: pick(rng, STATUSES),
      channel: pick(rng, CHANNELS),
    });
  }
  // Re-sent rows from a retried extract: exact duplicates that a pipeline must drop.
  for (const idx of [12, 57, 58, 103, 140]) rows.splice(idx + 1, 0, { ...rows[idx] });
  return rows;
}

export const sampleOrders: SampleOrderRow[] = makeOrders();

const ORDER_HEADER = ['order_id', 'order_date', 'customer_id', 'customer_email', 'country', 'product', 'category', 'quantity', 'unit_price', 'status', 'channel'];
export const ordersCsv = csv(
  ORDER_HEADER,
  sampleOrders.map((o) => ORDER_HEADER.map((h) => o[h as keyof SampleOrderRow])),
);

export const customersCsv = csv(
  ['customer_id', 'name', 'email', 'segment', 'signup_date', 'city', 'country'],
  sampleCustomers.map((c) => [c.id, c.name, c.email ?? '', c.segment, c.signup_date, c.address.city, c.address.country]),
);

/* ------------------------------------------------------------------ */
/* Product events                                                      */
/* ------------------------------------------------------------------ */

function makeEvents(): string {
  const rng = mulberry32(777);
  const devices = ['ios', 'android', 'web', 'web'] as const;
  const pages = ['/', '/search', '/product/earbuds-pro', '/product/rain-jacket', '/product/chef-knife', '/cart', '/checkout'];
  const events: Record<string, unknown>[] = [];
  let n = 0;
  const base = Date.UTC(2026, 10, 30, 7, 0, 0);
  for (let s = 0; s < 34; s++) {
    const anonymous = s % 9 === 4;
    const user = anonymous ? null : int(rng, 1, 80);
    const session = `s_${(0x5a10 + s * 13).toString(16)}`;
    const device = pick(rng, devices);
    let t = base + s * 1_260_000 + int(rng, 0, 600) * 1000;
    const funnel = ['page_view', 'page_view', 'add_to_cart', 'checkout', 'purchase'];
    const depth = int(rng, 1, funnel.length);
    for (let i = 0; i < depth; i++) {
      t += int(rng, 8, 240) * 1000;
      const type = funnel[i];
      const props: Record<string, unknown> =
        type === 'page_view'
          ? { page: pick(rng, pages), referrer: pick(rng, ['google', 'newsletter', 'direct', 'instagram']) }
          : type === 'add_to_cart'
            ? { sku: pick(rng, ['EL-1001', 'AP-2210', 'KI-3004', 'SP-4100']), quantity: int(rng, 1, 2) }
            : type === 'checkout'
              ? { cart_value: Number((int(rng, 1500, 25000) / 100).toFixed(2)), currency: 'EUR' }
              : { order_id: 10_001 + int(rng, 0, 155), revenue: Number((int(rng, 900, 26000) / 100).toFixed(2)), currency: 'EUR' };
      const ev: Record<string, unknown> = {
        event_id: `evt_${pad(++n, 5)}`,
        user_id: user,
        session_id: session,
        event_type: type,
        occurred_at: isoTs(new Date(t)),
        received_at: isoTs(new Date(t + (s % 11 === 3 && i === depth - 1 ? 5_400_000 : int(rng, 1, 4) * 1000))),
        device,
        properties: props,
      };
      events.push(ev);
      if (n % 37 === 0) events.push({ ...ev }); // client retry: the same event delivered twice
    }
  }
  return `${JSON.stringify(events, null, 2)}\n`;
}

export const eventsJson = makeEvents();

/* ------------------------------------------------------------------ */
/* Python playground files                                             */
/* ------------------------------------------------------------------ */

export const PYTHON_SAMPLE_FILES: Record<string, string> = {
  'data/orders.csv': ordersCsv,
  'data/events.json': eventsJson,
  'api/customers_page1.json': apiPage(1),
  'api/customers_page2.json': apiPage(2),
};

export interface PythonExample {
  id: string;
  title: string;
  description: string;
  code: string;
  packages?: string[];
}

export const PYTHON_EXAMPLES: PythonExample[] = [
  {
    id: 'profile-orders',
    title: 'Profile orders.csv',
    description: 'Read a CSV with the standard library and count rows, duplicates and blanks.',
    code: `import csv
from collections import Counter

with open("data/orders.csv", newline="") as f:
    rows = list(csv.DictReader(f))

print(f"{len(rows)} rows, columns: {', '.join(rows[0].keys())}")

ids = Counter(r["order_id"] for r in rows)
dupes = {k: v for k, v in ids.items() if v > 1}
print(f"duplicate order_ids: {sorted(dupes)}")

blank_email = sum(1 for r in rows if not r["customer_email"].strip())
blank_price = sum(1 for r in rows if not r["unit_price"].strip())
print(f"blank emails: {blank_email}, blank prices: {blank_price}")

print("countries as written:")
for country, n in Counter(r["country"] for r in rows).most_common():
    print(f"  {country!r:16} {n}")
`,
  },
  {
    id: 'events-funnel',
    title: 'Funnel from events.json',
    description: 'Deduplicate events by id, then count sessions that reached each funnel step.',
    code: `import json

with open("data/events.json") as f:
    events = json.load(f)

seen, unique = set(), []
for e in events:
    if e["event_id"] in seen:
        continue
    seen.add(e["event_id"])
    unique.append(e)
print(f"{len(events)} events received, {len(unique)} after dedup")

steps = ["page_view", "add_to_cart", "checkout", "purchase"]
sessions = {}
for e in unique:
    sessions.setdefault(e["session_id"], set()).add(e["event_type"])

first = None
for step in steps:
    n = sum(1 for types in sessions.values() if step in types)
    first = first or n
    print(f"{step:12} {n:3}  {n / first:6.1%}")

late = [e for e in unique if e["received_at"][:13] != e["occurred_at"][:13]]
print(f"late-arriving events (received in a later hour): {len(late)}")
`,
  },
  {
    id: 'flatten-api',
    title: 'Paginate and flatten the API',
    description: 'Follow next_page through the JSON responses and write a flat customers.csv.',
    code: `import csv
import json
import os

customers, page = [], 1
while page:
    with open(f"api/customers_page{page}.json") as f:
        body = json.load(f)
    customers.extend(body["data"])
    print(f"page {page}: {len(body['data'])} records")
    page = body["pagination"]["next_page"]

def flatten(c):
    return {
        "customer_id": c["id"],
        "name": c["name"],
        "email": (c["email"] or "").lower(),
        "segment": c["segment"],
        "city": c["address"]["city"],
        "country": c["address"]["country"],
    }

rows = [flatten(c) for c in customers]
os.makedirs("out", exist_ok=True)
with open("out/customers.csv", "w", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)

print(f"wrote out/customers.csv with {len(rows)} rows")
`,
  },
  {
    id: 'pandas-revenue',
    title: 'Revenue by country with pandas',
    description: 'Clean the orders with pandas and aggregate. Loads pandas (about 20 MB the first time).',
    packages: ['pandas'],
    code: `import pandas as pd

df = pd.read_csv("data/orders.csv")
df = df.drop_duplicates()
df["country"] = df["country"].str.strip().str.title().replace({"De": "Germany", "Nl": "Netherlands", "Fr": "France", "Es": "Spain", "It": "Italy", "Pl": "Poland"})
df = df[df["status"].isin(["delivered", "shipped"])].dropna(subset=["unit_price"])
df["revenue"] = df["quantity"] * df["unit_price"]

summary = (
    df.groupby("country")
      .agg(orders=("order_id", "nunique"), revenue=("revenue", "sum"))
      .sort_values("revenue", ascending=False)
      .round(2)
)
print(summary.to_string())
`,
  },
];

/* ------------------------------------------------------------------ */
/* Pipelines playground                                                */
/* ------------------------------------------------------------------ */

export const PIPELINE_FILES: Record<string, string> = {
  'raw/orders.csv': ordersCsv,
  'raw/customers_page1.json': apiPage(1),
  'raw/customers_page2.json': apiPage(2),
};

export const PIPELINE_PYTHON = `"""Extract raw orders + the customers API, clean them, write load-ready CSVs."""
import csv
import json
import os

COUNTRY_CODES = {"DE": "Germany", "NL": "Netherlands", "FR": "France",
                 "ES": "Spain", "IT": "Italy", "PL": "Poland"}

# --- extract -------------------------------------------------------------
with open("raw/orders.csv", newline="") as f:
    raw_orders = list(csv.DictReader(f))

customers, page = {}, 1
while page:
    with open(f"raw/customers_page{page}.json") as f:
        body = json.load(f)
    for c in body["data"]:
        customers[c["id"]] = c
    page = body["pagination"]["next_page"]

# --- transform -----------------------------------------------------------
def clean_country(value):
    v = value.strip()
    return COUNTRY_CODES.get(v.upper(), v.title())

seen, clean, rejected = set(), [], 0
for r in raw_orders:
    if r["order_id"] in seen:          # retried extract delivered the row twice
        continue
    seen.add(r["order_id"])
    if not r["unit_price"]:            # cannot compute revenue: quarantine it
        rejected += 1
        continue
    customer = customers.get(int(r["customer_id"]), {})
    qty, price = int(r["quantity"]), float(r["unit_price"])
    clean.append({
        "order_id": r["order_id"],
        "order_date": r["order_date"],
        "customer_id": r["customer_id"],
        "segment": customer.get("segment", "unknown"),
        "country": clean_country(r["country"]),
        "category": r["category"],
        "status": r["status"],
        "quantity": qty,
        "revenue": f"{qty * price:.2f}",
    })

# --- write ---------------------------------------------------------------
os.makedirs("out", exist_ok=True)
with open("out/clean_orders.csv", "w", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=clean[0].keys())
    writer.writeheader()
    writer.writerows(clean)

print(f"raw rows:      {len(raw_orders)}")
print(f"duplicates:    {len(raw_orders) - len(seen)}")
print(f"rejected:      {rejected} (no unit_price)")
print(f"clean rows:    {len(clean)} -> out/clean_orders.csv")
`;

export const PIPELINE_SQL = `-- Revenue per country and segment from the loaded table
SELECT country,
       segment,
       count(*)                  AS orders,
       sum(revenue)              AS revenue,
       round(avg(revenue), 2)    AS avg_order_value
FROM clean_orders
WHERE status IN ('delivered', 'shipped')
GROUP BY country, segment
ORDER BY revenue DESC;
`;

/* ------------------------------------------------------------------ */
/* CLI playground home directory                                       */
/* ------------------------------------------------------------------ */

function appLog(): string {
  const rng = mulberry32(99);
  const lines: string[] = [];
  let t = Date.UTC(2026, 10, 30, 2, 0, 0);
  const jobs: [string, string, () => string][] = [
    ['INFO', 'scheduler', () => `Triggered run daily_orders__${'2026-11-30'} (attempt 1)`],
    ['INFO', 'ingest.orders', () => `Fetched page ${int(rng, 1, 25)} of /v1/orders (${int(rng, 180, 250)} records, ${int(rng, 90, 900)} ms)`],
    ['DEBUG', 'ingest.orders', () => `Wrote batch to s3://lake/raw/orders/dt=2026-11-30/part-${pad(int(rng, 0, 40), 5)}.json`],
    ['WARN', 'ingest.orders', () => `HTTP 429 Too Many Requests from api.shop.example, retrying in ${pick(rng, [2, 4, 8])} s`],
    ['INFO', 'transform.daily_revenue', () => `Read ${int(rng, 1100, 1300)} rows, dropped ${int(rng, 2, 9)} duplicates`],
    ['WARN', 'transform.daily_revenue', () => `${int(rng, 1, 6)} rows with NULL unit_price sent to quarantine`],
    ['INFO', 'load.warehouse', () => `COPY analytics.fct_orders: ${int(rng, 1100, 1300)} rows in ${(rng() * 3 + 0.4).toFixed(2)} s`],
    ['ERROR', 'load.warehouse', () => `Connection reset by peer (host=warehouse.internal:5432), attempt ${int(rng, 1, 3)} of 3`],
    ['INFO', 'quality.checks', () => `check not_null(order_id) passed; check unique(order_id) passed`],
    ['ERROR', 'quality.checks', () => `check accepted_values(status) failed: 2 rows with status='refunded'`],
  ];
  for (let i = 0; i < 88; i++) {
    t += int(rng, 3, 95) * 1000;
    const weights = [0.06, 0.26, 0.12, 0.07, 0.12, 0.06, 0.12, 0.05, 0.1, 0.04];
    let r = rng();
    let k = 0;
    while (k < weights.length - 1 && r > weights[k]) r -= weights[k++];
    const [level, comp, msg] = jobs[k];
    lines.push(`${isoTs(new Date(t))} ${level.padEnd(5)} ${comp.padEnd(24)} ${msg()}`);
  }
  return `${lines.join('\n')}\n`;
}

function accessLog(): string {
  const rng = mulberry32(31337);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ips = ['10.0.3.17', '10.0.3.22', '10.0.4.5', '172.16.8.40', '192.168.1.77', '10.0.3.17', '10.0.3.17'];
  const paths = ['/v1/orders?page=1', '/v1/orders?page=2', '/v1/orders?page=3', '/v1/customers?page=1', '/v1/customers?page=2', '/health', '/v1/products', '/v1/orders/10042'];
  const agents = ['python-requests/2.32.3', 'airflow-http/3.0', 'curl/8.7.1', 'Mozilla/5.0'];
  const lines: string[] = [];
  let t = Date.UTC(2026, 10, 30, 8, 0, 0);
  for (let i = 0; i < 104; i++) {
    t += int(rng, 1, 40) * 1000;
    const d = new Date(t);
    const stamp = `${pad(d.getUTCDate())}/${months[d.getUTCMonth()]}/${d.getUTCFullYear()}:${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`;
    const path = pick(rng, paths);
    const r = rng();
    const status = path === '/health' ? 200 : r < 0.08 ? 429 : r < 0.12 ? 500 : r < 0.15 ? 404 : 200;
    const bytes = status === 200 ? int(rng, 300, 48000) : int(rng, 60, 240);
    lines.push(`${pick(rng, ips)} - - [${stamp}] "${pick(rng, ['GET', 'GET', 'GET', 'POST'])} ${path} HTTP/1.1" ${status} ${bytes} "-" "${pick(rng, agents)}"`);
  }
  return `${lines.join('\n')}\n`;
}

const REPO = 'projects/etl-pipeline';

export const CLI_HOME_FILES: Record<string, string> = {
  'notes.txt':
    'Ops notes\n- Nightly run starts 02:00 UTC; the orders API rate-limits at 10 req/s.\n- Warehouse load retries 3 times before paging on-call.\n- TODO for tomorrow: find why status=refunded showed up in quality checks.\n',
  'logs/app.log': appLog(),
  'logs/access.log': accessLog(),
  'data/orders.csv': ordersCsv,
  'data/customers.csv': customersCsv,
  [`${REPO}/README.md`]:
    '# etl-pipeline\n\nNightly batch: pull orders from the shop API, clean them, load them into the warehouse.\n\n## Run\n\n```bash\nbash scripts/run.sh 2026-11-30\n```\n\n## Layout\n\n- `pipeline.py` - extract, transform, load steps\n- `sql/` - warehouse models\n- `scripts/run.sh` - entry point used by the scheduler\n',
  [`${REPO}/requirements.txt`]: 'requests==2.32.3\npsycopg[binary]==3.2.3\npolars==1.15.0\n',
  [`${REPO}/.gitignore`]: '__pycache__/\n.env\n*.log\ndata/\n',
  [`${REPO}/pipeline.py`]:
    '"""Nightly orders pipeline: extract -> transform -> load."""\nimport sys\n\nimport polars as pl\n\n\ndef extract(run_date: str) -> pl.DataFrame:\n    return pl.read_csv(f"data/orders_{run_date}.csv")\n\n\ndef transform(df: pl.DataFrame) -> pl.DataFrame:\n    return (\n        df.unique(subset="order_id")\n        .filter(pl.col("unit_price").is_not_null())\n        .with_columns((pl.col("quantity") * pl.col("unit_price")).alias("revenue"))\n    )\n\n\ndef load(df: pl.DataFrame) -> None:\n    df.write_parquet("data/fct_orders.parquet")\n\n\nif __name__ == "__main__":\n    load(transform(extract(sys.argv[1])))\n',
  [`${REPO}/sql/daily_revenue.sql`]:
    "SELECT order_date, sum(quantity * unit_price) AS revenue\nFROM fct_orders\nWHERE status IN ('delivered', 'shipped')\nGROUP BY order_date\nORDER BY order_date;\n",
  [`${REPO}/scripts/run.sh`]:
    '#!/usr/bin/env bash\nset -euo pipefail\nRUN_DATE="${1:-$(date +%F)}"\necho "running pipeline for $RUN_DATE"\npython pipeline.py "$RUN_DATE"\n',
};

/** Commands run once, silently, to give the sample repo a short history. Hidden from the learner's history. */
export const CLI_SETUP_COMMANDS: string[] = [
  `cd ~/${REPO}`,
  'git init -q',
  'git config user.name "Data Team"',
  'git config user.email "data-team@example.com"',
  'git add README.md requirements.txt .gitignore pipeline.py',
  'git commit -q -m "Initial pipeline skeleton"',
  'git add sql scripts',
  'git commit -q -m "Add daily revenue model and run script"',
  'cd ~',
];

export interface CliSuggestion { command: string; what: string }

export const CLI_SUGGESTIONS: CliSuggestion[] = [
  { command: 'ls -la', what: 'List everything in your home directory' },
  { command: 'head -5 data/orders.csv', what: 'Peek at the first rows of a CSV' },
  { command: 'grep -c ERROR logs/app.log', what: 'Count error lines' },
  { command: "grep ERROR logs/app.log | awk '{print $3}' | sort | uniq -c", what: 'Errors per pipeline component' },
  { command: "awk '{print $9}' logs/access.log | sort | uniq -c | sort -rn", what: 'HTTP status codes by frequency' },
  { command: "cut -d, -f5 data/orders.csv | sort | uniq -c | sort -rn", what: 'Spot inconsistent country values' },
  { command: 'cd projects/etl-pipeline && git log --oneline', what: 'Explore the sample repo history' },
  { command: 'chmod +x projects/etl-pipeline/scripts/run.sh && ls -l projects/etl-pipeline/scripts', what: 'Make the run script executable' },
  { command: "find ~ -name '*.csv' -size +1k", what: 'Find CSV files' },
];
