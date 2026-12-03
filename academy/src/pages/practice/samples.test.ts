import { describe, expect, it, vi } from 'vitest';
import { createShell } from '../../engines/cli';
import { csvToSql, parseCsv } from '../../components/workbench/csv';
import {
  CLI_HOME_FILES,
  CLI_SETUP_COMMANDS,
  CLI_SUGGESTIONS,
  PIPELINE_FILES,
  PYTHON_SAMPLE_FILES,
  eventsJson,
  ordersCsv,
  sampleCustomers,
} from './samples';
import { hideSetup } from './cliHome';

describe('practice sample data', () => {
  it('orders.csv is a realistic 50–200 row extract with the documented flaws', () => {
    const grid = parseCsv(ordersCsv);
    const [header, ...rows] = grid;
    expect(header).toEqual(['order_id', 'order_date', 'customer_id', 'customer_email', 'country', 'product', 'category', 'quantity', 'unit_price', 'status', 'channel']);
    expect(rows.length).toBeGreaterThanOrEqual(50);
    expect(rows.length).toBeLessThanOrEqual(200);
    expect(rows.every((r) => r.length === header.length)).toBe(true);
    const ids = rows.map((r) => r[0]);
    expect(new Set(ids).size).toBeLessThan(ids.length); // duplicates to remove
    expect(rows.some((r) => r[8] === '')).toBe(true); // missing prices
    expect(rows.some((r) => r[4] !== r[4].trim() || r[4] === r[4].toLowerCase())).toBe(true); // messy countries
  });

  it('is deterministic', async () => {
    vi.resetModules();
    const again = await import('./samples');
    expect(again.ordersCsv).toBe(ordersCsv);
    expect(again.eventsJson).toBe(eventsJson);
  });

  it('events.json and the API pages are valid JSON with pagination that ends', () => {
    const events = JSON.parse(eventsJson) as { event_id: string }[];
    expect(events.length).toBeGreaterThanOrEqual(50);
    expect(events.length).toBeLessThanOrEqual(200);
    expect(new Set(events.map((e) => e.event_id)).size).toBeLessThan(events.length);
    const p1 = JSON.parse(PYTHON_SAMPLE_FILES['api/customers_page1.json']);
    const p2 = JSON.parse(PYTHON_SAMPLE_FILES['api/customers_page2.json']);
    expect(p1.pagination.next_page).toBe(2);
    expect(p2.pagination.next_page).toBeNull();
    expect(p1.data.length + p2.data.length).toBe(sampleCustomers.length);
    expect(PIPELINE_FILES['raw/orders.csv']).toBe(ordersCsv);
  });

  it('orders.csv loads into PostgreSQL statements with sensible types', () => {
    const plan = csvToSql(ordersCsv, 'orders');
    const types = Object.fromEntries(plan.columns.map((c) => [c.name, c.type]));
    expect(types.order_id).toBe('bigint');
    expect(types.order_date).toBe('date');
    expect(types.unit_price).toBe('numeric');
    expect(types.country).toBe('text');
    expect(plan.skipped).toBe(0);
    expect(plan.sql).toMatch(/^DROP TABLE IF EXISTS orders;/);
  });
});

describe('CLI playground home', () => {
  it('builds the sample repo with history and hides the setup commands', () => {
    const raw = createShell(CLI_HOME_FILES);
    for (const c of CLI_SETUP_COMMANDS) {
      const r = raw.exec(c);
      expect(r.exitCode, `${c}\n${r.output}`).toBe(0);
    }
    const shell = hideSetup(raw);
    expect(shell.cwd).toBe('/home/learner');
    expect(shell.history).toEqual([]);
    expect(shell.transcript).toBe('');
    const log = shell.exec('cd projects/etl-pipeline && git log --oneline');
    expect(log.exitCode).toBe(0);
    expect(log.output).toContain('Add daily revenue model and run script');
    expect(log.output).toContain('Initial pipeline skeleton');
    expect(shell.history).toEqual(['cd projects/etl-pipeline && git log --oneline']);
    expect(shell.exec('git status').output).not.toMatch(/fatal/);
  });

  it('every suggested command runs without an error', () => {
    for (const s of CLI_SUGGESTIONS) {
      const raw = createShell(CLI_HOME_FILES);
      CLI_SETUP_COMMANDS.forEach((c) => raw.exec(c));
      const r = raw.exec(s.command);
      expect(r.exitCode, `${s.command}\n${r.output}`).toBe(0);
      expect(r.output.trim().length, s.command).toBeGreaterThan(0);
    }
  });
});
