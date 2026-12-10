import { useEffect, useMemo, useRef, useState } from 'react';
import { Dropzone } from '../../components/Dropzone';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Clapperboard, Pause, Play, RefreshCw, Trash2 } from 'lucide-react';
import { Badge, Button, confirmDialog, Empty, PageHeader, Thumb, useFileUrl } from '../../components/ui';
import { fmtDate, parseLocal, today, WEEKDAYS } from '../../lib/format';
import { useOpenParam, usePrefs } from '../../lib/hooks';
import { setPrefs } from '../../lib/prefs';
import { attempt, useStore } from '../../lib/store';
import type { Story } from '../../lib/types';
import { useMediaUpload } from './shared';

const DURATION = 5000;

export function Stories() {
  const { data, create, update, remove } = useStore();
  const prefs = usePrefs();
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [index, setIndex] = useState(0);
  const uploadMedia = useMediaUpload();
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<Story | null>(null);

  useOpenParam((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && setDate(d));

  const byDate = useMemo(() => {
    const m = new Map<string, number>();
    data.marketing_stories.forEach((s) => m.set(s.story_date, (m.get(s.story_date) || 0) + 1));
    if (!m.has(date)) m.set(date, 0);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data.marketing_stories, date]);

  const seq = useMemo(() => data.marketing_stories.filter((s) => s.story_date === date).sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)), [data.marketing_stories, date]);
  useEffect(() => setIndex((i) => Math.min(i, Math.max(0, seq.length - 1))), [seq.length]);
  useEffect(() => setIndex(0), [date]);

  const addStories = async (files: File[]) => {
    setBusy(true);
    const media = await uploadMedia(files, 'stories');
    let pos = seq.length ? Math.max(...seq.map((s) => s.position)) + 1 : 0;
    let n = 0;
    for (const m of media) {
      if (await attempt(() => create('marketing_stories', { story_date: date, position: pos++, media_path: m.path, media_width: m.width, media_height: m.height, note: '' }, { silent: true }))) n++;
    }
    setBusy(false);
    if (n) toast.success(`${n} ${n === 1 ? 'story adicionado' : 'stories adicionados'}`);
  };

  const move = async (from: number, to: number) => {
    if (to < 0 || to >= seq.length) return;
    const ids = seq.map((s) => s.id);
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    await attempt(async () => {
      for (let i = 0; i < ids.length; i++) {
        const s = seq.find((y) => y.id === ids[i])!;
        if (s.position !== i) await update('marketing_stories', s.id, { position: i }, { silent: true });
      }
    });
    setIndex(to);
  };

  const del = async (s: Story) => {
    if (await confirmDialog({ title: 'Excluir este story?', text: 'A imagem continua disponível na biblioteca de mídia.' })) remove('marketing_stories', s.id).catch(() => undefined);
  };

  return (
    <>
      <PageHeader title="Stories" subtitle="Formato 9:16 · 1080×1920 px. Organize sequências por dia e visualize no celular." />
      <div className="stories-layout">
        <aside className="card flush" style={{ alignSelf: 'start' }}>
          <div className="card-head">
            <h2 className="section-title">Histórico</h2>
          </div>
          <div style={{ padding: 12, borderBottom: '1px solid var(--border)' }}>
            <input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Escolher data" />
          </div>
          <div style={{ maxHeight: 420, overflowY: 'auto', padding: 6 }}>
            {byDate.map(([d, n]) => (
              <button key={d} className="palette-item" data-active={d === date} onClick={() => setDate(d)}>
                <span style={{ flex: 1 }}>
                  {d === today() ? 'Hoje' : WEEKDAYS[parseLocal(d).getDay()]}, {fmtDate(d)}
                </span>
                <span className="faint num" style={{ fontSize: 12 }}>
                  {n}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <div className="stack" style={{ alignItems: 'center', gap: 12 }}>
          <StoryPlayer stories={seq} index={index} setIndex={setIndex} safe={prefs.showSafeAreas} />
          <Button size="sm" variant="ghost" onClick={() => setPrefs({ showSafeAreas: !prefs.showSafeAreas })} aria-pressed={prefs.showSafeAreas}>
            {prefs.showSafeAreas ? 'Ocultar áreas seguras' : 'Mostrar áreas seguras'}
          </Button>
        </div>

        <section className="stack" style={{ gap: 12, minWidth: 0 }}>
          <Dropzone multiple crop onFiles={addStories} label={busy ? 'Enviando…' : `Adicionar stories em ${fmtDate(date)}`} />
          <div className="card flush">
            <div className="card-head">
              <h2 className="section-title">Sequência</h2>
              <span className="faint" style={{ fontSize: 12 }}>
                {seq.length} {seq.length === 1 ? 'story' : 'stories'}
              </span>
            </div>
            {seq.length === 0 ? (
              <Empty icon={<Clapperboard />} title="Nenhum story neste dia" text="Envie imagens verticais 1080×1920 para montar a sequência." />
            ) : (
              <div style={{ padding: '0 14px' }} className="list">
                {seq.map((s, i) => (
                  <StoryRow
                    key={s.id}
                    s={s}
                    i={i}
                    count={seq.length}
                    active={i === index}
                    onSelect={() => setIndex(i)}
                    onMove={move}
                    onReplace={() => {
                      setReplacing(s);
                      replaceRef.current?.click();
                    }}
                    onDelete={() => del(s)}
                    onNote={(note) => update('marketing_stories', s.id, { note }, { silent: true }).catch(() => undefined)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
      <input
        ref={replaceRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f || !replacing) return;
          const [m] = await uploadMedia([f], 'stories');
          if (m) await attempt(() => update('marketing_stories', replacing.id, { media_path: m.path, media_width: m.width, media_height: m.height }));
          setReplacing(null);
        }}
      />
    </>
  );
}

function StoryRow({ s, i, count, active, onSelect, onMove, onReplace, onDelete, onNote }: { s: Story; i: number; count: number; active: boolean; onSelect: () => void; onMove: (a: number, b: number) => void; onReplace: () => void; onDelete: () => void; onNote: (n: string) => void }) {
  const [note, setNote] = useState(s.note);
  const ratioOk = s.media_width && s.media_height ? Math.abs(s.media_width / s.media_height - 9 / 16) < 0.02 : null;
  const resOk = s.media_width ? s.media_width >= 1080 : null;
  return (
    <div className="list-row" style={{ gap: 10, background: active ? 'rgba(255,255,255,0.03)' : undefined, margin: '0 -14px', padding: '10px 14px' }}>
      <span className="faint num" style={{ width: 16, fontSize: 12 }}>
        {i + 1}
      </span>
      <button onClick={onSelect} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer' }} aria-label={`Ver story ${i + 1}`}>
        <Thumb path={s.media_path} ratio="9 / 16" style={{ width: 40, borderRadius: 4 }} />
      </button>
      <div style={{ flex: 1, minWidth: 0 }} className="stack">
        <input className="input" style={{ height: 30, fontSize: 13 }} placeholder="Nota (opcional)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== s.note && onNote(note)} />
        <div className="row wrap" style={{ gap: 6 }}>
          {s.media_width && <span className="faint num" style={{ fontSize: 11.5 }}>{s.media_width}×{s.media_height}</span>}
          {ratioOk === false && <Badge tone="warn">Não é 9:16</Badge>}
          {ratioOk && resOk === false && <Badge tone="warn">Abaixo de 1080 px</Badge>}
        </div>
      </div>
      <div className="row" style={{ gap: 2 }}>
        <Button size="sm" variant="ghost" iconOnly icon={<ArrowUp />} aria-label="Mover para cima" disabled={i === 0} onClick={() => onMove(i, i - 1)} />
        <Button size="sm" variant="ghost" iconOnly icon={<ArrowDown />} aria-label="Mover para baixo" disabled={i === count - 1} onClick={() => onMove(i, i + 1)} />
        <Button size="sm" variant="ghost" iconOnly icon={<RefreshCw />} aria-label="Substituir imagem" title="Substituir imagem" onClick={onReplace} />
        <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label="Excluir" onClick={onDelete} />
      </div>
    </div>
  );
}

function StoryPlayer({ stories, index, setIndex, safe }: { stories: Story[]; index: number; setIndex: (n: number | ((n: number) => number)) => void; safe: boolean }) {
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(false);
  const [progress, setProgress] = useState(0);
  const current = stories[index];
  const { url } = useFileUrl(current?.media_path);

  useEffect(() => setProgress(0), [index, current?.id]);
  useEffect(() => {
    if (!playing || held || !current || !url) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setProgress((p) => {
        const n = p + dt / DURATION;
        if (n >= 1) {
          if (index < stories.length - 1) setIndex(index + 1);
          else setPlaying(false);
          return 1;
        }
        return n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, held, index, current, url, stories.length, setIndex]);

  const prev = () => {
    setIndex((i) => Math.max(0, i - 1));
    setPlaying(true);
  };
  const next = () => {
    if (index < stories.length - 1) setIndex(index + 1);
    setPlaying(true);
  };

  return (
    <div className="stack" style={{ alignItems: 'center', gap: 10 }}>
      <div className="story-phone">
        <div className="story-screen">
          {current ? (
            <>
              {url && <img src={url} alt="" className="story-img" draggable={false} />}
              <div className="story-bars">
                {stories.map((s, i) => (
                  <span key={s.id}>
                    <i style={{ transform: `scaleX(${i < index ? 1 : i === index ? progress : 0})` }} />
                  </span>
                ))}
              </div>
              {safe && (
                <>
                  <div className="safe top">
                    <span>Área segura · 250 px</span>
                  </div>
                  <div className="safe bottom">
                    <span>Área segura · 340 px</span>
                  </div>
                </>
              )}
              <button className="story-tap left" aria-label="Story anterior" onClick={prev} onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)} onPointerLeave={() => setHeld(false)} />
              <button className="story-tap right" aria-label="Próximo story" onClick={next} onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)} onPointerLeave={() => setHeld(false)} />
            </>
          ) : (
            <div className="empty" style={{ height: '100%', justifyContent: 'center' }}>
              <Clapperboard />
              <span>Sem stories</span>
            </div>
          )}
        </div>
      </div>
      <div className="row">
        <Button size="sm" variant="ghost" iconOnly icon={<ChevronLeft />} aria-label="Anterior" disabled={!current || index === 0} onClick={prev} />
        <Button
          size="sm"
          iconOnly
          icon={playing ? <Pause /> : <Play />}
          aria-label={playing ? 'Pausar' : 'Reproduzir'}
          disabled={!current}
          onClick={() => {
            if (!playing && index === stories.length - 1 && progress >= 1) {
              setIndex(0);
            }
            setPlaying((p) => !p);
          }}
        />
        <Button size="sm" variant="ghost" iconOnly icon={<ChevronRight />} aria-label="Próximo" disabled={!current || index >= stories.length - 1} onClick={next} />
        <span className="faint num" style={{ fontSize: 12, minWidth: 40, textAlign: 'center' }}>
          {stories.length ? `${index + 1}/${stories.length}` : '0/0'}
        </span>
      </div>
    </div>
  );
}
