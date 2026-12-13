import { normalize } from './format';
import type { Lead, Prospect } from './types';

export type { Prospect };

/**
 * Radar: finds businesses on OpenStreetMap (free, no key) and ranks the ones without
 * a website. Queries run from the user's browser, only when they tap "Mapear".
 */

export const SEGMENTS: Record<string, { label: string; filters: string[] }> = {
  todos: { label: 'Todos os segmentos', filters: ['["shop"]', '["craft"]', '["office"]', '["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream|clinic|dentist|doctors|veterinary|driving_school|car_wash)$"]', '["leisure"="fitness_centre"]', '["tourism"~"^(hotel|guest_house|motel)$"]'] },
  food: { label: 'Restaurantes, bares e padarias', filters: ['["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream)$"]', '["shop"~"^(bakery|pastry|confectionery)$"]'] },
  saude: { label: 'Clínicas, dentistas e farmácias', filters: ['["amenity"~"^(clinic|dentist|doctors|pharmacy)$"]', '["healthcare"]'] },
  beleza: { label: 'Salões, barbearias e estética', filters: ['["shop"~"^(hairdresser|beauty|cosmetics|massage)$"]'] },
  fit: { label: 'Academias e estúdios', filters: ['["leisure"~"^(fitness_centre|sports_centre)$"]', '["sport"="fitness"]'] },
  pet: { label: 'Pet shops e veterinários', filters: ['["shop"="pet"]', '["amenity"="veterinary"]'] },
  auto: { label: 'Oficinas, autopeças e lava-rápido', filters: ['["shop"~"^(car_repair|car|car_parts|tyres|motorcycle)$"]', '["amenity"="car_wash"]'] },
  lojas: { label: 'Lojas (roupas, móveis, presentes...)', filters: ['["shop"~"^(clothes|shoes|jewelry|furniture|hardware|doityourself|electronics|mobile_phone|gift|florist|optician|bag|sports|toys)$"]'] },
  merc: { label: 'Mercados e açougues', filters: ['["shop"~"^(supermarket|convenience|butcher|greengrocer|deli)$"]'] },
  serv: { label: 'Escritórios e prestadores', filters: ['["office"]', '["craft"]'] },
  edu: { label: 'Escolas e cursos', filters: ['["amenity"~"^(school|kindergarten|driving_school|language_school|music_school|college)$"]'] },
  hosp: { label: 'Hotéis e pousadas', filters: ['["tourism"~"^(hotel|guest_house|hostel|motel)$"]'] },
};

export type Qual = 'nosite' | 'phone' | 'all';
export const QUALS: { id: Qual; label: string; hint: string }[] = [
  { id: 'nosite', label: 'Sem site', hint: 'Só empresas sem site cadastrado. É onde a JAZZBIT entra.' },
  { id: 'phone', label: 'Sem site + telefone', hint: 'Sem site e com telefone, prontas para chamar no WhatsApp.' },
  { id: 'all', label: 'Todas', hint: 'Mostra tudo, com e sem site.' },
];

export const CATEGORY_LABEL: Record<string, string> = {
  restaurant: 'Restaurante', cafe: 'Café', fast_food: 'Lanchonete', bar: 'Bar', bakery: 'Padaria', hairdresser: 'Salão/Barbearia', beauty: 'Estética',
  clinic: 'Clínica', dentist: 'Dentista', doctors: 'Consultório', pharmacy: 'Farmácia', fitness_centre: 'Academia', pet: 'Pet shop', veterinary: 'Veterinário',
  car_repair: 'Oficina', car_parts: 'Autopeças', car_wash: 'Lava-rápido', clothes: 'Loja de roupas', supermarket: 'Mercado', convenience: 'Conveniência',
  butcher: 'Açougue', furniture: 'Móveis', hardware: 'Material de construção', florist: 'Floricultura', hotel: 'Hotel', guest_house: 'Pousada',
  school: 'Escola', driving_school: 'Autoescola',
};

export type Area = { kind: 'circle'; lat: number; lng: number; r: number } | { kind: 'bbox'; s: number; w: number; n: number; e: number };

const f5 = (n: number) => n.toFixed(5);
export function buildQuery(areas: Area[], segment: string): string {
  const filters = (SEGMENTS[segment] ?? SEGMENTS.todos).filters;
  const where = areas.map((a) => (a.kind === 'circle' ? `(around:${a.r},${f5(a.lat)},${f5(a.lng)})` : `(${f5(a.s)},${f5(a.w)},${f5(a.n)},${f5(a.e)})`));
  const body = where.flatMap((w) => filters.map((f) => `nwr${f}["name"]${w};`)).join('');
  return `[out:json][timeout:30];(${body});out center tags 400;`;
}

type Tags = Record<string, string | undefined>;
export interface OsmElement {
  type: string;
  id: number;
  tags?: Tags;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
}
export interface OsmJson {
  elements: OsmElement[];
  /** Overpass puts its runtime errors here (timeout, out of memory) and still answers 200. */
  remark?: string;
}

