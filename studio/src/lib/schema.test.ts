import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isMissingSchema, stripMissing, OPTIONAL } from './schema';

describe('isMissingSchema', () => {
  it('recognizes a missing table (PostgREST and Postgres codes)', () => {
    expect(isMissingSchema({ code: 'PGRST205' })).toBe(true);
    expect(isMissingSchema({ code: '42P01' })).toBe(true);
  });
  it('recognizes a missing column', () => {
    expect(isMissingSchema({ code: '42703' })).toBe(true);
    expect(isMissingSchema({ code: 'PGRST204' })).toBe(true);
    expect(isMissingSchema({ message: "Could not find the 'format' column of 'marketing_publications' in the schema cache" })).toBe(true);
  });
  it('does not treat permission or network errors as missing schema', () => {
    expect(isMissingSchema({ message: 'permission denied' })).toBe(false);
    expect(isMissingSchema({ code: '42501', message: 'new row violates row-level security policy' })).toBe(false);
    expect(isMissingSchema({ message: 'Failed to fetch' })).toBe(false);
  });
});

describe('stripMissing', () => {
  it('removes columns the database does not have yet', () => {
    expect(stripMissing({ title: 'a', format: 'feed' }, ['format'])).toEqual({ title: 'a' });
  });
  it('keeps the row untouched when nothing is missing', () => {
    const row = { title: 'a' };
    expect(stripMissing(row, [])).toBe(row);
  });
});

describe('phase 1 migration', () => {
  const migration = readFileSync(new URL('../../supabase/migrations/001-fase1.sql', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
  it('is also part of the full install script, verbatim', () => {
    expect(schema).toContain(migration.trim());
  });
  it('covers every optional table and column of phase 1', () => {
    for (const o of OPTIONAL.filter((x) => x.phase === 1)) {
      if (o.column) expect(migration).toContain(`add column if not exists ${o.column}`);
      else expect(migration).toContain(`create table if not exists public.${o.table}`);
    }
  });
  it('never drops or truncates data', () => {
    expect(migration).not.toMatch(/drop\s+table|truncate|delete\s+from|drop\s+column/i);
  });
});

describe('pendingPhases', () => {
  it('lists the phase whose table or column is missing', async () => {
    const { pendingPhases } = await import('./schema');
    expect(pendingPhases({ missingTables: [], missingColumns: {} })).toEqual([]);
    expect(pendingPhases({ missingTables: ['leads'], missingColumns: {} })).toEqual([1]);
    expect(pendingPhases({ missingTables: [], missingColumns: { marketing_publications: ['format'] } })).toEqual([1]);
  });
});

describe('phase 3 migration', () => {
  const migration = readFileSync(new URL('../../supabase/migrations/002-fase3.sql', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
  it('is also part of the full install script, verbatim', () => {
    expect(schema).toContain(migration.trim());
  });
  it('covers every optional table and column of phase 3', () => {
    const p3 = OPTIONAL.filter((x) => (x.phase as number) === 3);
    expect(p3.length).toBe(5);
    for (const o of p3) {
      if (o.column) expect(migration).toContain(`add column if not exists ${o.column}`);
      else expect(migration).toContain(`create table if not exists public.${o.table}`);
    }
  });
  it('never drops or truncates data', () => {
    expect(migration).not.toMatch(/drop\s+table|truncate|delete\s+from|drop\s+column/i);
  });
  it('turns on row level security for both new tables', () => {
    expect(migration).toContain('alter table public.workspace_settings enable row level security');
    expect(migration).toContain('alter table public.prospect_searches enable row level security');
  });
  it('pendingPhases points at phase 3', async () => {
    const { pendingPhases } = await import('./schema');
    expect(pendingPhases({ missingTables: ['prospect_searches'], missingColumns: { leads: ['next_contact'] } } as never)).toEqual([3]);
  });
});
