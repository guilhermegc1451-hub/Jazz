import { useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { SupabaseBackend, makeSupabaseClient } from './lib/backend/supabase';
import type { Backend } from './lib/backend/types';
import { Button, Empty } from './components/ui';
import { Login } from './pages/Login';

const supabase = makeSupabaseClient();

export default function SupabaseGate({ render }: { render: (b: Backend) => ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [backend, setBackend] = useState<SupabaseBackend | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase!.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase!.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session) {
      setBackend(null);
      return;
    }
    const b = new SupabaseBackend(supabase!);
    b.init()
      .then(() => setBackend(b))
      .catch((e) => setError((e as Error).message));
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (session === undefined) return <div className="loading-screen"><span className="spinner" /></div>;
  if (!session) return <Login client={supabase!} />;
  if (error)
    return (
      <div className="loading-screen">
        <Empty title="Não foi possível conectar ao Supabase" text={error} action={<Button onClick={() => supabase!.auth.signOut()}>Sair</Button>} />
      </div>
    );
  if (!backend) return <div className="loading-screen"><span className="spinner" /></div>;
  return <>{render(backend)}</>;
}

