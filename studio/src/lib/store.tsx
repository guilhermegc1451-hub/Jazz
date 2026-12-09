import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { Backend } from './backend/types';
import { WORKSPACE_TABLES, type BaseRow, type NewRow, type TableMap, type TableName, type WorkspaceId } from './types';
import { validate } from './validation';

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
        await Promise.all(
          WORKSPACE_TABLES[ws].map(async (t) => {
            (next as Record<TableName, unknown[]>)[t] = await backend.list(t, ws);
          }),
        );
        if (!alive) return;
        cache.current[ws] = next;
        setData(next);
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
      const full = { ...row, id: crypto.randomUUID(), workspace_id: target, created_at: now, updated_at: now } as unknown as TableMap[K];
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
        const saved = await backend.update(table, id, patch as Partial<TableMap[K]>);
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
    () => ({ backend, ws, data, loading, error, reload: () => setNonce((n) => n + 1), create, update, remove, upload }),
    [backend, ws, data, loading, error, create, update, remove, upload],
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
