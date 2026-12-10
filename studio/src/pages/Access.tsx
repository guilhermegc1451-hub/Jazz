import { useState } from 'react';
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, confirmDialog, Field, FormModal, Segmented } from '../components/ui';
import { canEditUser, changeOwnPassword, deleteUser, ROLE_HINT, ROLE_LABEL, saveUser, useUsers, type PublicUser, type Role } from '../lib/auth';
import { fmtRelative } from '../lib/format';
import type { WorkspaceId } from '../lib/types';
import { WORKSPACES } from '../nav';

/** Own account: name/role shown, password change. */
export function MyAccount({ user }: { user: PublicUser }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== next2) return void toast.error('As novas senhas não conferem.');
    setBusy(true);
    try {
      await changeOwnPassword(user, current, next);
      toast.success('Senha alterada');
      setCurrent('');
      setNext('');
      setNext2('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack">
      <h2 className="section-title">Minha conta</h2>
      <dl className="kv">
        <dt>Nome</dt>
        <dd>{user.name}</dd>
        <dt>Usuário</dt>
        <dd className="mono">{user.login}</dd>
        <dt>Nível de acesso</dt>
        <dd>
          <Badge tone={user.role === 'editor' ? 'neutral' : 'accent'}>{ROLE_LABEL[user.role]}</Badge>
        </dd>
        <dt>Workspaces</dt>
        <dd>{user.workspaces.map((w) => WORKSPACES[w].name).join(' · ')}</dd>
      </dl>
      <form className="stack" onSubmit={submit} style={{ gap: 10, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
        <div className="row" style={{ fontSize: 13, fontWeight: 500 }}>
          <KeyRound size={14} /> Alterar senha
        </div>
        <div className="grid-3">
          <Field label="Senha atual">
            <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </Field>
          <Field label="Nova senha">
            <input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
          </Field>
          <Field label="Repita a nova senha">
            <input className="input" type="password" autoComplete="new-password" value={next2} onChange={(e) => setNext2(e.target.value)} required />
          </Field>
        </div>
        <div>
          <Button type="submit" loading={busy}>
            Salvar nova senha
          </Button>
        </div>
      </form>
    </section>
  );
}

/** User management (owner and administrators). */
export function UsersSection({ actor }: { actor: PublicUser }) {
  const users = useUsers();
  const [form, setForm] = useState<{ u?: PublicUser } | null>(null);
  const order: Record<Role, number> = { owner: 0, admin: 1, editor: 2 };
  const sorted = [...users].sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name));

  return (
    <section className="card stack">
      <div className="row">
        <ShieldCheck size={16} className="muted" />
        <h2 className="section-title">Usuários e acesso</h2>
        <span className="spacer" />
        <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setForm({})}>
          Novo usuário
        </Button>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        Defina quem entra neste navegador e quais workspaces cada pessoa vê. Um usuário só com acesso à Madeireira Ideal nunca vê o workspace Pessoal.
      </p>
      <div className="list">
        {sorted.map((u) => (
          <div key={u.id} className="list-row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <span className="avatar-initial" aria-hidden>{u.name.trim()[0]?.toUpperCase() || '?'}</span>
            <div style={{ flex: '1 1 180px', minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="truncate" style={{ fontWeight: 500 }}>{u.name}</span>
                {u.id === actor.id && <span className="faint" style={{ fontSize: 12 }}>você</span>}
              </div>
              <div className="faint truncate" style={{ fontSize: 12 }}>
                <span className="mono">{u.login}</span> · {u.workspaces.map((w) => WORKSPACES[w].name).join(', ')} · {u.last_login ? `último acesso ${fmtRelative(u.last_login)}` : 'nunca entrou'}
              </div>
            </div>
            {!u.active && <Badge tone="muted">Desativado</Badge>}
            <Badge tone={u.role === 'editor' ? 'neutral' : 'accent'}>{ROLE_LABEL[u.role]}</Badge>
            {canEditUser(actor, u) && u.id !== actor.id && (
              <div className="row" style={{ gap: 2 }}>
                <Button size="sm" variant="ghost" iconOnly icon={<Pencil />} aria-label={`Editar ${u.name}`} onClick={() => setForm({ u })} />
                {u.role !== 'owner' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    iconOnly
                    icon={<Trash2 />}
                    aria-label={`Excluir ${u.name}`}
                    onClick={async () => {
                      if (!(await confirmDialog({ title: `Excluir o acesso de ${u.name}?`, text: 'Os dados criados continuam no estúdio. A pessoa só não consegue mais entrar.' }))) return;
                      try {
                        deleteUser(actor, u.id);
                        toast.success('Acesso excluído');
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  />
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {form && <UserForm actor={actor} user={form.u} onClose={() => setForm(null)} />}
    </section>
  );
}

function UserForm({ actor, user, onClose }: { actor: PublicUser; user?: PublicUser; onClose: () => void }) {
  const [name, setName] = useState(user?.name || '');
  const [login, setLogin] = useState(user?.login || '');
  const [role, setRole] = useState<Exclude<Role, 'owner'>>(user && user.role !== 'owner' ? user.role : 'admin');
  const [workspaces, setWorkspaces] = useState<WorkspaceId[]>(user?.workspaces.filter((w) => actor.workspaces.includes(w)) || ['madeireira']);
  const [active, setActive] = useState(user?.active ?? true);
  const [password, setPassword] = useState('');
  const isOwner = user?.role === 'owner';
  const toggle = (w: WorkspaceId) => setWorkspaces((ws) => (ws.includes(w) ? ws.filter((x) => x !== w) : [...ws, w]));

  return (
    <FormModal
      title={user ? `Editar ${user.name}` : 'Novo usuário'}
      submitLabel={user ? 'Salvar' : 'Criar acesso'}
      onClose={onClose}
      onSubmit={async () => {
        try {
          await saveUser(actor, user?.id ?? null, { name, login, role: isOwner ? 'owner' : role, workspaces, active, password: password || undefined });
          toast.success(user ? 'Usuário atualizado' : `Acesso criado para ${name.trim()}. Envie o usuário e a senha para a pessoa.`);
          return true;
        } catch (e) {
          toast.error((e as Error).message);
          return false;
        }
      }}
    >
      <div className="grid-2">
        <Field label="Nome">
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </Field>
        <Field label="Usuário (login)" hint="O que a pessoa digita para entrar. Ex.: primo ou joão. Maiúsculas e acentos não importam.">
          <input className="input" value={login} onChange={(e) => setLogin(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} />
        </Field>
      </div>
      <Field label={user ? 'Nova senha' : 'Senha inicial'} hint={user ? 'Deixe vazio para manter a senha atual.' : 'Mínimo de 6 caracteres. A pessoa pode trocar depois em Configurações.'}>
        <input className="input" type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {!isOwner && (
        <>
          <Field label="Nível de acesso" hint={ROLE_HINT[role]}>
            <Segmented value={role} onChange={setRole} options={[{ value: 'admin', label: ROLE_LABEL.admin }, { value: 'editor', label: ROLE_LABEL.editor }]} />
          </Field>
          <div className="field">
            <span>Workspaces liberados</span>
            <div className="row wrap">
              {actor.workspaces.map((w) => (
                <button key={w} type="button" className="chip" aria-pressed={workspaces.includes(w)} onClick={() => toggle(w)}>
                  {WORKSPACES[w].name}
                </button>
              ))}
            </div>
          </div>
          {user && (
            <label className="row" style={{ fontSize: 13, color: 'var(--text-2)', cursor: 'pointer' }}>
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
              Acesso ativo
            </label>
          )}
        </>
      )}
    </FormModal>
  );
}
