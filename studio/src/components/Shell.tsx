import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bell, Check, ChevronsUpDown, LogOut, Menu, MoreHorizontal, Plus, Search, Settings, X } from 'lucide-react';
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
import { dueLeads } from '../lib/wallet';
import { today } from '../lib/format';

export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute();
  const ws = WORKSPACES[route.ws];
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [quick, setQuick] = useState(false);
  const phone = useMedia('(max-width: 960px)');
  const sidebarRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const badges = useNavBadges(route.ws);

  useEffect(() => setDrawer(false), [route.ws, route.page]);
  // Open: focus goes into the drawer. Close: back to whatever opened it (menu or "Mais").
  useEffect(() => {
    if (drawer) {
      opener.current = document.activeElement as HTMLElement | null;
      closeRef.current?.focus({ preventScroll: true });
      const esc = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
      document.addEventListener('keydown', esc);
      return () => document.removeEventListener('keydown', esc);
    }
    const back = opener.current;
    opener.current = null;
    if (back && (document.activeElement === document.body || sidebarRef.current?.contains(document.activeElement))) back.focus({ preventScroll: true });
  }, [drawer]);
  useDrawerSwipe(sidebarRef, () => setDrawer(false));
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
      <aside className="sidebar" data-open={drawer} aria-label="Navegação principal" ref={sidebarRef} inert={phone && !drawer}>
        <div className="brand">
          <span className="brand-mark">IS</span>
          <span className="brand-name">IDEAL STUDIO</span>
          <button ref={closeRef} type="button" className="btn ghost icon drawer-close mobile-only" onClick={() => setDrawer(false)} aria-label="Fechar menu">
            <X />
          </button>
        </div>
        <WorkspaceSwitcher current={route.ws} />
        {!ws.nav.some((n) => n.group) && <div className="nav-label">{route.ws === 'madeireira' ? 'Marketing' : 'Negócio'}</div>}
        <SideNav key={route.ws} items={ws.nav} wsId={route.ws} page={route.page} badges={badges} />
        <div className="sidebar-foot">
          <a className="nav-item" href={href(route.ws, 'configuracoes')} aria-current={route.page === 'configuracoes' ? 'page' : undefined}>
            <span className="nav-ico" aria-hidden>
              <Settings />
            </span>
            Configurações
          </a>
          <UserChip />
          <StorageBadge />
        </div>
      </aside>
      <div className="scrim" data-open={drawer} onClick={() => setDrawer(false)} aria-hidden />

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

/** Decelerating stagger: early rows leave quickly, the tail bunches up (caps near 130ms). */
const navDelay = (i: number) => Math.round(130 * (1 - 0.78 ** i));

/**
 * Sidebar list with one shared "active" pill. The pill is a single element that
 * slides between rows with transform, so moving from Vendas to Clientes reads as
 * one motion instead of one row fading out and another fading in. Its place is
 * measured from the active row, so group labels and the taller phone rows need no
 * hand-kept numbers. The list is keyed by workspace, so switching workspace
 * replays the staggered entrance; opening the phone drawer plays the same wave.
 */
