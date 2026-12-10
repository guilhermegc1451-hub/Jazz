import { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Pencil, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, confirmDialog, copyText, Field, FormModal, Modal, Segmented } from '../components/ui';
import type { MemberRole, SupabaseBackend, TeamInvite, TeamMember } from '../lib/backend/supabase';
import { ROLE_HINT, ROLE_LABEL } from '../lib/auth';
import { fmtDate, fmtRelative } from '../lib/format';
import type { AccessUser } from '../lib/user-context';
import type { WorkspaceId } from '../lib/types';
import { WORKSPACES } from '../nav';

const roleLabel = (r: MemberRole) => (r === 'viewer' ? 'Leitura' : ROLE_LABEL[r]);
const wsNames = (ws: WorkspaceId[]) => ws.map((w) => WORKSPACES[w].name).join(', ');

/** Own account (online mode): name, e-mail, access level, password change. */
export function SbAccount({ backend, user, onRenamed }: { backend: SupabaseBackend; user: AccessUser; onRenamed: (name: string) => void }) {
  const [name, setName] = useState(user.name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [busy, setBusy] = useState<'name' | 'pass' | null>(null);

  const saveName = async () => {
    setBusy('name');
    try {
      await backend.setName(name);
      onRenamed(name.trim());
      toast.success('Nome atualizado');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== next2) return void toast.error('As novas senhas não conferem.');
    setBusy('pass');
    try {
      await backend.changePassword(current, next);
      toast.success('Senha alterada');
      setCurrent('');
      setNext('');
      setNext2('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card stack">
      <h2 className="section-title">Minha conta</h2>
      <div className="row wrap" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 240px' }}>
          <Field label="Seu nome">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </Field>
        </div>
        <Button onClick={saveName} loading={busy === 'name'} disabled={!name.trim() || name.trim() === user.name}>
          Salvar nome
        </Button>
      </div>
      <dl className="kv">
        <dt>E-mail</dt>
        <dd className="mono">{user.login}</dd>
        <dt>Nível de acesso</dt>
        <dd>
          <Badge tone={user.role === 'editor' ? 'neutral' : 'accent'}>{ROLE_LABEL[user.role]}</Badge>
        </dd>
        <dt>Workspaces</dt>
        <dd>{user.workspaces.map((w) => WORKSPACES[w].name).join(' · ')}</dd>
      </dl>
      <form className="stack" onSubmit={changePassword} style={{ gap: 10, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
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
          <Button type="submit" loading={busy === 'pass'}>
            Salvar nova senha
          </Button>
        </div>
      </form>
    </section>
  );
}

/** People with access + pending invites (owner and administrators). */
export function SbTeam({ backend, user }: { backend: SupabaseBackend; user: AccessUser }) {
  const [team, setTeam] = useState<{ members: TeamMember[]; invites: TeamInvite[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [newCode, setNewCode] = useState<{ code: string; name: string } | null>(null);
  const manageable = backend.manageable;

  const load = useCallback(() => {
    backend
      .listTeam()
      .then((t) => {
        setTeam(t);
        setError(null);
      })
      .catch((e) => setError((e as Error).message));
  }, [backend]);
  useEffect(load, [load]);

  const order: Record<MemberRole, number> = { owner: 0, admin: 1, editor: 2, viewer: 3 };
  const members = [...(team?.members || [])].sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name));

  return (
    <section className="card stack">
      <div className="row">
        <ShieldCheck size={16} className="muted" />
        <h2 className="section-title">Pessoas com acesso</h2>
        <span className="spacer" />
        <Button size="sm" variant="primary" icon={<UserPlus />} onClick={() => setInviting(true)}>
          Convidar pessoa
        </Button>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        Todos que têm acesso a um workspace veem e editam os mesmos dados, em tempo real. Quem só tem a Madeireira Ideal nunca vê o workspace Pessoal.
      </p>
      {error && <div style={{ fontSize: 13, color: 'var(--bad)' }}>{error}</div>}
      {!team && !error && (
        <div style={{ display: 'grid', placeItems: 'center', padding: 16 }}>
          <span className="spinner" />
        </div>
      )}
      {team && (
        <div className="list">
          {members.map((m) => (
            <div key={m.id} className="list-row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <span className="avatar-initial" aria-hidden>{(m.name || m.email).trim()[0]?.toUpperCase() || '?'}</span>
              <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                <div className="row" style={{ gap: 8 }}>
                  <span className="truncate" style={{ fontWeight: 500 }}>{m.name || m.email}</span>
                  {m.id === user.id && <span className="faint" style={{ fontSize: 12 }}>você</span>}
                </div>
                <div className="faint truncate" style={{ fontSize: 12 }}>
                  <span className="mono">{m.email}</span> · {wsNames(m.workspaces)} · {m.last_sign_in ? `último acesso ${fmtRelative(m.last_sign_in)}` : 'ainda não entrou'}
                </div>
              </div>
              <Badge tone={m.role === 'owner' || m.role === 'admin' ? 'accent' : 'neutral'}>{roleLabel(m.role)}</Badge>
              {m.id !== user.id && m.role !== 'owner' && (
                <div className="row" style={{ gap: 2 }}>
                  <Button size="sm" variant="ghost" iconOnly icon={<Pencil />} aria-label={`Editar ${m.name || m.email}`} onClick={() => setEditing(m)} />
                  <Button
                    size="sm"
                    variant="ghost"
                    iconOnly
                    icon={<Trash2 />}
                    aria-label={`Remover ${m.name || m.email}`}
                    onClick={async () => {
                      if (!(await confirmDialog({ title: `Remover o acesso de ${m.name || m.email}?`, text: 'Os dados que a pessoa criou continuam no estúdio. Ela só não consegue mais abrir os workspaces.', confirm: 'Remover' }))) return;
                      try {
                        await backend.removeMember(m.id);
                        toast.success('Acesso removido');
                        load();
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  />
                </div>
              )}
            </div>
          ))}
          {team.invites.map((i) => (
            <div key={i.id} className="list-row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <span className="avatar-initial" aria-hidden style={{ borderStyle: 'dashed' }}>{i.name.trim()[0]?.toUpperCase() || '?'}</span>
              <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                <div className="truncate" style={{ fontWeight: 500 }}>{i.name}</div>
                <div className="faint truncate" style={{ fontSize: 12 }}>
                  Convite pendente · {wsNames(i.workspaces)} · vale até {fmtDate(i.expires_at.slice(0, 10))}
                </div>
              </div>
              <Badge tone="muted">{roleLabel(i.role)}</Badge>
              <Button
                size="sm"
                variant="ghost"
                iconOnly
                icon={<X />}
                aria-label={`Cancelar convite de ${i.name}`}
                onClick={async () => {
                  if (!(await confirmDialog({ title: `Cancelar o convite de ${i.name}?`, text: 'O código deixa de funcionar.', confirm: 'Cancelar convite' }))) return;
                  try {
                    await backend.revokeInvite(i.id);
                    toast.success('Convite cancelado');
                    load();
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              />
            </div>
          ))}
        </div>
      )}
      {inviting && (
        <AccessForm
          title="Convidar pessoa"
          submitLabel="Gerar código de convite"
          manageable={manageable}
          onClose={() => setInviting(false)}
          onSubmit={async (v) => {
            const code = await backend.createInvite(v.name, v.role, v.workspaces);
            setNewCode({ code, name: v.name.trim() });
            load();
          }}
        />
      )}
      {editing && (
        <AccessForm
          title={`Editar acesso de ${editing.name || editing.email}`}
          submitLabel="Salvar"
          manageable={manageable}
          member={editing}
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            await backend.updateMember(editing.id, v.role, v.workspaces);
            toast.success('Acesso atualizado');
            load();
          }}
        />
      )}
      {newCode && <InviteCode code={newCode.code} name={newCode.name} onClose={() => setNewCode(null)} />}
    </section>
  );
}

function AccessForm({
  title,
  submitLabel,
  manageable,
  member,
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  manageable: WorkspaceId[];
  member?: TeamMember;
  onClose: () => void;
  onSubmit: (v: { name: string; role: 'admin' | 'editor'; workspaces: WorkspaceId[] }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<'admin' | 'editor'>(member?.role === 'editor' || member?.role === 'viewer' ? 'editor' : 'admin');
  const [workspaces, setWorkspaces] = useState<WorkspaceId[]>(member ? member.workspaces.filter((w) => manageable.includes(w)) : manageable.includes('madeireira') ? ['madeireira'] : manageable.slice(0, 1));
  const toggle = (w: WorkspaceId) => setWorkspaces((ws) => (ws.includes(w) ? ws.filter((x) => x !== w) : [...ws, w]));
  return (
    <FormModal
      title={title}
      submitLabel={submitLabel}
      onClose={onClose}
      onSubmit={async () => {
        if (!member && !name.trim()) {
          toast.error('Informe o nome da pessoa.');
          return false;
        }
        if (!workspaces.length) {
          toast.error('Escolha pelo menos um workspace.');
          return false;
        }
        try {
          await onSubmit({ name, role, workspaces });
          return true;
        } catch (e) {
          toast.error((e as Error).message);
          return false;
        }
      }}
    >
      {!member && (
        <Field label="Nome da pessoa">
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ex.: Primo" />
        </Field>
      )}
      <Field label="Nível de acesso" hint={ROLE_HINT[role]}>
        <Segmented value={role} onChange={setRole} options={[{ value: 'admin', label: ROLE_LABEL.admin }, { value: 'editor', label: ROLE_LABEL.editor }]} />
      </Field>
      <div className="field">
        <span>Workspaces liberados</span>
        <div className="row wrap">
          {manageable.map((w) => (
            <button key={w} type="button" className="chip" aria-pressed={workspaces.includes(w)} onClick={() => toggle(w)}>
              {WORKSPACES[w].name}
            </button>
          ))}
        </div>
      </div>
    </FormModal>
  );
}

function InviteCode({ code, name, onClose }: { code: string; name: string; onClose: () => void }) {
  const where = /^https?:/.test(location.protocol) ? `${location.origin}${location.pathname}` : 'o arquivo do IDEAL STUDIO';
  const message = `Oi ${name}! Seu acesso ao IDEAL STUDIO:\n1. Abra ${where}\n2. Toque em “Recebi um código de convite”\n3. Digite o código ${code}, seu nome, e-mail e uma senha.\nO código vale por 7 dias e só pode ser usado uma vez.`;
  return (
    <Modal
      title="Convite criado"
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => copyText(message)} icon={<Copy />}>
            Copiar mensagem
          </Button>
          <Button variant="primary" onClick={onClose}>
            Pronto
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
          Envie este código para <strong style={{ color: 'var(--text)' }}>{name}</strong>. Ele só aparece agora: se perder, cancele e gere outro.
        </p>
        <div className="row" style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--bg)' }}>
          <strong className="mono" data-testid="invite-code" style={{ fontSize: 22, letterSpacing: '0.08em', flex: 1 }}>
            {code}
          </strong>
          <Button size="sm" icon={<Copy />} onClick={() => copyText(code)}>
            Copiar
          </Button>
        </div>
        <pre className="faint" style={{ margin: 0, fontSize: 12.5, whiteSpace: 'pre-wrap', fontFamily: 'inherit', lineHeight: 1.5 }}>{message}</pre>
      </div>
    </Modal>
  );
}

