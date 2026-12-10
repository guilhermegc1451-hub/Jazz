import type { WorkspaceId } from './types';

const THEME_COLOR: Record<WorkspaceId, string> = { madeireira: '#e8d8be', personal: '#0b0b0c' };

/** Applies a workspace's palette to the whole document (modals and toasts included). */
export function applyTheme(ws: WorkspaceId | null) {
  const root = document.documentElement;
  if (ws) root.dataset.theme = ws;
  else delete root.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[ws ?? 'madeireira']);
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Runs a change that swaps the palette. The new workspace is revealed by a circle
 * that grows out of `origin` (the switcher the user clicked), so the change reads
 * as coming from that control. It is a View Transition: two composited snapshots,
 * nothing re-laid out per frame. Reduced motion gets a plain crossfade; browsers
 * without View Transitions swap instantly.
 */
export function withThemeTransition(change: () => void, origin?: { x: number; y: number }) {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => unknown };
  if (!doc.startViewTransition) return change();
  const root = document.documentElement;
  if (origin && !reduced()) {
    // radius that reaches the farthest corner from the origin
    const r = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y));
    root.style.setProperty('--vt-r', `${Math.ceil(r)}px`);
    root.dataset.vt = 'reveal';
  } else root.dataset.vt = 'fade';
  const t = doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        // resolve once the hash change has been rendered by React
        const done = () => setTimeout(resolve, 30);
        const guard = setTimeout(resolve, 400);
        window.addEventListener('hashchange', () => { clearTimeout(guard); done(); }, { once: true });
        change();
      }),
  ) as { ready?: Promise<void>; finished?: Promise<void> };
  if (root.dataset.vt === 'reveal' && origin)
    t.ready
      ?.then(() => {
        const at = `at ${origin.x}px ${origin.y}px`;
        root.animate(
          { clipPath: [`circle(0px ${at})`, `circle(${root.style.getPropertyValue('--vt-r')} ${at})`] },
          // a deliberate, rare change of context: longer than UI feedback, decelerating so it starts at once
          { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => undefined);
  t.finished?.finally(() => delete root.dataset.vt);
}
