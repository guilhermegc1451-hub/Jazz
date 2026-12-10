import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Modal } from './ui';
import { cropFile, IntakeError, type Box } from '../lib/image-intake';
import { toast } from 'sonner';

type Ratio = { id: string; label: string; r: number | null };
const RATIOS: Ratio[] = [
  { id: 'free', label: 'Livre', r: null },
  { id: '1:1', label: '1:1', r: 1 },
  { id: '4:5', label: '4:5', r: 4 / 5 },
  { id: '9:16', label: '9:16', r: 9 / 16 },
];
const MIN = 0.04;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Crop step for screenshots: the detected photo comes pre-selected, the box can
 * be moved/resized with mouse or finger, and ratio chips snap it to Instagram
 * formats. "Usar inteira" keeps the original.
 */
export function ImageCrop({ file, natural, suggested, onDone, onCancel }: { file: File; natural: { w: number; h: number }; suggested: Box | null; onDone: (f: File) => void; onCancel: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const full: Box = { x: 0, y: 0, w: 1, h: 1 };
  const [box, setBox] = useState<Box>(suggested || { x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [ratio, setRatio] = useState<Ratio['id']>(suggested ? 'free' : 'free');
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: string; sx: number; sy: number; start: Box } | null>(null);

  /** w/h in 0–1 units for a pixel aspect ratio */
  const unitRatio = (r: number) => (r * natural.h) / natural.w;

  const fitRatio = (r: number | null, around: Box) => {
    if (r == null) return around;
    const ur = unitRatio(r);
    let w = around.w;
    let h = w / ur;
    if (h > around.h) {
      h = around.h;
      w = h * ur;
    }
    if (w > 1) (w = 1), (h = w / ur);
    if (h > 1) (h = 1), (w = h * ur);
    return { x: clamp(around.x + (around.w - w) / 2, 0, 1 - w), y: clamp(around.y + (around.h - h) / 2, 0, 1 - h), w, h };
  };

  const point = (e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onDown = (mode: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = point(e);
    drag.current = { mode, sx: p.x, sy: p.y, start: box };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    const dx = p.x - d.sx;
    const dy = p.y - d.sy;
    const s = d.start;
    if (d.mode === 'move') {
      setBox({ ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) });
      return;
    }
    // corner resize: the opposite corner stays put
    const right = d.mode.includes('e');
    const bottom = d.mode.includes('s');
    const ax = right ? s.x : s.x + s.w;
    const ay = bottom ? s.y : s.y + s.h;
    let w = clamp(right ? s.w + dx : s.w - dx, MIN, right ? 1 - ax : ax);
    let h = clamp(bottom ? s.h + dy : s.h - dy, MIN, bottom ? 1 - ay : ay);
    const r = RATIOS.find((x) => x.id === ratio)?.r;
    if (r) {
      const ur = unitRatio(r);
      if (w / h > ur) w = h * ur;
      else h = w / ur;
    }
    setBox({ x: right ? ax : ax - w, y: bottom ? ay : ay - h, w, h });
  };
  const onUp = () => (drag.current = null);

  const done = async (b: Box | null) => {
    if (!b) return onDone(file);
    setBusy(true);
    try {
      onDone(await cropFile(file, b));
    } catch (e) {
      toast.error(e instanceof IntakeError ? e.message : 'Não consegui recortar a imagem.');
      setBusy(false);
    }
  };

  const nudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const k: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = k[e.key];
    if (!m) return;
    e.preventDefault();
    setBox((b) => ({ ...b, x: clamp(b.x + m[0], 0, 1 - b.w), y: clamp(b.y + m[1], 0, 1 - b.h) }));
  };

  const px = (b: Box) => `${Math.round(b.w * natural.w)} × ${Math.round(b.h * natural.h)}`;

  return (
    <Modal
      title="Recortar imagem"
      size="wide"
      onClose={onCancel}
      footer={
        <>
          <span className="faint quick-hint">{px(box)} px</span>
          <span className="spacer" />
          <Button onClick={() => done(null)} disabled={busy}>
            Usar inteira
          </Button>
          <Button variant="primary" loading={busy} onClick={() => done(box)} data-testid="crop-apply">
            Recortar e usar
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 12 }}>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {suggested ? 'Parece um print do celular — já marquei só a foto. Arraste para ajustar.' : 'Arraste a área para escolher o que fica.'}
        </p>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Proporção">
          {suggested && (
            <button className="chip" aria-pressed={false} onClick={() => (setRatio('free'), setBox(suggested))}>
              Foto encontrada
            </button>
          )}
          {RATIOS.map((r) => (
            <button key={r.id} className="chip" aria-pressed={ratio === r.id} onClick={() => (setRatio(r.id), setBox((b) => fitRatio(r.r, b)))}>
              {r.label}
            </button>
          ))}
          <button className="chip" aria-pressed={false} onClick={() => (setRatio('free'), setBox(full))}>
            Tudo
          </button>
        </div>
        <div className="crop-wrap">
          <div className="crop-stage" ref={stage} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <img src={url} alt="" draggable={false} />
            <div
              className="crop-box"
              data-testid="crop-box"
              tabIndex={0}
              aria-label="Área do recorte (setas movem)"
              onKeyDown={nudge}
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
              onPointerDown={onDown('move')}
            >
              {['nw', 'ne', 'sw', 'se'].map((c) => (
                <span key={c} className="crop-handle" data-c={c} onPointerDown={onDown(c)} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
