import { useEffect, useState } from 'react';
import type { WorkspaceId } from './types';

export interface Route {
  ws: WorkspaceId;
  page: string;
  params: URLSearchParams;
}

export function parseHash(hash = location.hash): Route | null {
  const raw = hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const [ws, page = 'dashboard'] = path.split('/');
  if (ws !== 'madeireira' && ws !== 'personal') return null;
  return { ws, page: page || 'dashboard', params: new URLSearchParams(query) };
}

export function href(ws: WorkspaceId, page = 'dashboard', params?: Record<string, string>) {
  const q = params ? new URLSearchParams(params).toString() : '';
  return `#/${ws}/${page}${q ? `?${q}` : ''}`;
}

export function navigate(ws: WorkspaceId, page = 'dashboard', params?: Record<string, string>) {
  location.hash = href(ws, page, params);
}

export function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}
