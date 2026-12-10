import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bell, Check, ChevronsUpDown, LogOut, Menu, MoreHorizontal, Plus, Search, Settings } from 'lucide-react';
import { ROLE_LABEL } from '../lib/auth';
import { useAccess } from '../lib/user-context';
import { WORKSPACES, type NavItem } from '../nav';
import { href, navigate } from '../lib/router';
import { useRoute } from '../lib/route-context';
import type { WorkspaceId } from '../lib/types';
import { useStore } from '../lib/store';
import { CommandPalette } from './CommandPalette';
import { QuickAdd } from './QuickAdd';
import { applyTheme, withThemeTransition } from '../lib/theme';
import { useNotifications } from './notifications';

export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute();
  const ws = WORKSPACES[route.ws];
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [quick, setQuick] = useState(false);

  useEffect(() => setDrawer(false), [route.ws, route.page]);
  // palette follows the open workspace; login screens fall back to the Madeireira palette
  useLayoutEffect(() => {
    applyTheme(route.ws);
  }, [route.ws]);
  useLayoutEffect(() => () => applyTheme(null), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      // "N" anywhere outside a text field opens Adicionar rápido
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'n' && !document.querySelector('.overlay')) {
        e.preventDefault();
        setQuick(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const current = ws.nav.find((n) => n.id === route.page);
  const dir = usePageDirection(route.ws, route.page, ws.nav);
  const mobileItems = ws.nav.filter((n) => n.mobile).slice(0, 4);
  const mobileIdx = mobileItems.findIndex((n) => n.id === route.page);

  return (
    <div className="shell" data-ws={route.ws}>
      <aside className="sidebar" data-open={drawer} aria-label="Navegação principal">
        <div className="brand">
          <span className="brand-mark">IS</span>IDEAL STUDIO
        </div>
        <WorkspaceSwitcher current={route.ws} />
        <div className="nav-label">{route.ws === 'madeireira' ? 'Marketing' : 'Negócio'}</div>
        <SideNav key={route.ws} items={ws.nav} wsId={route.ws} page={route.page} />
        <div className="sidebar-foot">
          <a className="nav-item" href={href(route.ws, 'configuracoes')} aria-current={route.page === 'configuracoes' ? 'page' : undefined}>
            <Settings />
            Configurações
          </a>
          <UserChip />
          <StorageBadge />
        </div>
      </aside>
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="btn ghost icon mobile-only" onClick={() => setDrawer(true)} aria-label="Abrir menu">
            <Menu />
          </button>
          <button className="search-trigger" onClick={() => setPalette(true)}>
            <Search size={15} />
            <span className="truncate">Buscar em {ws.name}…</span>
            <kbd>⌘K</kbd>
          </button>
          <span className="spacer" />
          <span className="muted truncate desktop-only" style={{ fontSize: 12.5 }}>
            {current?.label}
          </span>
          <button className="btn primary quick-trigger" onClick={() => setQuick(true)} aria-label="Adicionar rápido" title="Adicionar rápido (N)">
            <Plus />
            <span className="desktop-only">Adicionar</span>
          </button>
          <NotificationsButton />
        </header>
        <main className="content fade" key={`${route.ws}/${route.page}`} data-page={route.page} data-dir={dir}>
          {children}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Navegação rápida">
        <span
          className="mobile-nav-dot"
          aria-hidden
          style={{ transform: `translateX(${Math.max(mobileIdx, 0) * 100}%)`, opacity: mobileIdx < 0 ? 0 : 1 }}
        />
        {mobileItems.map((n) => (
          <a key={n.id} href={href(route.ws, n.id)} aria-current={route.page === n.id ? 'page' : undefined}>
            <n.icon />
            {n.label.split(' ')[0]}
          </a>
        ))}
        <button onClick={() => setDrawer(true)}>
          <MoreHorizontal />
          Mais
        </button>
      </nav>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      {quick && <QuickAdd onClose={() => setQuick(false)} />}
    </div>
  );
}

/**
 * Which way the page change travels, read from the sidebar order: going down the
 * list the new page rises from below, going up it settles from above. A workspace
 * switch has its own transition (the palette reveal), so the page itself stays put.
 */
function usePageDirection(wsId: WorkspaceId, page: string, nav: NavItem[]): 'down' | 'up' | 'none' {
  const order = (p: string) => (p === 'configuracoes' ? nav.length : nav.findIndex((n) => n.id === p));
  const prev = useRef<{ ws: WorkspaceId; page: string } | null>(null);
  const dir = useRef<'down' | 'up' | 'none'>('none');
  const last = prev.current;
  if (!last || last.ws !== wsId) dir.current = 'none';
  else if (last.page !== page) dir.current = order(page) >= order(last.page) ? 'down' : 'up';
  prev.current = { ws: wsId, page };
  return dir.current;
}

/** Row pitch of the sidebar list: .nav-item height (34px) + the list gap (2px). */
const NAV_PITCH = 36;
/** Decelerating stagger: early rows leave quickly, the tail bunches up (caps near 130ms). */
const navDelay = (i: number) => Math.round(130 * (1 - 0.78 ** i));

/**
 * Sidebar list with one shared "active" pill. The pill is a single element that
 * slides between rows with transform, so moving from Vendas to Clientes reads as
 * one motion instead of one row fading out and another fading in. The list is
 * keyed by workspace, so switching workspace replays the staggered entrance.
 */
function SideNav({ items, wsId, page }: { items: NavItem[]; wsId: WorkspaceId; page: string }) {
  const idx = items.findIndex((n) => n.id === page);
  const last = useRef(Math.max(idx, 0));
  if (idx >= 0) last.current = idx;
  return (
    <nav className="nav-rail" aria-label="Seções">
      <span
        className="nav-pill"
        aria-hidden
        style={{
          transform: `translateY(${last.current * NAV_PITCH}px)`,
          opacity: idx < 0 ? 0 : 1,
          animationDelay: `${navDelay(Math.max(idx, 0))}ms`,
        }}
      />
      {items.map((n, i) => (
        <a
          key={n.id}
          className="nav-item"
          href={href(wsId, n.id)}
          aria-current={page === n.id ? 'page' : undefined}
          style={{ animationDelay: `${navDelay(i)}ms` }}
        >
          <n.icon />
          {n.label}
        </a>
      ))}
    </nav>
  );
}

function UserChip() {
  const { user, logout } = useAccess();
  if (!user) return null;
  return (
    <div className="row" style={{ padding: '8px 6px 4px 10px', gap: 10 }}>
      <span className="avatar-initial" aria-hidden>{user.name.trim()[0]?.toUpperCase() || '?'}</span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <div className="truncate" style={{ fontSize: 13, fontWeight: 500 }}>{user.name}</div>
        <div className="faint" style={{ fontSize: 11.5 }}>{ROLE_LABEL[user.role]}</div>
      </span>
      <button className="btn ghost icon sm" onClick={logout} aria-label="Sair" title="Sair">
        <LogOut />
      </button>
    </div>
  );
}

function StorageBadge() {
  const { backend } = useStore();
  return (
    <div className="faint" style={{ fontSize: 11.5, padding: '6px 10px' }}>
      {backend.kind === 'supabase' ? 'Sincronizado com Supabase' : 'Dados salvos neste navegador'}
    </div>
  );
}

function WorkspaceSwitcher({ current }: { current: WorkspaceId }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const ws = WORKSPACES[current];
  const { workspaces } = useAccess();
  const options = Object.values(WORKSPACES).filter((w) => workspaces.includes(w.id));
  const single = options.length < 2;
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="ws-switch" ref={ref}>
      <button className="ws-trigger" onClick={() => !single && setOpen((o) => !o)} aria-haspopup={single ? undefined : 'menu'} aria-expanded={single ? undefined : open} data-single={single}>
        <span className="ws-icon" data-ws={current}>
          <img src={ws.logo} alt="" width={30} height={30} />
        </span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <div className="ws-name truncate">{ws.name}</div>
          <div className="ws-sub truncate">{ws.subtitle}</div>
        </span>
        {!single && <ChevronsUpDown size={15} className="muted" />}
      </button>
      {open && (
        <div className="ws-menu" role="menu">
          {options.map((w) => (
            <button
              key={w.id}
              className="ws-option"
              data-ws={w.id}
              role="menuitemradio"
              aria-checked={w.id === current}
              onClick={() => {
                setOpen(false);
                const box = ref.current?.querySelector('.ws-icon')?.getBoundingClientRect();
                if (w.id !== current)
                  withThemeTransition(
                    () => {
                      applyTheme(w.id);
                      navigate(w.id, 'dashboard');
                    },
                    box && { x: box.left + box.width / 2, y: box.top + box.height / 2 },
                  );
              }}
            >
              <span className="ws-icon" data-ws={w.id}>
                <img src={w.logo} alt="" width={30} height={30} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <div className="ws-name">{w.name}</div>
                <div className="ws-sub">{w.subtitle}</div>
              </span>
              {w.id === current && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationsButton() {
  const { items, unseen, markSeen } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const sorted = useMemo(() => [...items].sort((a, b) => a.rank - b.rank), [items]);
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button className="btn ghost icon" aria-label={`Notificações${unseen ? ` (${unseen} novas)` : ''}`} onClick={() => setOpen((o) => !o)} style={{ position: 'relative' }}>
        <Bell />
        {unseen > 0 && <span style={{ position: 'absolute', top: 7, right: 8, width: 7, height: 7, borderRadius: 4, background: 'var(--accent)', boxShadow: '0 0 0 2px var(--bg)' }} />}
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Notificações">
          <div className="row" style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
            <strong style={{ fontSize: 13 }}>Notificações</strong>
            <span className="spacer" />
            {unseen > 0 && (
              <button className="btn ghost sm" onClick={markSeen}>
                Marcar como vistas
              </button>
            )}
          </div>
          <div style={{ maxHeight: 380, overflowY: 'auto', padding: 6 }}>
            {sorted.length === 0 && <div className="empty" style={{ padding: 28 }}>Nada pendente por aqui.</div>}
            {sorted.map((n) => (
              <a key={n.id} href={n.href} onClick={() => setOpen(false)} className="palette-item" style={{ alignItems: 'flex-start' }}>
                <span style={{ width: 7, height: 7, borderRadius: 4, marginTop: 7, flexShrink: 0, background: n.tone === 'bad' ? 'var(--bad)' : n.tone === 'warn' ? 'var(--warn)' : 'var(--accent)', opacity: n.seen ? 0.3 : 1 }} />
                <span style={{ minWidth: 0 }}>
                  <div style={{ color: 'var(--text)', fontSize: 13 }}>{n.title}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {n.text}
                  </div>
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
