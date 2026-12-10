import { useSyncExternalStore } from 'react';
import { sha256 } from './sha256';
import type { WorkspaceId } from './types';

/**
 * Local accounts for the browser-only mode. They control who can open which
 * workspace on THIS device. Data stays in this browser; for access from other
 * devices the Supabase mode (real server-side auth + RLS) is required.
 */
export type Role = 'owner' | 'admin' | 'editor';
export const ROLE_LABEL: Record<Role, string> = { owner: 'Proprietário', admin: 'Administrador', editor: 'Editor' };
export const ROLE_HINT: Record<Role, string> = {
  owner: 'Acesso total e gestão de todos os usuários.',
  admin: 'Acesso total aos workspaces liberados, gerencia usuários e backups.',
  editor: 'Cria e edita conteúdo nos workspaces liberados.',
};

interface Secret {
  algo: 'pbkdf2' | 'sha256-iter';
  salt: string;
  hash: string;
  iterations: number;
}
export interface LocalUser {
  id: string;
  name: string;
  login: string;
  role: Role;
  workspaces: WorkspaceId[];
  active: boolean;
  created_at: string;
  last_login: string | null;
  secret: Secret;
}
export type PublicUser = Omit<LocalUser, 'secret'>;

const USERS = 'ideal-studio:users';
const SESSION = 'ideal-studio:session';
const RECOVERY = 'ideal-studio:recovery';

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    throw new Error('O navegador bloqueou o armazenamento local. Verifique se não está em modo anônimo.');
  }
  emit();
}

const subs = new Set<() => void>();
function emit() {
  version++;
  subs.forEach((f) => f());
}
let version = 0;
const subscribe = (f: () => void) => {
  subs.add(f);
  const onStorage = (e: StorageEvent) => (e.key === USERS || e.key === SESSION) && emit();
  window.addEventListener('storage', onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener('storage', onStorage);
  };
};

/* ---------- hashing ---------- */
const enc = new TextEncoder();
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));

async function derive(password: string, salt: string, algo: Secret['algo'], iterations: number): Promise<string> {
  if (algo === 'pbkdf2') {
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations }, key, 256);
    return hex(new Uint8Array(bits));
  }
  let h = sha256(enc.encode(`${salt}:${password}`));
  const pw = enc.encode(password);
  for (let i = 1; i < iterations; i++) {
    const m = new Uint8Array(h.length + pw.length);
    m.set(h);
    m.set(pw, h.length);
    h = sha256(m);
  }
  return hex(h);
}
async function makeSecret(password: string): Promise<Secret> {
  const salt = randomHex(16);
  const algo: Secret['algo'] = crypto.subtle ? 'pbkdf2' : 'sha256-iter';
  const iterations = algo === 'pbkdf2' ? 210_000 : 20_000;
  return { algo, salt, iterations, hash: await derive(password, salt, algo, iterations) };
}
async function check(password: string, s: Secret): Promise<boolean> {
  if (s.algo === 'pbkdf2' && !crypto.subtle) throw new Error('Abra o estúdio por HTTPS ou direto do computador para entrar.');
  const h = await derive(password, s.salt, s.algo, s.iterations);
  // constant-time compare
  let diff = h.length ^ s.hash.length;
  for (let i = 0; i < Math.min(h.length, s.hash.length); i++) diff |= h.charCodeAt(i) ^ s.hash.charCodeAt(i);
  return diff === 0;
}

/* ---------- validation ---------- */
export function validatePassword(p: string): string | null {
  if (p.length < 6) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (p.length > 128) return 'Senha longa demais.';
  return null;
}
/** Forgiving login: case, accents and extra spaces don't matter ("João Silva" = "joao silva"). */
const normLogin = (l: string) =>
  l.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
export function validateLogin(l: string): string | null {
  const v = normLogin(l);
  if (v.length < 2) return 'Informe um usuário com pelo menos 2 caracteres.';
  if (v.length > 60) return 'Usuário longo demais (máximo 60 caracteres).';
  if (/[\u0000-\u001f\u007f]/.test(v)) return 'O usuário tem um caractere inválido.';
  return null;
}

/* ---------- users ---------- */
const strip = ({ secret: _s, ...u }: LocalUser): PublicUser => u;
const allUsers = () => read<LocalUser[]>(USERS, []);
export const hasUsers = () => allUsers().length > 0;
export const listUsers = (): PublicUser[] => allUsers().map(strip);

export function useUsers(): PublicUser[] {
  useSyncExternalStore(subscribe, () => version);
  return listUsers();
}

export function newRecoveryCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

export async function createOwner(name: string, login: string, password: string, recoveryCode: string) {
  if (hasUsers()) throw new Error('O proprietário já foi criado.');
  const err = (!name.trim() && 'Informe seu nome.') || validateLogin(login) || validatePassword(password);
  if (err) throw new Error(err);
  const user: LocalUser = {
    id: crypto.randomUUID(),
    name: name.trim(),
    login: normLogin(login),
    role: 'owner',
    workspaces: ['madeireira', 'personal'],
    active: true,
    created_at: new Date().toISOString(),
    last_login: new Date().toISOString(),
    secret: await makeSecret(password),
  };
  write(RECOVERY, await makeSecret(recoveryCode.replace(/-/g, '').toUpperCase()));
  write(USERS, [user]);
  write(SESSION, { userId: user.id, at: Date.now() });
}

