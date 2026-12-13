import { describe, expect, it, vi } from 'vitest';
import { alreadyInFunnel, buildQuery, cartoTiles, fetchProspects, filterByQual, parseElements, scoreOf, SEGMENTS } from './radar';
import type { Lead, Prospect } from './types';

describe('buildQuery', () => {
  it('asks for every filter of the segment around each marked area', () => {
    const q = buildQuery([{ kind: 'circle', lat: -23.5, lng: -46.6, r: 1500 }], 'pet');
    expect(q.startsWith('[out:json][timeout:30];(')).toBe(true);
    expect(q.endsWith(');out center tags 400;')).toBe(true);
    expect(q).toContain('nwr["shop"="pet"]["name"](around:1500,-23.50000,-46.60000);');
    expect(q).toContain('nwr["amenity"="veterinary"]["name"](around:1500,-23.50000,-46.60000);');
  });
  it('uses the visible map when no area is marked', () => {
    const q = buildQuery([{ kind: 'bbox', s: -23.6, w: -46.7, n: -23.4, e: -46.5 }], 'beleza');
    expect(q).toContain('(-23.60000,-46.70000,-23.40000,-46.50000);');
  });
  it('has the twelve segments of the original app', () => {
    expect(Object.keys(SEGMENTS)).toEqual(['todos', 'food', 'saude', 'beleza', 'fit', 'pet', 'auto', 'lojas', 'merc', 'serv', 'edu', 'hosp']);
  });
});

describe('scoreOf', () => {
  it('rewards no website and an easy contact', () => {
    expect(scoreOf({})).toBe(70);
    expect(scoreOf({ website: 'x', phone: '1' })).toBe(55);
    expect(scoreOf({ phone: '1', 'addr:street': 'R', opening_hours: 'x' })).toBe(100);
  });
});

describe('parseElements', () => {
  const el = (id: number, tags: Record<string, string>, extra: object = { lat: -23.5, lon: -46.6 }) => ({ type: 'node', id, tags, ...extra });
  it('drops repeated places', () => {
    const r = parseElements({ elements: [el(1, { name: 'A' }), el(1, { name: 'A' })] }, { keyword: '', fallbackCity: '' });
    expect(r.length).toBe(1);
    expect(r[0].osm).toBe('node/1');
  });
  it('uses the center of ways and areas', () => {
    const r = parseElements({ elements: [{ type: 'way', id: 9, tags: { name: 'B' }, center: { lat: 1, lon: 2 } }] }, { keyword: '', fallbackCity: '' });
    expect([r[0].lat, r[0].lng]).toEqual([1, 2]);
  });
  it('filters by a word in the name, ignoring accents and case', () => {
    const r = parseElements({ elements: [el(1, { name: 'Pizzaria Bella' }), el(2, { name: 'PIZZA&CIA' }), el(3, { name: 'Padaria Sol' }), el(4, { name: 'Pízza Nápoli' })] }, { keyword: 'pizza', fallbackCity: '' });
    expect(r.map((x) => x.name).sort()).toEqual(['PIZZA&CIA', 'Pizzaria Bella', 'Pízza Nápoli']);
  });
  it('fills category, phone, address, city and flags', () => {
    const [p] = parseElements(
      { elements: [el(1, { name: 'Bar X', amenity: 'bar', 'contact:phone': '11 9999-0000', 'addr:street': 'Rua A', 'addr:housenumber': '10', 'contact:instagram': 'barx', opening_hours: 'Mo-Fr' })] },
      { keyword: '', fallbackCity: 'Mogi' },
    );
    expect(p).toMatchObject({ cat: 'Bar', phone: '11 9999-0000', addr: 'Rua A, 10', city: 'Mogi', site: false, insta: true, hours: true, score: 100 });
  });
  it('puts the best opportunities first', () => {
    const r = parseElements({ elements: [el(1, { name: 'Com site', website: 'x' }), el(2, { name: 'Sem site', phone: '1' })] }, { keyword: '', fallbackCity: '' });
    expect(r.map((x) => x.name)).toEqual(['Sem site', 'Com site']);
  });
});

describe('filterByQual', () => {
  const p = (name: string, site: boolean, phone: string) => ({ name, site, phone }) as Prospect;
  const list = [p('a', true, '1'), p('b', false, '1'), p('c', false, '')];
  it('keeps what each qualification asks for', () => {
    expect(filterByQual(list, 'nosite').map((x) => x.name)).toEqual(['b', 'c']);
    expect(filterByQual(list, 'phone').map((x) => x.name)).toEqual(['b']);
    expect(filterByQual(list, 'all').length).toBe(3);
  });
});

