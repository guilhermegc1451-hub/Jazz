import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseBackend } from './supabase';
import { MissingSchemaError } from './types';

/** A client whose every table query answers with the given PostgREST error. */
function failing(error: { code: string; message: string }) {
  const q = { select: () => q, eq: () => q, limit: async () => ({ data: null, error }) };
  return { from: () => q } as unknown as SupabaseClient;
}
function backend(error: { code: string; message: string }) {
  const b = new SupabaseBackend(failing(error));
  (b as unknown as { wsIds: Record<string, string> }).wsIds = { personal: 'ws-1', madeireira: 'ws-2' };
  return b;
}

describe('SupabaseBackend.list on a database without the table', () => {
  it('raises MissingSchemaError naming the table', async () => {
    const e = await backend({ code: 'PGRST205', message: "Could not find the table 'public.leads' in the schema cache" })
      .list('leads', 'personal')
      .catch((x) => x);
    expect(e).toBeInstanceOf(MissingSchemaError);
    expect(e.table).toBe('leads');
  });
  it('keeps the actionable message for a database that was never set up', async () => {
    const e = await backend({ code: 'PGRST205', message: "Could not find the table 'public.customers' in the schema cache" })
      .list('customers', 'personal')
      .catch((x) => x);
    expect(e.message).toMatch(/schema\.sql/);
  });
});
