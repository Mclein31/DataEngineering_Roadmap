/**
 * Dataset catalogue (metadata only). Kept separate from the generators so the UI can list
 * datasets without pulling the generator code into the main bundle — the generators only
 * live in the SQL worker chunk. Keys and tables follow docs/DATASETS.md exactly.
 */
import type { DatasetInfo } from '../types';

export const datasetCatalog: DatasetInfo[] = [
  {
    key: 'ecommerce',
    title: 'E-commerce shop',
    description:
      'An online shop, 2024–2026: ~200 customers, 61 products, 1,200 orders with ~2,600 line items, and payments including split payments and refunds. ' +
      'Data-quality traps: NULL emails, duplicate customers that differ only in letter case or whitespace, a few lower-case city names, orders without payments and two underpayments.',
    tables: ['customers', 'products', 'orders', 'order_items', 'payments'],
  },
  {
    key: 'banking',
    title: 'Retail bank ledger',
    description:
      'Eight branches, ~150 checking/savings/loan accounts and ~2,500 signed transactions with a running balance_after (EUR). ' +
      'Includes overdrafts with fees, internal transfer pairs, two double-posted transactions, back-dated (late-posted) rows and one broken running balance to find.',
    tables: ['branches', 'accounts', 'transactions'],
  },
  {
    key: 'inventory',
    title: 'Warehouse inventory',
    description:
      'Five warehouses, 12 suppliers, 78 items, current stock levels and ~1,800 signed stock movements (receipts, shipments, adjustments, transfers). ' +
      'Stock levels mostly reconcile with movements — a few deliberately do not, one is negative, and one item has no supplier.',
    tables: ['warehouses', 'suppliers', 'items', 'stock_levels', 'stock_movements'],
  },
  {
    key: 'employees',
    title: 'Company org chart',
    description:
      '9 departments (one empty), ~150 employees in a 5-level management hierarchy (CEO → VPs → managers → team leads → individual contributors) and their salary history. ' +
      'Good for self-joins and recursive CTEs. Includes a contractor without a department, a NULL email, two different people with the same name and an employee paid more than their manager.',
    tables: ['departments', 'employees', 'salary_history'],
  },
  {
    key: 'analytics',
    title: 'Product analytics events',
    description:
      '~600 app users, ~5,000 behavioural events (page_view → add_to_cart → checkout → purchase funnel, JSONB properties) and subscriptions with MRR. ' +
      'Includes late-arriving offline events, double-fired duplicates, events stamped before signup, server-side events without a session and upgrade/cancel histories.',
    tables: ['users', 'events', 'subscriptions'],
  },
  {
    key: 'sales',
    title: 'B2B sales pipeline',
    description:
      'Four regions, 18 sales reps with quotas, ~650 deals moving through lead → qualified → proposal → won/lost, and monthly regional targets for 2024–2026. ' +
      'Includes NULL amounts on early leads, inconsistent account-name spelling, a won deal without a close date and one missing monthly target.',
    tables: ['regions', 'sales_reps', 'deals', 'monthly_targets'],
  },
  {
    key: 'logistics',
    title: 'Parcel logistics network',
    description:
      'Six European depots with coordinates, vans and trucks, drivers with licence classes, ~1,200 shipments with promised vs delivered times, and ~330 delivery routes with their stops. ' +
      'Includes late deliveries, failed first attempts that were re-delivered, overloaded routes and drivers whose licence does not match the vehicle.',
    tables: ['depots', 'vehicles', 'drivers', 'shipments', 'routes', 'route_stops'],
  },
];

export const DATASET_KEYS = datasetCatalog.map((d) => d.key);
