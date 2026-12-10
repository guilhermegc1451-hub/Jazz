import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, confirmDialog, Field, FormModal, PageHeader, SearchInput, Segmented } from '../../components/ui';
import { daysBetween, fmtDate, matches, today } from '../../lib/format';
import { useOpenParam } from '../../lib/hooks';
import { IDEA_FORMAT_LABEL, IDEA_PRIORITY_LABEL, IDEA_STATUS_LABEL } from '../../lib/labels';
import { attempt, useStore } from '../../lib/store';
import { IDEA_FORMATS, IDEA_PRIORITIES, IDEA_STATUSES, type Idea, type IdeaFormat, type IdeaPriority, type IdeaStatus, type NewRow } from '../../lib/types';

const PRIORITY_TONE = { baixa: 'muted', media: 'neutral', alta: 'bad' } as const;
const STATUS_PROGRESS: Record<IdeaStatus, number> = { ideia: 0, producao: 40, aprovacao: 70, pronto: 90, publicado: 100 };

export function Planning() {
  const { data, update } = useStore();
  const [q, setQ] = useState('');
  const [format, setFormat] = useState<IdeaFormat | 'all'>('all');
  const [priority, setPriority] = useState<IdeaPriority | 'all'>('all');
  const [editing, setEditing] = useState<Idea | { status: IdeaStatus } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<IdeaStatus | null>(null);

  useOpenParam((id) => {
    const i = data.marketing_ideas.find((x) => x.id === id);
    if (i) setEditing(i);
  });

  const filtered = useMemo(
    () =>
      data.marketing_ideas
        .filter((i) => (format === 'all' || i.format === format) && (priority === 'all' || i.priority === priority) && matches(q, i.title, i.description))
        .sort((a, b) => IDEA_PRIORITIES.indexOf(b.priority) - IDEA_PRIORITIES.indexOf(a.priority) || (a.due_date || '9999').localeCompare(b.due_date || '9999')),
    [data.marketing_ideas, format, priority, q],
  );

  const moveTo = (idea: Idea, status: IdeaStatus) => {
    if (idea.status === status) return;
    const progress = Math.max(idea.progress, STATUS_PROGRESS[status]);
    update('marketing_ideas', idea.id, { status, progress: status === 'publicado' ? 100 : progress }, { silent: true }).catch(() => undefined);
  };

  return (
    <>
      <PageHeader
        title="Planejamento"
        subtitle="Ideias de conteúdo da concepção à publicação."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setEditing({ status: 'ideia' })}>
            Nova ideia
          </Button>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar ideias" />
        <select className="select" value={format} onChange={(e) => setFormat(e.target.value as IdeaFormat | 'all')} aria-label="Formato">
          <option value="all">Todos os formatos</option>
          {IDEA_FORMATS.map((f) => (
            <option key={f} value={f}>
              {IDEA_FORMAT_LABEL[f]}
            </option>
          ))}
        </select>
        <select className="select" value={priority} onChange={(e) => setPriority(e.target.value as IdeaPriority | 'all')} aria-label="Prioridade">
          <option value="all">Todas as prioridades</option>
          {IDEA_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {IDEA_PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
      </div>
      <div className="board">
        {IDEA_STATUSES.map((s, si) => {
          const col = filtered.filter((i) => i.status === s);
          return (
            <section
              key={s}
              className="board-col"
              data-stage={s}
              data-over={overCol === s}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                setOverCol(s);
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOverCol(null)}
              onDrop={(e) => {
                e.preventDefault();
                const idea = data.marketing_ideas.find((i) => i.id === dragId);
                if (idea) moveTo(idea, s);
                setDragId(null);
                setOverCol(null);
              }}
            >
              <div className="board-head">
                <i className="stage-dot" />
                <span>{IDEA_STATUS_LABEL[s]}</span>
                <span className="faint num">{col.length}</span>
                <span className="spacer" />
                <Button size="sm" variant="ghost" iconOnly icon={<Plus />} aria-label={`Adicionar em ${IDEA_STATUS_LABEL[s]}`} onClick={() => setEditing({ status: s })} />
              </div>
              <div className="board-list">
                {col.map((i) => {
                  const due = i.due_date ? daysBetween(today(), i.due_date) : null;
                  return (
                    <article
                      key={i.id}
                      className="idea-card"
                      draggable
                      data-dragging={dragId === i.id}
                      onDragStart={(e) => {
                        setDragId(i.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverCol(null);
                      }}
                      onClick={() => setEditing(i)}
                    >
                      <div className="row" style={{ gap: 6 }}>
                        <Badge plain>{IDEA_FORMAT_LABEL[i.format]}</Badge>
                        <Badge tone={PRIORITY_TONE[i.priority]}>{IDEA_PRIORITY_LABEL[i.priority]}</Badge>
                      </div>
                      <div style={{ fontSize: 13.5, fontWeight: 500, marginTop: 8 }}>{i.title}</div>
                      {i.description && (
                        <div className="muted" style={{ fontSize: 12.5, marginTop: 2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {i.description}
                        </div>
                      )}
                      <div className="row" style={{ marginTop: 10, gap: 8 }}>
                        <div className="progress" style={{ flex: 1 }}>
                          <div style={{ transform: `scaleX(${i.progress / 100})` }} />
                        </div>
                        <span className="faint num" style={{ fontSize: 11.5 }}>{i.progress}%</span>
                      </div>
                      <div className="row" style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                        {i.due_date ? (
                          <span style={{ fontSize: 11.5, color: due! < 0 && s !== 'publicado' ? 'var(--bad)' : 'var(--faint)' }}>Até {fmtDate(i.due_date)}</span>
                        ) : (
                          <span className="faint" style={{ fontSize: 11.5 }}>Sem prazo</span>
                        )}
                        <span className="spacer" />
                        <Button size="sm" variant="ghost" iconOnly icon={<ChevronLeft />} aria-label="Etapa anterior" disabled={si === 0} onClick={() => moveTo(i, IDEA_STATUSES[si - 1])} />
                        <Button size="sm" variant="ghost" iconOnly icon={<ChevronRight />} aria-label="Próxima etapa" disabled={si === IDEA_STATUSES.length - 1} onClick={() => moveTo(i, IDEA_STATUSES[si + 1])} />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {editing && <IdeaForm idea={'id' in editing ? editing : undefined} status={editing.status} onClose={() => setEditing(null)} />}
    </>
  );
}

function IdeaForm({ idea, status, onClose }: { idea?: Idea; status: IdeaStatus; onClose: () => void }) {
  const { create, update, remove } = useStore();
  const [d, setD] = useState<NewRow<Idea>>(
    idea
      ? { title: idea.title, description: idea.description, priority: idea.priority, format: idea.format, status: idea.status, progress: idea.progress, due_date: idea.due_date }
      : { title: '', description: '', priority: 'media', format: 'post', status, progress: STATUS_PROGRESS[status], due_date: null },
  );
  const set = <K extends keyof NewRow<Idea>>(k: K, v: NewRow<Idea>[K]) => setD((x) => ({ ...x, [k]: v }));
  return (
    <FormModal
      title={idea ? 'Editar ideia' : 'Nova ideia'}
      onClose={onClose}
      onSubmit={() => attempt(() => (idea ? update('marketing_ideas', idea.id, { ...d, title: d.title.trim() }) : create('marketing_ideas', { ...d, title: d.title.trim() })))}
      extraFooter={
        idea && (
          <Button
            variant="danger"
            icon={<Trash2 />}
            onClick={async () => {
              if (await confirmDialog({ title: `Excluir “${idea.title}”?` })) if (await attempt(() => remove('marketing_ideas', idea.id))) onClose();
            }}
          >
            Excluir
          </Button>
        )
      }
    >
      <Field label="Título">
        <input className="input" autoFocus value={d.title} onChange={(e) => set('title', e.target.value)} maxLength={140} placeholder="Ex.: Vídeo mostrando o processo de secagem da madeira" />
      </Field>
      <Field label="Descrição">
        <textarea className="textarea" value={d.description} onChange={(e) => set('description', e.target.value)} />
      </Field>
      <div className="grid-2">
        <Field label="Formato">
          <select className="select" value={d.format} onChange={(e) => set('format', e.target.value as IdeaFormat)}>
            {IDEA_FORMATS.map((f) => (
              <option key={f} value={f}>
                {IDEA_FORMAT_LABEL[f]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select
            className="select"
            value={d.status}
            onChange={(e) => {
              const s = e.target.value as IdeaStatus;
              setD((x) => ({ ...x, status: s, progress: s === 'publicado' ? 100 : Math.max(x.progress, STATUS_PROGRESS[s]) }));
            }}
          >
            {IDEA_STATUSES.map((s) => (
              <option key={s} value={s}>
                {IDEA_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Prioridade">
          <Segmented value={d.priority} onChange={(v) => set('priority', v)} options={IDEA_PRIORITIES.map((p) => ({ value: p, label: IDEA_PRIORITY_LABEL[p] }))} />
        </Field>
        <Field label="Data limite">
          <input className="input" type="date" value={d.due_date || ''} onChange={(e) => set('due_date', e.target.value || null)} />
        </Field>
      </div>
      <Field label={`Progresso da produção · ${d.progress}%`}>
        <input type="range" min={0} max={100} step={5} value={d.progress} onChange={(e) => set('progress', Number(e.target.value))} style={{ accentColor: 'var(--accent)' }} />
      </Field>
    </FormModal>
  );
}
