import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { Backend } from './backend/types';
import { WORKSPACE_TABLES, type BaseRow, type NewRow, type TableMap, type TableName, type WorkspaceId } from './types';
import { validate } from './validation';
import { MissingSchemaError } from './backend/types';
import { FULL_SCHEMA, OPTIONAL, stripMissing, type SchemaState } from './schema';

export type WorkspaceData = { [K in TableName]: TableMap[K][] };
const EMPTY: WorkspaceData = {
  marketing_publications: [],
  marketing_stories: [],
  marketing_media: [],
  marketing_ideas: [],
  marketing_calendar: [],
  instagram_profiles: [],
  customers: [],
  website_products: [],
  pricing_entries: [],
  sales: [],
  payments: [],
  projects: [],
  expenses: [],
  leads: [],
  workspace_settings: [],
  prospect_searches: [],
};

export const NOUN: Record<TableName, [string, 'm' | 'f']> = {
  marketing_publications: ['Publicação', 'f'],
  marketing_stories: ['Story', 'm'],
  marketing_media: ['Mídia', 'f'],
  marketing_ideas: ['Ideia', 'f'],
  marketing_calendar: ['Nota do calendário', 'f'],
  instagram_profiles: ['Perfil', 'm'],
  customers: ['Cliente', 'm'],
  website_products: ['Site', 'm'],
  pricing_entries: ['Preço', 'm'],
  sales: ['Venda', 'f'],
  payments: ['Pagamento', 'm'],
  projects: ['Projeto', 'm'],
  expenses: ['Despesa', 'f'],
  leads: ['Lead', 'm'],
  workspace_settings: ['Ajuste', 'm'],
  prospect_searches: ['Busca', 'f'],
};
const verb = (t: TableName, m: string, f: string) => `${NOUN[t][0]} ${NOUN[t][1] === 'f' ? f : m}`;

interface Opts {
  silent?: boolean;
}

interface Store {
  backend: Backend;
  ws: WorkspaceId;
  data: WorkspaceData;
  loading: boolean;
  error: string | null;
  /** Tables/columns whose migration has not run yet (their features hide). */
  schema: SchemaState;
  reload: () => void;
  create<K extends TableName>(table: K, row: NewRow<TableMap[K]>, opts?: Opts): Promise<TableMap[K]>;
  update<K extends TableName>(table: K, id: string, patch: Partial<NewRow<TableMap[K]>>, opts?: Opts): Promise<TableMap[K]>;
  remove(table: TableName, id: string, opts?: Opts & { files?: (string | null | undefined)[] }): Promise<void>;
  upload(file: File | Blob, name?: string): Promise<string>;
}

const Ctx = createContext<Store | null>(null);

