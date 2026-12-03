// @vitest-environment node
/**
 * Every practice dataset seeds into real PostgreSQL (PGlite) without errors, matches docs/DATASETS.md
 * (tables, columns, keys, enum CHECKs), is deterministic, and contains its documented edge cases.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { datasetCatalog } from './catalog';
import { createDb, seed } from './core';
import { DATASET_BUILDERS, buildEcommerce } from './datasets';

/** docs/DATASETS.md, table -> columns in order. */
const SCHEMA: Record<string, Record<string, string[]>> = {
  ecommerce: {
    customers: ['customer_id', 'first_name', 'last_name', 'email', 'country', 'city', 'signup_date', 'segment'],
    products: ['product_id', 'sku', 'name', 'category', 'unit_price', 'active'],
    orders: ['order_id', 'customer_id', 'order_ts', 'status', 'channel'],
    order_items: ['order_id', 'line_no', 'product_id', 'quantity', 'unit_price', 'discount'],
    payments: ['payment_id', 'order_id', 'paid_ts', 'method', 'amount'],
  },
  banking: {
    branches: ['branch_id', 'name', 'city'],
    accounts: ['account_id', 'customer_name', 'branch_id', 'account_type', 'opened_on', 'status'],
    transactions: ['txn_id', 'account_id', 'txn_ts', 'txn_type', 'amount', 'balance_after', 'counterparty'],
  },
  inventory: {
    warehouses: ['warehouse_id', 'code', 'city'],
    suppliers: ['supplier_id', 'name', 'country', 'lead_time_days'],
    items: ['item_id', 'sku', 'name', 'category', 'supplier_id', 'reorder_point'],
    stock_levels: ['warehouse_id', 'item_id', 'on_hand', 'updated_at'],
    stock_movements: ['movement_id', 'warehouse_id', 'item_id', 'moved_at', 'movement_type', 'quantity'],
  },
  employees: {
    departments: ['dept_id', 'name', 'location'],
    employees: ['emp_id', 'first_name', 'last_name', 'email', 'dept_id', 'manager_id', 'job_title', 'hire_date', 'salary', 'status'],
    salary_history: ['emp_id', 'effective_from', 'salary'],
  },
  analytics: {
    users: ['user_id', 'signup_ts', 'country', 'device', 'acquisition_channel'],
    events: ['event_id', 'user_id', 'event_ts', 'event_name', 'session_id', 'properties'],
    subscriptions: ['sub_id', 'user_id', 'plan', 'started_on', 'cancelled_on', 'mrr'],
  },
  sales: {
    regions: ['region_id', 'name'],
    sales_reps: ['rep_id', 'name', 'region_id', 'quota'],
    deals: ['deal_id', 'rep_id', 'account_name', 'stage', 'amount', 'created_on', 'closed_on'],
    monthly_targets: ['region_id', 'month', 'target'],
  },
  logistics: {
    depots: ['depot_id', 'name', 'city', 'lat', 'lon'],
    vehicles: ['vehicle_id', 'plate', 'depot_id', 'capacity_kg'],
    drivers: ['driver_id', 'name', 'depot_id', 'licence_class'],
    shipments: ['shipment_id', 'origin_depot', 'destination_city', 'weight_kg', 'created_ts', 'promised_ts', 'delivered_ts', 'status'],
    routes: ['route_id', 'vehicle_id', 'driver_id', 'route_date'],
    route_stops: ['route_id', 'stop_no', 'shipment_id', 'arrived_ts'],
  },
};

