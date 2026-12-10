import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Button, Field } from '../components/ui';
import { friendlyError, portableFetch } from '../lib/backend/supabase';
import { supabaseConfig } from '../lib/backend/config';

type Mode = 'loading' | 'owner' | 'in' | 'invite' | 'broken';
export const PENDING_INVITE = 'ideal-studio:pending-invite';

/** Is “Confirm email” off? With Supabase's built-in mailer the invited person could not confirm otherwise. */
async function signupReady(): Promise<string | null> {
  const cfg = supabaseConfig()!;
  try {
    const r = await portableFetch(`${cfg.url}/auth/v1/settings`, { headers: { apikey: cfg.key } });
    if (!r.ok) return null;
    const s = await r.json();
    if (s.disable_signup) return 'Novos cadastros estão desligados no Supabase. Ligue “Allow new users to sign up” em Authentication → Sign In / Providers.';
    if (s.mailer_autoconfirm === false)
      return 'Antes de criar a conta, desligue “Confirm email” no Supabase: Authentication → Sign In / Providers → Email → Confirm email → Save.';
  } catch {
    /* the sign-up call itself will report a connection problem */
  }
  return null;
}

/** Supabase login: first account becomes the owner; everyone else joins with an invite code. */
export function Login({ client }: { client: SupabaseClient }) {
  const [mode, setMode] = useState<Mode>('loading');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    client.rpc('setup_state').then(({ data, error }) => {
      if (!alive) return;
      if (error) {
        setError(friendlyError(error.message));
        setMode('broken');
      } else {
        setError(null);
        setMode((data as { has_owner: boolean }).has_owner ? 'in' : 'owner');
      }
    });
    return () => {
      alive = false;
    };
  }, [client, attempt]);

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const mail = email.trim().toLowerCase();
    if (mode !== 'in') {
      if (!name.trim()) return setError('Informe seu nome.');
      if (password.length < 6) return setError('A senha precisa ter pelo menos 6 caracteres.');
      if (password !== password2) return setError('As senhas não conferem.');
      if (mode === 'invite' && code.replace(/[^a-z0-9]/gi, '').length !== 8) return setError('O código de convite tem 8 letras e números, como ABCD-1234.');
    }
    setBusy(true);
    try {
      if (mode === 'in') {
        const { error } = await client.auth.signInWithPassword({ email: mail, password });
        if (error) throw error;
        return;
      }
      const blocker = await signupReady();
      if (blocker) throw new Error(blocker);
      if (mode === 'invite') localStorage.setItem(PENDING_INVITE, code.trim());
      const { data, error } = await client.auth.signUp({ email: mail, password, options: { data: { name: name.trim() } } });
      if (error) {
        if (mode === 'invite' && /already registered|already been registered/i.test(error.message)) {
          setMode('in');
          setPassword('');
          throw new Error('Esse e-mail já tem conta. Entre com a senha dele: o código de convite será aplicado.');
        }
        localStorage.removeItem(PENDING_INVITE);
        throw error;
      }
      if (!data.session) throw new Error('Conta criada, mas o Supabase pediu confirmação por e-mail. Desligue “Confirm email” (Authentication → Sign In / Providers → Email) ou abra o link enviado, e depois entre.');
    } catch (err) {
      setError(friendlyError((err as Error).message));
      setPassword('');
      setPassword2('');
    } finally {
      setBusy(false);
    }
  };

  const title = { loading: 'Entrar', owner: 'Criar acesso do proprietário', in: 'Entrar', invite: 'Entrar com convite', broken: 'Quase lá' }[mode];
  const subtitle = {
    loading: 'Conectando…',
    owner: 'Primeiro acesso. Esta conta será a dona dos dois workspaces e poderá convidar outras pessoas.',
    in: 'Use o e-mail e a senha da sua conta.',
    invite: 'Use o código que o proprietário te enviou e crie sua senha.',
    broken: '',
  }[mode];

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <form onSubmit={submit} className="card stack" style={{ width: 'min(400px, 100%)', padding: 28, gap: 16 }} noValidate>
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">IS</span>IDEAL STUDIO
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, letterSpacing: '-0.02em' }}>{title}</h1>
          {subtitle && <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5 }}>{subtitle}</p>}
        </div>

        {mode === 'loading' && (
          <div style={{ display: 'grid', placeItems: 'center', padding: 12 }}>
            <span className="spinner" />
          </div>
        )}

        {mode === 'invite' && (
          <Field label="Código de convite">
            <input className="input mono" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-1234" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={12} autoFocus />
          </Field>
        )}
        {(mode === 'owner' || mode === 'invite') && (
          <Field label="Seu nome">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" autoFocus={mode === 'owner'} />
          </Field>
        )}
        {mode !== 'loading' && mode !== 'broken' && (
          <>
            <Field label="E-mail">
              <input className="input" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} autoFocus={mode === 'in'} />
            </Field>
            <Field label={mode === 'in' ? 'Senha' : 'Crie uma senha'} hint={mode !== 'in' ? 'Mínimo de 6 caracteres.' : undefined}>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
            </Field>
            {mode !== 'in' && (
              <Field label="Repita a senha">
                <input className="input" type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
              </Field>
            )}
          </>
        )}

        {error && (
          <div role="alert" style={{ fontSize: 13, color: 'var(--bad)', lineHeight: 1.45 }}>
            {error}
          </div>
        )}

        {mode === 'broken' ? (
          <Button variant="primary" onClick={() => { setMode('loading'); setAttempt((n) => n + 1); }}>
            Tentar de novo
          </Button>
        ) : (
          mode !== 'loading' && (
            <Button variant="primary" type="submit" loading={busy}>
              {mode === 'in' ? 'Entrar' : 'Criar conta'}
            </Button>
          )
        )}
        {mode === 'in' && (
          <button type="button" className="btn ghost sm" onClick={() => go('invite')}>
            Recebi um código de convite
          </button>
        )}
        {mode === 'invite' && (
          <button type="button" className="btn ghost sm" onClick={() => go('in')}>
            Já tenho conta
          </button>
        )}
        {mode === 'owner' && (
          <button type="button" className="btn ghost sm" onClick={() => go('in')}>
            Já criei minha conta
          </button>
        )}
      </form>
    </div>
  );
}