export function DataProvider({ backend, ws, children }: { backend: Backend; ws: WorkspaceId; children: ReactNode }) {
  // One in-memory cache per workspace: switching is instant and data never mixes.
  const cache = useRef<Partial<Record<WorkspaceId, WorkspaceData>>>({});
  const [data, setData] = useState<WorkspaceData>(cache.current[ws] ?? EMPTY);
  const [loading, setLoading] = useState(!cache.current[ws]);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  // The database is the same for both workspaces, so this is shared.
  const [schema, setSchema] = useState<SchemaState>(FULL_SCHEMA);
  const schemaRef = useRef(schema);
  schemaRef.current = schema;
  const wsRef = useRef(ws);
  wsRef.current = ws;

  useEffect(() => {
    let alive = true;
    const cached = cache.current[ws];
    setData(cached ?? EMPTY);
    setLoading(!cached);
    setError(null);
    (async () => {
      try {
        const next = { ...EMPTY } as WorkspaceData;
        const missingTables: TableName[] = [];
        const missingColumns: SchemaState['missingColumns'] = {};
        const optional = OPTIONAL.filter((o) => WORKSPACE_TABLES[ws].includes(o.table));
        await Promise.all([
          ...WORKSPACE_TABLES[ws].map(async (t) => {
            try {
              (next as Record<TableName, unknown[]>)[t] = await backend.list(t, ws);
            } catch (e) {
              // A table from a migration that has not run yet: hide the feature, keep the app working.
              if (!(e instanceof MissingSchemaError) || !optional.some((o) => o.table === t && !o.column)) throw e;
              missingTables.push(t);
            }
          }),
          ...optional
            .filter((o) => o.column && backend.probeColumn)
            .map(async (o) => {
              if (!(await backend.probeColumn!(o.table, o.column!))) (missingColumns[o.table] ??= []).push(o.column!);
            }),
        ]);
        if (!alive) return;
        cache.current[ws] = next;
        setData(next);
        setSchema((prev) => {
          const own = new Set<TableName>(WORKSPACE_TABLES[ws]);
          const cols = Object.fromEntries(Object.entries(prev.missingColumns).filter(([t]) => !own.has(t as TableName)));
          return {
            missingTables: [...prev.missingTables.filter((t) => !own.has(t)), ...missingTables],
            missingColumns: { ...cols, ...missingColumns },
          };
        });
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [backend, ws, nonce]);

  const mutate = useCallback(<K extends TableName>(target: WorkspaceId, table: K, fn: (rows: TableMap[K][]) => TableMap[K][]) => {
    const base = cache.current[target] ?? EMPTY;
    const next = { ...base, [table]: fn(base[table] as TableMap[K][]) } as WorkspaceData;
    cache.current[target] = next;
    if (wsRef.current === target) setData(next);
  }, []);

  // Live updates: what another person changes shows up here without reloading.
  // Realtime events when available, plus a refresh when the tab regains focus
  // and a slow poll as a safety net.
  useEffect(() => {
    if (backend.kind !== 'supabase') return;
    let alive = true;
    const pending = new Set<TableName>();
    let timer: number | undefined;
    const flush = () => {
      timer = undefined;
      const tables = [...pending];
      pending.clear();
      for (const t of tables)
        backend
          .list(t, ws)
          .then((rows) => alive && mutate(ws, t, () => rows))
          .catch(() => undefined);
    };
    const refresh = (t: TableName) => {
      pending.add(t);
      if (timer === undefined) timer = window.setTimeout(flush, 250);
    };
    const refreshAll = () => WORKSPACE_TABLES[ws].filter((t) => !schema.missingTables.includes(t)).forEach(refresh);
    let last = Date.now();
    const onFocus = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 5000) return;
      last = Date.now();
      refreshAll();
    };
    const poll = window.setInterval(() => document.visibilityState === 'visible' && refreshAll(), 60_000);
    const unsubscribe = backend.subscribe?.(ws, refresh, schema.missingTables);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearInterval(poll);
      unsubscribe?.();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
    // Resubscribe only when the set of missing tables changes.
  }, [backend, ws, mutate, schema.missingTables.join()]);

  const create = useCallback(
    async <K extends TableName>(table: K, row: NewRow<TableMap[K]>, opts?: Opts) => {
      const target = wsRef.current;
      if (!WORKSPACE_TABLES[target].includes(table)) throw new Error('Tabela não pertence a este workspace.');
      const err = validate(table, row as Partial<TableMap[K]>);
      if (err) {
        toast.error(err);
        throw new Error(err);
      }
      const now = new Date().toISOString();
      const full = stripMissing(
        { ...row, id: crypto.randomUUID(), workspace_id: target, created_at: now, updated_at: now } as unknown as TableMap[K],
        schemaRef.current.missingColumns[table],
      );
      try {
        const saved = await backend.insert(table, full);
        mutate(target, table, (rows) => [...rows, saved]);
        if (!opts?.silent) toast.success(verb(table, 'criado', 'criada'));
        return saved;
      } catch (e) {
        toast.error(`Não foi possível salvar: ${(e as Error).message}`);
        throw e;
      }
    },
    [backend, mutate],
  );

  const update = useCallback(
    async <K extends TableName>(table: K, id: string, patch: Partial<NewRow<TableMap[K]>>, opts?: Opts) => {
      const target = wsRef.current;
      const err = validate(table, patch as Partial<TableMap[K]>);
      if (err) {
        toast.error(err);
        throw new Error(err);
      }
      try {
        const saved = await backend.update(table, id, stripMissing(patch as Partial<TableMap[K]>, schemaRef.current.missingColumns[table]));
        mutate(target, table, (rows) => rows.map((r) => ((r as BaseRow).id === id ? saved : r)));
        if (!opts?.silent) toast.success(verb(table, 'atualizado', 'atualizada'));
        return saved;
      } catch (e) {
        toast.error(`Não foi possível atualizar: ${(e as Error).message}`);
        throw e;
      }
    },
    [backend, mutate],
  );

  const remove = useCallback(
    async (table: TableName, id: string, opts?: Opts & { files?: (string | null | undefined)[] }) => {
      const target = wsRef.current;
      try {
        await backend.remove(table, id);
        mutate(target, table, (rows) => rows.filter((r) => (r as BaseRow).id !== id));
        for (const f of opts?.files || []) if (f) await backend.removeFile(f).catch(() => undefined);
        if (!opts?.silent) toast.success(verb(table, 'excluído', 'excluída'));
      } catch (e) {
        toast.error(`Não foi possível excluir: ${(e as Error).message}`);
        throw e;
      }
    },
    [backend, mutate],
  );

  const upload = useCallback(
    async (file: File | Blob, name?: string) => {
      const fname = name || (file as File).name || 'imagem.jpg';
      if (file.type && !file.type.startsWith('image/')) {
        const m = `“${fname}” não é uma imagem.`;
        toast.error(m);
        throw new Error(m);
      }
      if (file.size > 25 * 1024 * 1024) {
        const m = `“${fname}” excede 25 MB.`;
        toast.error(m);
        throw new Error(m);
      }
      try {
        return await backend.upload(wsRef.current, file, fname);
      } catch (e) {
        toast.error(`Erro no upload: ${(e as Error).message}`);
        throw e;
      }
    },
    [backend],
  );

  const value = useMemo<Store>(
    () => ({ backend, ws, data, loading, error, schema, reload: () => setNonce((n) => n + 1), create, update, remove, upload }),
    [backend, ws, data, loading, error, schema, create, update, remove, upload],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside DataProvider');
  return s;
}

/** Helper for forms: run an async action, swallow the (already toasted) error, return success. */
export async function attempt(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch {
    return false;
  }
}