/** [table, column, referenced table] per docs/DATASETS.md. */
const FKS: Record<string, [string, string, string][]> = {
  ecommerce: [['orders', 'customer_id', 'customers'], ['order_items', 'order_id', 'orders'], ['order_items', 'product_id', 'products'], ['payments', 'order_id', 'orders']],
  banking: [['accounts', 'branch_id', 'branches'], ['transactions', 'account_id', 'accounts']],
  inventory: [['items', 'supplier_id', 'suppliers'], ['stock_levels', 'warehouse_id', 'warehouses'], ['stock_levels', 'item_id', 'items'], ['stock_movements', 'warehouse_id', 'warehouses'], ['stock_movements', 'item_id', 'items']],
  employees: [['employees', 'dept_id', 'departments'], ['employees', 'manager_id', 'employees'], ['salary_history', 'emp_id', 'employees']],
  analytics: [['events', 'user_id', 'users'], ['subscriptions', 'user_id', 'users']],
  sales: [['sales_reps', 'region_id', 'regions'], ['deals', 'rep_id', 'sales_reps'], ['monthly_targets', 'region_id', 'regions']],
  logistics: [['vehicles', 'depot_id', 'depots'], ['drivers', 'depot_id', 'depots'], ['shipments', 'origin_depot', 'depots'], ['routes', 'vehicle_id', 'vehicles'], ['routes', 'driver_id', 'drivers'], ['route_stops', 'route_id', 'routes'], ['route_stops', 'shipment_id', 'shipments']],
};

const one = async (pg: PGlite, sql: string): Promise<unknown> => (await pg.query<Record<string, unknown>>(sql, [], { rowMode: 'array' })).rows[0] as unknown;
const val = async (pg: PGlite, sql: string) => ((await one(pg, sql)) as unknown[])[0];
const num = async (pg: PGlite, sql: string) => Number(await val(pg, sql));

const timings: Record<string, number> = {};
const dbs: Record<string, PGlite> = {};

beforeAll(async () => {
  for (const key of Object.keys(SCHEMA)) {
    const pg = await createDb();
    const t0 = performance.now();
    await seed(pg, [key]);
    timings[key] = Math.round(performance.now() - t0);
    dbs[key] = pg;
  }
}, 120_000);

afterAll(async () => {
  console.info(`dataset seed times (ms): ${JSON.stringify(timings)}`);
  await Promise.all(Object.values(dbs).map((pg) => pg.close()));
});

describe('dataset registry', () => {
  it('has a builder and catalog entry for every documented dataset', () => {
    expect(Object.keys(DATASET_BUILDERS).sort()).toEqual(Object.keys(SCHEMA).sort());
    for (const d of datasetCatalog) expect(d.tables).toEqual(Object.keys(SCHEMA[d.key]));
  });

  it('generates identical SQL every time (deterministic, no random())', () => {
    for (const [key, build] of Object.entries(DATASET_BUILDERS)) {
      const sql = build();
      expect(sql, key).toBe(build());
      expect(sql, key).not.toMatch(/random\(\)/i);
    }
    expect(buildEcommerce()).toContain('CREATE TABLE customers');
  });
});

