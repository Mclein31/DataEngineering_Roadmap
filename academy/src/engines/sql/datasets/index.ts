/**
 * Dataset registry: key -> SQL builder (DDL + deterministic INSERTs). Keys and tables follow
 * docs/DATASETS.md; the UI-facing metadata lives in ../catalog.ts so it stays out of the main bundle.
 * The generated SQL is cached per key, so a dataset is only generated once per worker.
 */
import { buildAnalytics } from './analytics';
import { buildBanking } from './banking';
import { buildEcommerce } from './ecommerce';
import { buildEmployees } from './employees';
import { buildInventory } from './inventory';
import { buildLogistics } from './logistics';
import { buildSales } from './sales';

export const DATASET_BUILDERS: Record<string, () => string> = {
  ecommerce: buildEcommerce,
  banking: buildBanking,
  inventory: buildInventory,
  employees: buildEmployees,
  analytics: buildAnalytics,
  sales: buildSales,
  logistics: buildLogistics,
};

const cache = new Map<string, string>();

/** The seed SQL for one dataset. Throws a learner-readable error for an unknown key. */
export function buildDataset(key: string): string {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const build = DATASET_BUILDERS[key];
  if (!build) throw new Error(`Unknown dataset "${key}". Available datasets: ${Object.keys(DATASET_BUILDERS).join(', ')}.`);
  const sql = build();
  cache.set(key, sql);
  return sql;
}

export { buildAnalytics, buildBanking, buildEcommerce, buildEmployees, buildInventory, buildLogistics, buildSales };