describe('alreadyInFunnel', () => {
  it('matches on the OpenStreetMap reference', () => {
    const leads = [{ osm_ref: 'node/1' }, { osm_ref: '' }] as Lead[];
    expect(alreadyInFunnel(leads, 'node/1')).toBe(true);
    expect(alreadyInFunnel(leads, 'node/2')).toBe(false);
    expect(alreadyInFunnel(leads, '')).toBe(false);
  });
});

describe('fetchProspects', () => {
  const ok = { elements: [] };
  const res = (status: number) => ({ ok: status === 200, status, json: async () => ok }) as Response;
  it('falls back to the mirror when the main server is busy', async () => {
    const calls: string[] = [];
    const f = (async (url: string) => (calls.push(url), res(calls.length === 1 ? 504 : 200))) as unknown as typeof fetch;
    await expect(fetchProspects('q', f)).resolves.toEqual(ok);
    expect(calls).toEqual(['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']);
  });
  it('does not take a server error inside a 200 answer for an empty area', async () => {
    // Overpass answers 200 with a remark and no elements when the query runs out of time or memory.
    const found = { elements: [{ type: 'node', id: 1, tags: { name: 'Padaria' } }] };
    const answers = [{ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 31 seconds.' }, found];
    const calls: string[] = [];
    const f = (async (url: string) => (calls.push(url), new Response(JSON.stringify(answers[calls.length - 1]), { status: 200 }))) as unknown as typeof fetch;
    await expect(fetchProspects('q', f)).resolves.toEqual(found);
    expect(calls).toHaveLength(2);
  });
  it('skips a server that answers 200 with an error page instead of data', async () => {
    const calls: string[] = [];
    const f = (async (url: string) => {
      calls.push(url);
      return calls.length === 1
        ? new Response('<html><p>Error: runtime error: open64: 2 No such file or directory</p></html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
        : new Response('{"elements":[]}', { status: 200 });
    }) as unknown as typeof fetch;
    await expect(fetchProspects('q', f)).resolves.toEqual({ elements: [] });
    expect(calls).toHaveLength(2);
  });
  it('says the servers are busy when every answer is a runtime error', async () => {
    const f = (async () => new Response('{"elements":[],"remark":"runtime error: Query ran out of memory"}', { status: 200 })) as unknown as typeof fetch;
    await expect(fetchProspects('q', f)).rejects.toThrow('busy');
  });
  it('says the servers are busy when both fail', async () => {
    const f = (async () => res(504)) as unknown as typeof fetch;
    await expect(fetchProspects('q', f)).rejects.toThrow('busy');
  });
  it('treats a network error like a busy server', async () => {
    const f = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(fetchProspects('q', f)).rejects.toThrow('busy');
  });
});

describe('fetchProspects in a viewer that forwards fetch', () => {
  it('sends nothing that cannot be copied (no AbortSignal)', async () => {
    const fetchFn = (async (_u: string, init?: RequestInit) => {
      // A postMessage bridge structured-clones the request; browsers refuse to clone an AbortSignal.
      if (init?.signal) throw new DOMException('AbortSignal object could not be cloned.', 'DataCloneError');
      structuredClone(init);
      return new Response(JSON.stringify({ elements: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    await expect(fetchProspects('q', fetchFn)).resolves.toEqual({ elements: [] });
  });
  it('gives up on a server that never answers and tries the next one', async () => {
    vi.useFakeTimers();
    try {
      const hits: string[] = [];
      const fetchFn = ((u: string) => {
        hits.push(u);
        return hits.length === 1 ? new Promise<Response>(() => {}) : Promise.resolve(new Response('{"elements":[]}', { status: 200 }));
      }) as unknown as typeof fetch;
      const p = fetchProspects('q', fetchFn);
      await vi.advanceTimersByTimeAsync(35_000);
      await expect(p).resolves.toEqual({ elements: [] });
      expect(hits).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('cartoTiles', () => {
  it('uses the keyed CARTO address, dark style, with the free one as fallback', () => {
    expect(cartoTiles('cb1_abc')).toEqual({
      url: 'https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=cb1_abc',
      fallback: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    });
  });
  it('without a key keeps the free address', () => {
    expect(cartoTiles('').url).toBe('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png');
    expect(cartoTiles(undefined).fallback).toBeNull();
  });
});