describe.each(Object.keys(SCHEMA))('%s dataset', (key) => {
  it('seeds quickly', () => {
    expect(timings[key]).toBeLessThan(1500);
  });

  it('has exactly the documented tables and columns, all non-empty', async () => {
    const pg = dbs[key];
    const tables = (await pg.query<{ t: string }>("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).rows.map((r) => r.t);
    expect(tables).toEqual(Object.keys(SCHEMA[key]).sort());
    for (const [table, columns] of Object.entries(SCHEMA[key])) {
      const cols = await pg.query<{ c: string }>(
        `SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
        [table],
      );
      expect(cols.rows.map((r) => r.c), table).toEqual(columns);
      expect(await num(pg, `SELECT count(*) FROM ${table}`), table).toBeGreaterThan(0);
    }
  });

  it('declares and satisfies the documented foreign keys', async () => {
    const pg = dbs[key];
    const declared = await pg.query<{ t: string; c: string; r: string }>(`
      SELECT tc.table_name AS t, kcu.column_name AS c, ccu.table_name AS r
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name
      JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY'`);
    const set = new Set(declared.rows.map((r) => `${r.t}.${r.c}->${r.r}`));
    for (const [t, c, r] of FKS[key]) {
      expect(set.has(`${t}.${c}->${r}`), `${t}.${c} -> ${r}`).toBe(true);
      const pk = Object.values(SCHEMA[key][r])[0];
      const orphans = await num(pg, `SELECT count(*) FROM ${t} x WHERE x.${c} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${r} y WHERE y.${pk} = x.${c})`);
      expect(orphans, `${t}.${c} orphans`).toBe(0);
    }
    // every table has a primary key
    const noPk = await num(pg, `
      SELECT count(*) FROM information_schema.tables t
      WHERE t.table_schema = 'public' AND NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints c
        WHERE c.table_name = t.table_name AND c.constraint_type = 'PRIMARY KEY')`);
    expect(noPk).toBe(0);
  });

  it('lets learners INSERT without an id (identity sequences are past the seeded ids)', async () => {
    const pg = dbs[key];
    const res = await pg.query<{ t: string; c: string }>(`
      SELECT table_name AS t, column_name AS c FROM information_schema.columns
      WHERE table_schema = 'public' AND is_identity = 'YES'`);
    for (const { t, c } of res.rows) {
      const max = await num(pg, `SELECT COALESCE(max(${c}), 0) FROM ${t}`);
      const next = await num(pg, `SELECT nextval(pg_get_serial_sequence('${t}', '${c}'))`);
      expect(next, `${t}.${c}`).toBeGreaterThan(max);
    }
  });
});

describe('documented enum CHECK constraints', () => {
  it.each([
    ['ecommerce', "INSERT INTO orders (customer_id, order_ts, status, channel) VALUES (1, now(), 'lost', 'web')"],
    ['banking', "INSERT INTO accounts (customer_name, branch_id, account_type, opened_on, status) VALUES ('x', 1, 'crypto', current_date, 'active')"],
    ['inventory', "INSERT INTO stock_movements (warehouse_id, item_id, moved_at, movement_type, quantity) VALUES (1, 1, now(), 'theft', 1)"],
    ['analytics', "INSERT INTO events (user_id, event_ts, event_name) VALUES (1, now(), 'click')"],
    ['sales', "INSERT INTO deals (rep_id, account_name, stage, created_on) VALUES (1, 'x', 'negotiation', current_date)"],
  ])('%s rejects values outside the documented set', async (key, sql) => {
    await expect(dbs[key].exec(sql)).rejects.toThrow(/check constraint/);
  });
});

describe('edge cases the curriculum relies on', () => {
  it('ecommerce: NULL emails, case/whitespace duplicates, orders without payments, refunds', async () => {
    const pg = dbs.ecommerce;
    expect(await num(pg, 'SELECT count(*) FROM customers WHERE email IS NULL')).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) - count(DISTINCT lower(trim(email))) FROM customers WHERE email IS NOT NULL')).toBeGreaterThan(0);
    expect(await num(pg, "SELECT count(*) FROM orders o WHERE o.status = 'delivered' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.order_id)")).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) FROM payments WHERE amount < 0')).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) FROM orders')).toBeGreaterThanOrEqual(1000);
    expect(await num(pg, "SELECT count(*) FROM orders WHERE order_ts < '2024-01-01' OR order_ts > '2026-12-01'")).toBe(0);
  });

  it('banking and inventory: negative amounts and adjustments', async () => {
    expect(await num(dbs.banking, 'SELECT count(*) FROM transactions WHERE amount < 0')).toBeGreaterThan(0);
    expect(await num(dbs.banking, 'SELECT count(*) FROM transactions')).toBeGreaterThanOrEqual(2000);
    expect(await num(dbs.inventory, "SELECT count(*) FROM stock_movements WHERE movement_type = 'adjustment' AND quantity < 0")).toBeGreaterThan(0);
  });

  it('employees: ~150 people, 4+ management levels, one paid more than their manager, NULL email, a contractor, same-name pair', async () => {
    const pg = dbs.employees;
    const n = await num(pg, 'SELECT count(*) FROM employees');
    expect(n).toBeGreaterThanOrEqual(140);
    expect(n).toBeLessThanOrEqual(160);
    const depth = await num(pg, `
      WITH RECURSIVE org AS (
        SELECT emp_id, 1 AS lvl FROM employees WHERE manager_id IS NULL
        UNION ALL SELECT e.emp_id, o.lvl + 1 FROM employees e JOIN org o ON e.manager_id = o.emp_id)
      SELECT max(lvl) FROM org`);
    expect(depth).toBeGreaterThanOrEqual(5);
    expect(await num(pg, 'SELECT count(*) FROM employees WHERE manager_id IS NULL')).toBe(1);
    expect(await num(pg, 'SELECT count(*) FROM employees e JOIN employees m ON m.emp_id = e.manager_id WHERE e.salary > m.salary')).toBe(1);
    expect(await num(pg, 'SELECT count(*) FROM employees WHERE email IS NULL')).toBe(1);
    expect(await num(pg, 'SELECT count(*) FROM employees WHERE dept_id IS NULL')).toBe(1);
    expect(await num(pg, 'SELECT count(*) FROM (SELECT 1 FROM employees GROUP BY first_name, last_name HAVING count(*) > 1) d')).toBe(1);
    expect(await num(pg, "SELECT count(*) FROM departments d WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.dept_id = d.dept_id)")).toBe(1);
    expect(await num(pg, "SELECT count(*) FROM employees WHERE status = 'active'")).toBeGreaterThan(100);
    // every employee's history starts on/after hire, and all but one end at their current salary
    expect(await num(pg, 'SELECT count(*) FROM salary_history s JOIN employees e USING (emp_id) WHERE s.effective_from < e.hire_date')).toBe(0);
    expect(await num(pg, `
      SELECT count(*) FROM employees e
      JOIN LATERAL (SELECT salary FROM salary_history s WHERE s.emp_id = e.emp_id ORDER BY effective_from DESC LIMIT 1) h ON true
      WHERE h.salary <> e.salary`)).toBe(1);
  });

  it('analytics: ~5,000 events, funnel, late-arriving, duplicates, pre-signup and session-less events', async () => {
    const pg = dbs.analytics;
    const events = await num(pg, 'SELECT count(*) FROM events');
    expect(events).toBeGreaterThanOrEqual(4000);
    expect(events).toBeLessThanOrEqual(6500);
    expect(await num(pg, 'SELECT count(DISTINCT event_name) FROM events')).toBe(6);
    expect(await num(pg, "SELECT count(*) FROM users WHERE acquisition_channel = 'social'")).toBeGreaterThan(0);
    // late-arriving: a later event_id carries an event_ts more than 6 h older than the previous id's
    expect(await num(pg, `SELECT count(*) FROM (SELECT event_ts, lag(event_ts) OVER (ORDER BY event_id) AS prev FROM events) x WHERE event_ts < prev - interval '6 hours'`)).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) FROM (SELECT 1 FROM events GROUP BY user_id, event_name, event_ts, session_id, properties HAVING count(*) > 1) d')).toBeGreaterThan(10);
    expect(await num(pg, 'SELECT count(*) FROM events e JOIN users u USING (user_id) WHERE e.event_ts < u.signup_ts - interval \'1 hour\'')).toBeGreaterThan(0);
    expect(await num(pg, "SELECT count(*) FROM events WHERE session_id IS NULL AND event_name = 'purchase'")).toBeGreaterThan(0);
    expect(await num(pg, "SELECT count(*) FROM events WHERE properties ? 'page'")).toBeGreaterThan(1000);
    expect(await num(pg, 'SELECT count(*) FROM subscriptions WHERE cancelled_on IS NULL')).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) FROM subscriptions WHERE cancelled_on IS NOT NULL')).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) FROM subscriptions WHERE cancelled_on < started_on')).toBe(0);
  });

  it('sales: pipeline stages, NULL amounts, won deal without close date, a missing monthly target', async () => {
    const pg = dbs.sales;
    expect(await num(pg, 'SELECT count(*) FROM sales_reps')).toBe(18);
    expect(await num(pg, 'SELECT count(*) FROM deals')).toBeGreaterThanOrEqual(600);
    expect(await num(pg, 'SELECT count(DISTINCT stage) FROM deals')).toBe(5);
    expect(await num(pg, "SELECT count(*) FROM deals WHERE stage = 'lead' AND amount IS NULL")).toBeGreaterThan(0);
    expect(await num(pg, "SELECT count(*) FROM deals WHERE stage = 'won' AND closed_on IS NULL")).toBe(1);
    expect(await num(pg, "SELECT count(*) FROM deals WHERE stage IN ('lead', 'qualified', 'proposal') AND closed_on IS NOT NULL")).toBe(0);
    expect(await num(pg, 'SELECT count(*) FROM monthly_targets')).toBe(4 * 36 - 1);
    expect(await num(pg, 'SELECT count(*) FROM sales_reps r WHERE NOT EXISTS (SELECT 1 FROM deals d WHERE d.rep_id = r.rep_id)')).toBe(1);
    expect(await num(pg, "SELECT count(DISTINCT account_name) FROM deals WHERE account_name ILIKE 'contoso%'")).toBeGreaterThan(1);
  });

  it('logistics: late deliveries, undelivered, re-deliveries, overloaded routes, licence mismatches', async () => {
    const pg = dbs.logistics;
    expect(await num(pg, 'SELECT count(*) FROM depots')).toBe(6);
    const shipments = await num(pg, 'SELECT count(*) FROM shipments');
    expect(shipments).toBeGreaterThanOrEqual(1000);
    expect(await num(pg, 'SELECT count(*) FROM routes')).toBeGreaterThanOrEqual(300);
    expect(await num(pg, 'SELECT count(*) FROM shipments WHERE delivered_ts > promised_ts')).toBeGreaterThan(20);
    expect(await num(pg, 'SELECT count(*) FROM shipments WHERE delivered_ts IS NULL')).toBeGreaterThan(0);
    expect(await num(pg, "SELECT count(*) FROM shipments WHERE (status = 'delivered') <> (delivered_ts IS NOT NULL)")).toBe(0);
    expect(await num(pg, 'SELECT count(*) FROM (SELECT shipment_id FROM route_stops GROUP BY shipment_id HAVING count(*) > 1) x')).toBeGreaterThan(5);
    expect(await num(pg, `
      SELECT count(*) FROM (
        SELECT r.route_id FROM routes r JOIN vehicles v USING (vehicle_id)
        JOIN route_stops s USING (route_id) JOIN shipments sh USING (shipment_id)
        GROUP BY r.route_id, v.capacity_kg HAVING sum(sh.weight_kg) > v.capacity_kg) o`)).toBeGreaterThan(0);
    expect(await num(pg, `
      SELECT count(*) FROM routes r JOIN vehicles v USING (vehicle_id) JOIN drivers d USING (driver_id)
      WHERE d.licence_class = 'B' AND v.capacity_kg > 3500`)).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) FROM route_stops WHERE arrived_ts IS NULL')).toBeGreaterThan(0);
    expect(await num(pg, 'SELECT count(*) FROM routes r JOIN vehicles v USING (vehicle_id) JOIN drivers d USING (driver_id) WHERE v.depot_id <> d.depot_id')).toBe(0);
  });
});

describe('several datasets in one database', () => {
  it('all seven load together without name clashes', async () => {
    const pg = await createDb();
    try {
      await seed(pg, Object.keys(SCHEMA));
      const tables = await num(pg, "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'");
      expect(tables).toBe(Object.values(SCHEMA).reduce((n, t) => n + Object.keys(t).length, 0));
    } finally {
      await pg.close();
    }
  }, 60_000);

  it('rejects an unknown dataset key with the list of valid ones', async () => {
    const pg = await createDb();
    try {
      await expect(seed(pg, ['nope'])).rejects.toThrow(/Unknown dataset "nope".*ecommerce/);
    } finally {
      await pg.close();
    }
  });
});
