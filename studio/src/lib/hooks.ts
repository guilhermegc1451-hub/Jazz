import { useEffect, useState } from 'react';
import { clearParam, useRoute } from './route-context';
import { useStore } from './store';
import { getPrefs, subscribePrefs, type Prefs } from './prefs';
import { useSyncExternalStore } from 'react';

/** Handles deep links like #/personal/vendas?open=<id> coming from search / notifications. */
export function useOpenParam(handler: (id: string) => boolean | void) {
  const route = useRoute();
  const { loading } = useStore();
  const id = route.params.get('open');
  useEffect(() => {
    if (!id || loading) return;
    handler(id);
    clearParam('open');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loading]);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribePrefs, getPrefs);
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}