export async function login(loginName: string, password: string) {
  const users = allUsers();
  const u = users.find((x) => x.login === normLogin(loginName));
  // run a hash even when the user does not exist, so timing doesn't reveal valid logins
  const ok = u ? await check(password, u.secret) : (await derive(password, 'x', 'sha256-iter', 1000), false);
  if (!u || !ok) throw new Error('Usuário ou senha incorretos.');
  if (!u.active) throw new Error('Este acesso está desativado. Fale com o proprietário.');
  write(USERS, users.map((x) => (x.id === u.id ? { ...x, last_login: new Date().toISOString() } : x)));
  write(SESSION, { userId: u.id, at: Date.now() });
}

export function logout() {
  write(SESSION, null);
}

export async function recoverOwner(code: string, newPassword: string) {
  const rec = read<Secret | null>(RECOVERY, null);
  const err = validatePassword(newPassword);
  if (err) throw new Error(err);
  if (!rec || !(await check(code.replace(/[-\s]/g, '').toUpperCase(), rec))) throw new Error('Código de recuperação inválido.');
  const users = allUsers();
  const owner = users.find((u) => u.role === 'owner');
  if (!owner) throw new Error('Proprietário não encontrado.');
  const secret = await makeSecret(newPassword);
  write(USERS, users.map((u) => (u.id === owner.id ? { ...u, secret, active: true } : u)));
  write(SESSION, { userId: owner.id, at: Date.now() });
}

export function useCurrentUser(): PublicUser | null {
  useSyncExternalStore(subscribe, () => version);
  const s = read<{ userId: string } | null>(SESSION, null);
  const u = s && allUsers().find((x) => x.id === s.userId);
  return u && u.active ? strip(u) : null;
}

/* ---------- permissions ---------- */
export const canManageUsers = (u: { role: Role } | null) => !!u && (u.role === 'owner' || u.role === 'admin');
export const canImport = canManageUsers;

/** Whether `actor` may create/edit/delete `target` (or a new user when target is null). */
export function canEditUser(actor: PublicUser, target: PublicUser | null): boolean {
  if (!canManageUsers(actor)) return false;
  if (!target) return true;
  if (target.role === 'owner') return actor.id === target.id;
  return true;
}

export interface UserInput {
  name: string;
  login: string;
  role: Exclude<Role, 'owner'> | 'owner';
  workspaces: WorkspaceId[];
  active: boolean;
  password?: string;
}

export async function saveUser(actor: PublicUser, id: string | null, input: UserInput) {
  const users = allUsers();
  const target = id ? users.find((u) => u.id === id) : null;
  if (id && !target) throw new Error('Usuário não encontrado.');
  if (!canEditUser(actor, target ? strip(target) : null)) throw new Error('Você não tem permissão para alterar este usuário.');
  const err = (!input.name.trim() && 'Informe o nome.') || validateLogin(input.login) || (input.password || !target ? validatePassword(input.password || '') : null);
  if (err) throw new Error(err);
  const loginName = normLogin(input.login);
  if (users.some((u) => u.login === loginName && u.id !== id)) throw new Error('Já existe um usuário com esse login.');
  const isOwner = target?.role === 'owner';
  const role: Role = isOwner ? 'owner' : input.role === 'owner' ? 'admin' : input.role;
  // nobody can grant a workspace they do not have themselves
  // workspaces the actor cannot see are kept exactly as they were
  const workspaces = isOwner
    ? target!.workspaces
    : [...(target?.workspaces.filter((w) => !actor.workspaces.includes(w)) ?? []), ...input.workspaces.filter((w) => actor.workspaces.includes(w))];
  if (!workspaces.length) throw new Error('Libere pelo menos um workspace.');
  const base = {
    name: input.name.trim(),
    login: loginName,
    role,
    workspaces,
    active: isOwner ? true : input.active,
  };
  if (target) {
    const secret = input.password ? await makeSecret(input.password) : target.secret;
    write(USERS, users.map((u) => (u.id === id ? { ...u, ...base, secret } : u)));
    if (!base.active) {
      const s = read<{ userId: string } | null>(SESSION, null);
      if (s?.userId === id) logout();
    }
  } else {
    const user: LocalUser = { id: crypto.randomUUID(), ...base, created_at: new Date().toISOString(), last_login: null, secret: await makeSecret(input.password!) };
    write(USERS, [...users, user]);
  }
}

export async function changeOwnPassword(actor: PublicUser, current: string, next: string) {
  const users = allUsers();
  const me = users.find((u) => u.id === actor.id);
  if (!me || !(await check(current, me.secret))) throw new Error('Senha atual incorreta.');
  const err = validatePassword(next);
  if (err) throw new Error(err);
  const secret = await makeSecret(next);
  write(USERS, users.map((u) => (u.id === me.id ? { ...u, secret } : u)));
}

export function deleteUser(actor: PublicUser, id: string) {
  const users = allUsers();
  const target = users.find((u) => u.id === id);
  if (!target) return;
  if (target.role === 'owner') throw new Error('O proprietário não pode ser excluído.');
  if (target.id === actor.id) throw new Error('Você não pode excluir o próprio acesso.');
  if (!canEditUser(actor, strip(target))) throw new Error('Sem permissão.');
  write(USERS, users.filter((u) => u.id !== id));
}
