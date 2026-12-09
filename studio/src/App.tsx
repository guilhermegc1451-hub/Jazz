import { lazy, Suspense, useEffect, useMemo, type ComponentType } from 'react';
import { Toaster } from 'sonner';
import { LocalBackend } from './lib/backend/local';
import { supabaseConfig } from './lib/backend/config';
import type { Backend } from './lib/backend/types';
import { getPrefs, setPrefs } from './lib/prefs';
import { navigate, parseHash, useHash } from './lib/router';
import { RouteCtx } from './lib/route-context';
import { DataProvider, useStore } from './lib/store';
import type { WorkspaceId } from './lib/types';
import { Shell } from './components/Shell';
import { ConfirmHost, Empty, Button } from './components/ui';
import { Settings } from './pages/Settings';
import { MDashboard } from './workspaces/madeireira/Dashboard';
import { Publications } from './workspaces/madeireira/Publications';
import { InstagramPreview } from './workspaces/madeireira/InstagramPreview';
import { Stories } from './workspaces/madeireira/Stories';
import { CalendarPage } from './workspaces/madeireira/Calendar';
import { MediaLibrary } from './workspaces/madeireira/MediaLibrary';
import { Planning } from './workspaces/madeireira/Planning';
import { Reports } from './workspaces/madeireira/Reports';
import { PDashboard } from './workspaces/personal/Dashboard';
import { Sales } from './workspaces/personal/Sales';
import { Customers } from './workspaces/personal/Customers';
import { Products } from './workspaces/personal/Products';
import { Pricing } from './workspaces/personal/Pricing';
import { Projects } from './workspaces/personal/Projects';
import { Finance } from './workspaces/personal/Finance';
import { HistoryPage } from './workspaces/personal/History';

const PAGES: Record<WorkspaceId, Record<string, ComponentType>> = {
  madeireira: {
    dashboard: MDashboard,
    publicacoes: Publications,
    instagram: InstagramPreview,
    stories: Stories,
    calendario: CalendarPage,
    midia: MediaLibrary,
    planejamento: Planning,
    relatorios: Reports,
    configuracoes: Settings,
  },
  personal: {
    dashboard: PDashboard,
    vendas: Sales,
    clientes: Customers,
    sites: Products,
    precos: Pricing,
    projetos: Projects,
    financeiro: Finance,
    historico: HistoryPage,
    configuracoes: Settings,
  },
};

// Supabase (and its SDK) is only loaded when configured.
const SupabaseGate = lazy(() => import('./SupabaseGate'));
const useSupabase = !!supabaseConfig();

export function App() {
  return (
    <>
      <Toaster theme="dark" position="bottom-right" toastOptions={{ style: { background: '#22252A', border: '1px solid rgba(255,255,255,0.1)', color: '#F5F5F5' } }} />
      <ConfirmHost />
      {useSupabase ? (
        <Suspense fallback={<div className="loading-screen"><span className="spinner" /></div>}>
          <SupabaseGate render={(b) => <Workspace backend={b} />} />
        </Suspense>
      ) : (
        <Workspace backend={localBackend()} />
      )}
    </>
  );
}

let _local: LocalBackend | null = null;
const localBackend = () => (_local ??= new LocalBackend());

function Workspace({ backend }: { backend: Backend }) {
  const hash = useHash();
  const route = useMemo(() => parseHash(hash), [hash]);
  useEffect(() => {
    if (!route) navigate(getPrefs().lastWorkspace, 'dashboard');
    else if (route.ws !== getPrefs().lastWorkspace) setPrefs({ lastWorkspace: route.ws });
  }, [route]);
  if (!route) return null;
  const Page = PAGES[route.ws][route.page];
  return (
    <RouteCtx.Provider value={route}>
      <DataProvider backend={backend} ws={route.ws}>
        <Shell>{Page ? <Guard><Page /></Guard> : <Empty title="Página não encontrada" action={<Button onClick={() => navigate(route.ws)}>Voltar ao dashboard</Button>} />}</Shell>
      </DataProvider>
    </RouteCtx.Provider>
  );
}

function Guard({ children }: { children: React.ReactNode }) {
  const { loading, error, reload } = useStore();
  if (error) return <Empty title="Erro ao carregar dados" text={error} action={<Button onClick={reload}>Tentar novamente</Button>} />;
  if (loading) return <div className="empty"><span className="spinner" /></div>;
  return <>{children}</>;
}
