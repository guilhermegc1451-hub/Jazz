import { useEffect, useRef, useState } from 'react';

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  /** Optional detail line in the tooltip */
  detail?: string;
}

/** Single-series bar chart: thin bars, rounded data-end, recessive grid, hover tooltip. */
export function BarChart({ data, format, height = 200, ariaLabel }: { data: BarDatum[]; format: (v: number) => string; height?: number; ariaLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padL = 56;
  const padB = 22;
  const padT = 8;
  const innerW = w - padL;
  const innerH = height - padB - padT;
  const max = Math.max(1, ...data.map((d) => d.value));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const step = innerW / Math.max(1, data.length);
  const barW = Math.max(3, Math.min(28, step * 0.56));
  const labelEvery = Math.ceil(data.length / Math.max(1, Math.floor(innerW / 44)));
  const y = (v: number) => padT + innerH - (v / top) * innerH;

  return (
    <div className="chart" ref={ref} data-hover={hover !== null}>
      <svg viewBox={`0 0 ${w} ${height}`} height={height} role="img" aria-label={ariaLabel}>
        <g className="grid">
          {ticks.map((t) => (
            <line key={t} x1={padL} x2={w} y1={y(t)} y2={y(t)} />
          ))}
        </g>
        <g className="axis">
          {ticks.map((t) => (
            <text key={t} x={padL - 10} y={y(t) + 4} textAnchor="end">
              {format(t)}
            </text>
          ))}
          {data.map((d, i) =>
            i % labelEvery === 0 ? (
              <text key={d.key} x={padL + step * i + step / 2} y={height - 4} textAnchor="middle">
                {d.label}
              </text>
            ) : null,
          )}
        </g>
        {data.map((d, i) => {
          const x = padL + step * i + (step - barW) / 2;
          const h = Math.max(0, padT + innerH - y(d.value));
          const r = Math.min(4, barW / 2, h);
          return (
            <g key={d.key}>
              {h > 0 && <path className="bar" data-on={hover === i} style={{ animationDelay: `${growDelay(i)}ms` }} d={roundedTop(x, padT + innerH - h, barW, h, r)} />}
              <rect className="hit" x={padL + step * i} y={padT} width={step} height={innerH} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onTouchStart={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && data[hover] && (
        <div className="tooltip" style={{ left: `${((padL + step * hover + step / 2) / w) * 100}%`, top: y(data[hover].value) }}>
          <span className="muted">{data[hover].label}</span>
          <strong>{format(data[hover].value)}</strong>
          {data[hover].detail && <span className="muted">{data[hover].detail}</span>}
        </div>
      )}
    </div>
  );
}

/** Bars grow from the baseline left to right; the gaps shrink so the tail lands together (≤180ms). */
const growDelay = (i: number) => Math.round(180 * (1 - 0.86 ** i));

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function niceTicks(max: number): number[] {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001 || out.length < 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
