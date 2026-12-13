import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { ArrowRight, Binoculars, Eye, EyeOff, FolderOpen, Globe, Hand, MapPin, MapPinned, MessageCircle, Send, Type } from 'lucide-react';
import { toast } from 'sonner';
import { Tween } from '../../components/CountUp';
import { SchemaNotice } from '../../components/SchemaNotice';
import { Button, Segmented } from '../../components/ui';
import { approachLink, approachText, type Country } from '../../lib/jazz-settings';
import { usePrefs } from '../../lib/hooks';
import { positionBetween } from '../../lib/leads';
import { alreadyInFunnel, buildQuery, fetchProspects, filterByQual, geocode, parseElements, QUALS, SEGMENTS, type Area, type Qual } from '../../lib/radar';
import { attempt, useStore } from '../../lib/store';
import type { Prospect } from '../../lib/types';
import { useAccess } from '../../lib/user-context';
import { useJazzSettings } from '../../lib/use-jazz-settings';
import type { RadarMapHandle } from './RadarMap';

const RadarMap = lazy(() => import('./RadarMap'));

const COUNTRIES: { id: Country; label: string; center: [number, number] }[] = [
  { id: 'br', label: 'Brasil', center: [-23.3167, -46.2236] },
  { id: 'us', label: 'Estados Unidos', center: [28.5383, -81.3792] },
  { id: 'pt', label: 'Portugal', center: [38.7223, -9.1393] },
];
const LIST_SEARCHES = 20; // the list shows the newest; older ones stay in the database
const SAVE_MAX = 300; // best-scored results kept with a saved search
const SHOW_MAX = 150;
const pad = (n: number) => String(n).padStart(2, '0');

/** The search survives a trip to the Funil and back (until the tab is closed). */
const session = {
  segment: 'todos',
  keyword: '',
  country: 'br' as Country,
  loc: '',
  qual: 'nosite' as Qual,
  pins: [] as Area[],
  results: [] as Prospect[],
  resultCountry: 'br' as Country,
  /** What the last search got from the map before the keyword filter (null: no search yet). */
  lastScan: null as null | { raw: number; keyword: string },
};
function useSession<K extends keyof typeof session>(key: K) {
  const [v, setV] = useState(session[key]);
  const set = (next: (typeof session)[K] | ((prev: (typeof session)[K]) => (typeof session)[K])) =>
    setV((prev) => {
      const val = typeof next === 'function' ? (next as (p: (typeof session)[K]) => (typeof session)[K])(prev) : next;
      session[key] = val;
      return val;
    });
  return [v, set] as const;
}

