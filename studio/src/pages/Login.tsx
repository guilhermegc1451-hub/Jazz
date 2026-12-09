import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Button, Field } from '../components/ui';

export function Login({ client }: { client: SupabaseClient }) {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'bad' | 'good'; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { error, data } =
      mode === 'in' ? await client.auth.signInWithPassword({ email, password }) : await client.auth.signUp({ email, password });
    setBusy(false);
    if (error) setMsg({ tone: 'bad', text: error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message });
    else if (mode === 'up' && !data.session) setMsg({ tone: 'good', text: 'Conta criada. Confirme o e-mail recebido para entrar.' });
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <form onSubmit={submit} className="card stack" style={{ width: 'min(380px, 100%)', padding: 28, gap: 16 }}>
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">IS</span>IDEAL STUDIO
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, letterSpacing: '-0.02em' }}>{mode === 'in' ? 'Entrar' : 'Criar conta'}</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>Acesse seus dois workspaces.</p>
        </div>
        <Field label="E-mail">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Senha">
          <input className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {msg && <div style={{ fontSize: 13, color: msg.tone === 'bad' ? 'var(--bad)' : 'var(--good)' }}>{msg.text}</div>}
        <Button variant="primary" type="submit" loading={busy}>
          {mode === 'in' ? 'Entrar' : 'Criar conta'}
        </Button>
        <button type="button" className="btn ghost sm" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'Não tem conta? Criar agora' : 'Já tem conta? Entrar'}
        </button>
      </form>
    </div>
  );
}