/** True only for a real answer: a list of elements, not an error reported inside a 200. */
function isRealAnswer(j: OsmJson | null): j is OsmJson {
  if (!j || !Array.isArray(j.elements)) return false;
  // A runtime error with nothing found means the server gave up, not that the area is empty.
  return !(j.elements.length === 0 && /error/i.test(j.remark ?? ''));
}

const hasSite = (t: Tags) => !!(t.website || t['contact:website'] || t.url || t['website:menu']);
const phoneOf = (t: Tags) => t.phone || t['contact:phone'] || t['contact:mobile'] || t.mobile || t['contact:whatsapp'] || '';
const addrOf = (t: Tags) => [t['addr:street'] && t['addr:street'] + (t['addr:housenumber'] ? `, ${t['addr:housenumber']}` : ''), t['addr:suburb'], t['addr:city']].filter(Boolean).join(' · ');
const catOf = (t: Tags) => {
  const v = t.amenity || t.shop || t.office || t.craft || t.leisure || t.tourism || t.healthcare || '';
  return CATEGORY_LABEL[v] || (v ? v.replace(/_/g, ' ') : 'Empresa');
};

export function scoreOf(t: Tags): number {
  let s = 35;
  if (!hasSite(t)) s += 35;
  if (phoneOf(t)) s += 20;
  if (addrOf(t)) s += 5;
  if (t.opening_hours) s += 5;
  return Math.min(100, s);
}

export function parseElements(json: OsmJson, opts: { keyword: string; fallbackCity: string }): Prospect[] {
  const seen = new Set<string>();
  const kw = normalize(opts.keyword.trim());
  const out: Prospect[] = [];
  for (const e of json.elements || []) {
    const t = e.tags || {};
    const osm = `${e.type}/${e.id}`;
    if (!t.name || seen.has(osm)) continue;
    seen.add(osm);
    if (kw && !normalize(t.name).includes(kw)) continue;
    out.push({
      osm,
      name: t.name,
      cat: catOf(t),
      phone: phoneOf(t),
      addr: addrOf(t),
      city: t['addr:city'] || opts.fallbackCity.trim(),
      site: hasSite(t),
      insta: !!(t['contact:instagram'] || t.instagram),
      hours: !!t.opening_hours,
      lat: e.lat ?? e.center?.lat ?? null,
      lng: e.lon ?? e.center?.lon ?? null,
      score: scoreOf(t),
    });
  }
  return out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'pt-BR'));
}

export function filterByQual(list: Prospect[], qual: Qual): Prospect[] {
  return list.filter((r) => qual === 'all' || (!r.site && (qual === 'nosite' || !!r.phone)));
}

export function alreadyInFunnel(leads: Pick<Lead, 'osm_ref'>[], osm: string): boolean {
  return !!osm && leads.some((l) => l.osm_ref === osm);
}

// overpass.kumi.systems (now overpass.private.coffee) answered every query with a database error
// page in Dec 2026; maps.mail.ru answers browsers from any site. private.coffee stays last in case it comes back.
export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

/** Asks each Overpass server in turn; throws Error('busy') when none answers. */
export async function fetchProspects(query: string, fetchFn: typeof fetch = fetch): Promise<OsmJson> {
  for (const url of OVERPASS_ENDPOINTS) {
    // The timeout is a race, not an AbortSignal: viewers that forward fetch through
    // postMessage cannot copy a signal and would refuse the whole request.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((res) => (timer = setTimeout(() => res(null), 35_000)));
    try {
      const r = await Promise.race([
        fetchFn(url, {
          method: 'POST',
          body: `data=${encodeURIComponent(query)}`,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        }).then(async (res) => (res.ok ? ((await res.json()) as OsmJson) : null)),
        late,
      ]);
      if (isRealAnswer(r)) return r;
    } catch {
      // try the next server
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('busy');
}

export interface Place {
  bbox: [number, number, number, number]; // south, north, west, east
  label: string;
}

/** City / neighbourhood search (Nominatim). Null when nothing matches. */
export async function geocode(q: string, country: string, fetchFn: typeof fetch = fetch): Promise<Place | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=pt-BR&countrycodes=${encodeURIComponent(country)}&q=${encodeURIComponent(q)}`;
  const r = await fetchFn(url);
  if (!r.ok) throw new Error(String(r.status));
  const j = (await r.json()) as { boundingbox: string[]; display_name: string }[];
  if (!j[0]) return null;
  const [s, n, w, e] = j[0].boundingbox.map(Number);
  return { bbox: [s, n, w, e], label: j[0].display_name.split(',').slice(0, 2).join(',') };
}

const CARTO_FREE = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

/**
 * Map tiles. With the CARTO key (VITE_CARTO_KEY, a browser key that is public by design, like
 * the tile links CARTO sends) the keyed address is used; the free address stays as a fallback
 * so the map never goes blank if the keyed one fails.
 */
export function cartoTiles(key: string | undefined): { url: string; fallback: string | null } {
  const k = (key ?? '').trim();
  if (!k) return { url: CARTO_FREE, fallback: null };
  return { url: `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=${encodeURIComponent(k)}`, fallback: CARTO_FREE };
}