function SideNav({ items, wsId, page, badges }: { items: NavItem[]; wsId: WorkspaceId; page: string; badges: Record<string, number> }) {
  const rail = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ y: number; h: number } | null>(null);
  const active = items.some((n) => n.id === page);
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el) return;
    const measure = () => {
      const row = el.querySelector<HTMLElement>('.nav-item[aria-current="page"]');
      if (row) setPill((p) => (p && p.y === row.offsetTop && p.h === row.offsetHeight ? p : { y: row.offsetTop, h: row.offsetHeight }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [page]);
  // Groups count as rows in the wave, so the labels arrive in reading order with their items.
  const wave = new Map<string, number>();
  items.reduce((r, n) => (wave.set(n.id, r + (n.group ? 1 : 0)), r + (n.group ? 2 : 1)), 0);
  return (
    <nav className="nav-rail" aria-label="Seções" ref={rail}>
      <span
        className="nav-pill"
        aria-hidden
        style={{
          transform: `translateY(${pill?.y ?? 0}px)`,
          height: pill?.h,
          opacity: active && pill ? 1 : 0,
          animationDelay: `${navDelay(wave.get(page) ?? 0)}ms`,
        }}
      />
      {items.map((n) => {
        const count = badges[n.id] ?? 0;
        return (
          <Fragment key={n.id}>
            {n.group && (
              <div className="nav-group-label" style={{ animationDelay: `${navDelay(wave.get(n.id)! - 1)}ms` }}>
                {n.group}
              </div>
            )}
            <a
              className="nav-item"
              href={href(wsId, n.id)}
              aria-current={page === n.id ? 'page' : undefined}
              aria-label={count ? `${n.label}, ${count} para chamar hoje` : undefined}
              style={{ animationDelay: `${navDelay(wave.get(n.id)!)}ms` }}
            >
              <span className="nav-ico" aria-hidden>
                <n.icon />
              </span>
              <span className="truncate">{n.label}</span>
              {count > 0 && (
                <span className="nav-badge num" key={count} data-testid={`nav-badge-${n.id}`} aria-hidden>
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </a>
          </Fragment>
        );
      })}
    </nav>
  );
}

/** Leads due today on the Funil row (Pessoal only, and only once the column exists). */
function useNavBadges(wsId: WorkspaceId): Record<string, number> {
  const { data, schema } = useStore();
  return useMemo((): Record<string, number> => {
    if (wsId !== 'personal' || schema.missingTables.includes('leads') || schema.missingColumns.leads?.includes('next_contact')) return {};
    const n = dueLeads(data.leads, today()).length;
    return n ? { funil: n } : {};
  }, [wsId, data.leads, schema]);
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const sync = () => setOn(m.matches);
    sync();
    m.addEventListener('change', sync);
    return () => m.removeEventListener('change', sync);
  }, [query]);
  return on;
}

/**
 * Drag the open phone drawer to the left to close it. The panel follows the finger 1:1
 * (pulling right meets rising resistance); on release a long drag or a quick flick
 * closes it, anything else settles back. Vertical moves are left to the scroll.
 */
function useDrawerSwipe(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { x: number; y: number; t: number; id: number } | null = null;
    let dragging = false;
    let dx = 0;
    const live = () => el.dataset.open === 'true' && matchMedia('(max-width: 960px)').matches;
    const down = (e: PointerEvent) => {
      if (start || !live() || (e.pointerType === 'mouse' && e.button !== 0)) return; // one finger at a time
      start = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
      dragging = false;
      dx = 0;
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const mx = e.clientX - start.x;
      const my = e.clientY - start.y;
      if (!dragging) {
        if (Math.abs(my) > 8 && Math.abs(my) > Math.abs(mx)) return void (start = null); // it is a scroll
        if (Math.abs(mx) < 8 || Math.abs(mx) < Math.abs(my)) return;
        dragging = true;
        el.setPointerCapture(e.pointerId);
        el.style.transition = 'none';
      }
      dx = mx < 0 ? mx : 24 * (1 - 1 / (1 + mx / 60)); // friction to the right, never a wall
      el.style.transform = `translateX(${dx}px)`;
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const went = dragging;
      const speed = Math.abs(dx) / Math.max(1, e.timeStamp - start.t);
      start = null;
      dragging = false;
      if (!went) return;
      // The release animates from where the finger left it: the inline values go and the CSS transition takes over.
      el.style.transition = '';
      el.style.transform = '';
      // A drag is not a tap: keep the click that follows it from opening a link.
      // The browser sends that click right after the release, so the blocker only lives a moment.
      const block = (c: MouseEvent) => (c.preventDefault(), c.stopPropagation());
      el.addEventListener('click', block, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', block, { capture: true }), 60);
      if (-dx > el.offsetWidth * 0.35 || (speed > 0.45 && -dx > 48)) close.current();
    };
    // Links would start the browser's own link drag a few pixels in and cancel ours.
    const noNativeDrag = (e: DragEvent) => e.preventDefault();
    el.addEventListener('dragstart', noNativeDrag);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('dragstart', noNativeDrag);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [ref]);
}

function UserChip() {
  const { user, logout } = useAccess();
  if (!user) return null;
  return (
    <div className="row user-chip">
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
    <div className="sync-row faint">
      {backend.kind === 'supabase' && <span className="sync-dot" aria-hidden />}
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
