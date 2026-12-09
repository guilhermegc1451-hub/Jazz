import type { WorkspaceId } from './types';

export interface Prefs {
  displayName: string;
  dateFormat: 'short' | 'long';
  weekStartsOn: 0 | 1;
  showSafeAreas: boolean;
  gridRatio: '3:4' | '1:1';
  lastWorkspace: WorkspaceId;
}
const KEY = 'ideal-studio:prefs';
const DEFAULTS: Prefs = {
  displayName: '',
  dateFormat: 'short',
  weekStartsOn: 0,
  showSafeAreas: true,
  gridRatio: '3:4',
  lastWorkspace: 'madeireira',
};
let cache: Prefs | null = null;
const listeners = new Set<() => void>();

export function getPrefs(): Prefs {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache!;
}
export function setPrefs(patch: Partial<Prefs>) {
  cache = { ...getPrefs(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(cache));
  listeners.forEach((l) => l());
}
export function subscribePrefs(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