/** Radar: find businesses without a website, call them on WhatsApp, send them to the funnel. */
export function Radar() {
  const { data, schema, create } = useStore();
  const { settings } = useJazzSettings();
  const prefs = usePrefs();
  const { user } = useAccess();
  const mapRef = useRef<RadarMapHandle>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const [segment, setSegment] = useSession('segment');
  const [keyword, setKeyword] = useSession('keyword');
  const [country, setCountry] = useSession('country');
  const [loc, setLoc] = useSession('loc');
  const [qual, setQual] = useSession('qual');
  const [mode, setMode] = useState<'nav' | 'mark'>('nav');
  const [pins, setPins] = useSession('pins');
  const [showRes, setShowRes] = useState(true);
  const [results, setResults] = useSession('results');
  const [resultCountry, setResultCountry] = useSession('resultCountry');
  const [lastScan, setLastScan] = useSession('lastScan');
  const [scanning, setScanning] = useState(false);
  const [locating, setLocating] = useState(false);
  const [sent, setSent] = useState<Set<string>>(() => new Set());
  const sending = useRef(new Set<string>());

  const hasLeads = !schema.missingTables.includes('leads');
  const canSave = !schema.missingTables.includes('prospect_searches');
  const nome = (user?.name ?? prefs.displayName).trim().split(/\s+/)[0] || '';
  const shown = useMemo(() => filterByQual(results, qual), [results, qual]);
  const searches = useMemo(() => [...data.prospect_searches].sort((a, b) => b.created_at.localeCompare(a.created_at)), [data.prospect_searches]);
  const empty = results.length
    ? { title: 'Nenhuma empresa nesse filtro', hint: 'Troque a qualificação para "Todas" ou marque outra área.' }
    : lastScan?.raw
      ? { title: `Nenhum nome com “${lastScan.keyword}” nessa área`, hint: 'Apague a palavra-chave para ver todas as empresas da área, ou tente outra palavra.' }
      : lastScan
        ? {
            title: 'O mapa não tem empresas cadastradas aqui',
            hint: 'Os dados vêm do OpenStreetMap, que tem poucas empresas em bairros residenciais e cidades pequenas. Vá para o centro da cidade, afaste um pouco o mapa ou use “Todos os segmentos”.',
          }
        : { title: 'O radar está pronto.', hint: 'Escolha a cidade, marque áreas no mapa (ou só navegue até elas) e toque em Mapear.' };
  const inFunnel = (r: Prospect) => sent.has(r.osm) || alreadyInFunnel(data.leads, r.osm);

  const goTo = async () => {
    const q = loc.trim();
    if (!q) return toast('Digite uma cidade ou bairro');
    setLocating(true);
    try {
      const place = await geocode(q, country);
      if (!place) toast('Local não encontrado');
      else {
        mapRef.current?.fitBbox(place.bbox);
        toast(place.label);
      }
    } catch {
      toast.error('Sem conexão com o mapa');
    } finally {
      setLocating(false);
    }
  };

  const scan = async () => {
    const map = mapRef.current;
    if (!map) return;
    let areas: Area[];
    if (pins.length) areas = pins;
    else {
      if (map.getZoom() < 12) return toast('Aproxime mais o mapa ou marque uma área');
      areas = [map.getBbox()];
    }
    setScanning(true);
    try {
      const json = await fetchProspects(buildQuery(areas, segment));
      const found = parseElements(json, { keyword, fallbackCity: loc });
      setResults(found);
      setResultCountry(country);
      setLastScan({ raw: json.elements.length, keyword: keyword.trim() });
      if (!found.length) {
        // Nothing to keep: an empty search would only clutter the saved list.
        toast(json.elements.length ? `Nenhum nome com “${keyword.trim()}” nessa área` : 'Nenhuma empresa cadastrada no mapa nessa área');
        return;
      }
      toast.success(`${found.length} ${found.length === 1 ? 'empresa mapeada' : 'empresas mapeadas'}`);
      if (canSave) {
        const label = `${SEGMENTS[segment].label} · ${loc.trim() || 'Área do mapa'}`;
        await attempt(() => create('prospect_searches', { label, country, segment, results: found.slice(0, SAVE_MAX) }, { silent: true }));
      }
    } catch {
      toast.error('O servidor de mapas está ocupado. Tente de novo em alguns segundos.');
    } finally {
      setScanning(false);
    }
  };

  const toFunnel = async (r: Prospect) => {
    // Marked before the request (in a ref, which a second tap sees at once) so it can't create the lead twice.
    if (inFunnel(r) || sending.current.has(r.osm)) return;
    sending.current.add(r.osm);
    setSent((s) => new Set(s).add(r.osm));
    const last = data.leads.filter((l) => l.stage === 'prospeccao').reduce<number | undefined>((m, l) => (m == null || l.position > m ? l.position : m), undefined);
    const ok = await attempt(() =>
      create(
        'leads',
        {
          name: r.name,
          company: r.name,
          phone: r.phone,
          source: 'Radar',
          product_id: null,
          value: 0,
          notes: r.addr ? `Endereço: ${r.addr}` : '',
          stage: 'prospeccao',
          position: positionBetween(last, undefined),
          stage_changed_at: new Date().toISOString(),
          customer_id: null,
          sale_id: null,
          closed_at: null,
          city: r.city,
          osm_ref: r.osm,
        },
        { silent: true },
      ),
    );
    sending.current.delete(r.osm);
    if (ok) toast.success('Mandado para o Funil');
    else
      setSent((s) => {
        const next = new Set(s);
        next.delete(r.osm);
        return next;
      });
  };

  const openSearch = (id: string) => {
    const s = searches.find((x) => x.id === id);
    if (!s) return;
    setResults(s.results);
    setLastScan(null);
    setResultCountry((s.country as Country) || 'br');
    const pts = s.results.filter((x) => x.lat != null && x.lng != null).map((x) => [x.lat!, x.lng!] as [number, number]);
    mapRef.current?.fitPoints(pts);
    resultsRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };

  const high = results.filter((r) => r.score >= 80).length;
  const noSite = results.filter((r) => !r.site).length;

  return (
    <div className="radar-page">
      <section className="radar-hero">
        <span className="radar-eyebrow">JAZZBIT / Prospecção</span>
        <h1>Radar.</h1>
        <p>Encontre empresas sem site perto de você e chame no WhatsApp.</p>
      </section>

      <Step n="01" title="Defina o alvo" />
      <section className="card radar-target">
        <RadarField id="radar-seg" label="Segmento" icon={<Binoculars />}>
          <select id="radar-seg" value={segment} onChange={(e) => setSegment(e.target.value)}>
            {Object.entries(SEGMENTS).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </select>
        </RadarField>
        <RadarField id="radar-kw" label="Palavra no nome" optional icon={<Type />}>
          <input id="radar-kw" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Ex.: pizzaria, studio, auto" autoComplete="off" />
        </RadarField>
        <RadarField id="radar-country" label="País" icon={<Globe />}>
          <select
            id="radar-country"
            value={country}
            onChange={(e) => {
              const c = e.target.value as Country;
              setCountry(c);
              const ctr = COUNTRIES.find((x) => x.id === c)!.center;
              mapRef.current?.setCenter(ctr[0], ctr[1]);
            }}
          >
            {COUNTRIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </RadarField>
        <RadarField id="radar-loc" label="Localidade" icon={<MapPin />}>
          <input
            id="radar-loc"
            value={loc}
            onChange={(e) => setLoc(e.target.value)}
            placeholder="Cidade, bairro ou estado"
            enterKeyHint="search"
            autoComplete="off"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                goTo();
              }
            }}
          />
          <Button size="sm" variant="primary" loading={locating} onClick={goTo}>
            Ir
          </Button>
        </RadarField>
      </section>

      <Step n="02" title="Qualificação" />
      <section className="card radar-qual">
        <div className="scroll-x">
          <Segmented radio label="Qualificação" value={qual} onChange={setQual} options={QUALS.map((q) => ({ value: q.id, label: q.label }))} />
        </div>
        <p className="muted">{QUALS.find((q) => q.id === qual)!.hint}</p>
      </section>

      <Step n="03" title="Território" />
      <div className="radar-map-wrap">
        <Suspense fallback={<div className="radar-map sk-block" aria-label="Carregando o mapa" />}>
          <RadarMap ref={mapRef} mode={mode} pins={pins} onPin={(a) => setPins((p) => [...p, a])} results={shown} showResults={showRes} />
        </Suspense>
        <div className="radar-mapbar">
          <Segmented value={mode} onChange={setMode} options={[{ value: 'nav', label: <><Hand aria-hidden /> Navegar</> }, { value: 'mark', label: <><MapPinned aria-hidden /> Marcar área</> }]} />
          <Button size="sm" icon={showRes ? <EyeOff /> : <Eye />} onClick={() => setShowRes((v) => !v)} aria-pressed={!showRes}>
            {showRes ? 'Ocultar' : 'Mostrar'}
          </Button>
          <Button size="sm" onClick={() => setPins([])} disabled={!pins.length}>
            Limpar
          </Button>
        </div>
      </div>
      <p className="radar-terr muted" aria-live="polite">
        {pins.length ? `${pins.length} ${pins.length === 1 ? 'área marcada' : 'áreas marcadas'} (raio de 1,5 km cada).` : 'Sem áreas marcadas: a busca usa o pedaço do mapa que está na tela.'}
      </p>
      <button type="button" className="radar-scan" onClick={scan} disabled={scanning} aria-busy={scanning}>
        {scanning ? (
          <>
            <span className="spinner" aria-hidden /> Mapeando a região…
          </>
        ) : (
          <>
            <Send aria-hidden /> <span>Mapear oportunidades</span> <ArrowRight aria-hidden className="radar-scan-arrow" />
          </>
        )}
      </button>

      <section className="radar-board" ref={resultsRef} aria-live="polite">
        <span className="radar-eyebrow">Radar de oportunidades</span>
        <h2>Oportunidades capturadas</h2>
        <p>Priorizadas por falta de site e facilidade de contato.</p>
        <div className="radar-stats">
          <Stat id="st-mapped" value={results.length} label="Mapeadas" />
          <Stat id="st-high" value={high} label="Alta aderência" />
          <Stat id="st-nosite" value={noSite} label="Sem website" />
        </div>
      </section>

      <div className="radar-results" aria-busy={scanning}>
        {scanning ? (
          [0, 1, 2].map((i) => <div key={i} className="prospect sk-block" style={{ height: 156 }} />)
        ) : shown.length ? (
          shown.slice(0, SHOW_MAX).map((r) => {
            const wa = approachLink(r.phone, resultCountry, approachText(settings.approach, { empresa: r.name, cidade: r.city, nome }));
            const done = inFunnel(r);
            return (
              <article key={r.osm} className="prospect" data-testid="prospect">
                <div className="prospect-head">
                  <div className="prospect-main">
                    <h3 className="prospect-name">{r.name}</h3>
                    <span className="muted prospect-sub">{[r.cat, r.addr].filter(Boolean).join(' · ')}</span>
                  </div>
                  <div className="prospect-score" aria-label={`Nota ${r.score} de 100`}>
                    <b className="num">{r.score}</b>
                    <small>nota</small>
                  </div>
                </div>
                <div className="prospect-tags">
                  <span className="tag" data-on={!r.site || undefined}>{r.site ? 'Tem site' : 'Sem site'}</span>
                  <span className="tag">{r.phone || 'Sem telefone no mapa'}</span>
                  {r.insta && <span className="tag">Instagram</span>}
                </div>
                <div className="prospect-actions">
                  {wa && (
                    <a className="btn primary" href={wa} target="_blank" rel="noopener noreferrer">
                      <MessageCircle aria-hidden /> WhatsApp
                    </a>
                  )}
                  <a className="btn" href={`https://www.google.com/maps/search/${encodeURIComponent(`${r.name} ${r.city}`.trim())}`} target="_blank" rel="noopener noreferrer">
                    <MapPin aria-hidden /> Maps
                  </a>
                  {hasLeads && (
                    <Button icon={done ? undefined : <Send />} disabled={done} onClick={() => toFunnel(r)}>
                      {done ? 'No Funil ✓' : 'Mandar para o Funil'}
                    </Button>
                  )}
                </div>
              </article>
            );
          })
        ) : (
          <div className="radar-empty">
            <Binoculars aria-hidden />
            <b>{empty.title}</b>
            <span>{empty.hint}</span>
          </div>
        )}
        {shown.length > SHOW_MAX && !scanning && <p className="muted radar-more">Mostrando as {SHOW_MAX} melhores de {shown.length}. Marque uma área menor para ver o resto.</p>}
      </div>

      <section className="card radar-saved">
        <div className="section-head">
          <FolderOpen aria-hidden className="muted" />
          <h2 className="section-title">Buscas salvas</h2>
          <span className="spacer" />
          <span className="w-pill num" data-testid="saved-count">{searches.length}</span>
        </div>
        {!canSave ? (
          <SchemaNotice phase={3} />
        ) : searches.length ? (
          <div className="list">
            {searches.slice(0, LIST_SEARCHES).map((s) => {
              const d = new Date(s.created_at);
              return (
                <button key={s.id} type="button" className="saved-row" data-testid="saved-search" onClick={() => openSearch(s.id)}>
                  <FolderOpen aria-hidden />
                  <span className="saved-text">
                    <span className="truncate">{s.label}</span>
                    <span className="faint">
                      {pad(d.getDate())}/{pad(d.getMonth() + 1)} · {s.results.length} {s.results.length === 1 ? 'empresa' : 'empresas'}
                    </span>
                  </span>
                  <ArrowRight aria-hidden />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="faint quiet">Cada busca feita fica guardada aqui para você voltar depois.</p>
        )}
      </section>
    </div>
  );
}

function Step({ n, title }: { n: string; title: string }) {
  return (
    <div className="radar-step">
      <b>{n}</b>
      <span>{title}</span>
    </div>
  );
}

function RadarField({ id, label, optional, icon, children }: { id: string; label: string; optional?: boolean; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="radar-field">
      <label htmlFor={id}>
        {label} {optional && <span className="faint">opcional</span>}
      </label>
      <div className="radar-input">
        <span className="radar-ic" aria-hidden>
          {icon}
        </span>
        {children}
      </div>
    </div>
  );
}

function Stat({ id, value, label }: { id: string; value: number; label: string }) {
  return (
    <div data-testid={id}>
      <b>
        <Tween value={value} />
      </b>
      <small>{label}</small>
    </div>
  );
}
