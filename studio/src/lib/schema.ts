import type { TableName } from './types';

/**
 * Tables and columns added after the first install. When the owner has not run
 * a phase's migration yet, the app keeps working and only hides that feature.
 */
export const OPTIONAL: { table: TableName; column?: string; phase: 1 | 3 }[] = [
  { table: 'leads', phase: 1 },
  { table: 'marketing_publications', column: 'format', phase: 1 },
  { table: 'leads', column: 'city', phase: 3 },
  { table: 'leads', column: 'next_contact', phase: 3 },
  { table: 'leads', column: 'osm_ref', phase: 3 },
  { table: 'workspace_settings', phase: 3 },
  { table: 'prospect_searches', phase: 3 },
];

export interface SchemaState {
  missingTables: TableName[];
  missingColumns: Partial<Record<TableName, string[]>>;
}
export const FULL_SCHEMA: SchemaState = { missingTables: [], missingColumns: {} };

/** PostgREST / Postgres answers that mean "this table or column does not exist". */
export function isMissingSchema(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  if (e.code && ['PGRST205', '42P01', 'PGRST204', '42703'].includes(e.code)) return true;
  return /could not find the .* (table|column)|could not find the table|relation .* does not exist|column .* does not exist/i.test(e.message || '');
}

export function stripMissing<T extends object>(row: T, missing: string[] | undefined): T {
  if (!missing?.length || !missing.some((c) => c in row)) return row;
  const out = { ...row } as Record<string, unknown>;
  for (const c of missing) delete out[c];
  return out as T;
}

/** Phases whose migration has not run yet. */
export function pendingPhases(s: SchemaState): number[] {
  const phases = new Set<number>();
  for (const o of OPTIONAL) {
    const missing = o.column ? s.missingColumns[o.table]?.includes(o.column) : s.missingTables.includes(o.table);
    if (missing) phases.add(o.phase);
  }
  return [...phases].sort();
}
