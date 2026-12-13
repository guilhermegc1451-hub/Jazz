import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { cartoTiles, type Area } from '../../lib/radar';
import type { Prospect } from '../../lib/types';

export interface RadarMapHandle {
  fitBbox(b: [number, number, number, number]): void;
  fitPoints(pts: [number, number][]): void;
  setCenter(lat: number, lng: number): void;
  getBbox(): Area;
  getZoom(): number;
}

interface Props {
  mode: 'nav' | 'mark';
  pins: Area[];
  onPin(a: Area): void;
  results: Prospect[];
  showResults: boolean;
}

const START: [number, number] = [-23.3167, -46.2236];
/** Where the map was when the page was left, so coming back from the Funil lands in the same place. */
let lastView: { center: [number, number]; zoom: number } | null = null;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Leaflet map with the CARTO dark tiles. Loaded only on the Radar page. */
const RadarMap = forwardRef<RadarMapHandle, Props>(function RadarMap({ mode, pins, onPin, results, showResults }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const pinLayer = useRef<L.LayerGroup | null>(null);
  const resLayer = useRef<L.LayerGroup | null>(null);
  const modeRef = useRef(mode);
  const onPinRef = useRef(onPin);
  modeRef.current = mode;
  onPinRef.current = onPin;

  useEffect(() => {
    if (!el.current || map.current) return;
    // A page that scrolls: the wheel scrolls the page, the buttons zoom the map.
    const m = L.map(el.current, { zoomControl: false, scrollWheelZoom: false, attributionControl: true }).setView(lastView?.center ?? START, lastView?.zoom ?? 14);
    // Leaflet drops a zoom click that lands while it is still zooming. The buttons keep the
    // zoom the person asked for, and when one animation ends the map carries on to it.
    let target: number | null = null;
    const step = (d: number) => {
      target = Math.min(m.getMaxZoom(), Math.max(m.getMinZoom(), (target ?? m.getZoom()) + d));
      m.setZoom(target);
    };
    let alive = true; // Leaflet can still fire move/zoom events after remove(); ignore them
    m.on('zoomend', () => {
      if (!alive) return;
      if (target != null && m.getZoom() !== target) m.setZoom(target);
      else target = null;
    });
    const Zoom = L.Control.Zoom.extend({
      _zoomIn(e: MouseEvent) {
        step(e.shiftKey ? 3 : 1);
      },
      _zoomOut(e: MouseEvent) {
        step(e.shiftKey ? -3 : -1);
      },
    });
    new Zoom({ position: 'topright', zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' } as L.Control.ZoomOptions).addTo(m);
    const tiles = cartoTiles(import.meta.env.VITE_CARTO_KEY as string | undefined);
    const tileLayer = L.tileLayer(tiles.url, {
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(m);
    // If the keyed address fails (key revoked, limit reached), switch to the free one once.
    if (tiles.fallback) {
      const fallback = tiles.fallback;
      tileLayer.once('tileerror', () => tileLayer.setUrl(fallback));
    }
    m.attributionControl.setPrefix(false);
    pinLayer.current = L.layerGroup().addTo(m);
    resLayer.current = L.layerGroup().addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => {
      if (modeRef.current === 'mark') onPinRef.current({ kind: 'circle', lat: e.latlng.lat, lng: e.latlng.lng, r: 1500 });
    });
    m.on('moveend', () => {
      if (!alive) return;
      const c = m.getCenter();
      lastView = { center: [c.lat, c.lng], zoom: m.getZoom() };
    });
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      alive = false;
      ro.disconnect();
      // remove() leaves Leaflet's 250 ms end-of-zoom timer behind; if a zoom is running it would
      // read the pane remove() just deleted. Mark the zoom as over so that timer does nothing.
      (m as unknown as { _animatingZoom: boolean })._animatingZoom = false;
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const g = pinLayer.current;
    if (!g) return;
    g.clearLayers();
    for (const p of pins) if (p.kind === 'circle') L.circle([p.lat, p.lng], { radius: p.r, color: '#ffffff', weight: 1.5, fillColor: '#ffffff', fillOpacity: 0.08, className: 'radar-pin', interactive: false }).addTo(g);
  }, [pins]);

  useEffect(() => {
    const g = resLayer.current;
    const m = map.current;
    if (!g || !m) return;
    g.clearLayers();
    if (showResults && !m.hasLayer(g)) g.addTo(m);
    if (!showResults && m.hasLayer(g)) m.removeLayer(g);
    for (const r of results)
      if (r.lat != null && r.lng != null)
        L.circleMarker([r.lat, r.lng], { radius: 7, color: '#000', weight: 2, fillColor: r.site ? '#6b6b70' : '#ffffff', fillOpacity: 1, className: 'radar-dot' })
          .bindPopup(`<b>${esc(r.name)}</b><br>${esc(r.cat)}`)
          .addTo(g);
  }, [results, showResults]);

  useEffect(() => {
    el.current?.setAttribute('data-mode', mode);
  }, [mode]);

  useImperativeHandle(ref, () => ({
    fitBbox([s, n, w, e]) {
      const m = map.current;
      if (!m) return;
      // Decide the final zoom first: fitBounds animates, so checking getZoom() afterwards reads the old value.
      // A whole city is too big for one search; zoom 13 is the widest the map server answers quickly.
      const bounds = L.latLngBounds([s, w], [n, e]);
      m.setView(bounds.getCenter(), Math.max(13, m.getBoundsZoom(bounds)));
    },
    fitPoints(pts) {
      if (map.current && pts.length) map.current.fitBounds(pts, { padding: [30, 30], maxZoom: 16 });
    },
    setCenter(lat, lng) {
      map.current?.setView([lat, lng], 13);
    },
    getBbox() {
      const b = map.current!.getBounds();
      return { kind: 'bbox', s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() };
    },
    getZoom() {
      return map.current?.getZoom() ?? 0;
    },
  }));

  return <div ref={el} className="radar-map" role="application" aria-label="Mapa para escolher a área da busca" />;
});

export default RadarMap;
