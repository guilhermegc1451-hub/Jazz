import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { TableMap, TableName, WorkspaceId } from '../types';
import { BackendError, type Backend } from './types';
import { supabaseConfig } from './config';

const BUCKET = 'media';

/**
 * Supabase persistence. Rows carry the workspace *slug* in the UI; in Postgres
 * each row stores the workspace uuid. The mapping is resolved once after login
 * through the `ensure_workspaces()` RPC (see supabase/schema.sql), and every
 * query is additionally protected by Row Level Security.
 */
export class SupabaseBackend implements Backend {
  readonly kind = 'supabase' as const;
  private wsIds: Record<WorkspaceId, string> | null = null;
  private urls = new Map<string, { url: string; exp: number }>();

  constructor(public readonly client: SupabaseClient) {}

  async init() {
    const { data, error } = await this.client.rpc('ensure_workspaces');
    if (error) throw new BackendError(`Falha ao preparar workspaces: ${error.message}`);
    const map = {} as Record<WorkspaceId, string>;
    for (const w of data as { id: string; slug: WorkspaceId }[]) map[w.slug] = w.id;
    if (!map.madeireira || !map.personal) throw new BackendError('Workspaces não encontrados no Supabase.');
    this.wsIds = map;
  }

  private uuid(ws: WorkspaceId) {
    if (!this.wsIds) throw new BackendError('Backend não inicializado.');
    return this.wsIds[ws];
  }
  private slug(uuid: string): WorkspaceId {
    const e = Object.entries(this.wsIds || {}).find(([, v]) => v === uuid);
    if (!e) throw new BackendError('Workspace desconhecido.');
    return e[0] as WorkspaceId;
  }
  private toUi<T extends { workspace_id: string }>(row: T): T {
    return { ...row, workspace_id: this.slug(row.workspace_id) };
  }

  async list<K extends TableName>(table: K, ws: WorkspaceId) {
    const { data, error } = await this.client.from(table).select('*').eq('workspace_id', this.uuid(ws)).limit(10000);
    if (error) throw new BackendError(error.message);
    return (data || []).map((r) => this.toUi(r)) as TableMap[K][];
  }
  async insert<K extends TableName>(table: K, row: TableMap[K]) {
    const { data, error } = await this.client
      .from(table)
      .insert({ ...row, workspace_id: this.uuid(row.workspace_id) })
      .select()
      .single();
    if (error) throw new BackendError(error.message);
    return this.toUi(data) as TableMap[K];
  }
  async update<K extends TableName>(table: K, id: string, patch: Partial<TableMap[K]>) {
    const { workspace_id: _ignored, id: _id, created_at: _c, ...rest } = patch as Record<string, unknown>;
    const { data, error } = await this.client
      .from(table)
      .update({ ...rest, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw new BackendError(error.message);
    return this.toUi(data) as TableMap[K];
  }
  async remove(table: TableName, id: string) {
    const { error } = await this.client.from(table).delete().eq('id', id);
    if (error) throw new BackendError(error.message);
  }
  async upload(ws: WorkspaceId, file: Blob, filename: string) {
    const ext = (filename.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${this.uuid(ws)}/${crypto.randomUUID()}.${ext}`;
    const { error } = await this.client.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw new BackendError(`Falha no upload: ${error.message}`);
    return path;
  }
  async fileUrl(path: string) {
    const c = this.urls.get(path);
    if (c && c.exp > Date.now()) return c.url;
    const { data, error } = await this.client.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error || !data) throw new BackendError(error?.message || 'Arquivo indisponível.');
    this.urls.set(path, { url: data.signedUrl, exp: Date.now() + 3500_000 });
    return data.signedUrl;
  }
  async readFile(path: string) {
    const { data, error } = await this.client.storage.from(BUCKET).download(path);
    if (error) return null;
    return data;
  }
  async removeFile(path: string) {
    await this.client.storage.from(BUCKET).remove([path]);
    this.urls.delete(path);
  }
}

export function makeSupabaseClient() {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
}
