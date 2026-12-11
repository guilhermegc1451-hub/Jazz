import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { WORKSPACE_TABLES, type TableMap, type TableName, type WorkspaceId } from '../types';
import { BackendError, MissingSchemaError, type Backend } from './types';
import { isMissingSchema } from '../schema';
import { supabaseConfig } from './config';

const BUCKET = 'media';

export type MemberRole = 'owner' | 'admin' | 'editor' | 'viewer';
export interface Profile {
  id: string;
  email: string;
  name: string;
  workspaces: { id: string; slug: WorkspaceId; role: MemberRole }[];
}
export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  workspaces: WorkspaceId[];
  created_at: string;
  last_sign_in: string | null;
}
export interface TeamInvite {
  id: string;
  name: string;
  role: 'admin' | 'editor';
  workspaces: WorkspaceId[];
  created_at: string;
  expires_at: string;
}

/** Signed in, but nobody has given this account access yet. */
export class NoAccessError extends BackendError {}

const RANK: Record<MemberRole, number> = { owner: 0, admin: 1, editor: 2, viewer: 3 };

/** Supabase error text → something the person can act on, in Portuguese. */
export function friendlyError(message: string): string {
  const m = message || '';
  if (/could not find the function|schema cache|relation .* does not exist|PGRST202/i.test(m))
    return 'O banco do Supabase ainda não foi preparado. Rode o arquivo schema.sql no SQL Editor do Supabase e tente de novo.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/user already registered|already been registered/i.test(m)) return 'Já existe uma conta com esse e-mail. Use “Entrar”.';
  if (/email not confirmed/i.test(m)) return 'Este e-mail ainda não foi confirmado. Abra o link que o Supabase enviou para ele.';
  if (/signups? not allowed|signup is disabled/i.test(m)) return 'Novos cadastros estão desligados no Supabase (Authentication → Sign In / Providers → “Allow new users to sign up”).';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.';
  if (/password should be|password is too short|weak password/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/unable to validate email|invalid email|email address .* is invalid/i.test(m)) return 'E-mail inválido.';
  if (/not authorized|cannot be used as it is not authorized/i.test(m))
    return 'O Supabase não deixou enviar e-mail de confirmação. Desligue “Confirm email” em Authentication → Sign In / Providers → Email.';
  if (/row-level security|permission denied/i.test(m)) return 'Você não tem permissão para fazer isso.';
  if (/jwt expired|invalid jwt|refresh token/i.test(m)) return 'Sua sessão expirou. Entre novamente.';
  return m;
}

/**
 * Supabase persistence. Rows carry the workspace *slug* in the UI; in Postgres
 * each row stores the workspace uuid. Who the person is and which workspaces
 * they may open comes from the `bootstrap()` RPC (see supabase/schema.sql);
 * every query is additionally protected by Row Level Security.
 */
export class SupabaseBackend implements Backend {
  readonly kind = 'supabase' as const;
  private wsIds: Partial<Record<WorkspaceId, string>> | null = null;
  private urls = new Map<string, { url: string; exp: number }>();
  profile: Profile | null = null;

  constructor(public readonly client: SupabaseClient) {}

  async init() {
    const { data, error } = await this.client.rpc('bootstrap');
    if (error) throw new BackendError(friendlyError(error.message));
    const p = data as Profile;
    const map: Partial<Record<WorkspaceId, string>> = {};
    for (const w of p.workspaces) if (!map[w.slug]) map[w.slug] = w.id;
    this.profile = p;
    this.wsIds = map;
    if (!Object.keys(map).length) throw new NoAccessError('Sua conta ainda não tem acesso a nenhum workspace.');
  }

  /** Workspaces this person may open, in display order. */
  get workspaces(): WorkspaceId[] {
    return (['madeireira', 'personal'] as WorkspaceId[]).filter((w) => this.wsIds?.[w]);
  }
  get role(): MemberRole {
    const roles = this.profile?.workspaces.map((w) => w.role) || [];
    return roles.sort((a, b) => RANK[a] - RANK[b])[0] || 'viewer';
  }
  /** Workspaces where this person can invite and manage others. */
  get manageable(): WorkspaceId[] {
    return this.workspaces.filter((w) => this.profile?.workspaces.some((x) => x.slug === w && (x.role === 'owner' || x.role === 'admin')));
  }

