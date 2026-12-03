# Practice datasets (contract)

Seeded into in-browser PostgreSQL (PGlite) by `src/engines/sql/datasets/`.
Each dataset lives in its own **schema-less** set of tables (public schema) and is
loaded only when an exercise lists its key in `datasets`. Keys and tables below are
fixed so curriculum writers can rely on them. Row counts are approximate targets;
data is deterministic (no random()), realistic, and includes edge cases
(NULLs, duplicates-to-find, late/out-of-order rows, mixed-case text, refunds).

| key | tables (columns) |
|---|---|
| `ecommerce` | customers(customer_id PK, first_name, last_name, email, country, city, signup_date date, segment) ~200; products(product_id PK, sku, name, category, unit_price numeric(10,2), active bool) ~60; orders(order_id PK, customer_id FK, order_ts timestamptz, status ['placed','shipped','delivered','cancelled','returned'], channel) ~1200; order_items(order_id FK, line_no, product_id FK, quantity int, unit_price numeric(10,2), discount numeric(4,2), PK(order_id,line_no)) ~3000; payments(payment_id PK, order_id FK, paid_ts timestamptz, method, amount numeric(10,2)) |
| `banking` | branches(branch_id PK, name, city); accounts(account_id PK, customer_name, branch_id FK, account_type ['checking','savings','loan'], opened_on date, status); transactions(txn_id PK, account_id FK, txn_ts timestamptz, txn_type ['deposit','withdrawal','transfer_in','transfer_out','fee','interest'], amount numeric(12,2), balance_after numeric(12,2), counterparty) ~2500 |
| `inventory` | warehouses(warehouse_id PK, code, city); suppliers(supplier_id PK, name, country, lead_time_days); items(item_id PK, sku, name, category, supplier_id FK, reorder_point int); stock_levels(warehouse_id FK, item_id FK, on_hand int, updated_at timestamptz, PK(warehouse_id,item_id)); stock_movements(movement_id PK, warehouse_id FK, item_id FK, moved_at timestamptz, movement_type ['receipt','shipment','adjustment','transfer'], quantity int) |
| `employees` | departments(dept_id PK, name, location); employees(emp_id PK, first_name, last_name, email, dept_id FK, manager_id FK->employees NULLABLE, job_title, hire_date date, salary numeric(10,2), status); salary_history(emp_id FK, effective_from date, salary numeric(10,2), PK(emp_id,effective_from)) ~150 employees, 4+ management levels |
| `analytics` | users(user_id PK, signup_ts timestamptz, country, device, acquisition_channel); events(event_id PK, user_id FK, event_ts timestamptz, event_name ['page_view','add_to_cart','checkout','purchase','signup','login'], session_id, properties jsonb) ~5000; subscriptions(sub_id PK, user_id FK, plan, started_on date, cancelled_on date NULLABLE, mrr numeric(8,2)) |
| `sales` | regions(region_id PK, name); sales_reps(rep_id PK, name, region_id FK, quota numeric(12,2)); deals(deal_id PK, rep_id FK, account_name, stage ['lead','qualified','proposal','won','lost'], amount numeric(12,2), created_on date, closed_on date NULLABLE); monthly_targets(region_id FK, month date, target numeric(12,2), PK(region_id,month)) |
| `logistics` | depots(depot_id PK, name, city, lat, lon); vehicles(vehicle_id PK, plate, depot_id FK, capacity_kg int); drivers(driver_id PK, name, depot_id FK, licence_class); shipments(shipment_id PK, origin_depot FK, destination_city, weight_kg numeric, created_ts timestamptz, promised_ts timestamptz, delivered_ts timestamptz NULLABLE, status); routes(route_id PK, vehicle_id FK, driver_id FK, route_date date); route_stops(route_id FK, stop_no int, shipment_id FK, arrived_ts timestamptz NULLABLE, PK(route_id,stop_no)) |

A blank database (no datasets) is available for CREATE TABLE / normalization work.
