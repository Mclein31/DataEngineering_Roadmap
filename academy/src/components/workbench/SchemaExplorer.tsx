/** Tables and columns of a SQL session, read from information_schema. */
import { useCallback, useState } from 'react';
import type { SqlEngine } from '../../engines/types';
import { IconChevronRight, IconKey, IconTable } from './icons';
import { errorMessage } from './engines';

export interface SchemaColumn { name: string; type: string; nullable: boolean; pk: boolean }
export interface SchemaTable { name: string; kind: 'table' | 'view'; columns: SchemaColumn[] }

export const SCHEMA_SQL = `SELECT c.table_name, c.column_name, c.data_type, c.is_nullable,
  EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage k
      ON k.constraint_name = tc.constraint_name AND k.table_schema = tc.table_schema AND k.table_name = tc.table_name
    WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = c.table_schema
      AND tc.table_name = c.table_name AND k.column_name = c.column_name
  ) AS is_pk,
  t.table_type
FROM information_schema.columns c
JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
WHERE c.table_schema = 'public'
ORDER BY c.table_name, c.ordinal_position;`;

const TYPE_SHORT: Record<string, string> = {
  'character varying': 'varchar',
  'timestamp with time zone': 'timestamptz',
  'timestamp without time zone': 'timestamp',
  'double precision': 'float8',
  'time without time zone': 'time',
  character: 'char',
};

export function parseSchemaRows(rows: unknown[][]): SchemaTable[] {
  const map = new Map<string, SchemaTable>();
  for (const r of rows) {
    const [table, column, type, nullable, pk, tableType] = r as [string, string, string, string, unknown, string];
    let t = map.get(table);
    if (!t) {
      t = { name: table, kind: String(tableType).toUpperCase() === 'VIEW' ? 'view' : 'table', columns: [] };
      map.set(table, t);
    }
    t.columns.push({ name: column, type: TYPE_SHORT[type] ?? type, nullable: nullable === 'YES', pk: pk === true || pk === 't' || pk === 'true' });
  }
  return [...map.values()];
}

/** Completion schema for the SQL editor: table -> columns. */
export function completionSchema(tables: SchemaTable[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of tables) out[t.name] = t.columns.map((c) => c.name);
  return out;
}

export function useSqlSchema() {
  const [tables, setTables] = useState<SchemaTable[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async (engine: SqlEngine, key: string) => {
    setLoading(true);
    try {
      const res = await engine.run(key, SCHEMA_SQL);
      if (res.error) throw new Error(res.error);
      setTables(parseSchemaRows(res.results[res.results.length - 1]?.rows ?? []));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);
  const clear = useCallback(() => {
    setTables(null);
    setError(null);
  }, []);
  return { tables, error, loading, refresh, clear };
}

export function SchemaExplorer({
  tables,
  loading,
  error,
  emptyLabel = 'No tables yet. Create one with CREATE TABLE.',
  onInsert,
  onPreview,
  defaultOpen = false,
}: {
  tables: SchemaTable[] | null;
  loading?: boolean;
  error?: string | null;
  emptyLabel?: string;
  /** Clicking a column or table name inserts it into the editor. */
  onInsert?: (text: string) => void;
  /** Shows a "Preview" action that runs SELECT * … LIMIT on the table. */
  onPreview?: (table: string) => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (error) return <p className="wb-schema-msg wb-schema-msg--error">Could not read the schema: {error}</p>;
  if (!tables) return <p className="wb-schema-msg">{loading ? 'Reading tables…' : 'Tables appear once the database is running.'}</p>;
  if (tables.length === 0) return <p className="wb-schema-msg">{emptyLabel}</p>;

  return (
    <ul className="wb-schema" aria-busy={loading || undefined}>
      {tables.map((t) => {
        const isOpen = open[t.name] ?? defaultOpen;
        return (
          <li key={t.name} className="wb-schema-table">
            <div className="wb-schema-head">
              <button
                type="button"
                className="wb-schema-toggle"
                aria-expanded={isOpen}
                onClick={() => setOpen((o) => ({ ...o, [t.name]: !isOpen }))}
              >
                <IconChevronRight className="wb-chevron" size={14} />
                <IconTable size={14} className="wb-schema-icon" />
                <span className="wb-schema-name">{t.name}</span>
                {t.kind === 'view' && <span className="wb-schema-kind">view</span>}
                <span className="wb-schema-count tabular">{t.columns.length}</span>
              </button>
              {(onPreview || onInsert) && (
                <span className="wb-schema-actions">
                  {onPreview && (
                    <button type="button" className="wb-schema-action" onClick={() => onPreview(t.name)} aria-label={`Preview rows of ${t.name}`}>
                      Preview
                    </button>
                  )}
                  {onInsert && (
                    <button type="button" className="wb-schema-action" onClick={() => onInsert(t.name)} aria-label={`Insert ${t.name} into the editor`}>
                      Insert
                    </button>
                  )}
                </span>
              )}
            </div>
            {isOpen && (
              <ul className="wb-schema-cols">
                {t.columns.map((c) => (
                  <li key={c.name}>
                    {onInsert ? (
                      <button type="button" className="wb-schema-col" onClick={() => onInsert(c.name)} title={`Insert ${c.name}`}>
                        <ColumnBody c={c} />
                      </button>
                    ) : (
                      <span className="wb-schema-col">
                        <ColumnBody c={c} />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ColumnBody({ c }: { c: SchemaColumn }) {
  return (
    <>
      <span className="wb-col-name">
        {c.pk && <IconKey size={12} className="wb-col-pk" />}
        {c.name}
        {c.pk && <span className="sr-only"> (primary key)</span>}
      </span>
      <span className="wb-col-type">
        {c.type}
        {!c.nullable && !c.pk ? ' not null' : ''}
      </span>
    </>
  );
}
