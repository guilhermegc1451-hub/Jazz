import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clapperboard, Plus, StickyNote, Trash2 } from 'lucide-react';
import { Badge, Button, confirmDialog, Field, FormModal, PageHeader, Thumb } from '../../components/ui';
import { fmtDate, fmtTime, isoDate, MONTHS, parseLocal, today, WEEKDAYS } from '../../lib/format';
import { useOpenParam, usePrefs } from '../../lib/hooks';
import { PUB_TONE, PUBLICATION_STATUS_LABEL } from '../../lib/labels';
import { href } from '../../lib/router';
import { attempt, useStore } from '../../lib/store';
import type { CalendarNote, Publication } from '../../lib/types';
import { PublicationForm } from './shared';

export function CalendarPage() {
  const { data, remove } = useStore();
  const prefs = usePrefs();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selected, setSelected] = useState(today());
  const [pubForm, setPubForm] = useState<{ pub?: Publication; date?: string } | null>(null);
  const [noteForm, setNoteForm] = useState<{ note?: CalendarNote; date: string } | null>(null);

  useOpenParam((d) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    setSelected(d);
    const p = parseLocal(d);
    setCursor(new Date(p.getFullYear(), p.getMonth(), 1));
  });

  const idx = useMemo(() => {
    const pubs = new Map<string, Publication[]>();
    const stories = new Map<string, number>();
    const notes = new Map<string, CalendarNote[]>();
    data.marketing_publications.forEach((p) => {
      const d = p.scheduled_at.slice(0, 10);
      pubs.set(d, [...(pubs.get(d) || []), p]);
    });
    data.marketing_stories.forEach((s) => stories.set(s.story_date, (stories.get(s.story_date) || 0) + 1));
    data.marketing_calendar.forEach((n) => notes.set(n.note_date, [...(notes.get(n.note_date) || []), n]));
    return { pubs, stories, notes };
  }, [data]);

  const weekStart = prefs.weekStartsOn;
  const first = cursor;
  const offset = (first.getDay() - weekStart + 7) % 7;
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const t = today();
  const weekdays = [...WEEKDAYS.slice(weekStart), ...WEEKDAYS.slice(0, weekStart)];

  const dayPubs = (idx.pubs.get(selected) || []).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  const dayStories = idx.stories.get(selected) || 0;
  const dayNotes = idx.notes.get(selected) || [];

  // the month grid slides the way the user paged: earlier months come in from the left
  const monthKey = cursor.getFullYear() * 12 + cursor.getMonth();
  const lastMonth = useRef(monthKey);
  const monthDir = useRef<'prev' | 'next' | 'none'>('none');
  if (monthKey !== lastMonth.current) {
    monthDir.current = monthKey > lastMonth.current ? 'next' : 'prev';
    lastMonth.current = monthKey;
  }
  const shift = (n: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));

  return (
    <>
      <PageHeader
        title="Calendário"
        subtitle="Publicações, stories e notas por dia."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setPubForm({ date: selected })}>
            Nova publicação
          </Button>
        }
      />
      <div className="cal-layout">
        <div className="card flush">
          <div className="card-head">
            <h2 className="section-title" style={{ fontSize: 15 }}>
              {MONTHS[cursor.getMonth()]} {cursor.getFullYear()}
            </h2>
            <span className="spacer" />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const d = new Date();
                setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
                setSelected(t);
              }}
            >
              Hoje
            </Button>
            <Button size="sm" variant="ghost" iconOnly icon={<ChevronLeft />} aria-label="Mês anterior" onClick={() => shift(-1)} />
            <Button size="sm" variant="ghost" iconOnly icon={<ChevronRight />} aria-label="Próximo mês" onClick={() => shift(1)} />
          </div>
          <div className="cal-grid cal-weekdays">
            {weekdays.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
          <div className="cal-grid cal-month" key={monthKey} data-dir={monthDir.current}>
            {Array.from({ length: cells }, (_, i) => {
              const dayNum = i - offset + 1;
              if (dayNum < 1 || dayNum > daysInMonth) return <div key={i} className="cal-cell out" />;
              const d = isoDate(new Date(first.getFullYear(), first.getMonth(), dayNum));
              const pubs = idx.pubs.get(d) || [];
              const st = idx.stories.get(d) || 0;
              const notes = idx.notes.get(d) || [];
              return (
                <button key={i} className="cal-cell" data-today={d === t} data-selected={d === selected} onClick={() => setSelected(d)} onDoubleClick={() => setPubForm({ date: d })}>
                  <span className="cal-num num">{dayNum}</span>
                  <div className="cal-marks">
                    {pubs.slice(0, 3).map((p) => (
                      <span key={p.id} className="cal-pill" data-status={p.status}>
                        <span className="truncate">{p.title}</span>
                      </span>
                    ))}
                    {pubs.length > 3 && <span className="faint" style={{ fontSize: 11 }}>+{pubs.length - 3}</span>}
                  </div>
                  <div className="cal-dots">
                    {pubs.length > 0 && <span title={`${pubs.length} publicações`} className="dot post">{pubs.length}</span>}
                    {st > 0 && <span title={`${st} stories`} className="dot story">{st}</span>}
                    {notes.length > 0 && <span title="Notas" className="dot note" />}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="row" style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', fontSize: 12, gap: 16 }}>
            <span className="row muted"><span className="dot post" style={{ width: 8, height: 8 }} /> Publicações</span>
            <span className="row muted"><span className="dot story" style={{ width: 8, height: 8 }} /> Stories</span>
            <span className="row muted"><span className="dot note" /> Notas</span>
            <span className="faint desktop-only" style={{ marginLeft: 'auto' }}>Clique duplo em um dia para criar publicação</span>
          </div>
        </div>

        <aside className="card stack" style={{ alignSelf: 'start', gap: 14 }}>
          <div>
            <div className="muted" style={{ fontSize: 12 }}>
              {WEEKDAYS[parseLocal(selected).getDay()]}
            </div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{fmtDate(selected)}</h2>
          </div>
          <div className="row">
            <Button size="sm" icon={<Plus />} onClick={() => setPubForm({ date: selected })}>
              Publicação
            </Button>
            <Button size="sm" icon={<StickyNote />} onClick={() => setNoteForm({ date: selected })}>
              Nota
            </Button>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <div className="muted" style={{ fontSize: 12 }}>Publicações · {dayPubs.length}</div>
            {dayPubs.length === 0 && <div className="faint" style={{ fontSize: 13 }}>Nenhuma publicação neste dia.</div>}
            {dayPubs.map((p) => (
              <button key={p.id} className="day-item" onClick={() => setPubForm({ pub: p })}>
                <Thumb path={p.media_path} ratio="3 / 4" style={{ width: 36, borderRadius: 4, flexShrink: 0 }} />
                <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                  <div className="truncate" style={{ fontSize: 13 }}>{p.title}</div>
                  <div className="faint" style={{ fontSize: 12 }}>{fmtTime(p.scheduled_at)}</div>
                </div>
                <Badge tone={PUB_TONE[p.status]}>{PUBLICATION_STATUS_LABEL[p.status]}</Badge>
              </button>
            ))}
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <div className="muted" style={{ fontSize: 12 }}>Stories</div>
            <a className="day-item" href={href('madeireira', 'stories', { open: selected })}>
              <Clapperboard size={16} className="muted" />
              <span style={{ flex: 1, fontSize: 13 }}>{dayStories ? `${dayStories} ${dayStories === 1 ? 'story' : 'stories'}` : 'Nenhum story'}</span>
              <span className="faint" style={{ fontSize: 12 }}>Abrir</span>
            </a>
          </div>
          {dayNotes.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="muted" style={{ fontSize: 12 }}>Notas</div>
              {dayNotes.map((n) => (
                <div key={n.id} className="day-item" style={{ alignItems: 'flex-start' }}>
                  <button style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => setNoteForm({ note: n, date: n.note_date })}>
                    <div style={{ fontSize: 13 }}>{n.title}</div>
                    {n.description && <div className="muted" style={{ fontSize: 12, whiteSpace: 'pre-line' }}>{n.description}</div>}
                  </button>
                  <Button
                    size="sm"
                    variant="ghost"
                    iconOnly
                    icon={<Trash2 />}
                    aria-label="Excluir nota"
                    onClick={async () => (await confirmDialog({ title: `Excluir nota “${n.title}”?` })) && remove('marketing_calendar', n.id).catch(() => undefined)}
                  />
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
      {pubForm && <PublicationForm publication={pubForm.pub} initialDate={pubForm.date} onClose={() => setPubForm(null)} />}
      {noteForm && <NoteForm note={noteForm.note} date={noteForm.date} onClose={() => setNoteForm(null)} />}
    </>
  );
}

function NoteForm({ note, date, onClose }: { note?: CalendarNote; date: string; onClose: () => void }) {
  const { create, update } = useStore();
  const [title, setTitle] = useState(note?.title || '');
  const [description, setDescription] = useState(note?.description || '');
  const [d, setD] = useState(note?.note_date || date);
  return (
    <FormModal
      title={note ? 'Editar nota' : 'Nova nota'}
      onClose={onClose}
      onSubmit={() => attempt(() => (note ? update('marketing_calendar', note.id, { title: title.trim(), description, note_date: d }) : create('marketing_calendar', { title: title.trim(), description, note_date: d })))}
    >
      <Field label="Título">
        <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Feirão de pisos, data comemorativa" maxLength={100} />
      </Field>
      <Field label="Data">
        <input className="input" type="date" value={d} onChange={(e) => setD(e.target.value)} />
      </Field>
      <Field label="Descrição">
        <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
    </FormModal>
  );
}
