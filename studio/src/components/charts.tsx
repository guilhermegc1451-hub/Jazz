import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/**
 * Small SVG charts for the Jazzbit wallet. The Jazzbit identity is monochrome, so the
 * two series are told apart by lightness AND line style (solid vs dashed) AND a legend,
 * never by color alone. One y-axis, recessive grid, crosshair + tooltip, table for readers.
 */

export interface Series {
  name: string;
  data: number[];
  tone: 'primary' | 'muted';
  dashed?: boolean;
  fill?: boolean;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Axis ticks on a round step (1, 2, 2.5 or 5 × 10ⁿ), at most 5 intervals, always including zero. */
export function niceTicks(min: number, max: number): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max) === lo ? lo + 1 : Math.max(0, max);
  const raw = (hi - lo) / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => raw <= m * p) ?? 10) * p;
  const first = Math.floor(lo / step + 1e-9);
  const last = Math.ceil(hi / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, k) => Number(((first + k) * step).toPrecision(12)) || 0);
}

export function LineChart({
  labels,
  series,
  format,
  axisFormat = format,
  height = 220,
  ariaLabel,
  testid,
}: {
  labels: string[];
  series: Series[];
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  height?: number;
  ariaLabel: string;
  testid?: string;
}) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [pick, setPick] = useState<number | null>(null);
  const tableId = useId();
  const T = 10;
  const B = 26;
  const all = series.flatMap((s) => s.data);
  const ticks = niceTicks(Math.min(...all, 0), Math.max(...all, 0));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  // right axis as wide as its longest label (11px tabular figures ≈ 6.4px each)
  const R = Math.min(96, Math.max(40, Math.max(...ticks.map((v) => axisFormat(v).length)) * 6.4 + 10));
  const W = Math.max(0, width - R);
  const n = labels.length;
  const x = (i: number) => (n < 2 ? 0 : (i * W) / (n - 1));
  const y = (v: number) => T + (height - B - T) * (1 - (v - lo) / (hi - lo || 1));
  const step = Math.ceil(n / 6);
  const shown = labels.map((_, i) => i % step === 0 || i === n - 1);
  // keep the last label clear of the one before it (end-anchored labels need ~48px)
  const prev = n - 1 - ((n - 1) % step || step);
  if (n > 2 && prev > 0 && shown[prev] && x(n - 1) - x(prev) < 48) shown[prev] = false;

  const indexAt = (px: number) => Math.max(0, Math.min(n - 1, Math.round(px / ((W || 1) / Math.max(1, n - 1)))));
  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPick(indexAt(e.clientX - r.left));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setPick((p) => Math.max(0, Math.min(n - 1, (p ?? n - 1) + (e.key === 'ArrowLeft' ? -1 : 1))));
    } else if (e.key === 'Escape') setPick(null);
  };

  const path = (d: number[]) => d.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const tipLeft = pick == null ? 0 : Math.max(0, Math.min(x(pick) - 90, width - 180));

  return (
    <div className="lc" data-testid={testid}>
      <div className="lc-plot" ref={wrap} style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={ariaLabel}
            aria-describedby={tableId}
            tabIndex={0}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setPick(null)}
            onKeyDown={onKey}
            onBlur={() => setPick(null)}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line className="lc-grid" x1={0} x2={W} y1={y(v)} y2={y(v)} data-zero={v === 0 || undefined} />
                <text className="lc-axis" x={W + 8} y={y(v) + 4}>
                  {axisFormat(v)}
                </text>
              </g>
            ))}
            {labels.map((l, i) =>
              shown[i] ? (
                <text key={i} className="lc-axis" x={x(i)} y={height - 6} textAnchor={n < 2 ? 'start' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
                  {l}
                </text>
              ) : null,
            )}
            {series.map((s) => (
              <g key={s.name} className="lc-series" data-tone={s.tone}>
                {s.fill && <path className="lc-fill" d={`${path(s.data)}L${x(s.data.length - 1)},${y(Math.max(lo, 0))}L${x(0)},${y(Math.max(lo, 0))}Z`} />}
                <path className="lc-line" d={path(s.data)} data-dashed={s.dashed || undefined} />
              </g>
            ))}
            {pick == null && series[0]?.data.length ? <circle className="lc-dot" data-tone={series[0].tone} cx={x(series[0].data.length - 1)} cy={y(series[0].data[series[0].data.length - 1])} r={4} /> : null}
            {pick != null && (
              <g>
                <line className="lc-cross" x1={x(pick)} x2={x(pick)} y1={T} y2={height - B} />
                {series.map((s) => (s.data[pick] == null ? null : <circle key={s.name} className="lc-dot" data-tone={s.tone} cx={x(pick)} cy={y(s.data[pick])} r={4} />))}
              </g>
            )}
          </svg>
        )}
        {pick != null && (
          <div className="lc-tip" style={{ transform: `translateX(${tipLeft}px)` }} role="status">
            <b>{labels[pick]}</b>
            {series.map((s) => (
              <span key={s.name}>
                <i data-tone={s.tone} data-dashed={s.dashed || undefined} />
                {s.name} {format(s.data[pick] ?? 0)}
              </span>
            ))}
          </div>
        )}
      </div>
      {series.length > 1 && (
        <div className="lc-legend">
          {series.map((s) => (
            <span key={s.name}>
              <i data-tone={s.tone} data-dashed={s.dashed || undefined} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <table className="sr-only" id={tableId}>
        <thead>
          <tr>
            <th>Período</th>
            {series.map((s) => (
              <th key={s.name}>{s.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={i}>
              <td>{l}</td>
              {series.map((s) => (
                <td key={s.name}>{format(s.data[i] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MonthBars({ items, format, fullFormat = format, height = 170, testid }: { items: { label: string; value: number; current: boolean }[]; format: (v: number) => string; /** exact value for screen readers */ fullFormat?: (v: number) => string; height?: number; testid?: string }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  return (
    <div className="mbars" style={{ height }} role="list" data-testid={testid}>
      {items.map((it, i) => (
        <div key={it.label + i} className="mbar" role="listitem" aria-label={`${it.label}: ${fullFormat(it.value)}`} data-current={it.current || undefined} data-neg={it.value < 0 || undefined}>
          <span className="mbar-value num" aria-hidden>
            {format(it.value)}
          </span>
          <span className="mbar-track" aria-hidden>
            <span className="mbar-fill" style={{ transform: `scaleY(${it.value === 0 ? 0 : Math.max(0.02, Math.abs(it.value) / max)})` }} />
          </span>
          <span className="mbar-label" aria-hidden>
            {it.label}
          </span>
        </div>
      ))}
    </div>
  );
}
