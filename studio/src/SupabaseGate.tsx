import { useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { NoAccessError, SupabaseBackend, makeSupabaseClient } from './lib/backend/supabase';
import { Button, Empty, Field } from './components/ui';
import { Login, PENDING_INVITE } from './pages/Login';
import type { Access } from './lib/user-context';
import type { Role } from './lib/auth';

const supabase = makeSupabaseClient()!;

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; backend: SupabaseBackend; access: Access }
  | { kind: 'no-access'; backend: SupabaseBackend; message: string | null }
  | { kind: 'error'; message: string };

const logout = () => {
  supabase.auth.signOut();
};

export default function SupabaseGate({ render }: { render: (b: SupabaseBackend, access: Access) => ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setState({ kind: 'loading' });
    const b = new SupabaseBackend(supabase);
    (async () => {
      // an invite code typed on the sign-up screen is applied right after login
      let inviteError: string | null = null;
      const pending = localStorage.getItem(PENDING_INVITE);
      if (pending) {
        try {
          await b.acceptInvite(pending);
        } catch (e) {
          inviteError = (e as Error).message;
        }
        localStorage.removeItem(PENDING_INVITE);
      }
      try {
        await b.init();
        if (!alive) return;
        const p = b.profile!;
        const role: Role = b.role === 'owner' ? 'owner' : b.role === 'admin' ? 'admin' : 'editor';
        const user = { id: p.id, name: p.name || p.email.split('@')[0], login: p.email, role, workspaces: b.workspaces };
        const rename = (name: string) =>
          setState((st) => (st.kind === 'ready' && st.access.user ? { ...st, access: { ...st.access, user: { ...st.access.user, name } } } : st));
        setState({ kind: 'ready', backend: b, access: { mode: 'supabase', user, workspaces: b.workspaces, logout, rename } });
      } catch (e) {
        if (!alive) return;
        if (e instanceof NoAccessError) setState({ kind: 'no-access', backend: b, message: inviteError });
        else setState({ kind: 'error', message: (e as Error).message });
      }
    })();
    return () => {
      alive = false;
    };
  }, [userId, nonce]);

  if (session === undefined) return <div className="loading-screen"><span className="spinner" /></div>;
  if (!session) return <Login client={supabase} />;
  if (state.kind === 'error')
    return (
      <div className="loading-screen">
        <Empty
          title="Não foi possível conectar"
          text={state.message}
          action={
            <div className="row">
              <Button variant="primary" onClick={() => setNonce((n) => n + 1)}>Tentar de novo</Button>
              <Button onClick={logout}>Sair</Button>
            </div>
          }
        />
      </div>
    );
  if (state.kind === 'no-access') return <NoAccess backend={state.backend} email={session.user.email || ''} initialError={state.message} onDone={() => setNonce((n) => n + 1)} />;
  if (state.kind === 'loading') return <div className="loading-screen"><span className="spinner" /></div>;
  return <>{render(state.backend, state.access)}</>;
}

/** Signed in but without any workspace yet: type the invite code here. */
function NoAccess({ backend, email, initialError, onDone }: { backend: SupabaseBackend; email: string; initialError: string | null; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await backend.acceptInvite(code);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <form onSubmit={submit} className="card stack" style={{ width: 'min(400px, 100%)', padding: 28, gap: 16 }}>
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">IS</span>IDEAL STUDIO
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, letterSpacing: '-0.02em' }}>Aguardando acesso</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5 }}>
            A conta <span className="mono">{email}</span> ainda não tem acesso. Peça ao proprietário um código de convite e digite abaixo.
          </p>
        </div>
        <Field label="Código de convite">
          <input className="input mono" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-1234" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={12} autoFocus />
        </Field>
        {error && (
          <div role="alert" style={{ fontSize: 13, color: 'var(--bad)' }}>
            {error}
          </div>
        )}
        <Button variant="primary" type="submit" loading={busy} disabled={code.replace(/[^a-z0-9]/gi, '').length !== 8}>
          Usar código
        </Button>
        <button type="button" className="btn ghost sm" onClick={logout}>
          Sair
        </button>
      </form>
    </div>
  );
}