  /* ---------- team ---------- */
  private async rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) throw new BackendError(friendlyError(error.message));
    return data as T;
  }
  private ids(slugs: WorkspaceId[]) {
    return slugs.map((s) => this.uuid(s));
  }
  async listTeam() {
    return this.rpc<{ members: TeamMember[]; invites: TeamInvite[] }>('list_team');
  }
  createInvite(name: string, role: 'admin' | 'editor', workspaces: WorkspaceId[]) {
    return this.rpc<string>('create_invite', { p_name: name, p_role: role, p_workspaces: this.ids(workspaces) });
  }
  async acceptInvite(code: string) {
    await this.rpc('accept_invite', { p_code: code });
  }
  async updateMember(userId: string, role: 'admin' | 'editor', workspaces: WorkspaceId[]) {
    await this.rpc('update_member', { p_user: userId, p_role: role, p_workspaces: this.ids(workspaces) });
  }
  async removeMember(userId: string) {
    await this.rpc('remove_member', { p_user: userId });
  }
  async revokeInvite(id: string) {
    await this.rpc('revoke_invite', { p_id: id });
  }
  async setName(name: string) {
    const clean = name.trim().slice(0, 60);
    if (!clean) throw new BackendError('Informe seu nome.');
    const { error } = await this.client.from('users').update({ display_name: clean }).eq('id', this.profile!.id);
    if (error) throw new BackendError(friendlyError(error.message));
    this.profile = { ...this.profile!, name: clean };
  }
  async changePassword(current: string, next: string) {
    if (next.length < 6) throw new BackendError('A nova senha precisa ter pelo menos 6 caracteres.');
    const check = await this.client.auth.signInWithPassword({ email: this.profile!.email, password: current });
    if (check.error) throw new BackendError(/invalid login/i.test(check.error.message) ? 'A senha atual está incorreta.' : friendlyError(check.error.message));
    const { error } = await this.client.auth.updateUser({ password: next });
    if (error) throw new BackendError(/different from the old/i.test(error.message) ? 'A nova senha precisa ser diferente da atual.' : friendlyError(error.message));
  }

  /* ---------- live updates ---------- */
  async probeColumn(table: TableName, column: string) {
    const { error } = await this.client.from(table).select(column).limit(0);
    if (!error) return true;
    if (isMissingSchema(error)) return false;
    throw new BackendError(friendlyError(error.message));
  }
  subscribe(ws: WorkspaceId, onChange: (table: TableName) => void, skip?: TableName[]) {
    const id = this.wsIds?.[ws];
    if (!id) return () => undefined;
    const ch = this.client.channel(`ws-${id}-${Math.random().toString(36).slice(2, 8)}`);
    for (const t of WORKSPACE_TABLES[ws]) {
      if (skip?.includes(t)) continue;
      // Supabase can't filter DELETE events by column, so those come unfiltered (RLS still applies).
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: t, filter: `workspace_id=eq.${id}` }, () => onChange(t));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: t, filter: `workspace_id=eq.${id}` }, () => onChange(t));
      ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table: t }, () => onChange(t));
    }
    ch.subscribe();
    return () => {
      this.client.removeChannel(ch);
    };
  }

  private uuid(ws: WorkspaceId) {
    const id = this.wsIds?.[ws];
    if (!id) throw new BackendError('Você não tem acesso a este workspace.');
    return id;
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
    // A missing table from a later phase is handled by the store; for the base tables the friendly
    // "run schema.sql" message is what the person needs to see.
    if (error) throw isMissingSchema(error) ? new MissingSchemaError(table, undefined, friendlyError(error.message)) : new BackendError(friendlyError(error.message));
    return (data || []).map((r) => this.toUi(r)) as TableMap[K][];
  }
  async insert<K extends TableName>(table: K, row: TableMap[K]) {
    const { data, error } = await this.client
      .from(table)
      .insert({ ...row, workspace_id: this.uuid(row.workspace_id) })
      .select()
      .single();
    if (error) throw new BackendError(friendlyError(error.message));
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
    if (error) throw new BackendError(friendlyError(error.message));
    return this.toUi(data) as TableMap[K];
  }
  async remove(table: TableName, id: string) {
    const { error } = await this.client.from(table).delete().eq('id', id);
    if (error) throw new BackendError(friendlyError(error.message));
  }
  async upload(ws: WorkspaceId, file: Blob, filename: string) {
    const ext = (filename.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${this.uuid(ws)}/${crypto.randomUUID()}.${ext}`;
    // raw bytes instead of a Blob: the SDK would wrap a Blob in FormData, which some embedded viewers can't forward
    const { error } = await this.client.storage.from(BUCKET).upload(path, await file.arrayBuffer(), { contentType: file.type || 'application/octet-stream', upsert: false });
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

/**
 * fetch that only hands plain, cloneable values to the browser. Some places that
 * show HTML files (app previews, embedded viewers) replace window.fetch with a
 * version that forwards requests through postMessage, which cannot copy Headers,
 * AbortSignal or FormData ("DataCloneError").
 */
export const portableFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!init) return globalThis.fetch(url);
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((v, k) => (headers[k] = v));
  const clean: RequestInit = { ...init, headers };
  try {
    return await globalThis.fetch(url, clean);
  } catch (e) {
    if ((e as Error)?.name !== 'DataCloneError') throw e;
    // drop what still can't be cloned and try once more
    const { signal: _signal, ...rest } = clean;
    let body = rest.body;
    if (body instanceof FormData) {
      const file = [...body.values()].find((v): v is File => typeof v !== 'string');
      body = file ? await file.arrayBuffer() : null;
    } else if (body instanceof Blob) body = await body.arrayBuffer();
    else if (body instanceof ReadableStream) body = await new Response(body).arrayBuffer();
    return globalThis.fetch(url, { ...rest, body });
  }
};

export function makeSupabaseClient() {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true }, global: { fetch: portableFetch } });
}
