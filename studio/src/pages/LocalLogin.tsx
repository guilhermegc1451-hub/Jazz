import { useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { Button, copyText, Field } from '../components/ui';
import { createOwner, hasUsers, login, newRecoveryCode, recoverOwner } from '../lib/auth';

type Mode = 'login' | 'setup' | 'recover';

/** Login screen for the browser-only mode; first run creates the owner account. */
export function LocalLogin() {
  const [mode, setMode] = useState<Mode>(hasUsers() ? 'login' : 'setup');
  const [name, setName] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const [recovery] = useState(newRecoveryCode);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if ((mode === 'setup' || mode === 'recover') && password !== password2) return setError('As senhas não conferem.');
    if (mode === 'setup' && !saved) return setError('Confirme que guardou o código de recuperação.');
    setBusy(true);
    try {
      if (mode === 'login') await login(user, password);
      else if (mode === 'setup') await createOwner(name, user, password, recovery);
      else await recoverOwner(code, password);
    } catch (err) {
      setError((err as Error).message);
      setPassword('');
      setPassword2('');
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
          <h1 style={{ margin: 0, fontSize: 20, letterSpacing: '-0.02em' }}>
            {mode === 'login' ? 'Entrar' : mode === 'setup' ? 'Criar acesso do proprietário' : 'Recuperar acesso'}
          </h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5 }}>
            {mode === 'login'
              ? 'Use o usuário e a senha que você recebeu.'
              : mode === 'setup'
                ? 'Primeiro acesso neste navegador. Seus dados já salvos continuam aqui.'
                : 'Use o código de recuperação do proprietário para definir uma nova senha.'}
          </p>
        </div>
        {mode === 'setup' && (
          <Field label="Seu nome">
            <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
          </Field>
        )}
        {mode !== 'recover' && (
          <Field label="Usuário">
            <input className="input" autoFocus={mode === 'login'} value={user} onChange={(e) => setUser(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" maxLength={60} required />
          </Field>
        )}
        {mode === 'recover' && (
          <Field label="Código de recuperação">
            <input className="input mono" autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" required />
          </Field>
        )}
        <Field label={mode === 'login' ? 'Senha' : 'Nova senha'} hint={mode !== 'login' ? 'Mínimo de 6 caracteres.' : undefined}>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
        </Field>
        {mode !== 'login' && (
          <Field label="Repita a senha">
            <input className="input" type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" required />
          </Field>
        )}
        {mode === 'setup' && (
          <div className="stack" style={{ gap: 8, padding: 12, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)' }}>
            <div className="row" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
              <KeyRound size={14} /> Código de recuperação
            </div>
            <div className="row">
              <strong className="mono" style={{ fontSize: 16, letterSpacing: '0.06em', flex: 1 }}>{recovery}</strong>
              <Button size="sm" icon={<Copy />} onClick={() => copyText(recovery)}>
                Copiar
              </Button>
            </div>
            <span className="faint" style={{ fontSize: 12 }}>Anote em local seguro. É a única forma de recuperar a senha do proprietário.</span>
            <label className="row" style={{ fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} style={{ accentColor: 'var(--text)' }} />
              Guardei o código
            </label>
          </div>
        )}
        {error && (
          <div role="alert" style={{ fontSize: 13, color: 'var(--bad)' }}>
            {error}
          </div>
        )}
        <Button variant="primary" type="submit" loading={busy}>
          {mode === 'login' ? 'Entrar' : mode === 'setup' ? 'Criar acesso' : 'Salvar nova senha'}
        </Button>
        {mode === 'login' && (
          <button type="button" className="btn ghost sm" onClick={() => { setMode('recover'); setError(null); }}>
            Esqueci a senha do proprietário
          </button>
        )}
        {mode === 'recover' && (
          <button type="button" className="btn ghost sm" onClick={() => { setMode('login'); setError(null); }}>
            Voltar para entrar
          </button>
        )}
        {mode === 'login' && <p className="faint" style={{ margin: 0, fontSize: 12, textAlign: 'center' }}>Outros usuários: peça ao proprietário ou administrador para redefinir a senha.</p>}
      </form>
    </div>
  );
}
