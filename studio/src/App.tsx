import { lazy, Suspense, useEffect, useMemo, type ComponentType } from 'react';
import { Toaster } from 'sonner';
import { LocalBackend } from './lib/backend/local';
import { supabaseConfig } from './lib/backend/config';
import type { Backend } from './lib/backend/types';
import { getPrefs, setPrefs } from './lib/prefs';
import { navigate, parseHash, useHash } from './lib/router';
import { RouteCtx, useRoute } from './lib/route-context';
import { DataProvider, useStore } from './lib/store';
import type { WorkspaceId } from './lib/types';
import { Shell } from './components/Shell';
import { SchemaNotice } from './components/SchemaNotice';
import { PageSkeleton } from './components/Skeleton';
import { ConfirmHost, Empty, Button } from './components/ui';
import { Settings } from './pages/Settings';
import { LocalLogin } from './pages/LocalLogin';
import { logout, useCurrentUser } from './lib/auth';
import { AccessCtx, type Access } from './lib/user-context';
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
import { Funnel } from './workspaces/personal/Funnel';
import { Today } from './workspaces/personal/Today';
import { Radar } from './workspaces/personal/Radar';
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
    funil: Funnel,
    radar: Radar,
    vendas: Sales,
    hoje: Today,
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
      <Toaster position="bottom-right" toastOptions={{ style: { background: 'var(--surface)', border: '1px solid var(--border-strong)', color: 'var(--text)', boxShadow: 'var(--shadow-lg)' } }} />
      <ConfirmHost />
      {useSupabase ? (
        <Suspense fallback={<div className="loading-screen"><span className="spinner" /></div>}>
          <SupabaseGate render={(b, access) => <Workspace key={access.user?.id} backend={b} access={access} />} />
        </Suspense>
      ) : (
        <LocalGate />
      )}
    </>
  );
}

let _local: LocalBackend | null = null;
const localBackend = () => (_local ??= new LocalBackend());

/** Browser-only mode: local accounts decide who opens which workspace. */
function LocalGate() {
  const user = useCurrentUser();
  if (!user) return <LocalLogin />;
  return <Workspace key={user.id} backend={localBackend()} access={{ mode: 'local', user, workspaces: user.workspaces, logout }} />;
}

const ALL: Access = { mode: 'none', user: null, workspaces: ['madeireira', 'personal'], logout: () => undefined };

function Workspace({ backend, access = ALL }: { backend: Backend; access?: Access }) {
  const hash = useHash();
  const parsed = useMemo(() => parseHash(hash), [hash]);
  const allowed = access.workspaces;
  // a route to a workspace this user may not open is treated as no route at all
  const route = parsed && allowed.includes(parsed.ws) ? parsed : null;
  useEffect(() => {
    if (!route) {
      const last = getPrefs().lastWorkspace;
      navigate(allowed.includes(last) ? last : allowed[0], 'dashboard');
    } else if (route.ws !== getPrefs().lastWorkspace) setPrefs({ lastWorkspace: route.ws });
  }, [route, allowed]);
  if (!route) return null;
  const Page = PAGES[route.ws][route.page];
  return (
    <AccessCtx.Provider value={access}>
    <RouteCtx.Provider value={route}>
      <DataProvider backend={backend} ws={route.ws}>
        <Shell>{Page ? <Guard><Page /></Guard> : <Empty title="Página não encontrada" action={<Button onClick={() => navigate(route.ws)}>Voltar ao dashboard</Button>} />}</Shell>
      </DataProvider>
    </RouteCtx.Provider>
    </AccessCtx.Provider>
  );
}

function Guard({ children }: { children: React.ReactNode }) {
  const { loading, error, reload } = useStore();
  const route = useRoute();
  if (error) return <Empty title="Erro ao carregar dados" text={error} action={<Button onClick={reload}>Tentar novamente</Button>} />;
  if (loading) return <PageSkeleton page={route.page} ws={route.ws} />;
  return (
    <>
      <SchemaNotice />
      {children}
    </>
  );
}
