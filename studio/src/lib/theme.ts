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
 * Runs a change that swaps the palette as one short crossfade of the page
 * snapshot (View Transitions: composited, nothing re-laid out per frame).
 * Falls back to an instant swap where unsupported or with reduced motion.
 */
export function withThemeTransition(change: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => unknown };
  if (!doc.startViewTransition || reduced()) return change();
  doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        // resolve once the hash change has been rendered by React
        const done = () => setTimeout(resolve, 30);
        const guard = setTimeout(resolve, 400);
        window.addEventListener('hashchange', () => { clearTimeout(guard); done(); }, { once: true });
        change();
      }),
  );
}
