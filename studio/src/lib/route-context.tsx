import { createContext, useContext } from 'react';
import type { Route } from './router';

export const RouteCtx = createContext<Route | null>(null);
export function useRoute(): Route {
  const r = useContext(RouteCtx);
  if (!r) throw new Error('useRoute outside provider');
  return r;
}
/** Remove one query param from the current hash without adding history noise. */
export function clearParam(key: string) {
  const [path, q = ''] = location.hash.split('?');
  const p = new URLSearchParams(q);
  if (!p.has(key)) return;
  p.delete(key);
  const s = p.toString();
  history.replaceState(null, '', `${path}${s ? `?${s}` : ''}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
