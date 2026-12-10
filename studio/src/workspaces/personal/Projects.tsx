import { useMemo, useState } from 'react';
import { ExternalLink, FolderKanban, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, confirmDialog, Empty, PageHeader, SearchInput, Segmented } from '../../components/ui';
import { daysBetween, fmtDate, matches, money, today } from '../../lib/format';
import { useOpenParam } from '../../lib/hooks';
import { PROJECT_STATUS_LABEL, PROJECT_TONE } from '../../lib/labels';
import { attempt, useStore } from '../../lib/store';
import { PROJECT_STATUSES, type Project, type ProjectStatus } from '../../lib/types';
import { ProjectForm } from './shared';
import { deadlineLabel, URGENCY, urgencyOf, type Urgency } from '../../lib/projects';

const DONE = new Set<ProjectStatus>(['concluido', 'entregue']);

export function Projects() {
  const { data, update, remove } = useStore();
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'active' | 'done' | 'all'>('active');
  const [status, setStatus] = useState<ProjectStatus | 'all'>('all');
  const [urgency, setUrgency] = useState<Urgency | null>(null);
  const [form, setForm] = useState<{ p?: Project } | null>(null);

  useOpenParam((id) => {
    const p = data.projects.find((x) => x.id === id);
    if (p) setForm({ p });
  });

  const customer = (id: string | null) => data.customers.find((c) => c.id === id)?.company;
  const t = today();
  const rank = (p: Project) => (DONE.has(p.status) ? 9 : URGENCY.findIndex((u) => u.id === urgencyOf(p, t)));
  const live = data.projects.filter((p) => !DONE.has(p.status));
  const counts = URGENCY.map((u) => live.filter((p) => urgencyOf(p, t) === u.id).length);
  const rows = useMemo(
    () =>
      data.projects
        .filter((p) => (scope === 'all' ? true : scope === 'done' ? DONE.has(p.status) : !DONE.has(p.status)))
        .filter((p) => (status === 'all' || p.status === status) && matches(q, p.name, p.website_type, p.notes, customer(p.customer_id)))
        .filter((p) => !urgency || (!DONE.has(p.status) && urgencyOf(p, t) === urgency))
        // the most urgent first (late, due this week, waiting on the client, in production), then by deadline
        .sort((a, b) => rank(a) - rank(b) || (a.deadline || '9999').localeCompare(b.deadline || '9999')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.projects, data.customers, scope, status, q, urgency, t],
  );

  return (
    <>
      <PageHeader
        title="Projetos"
        subtitle={`${data.projects.filter((p) => !DONE.has(p.status)).length} em andamento · ${data.projects.filter((p) => p.status === 'entregue').length} entregues`}
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>
            Novo projeto
          </Button>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar projeto ou cliente" />
        <Segmented value={scope} onChange={setScope} options={[{ value: 'active', label: 'Em andamento' }, { value: 'done', label: 'Concluídos' }, { value: 'all', label: 'Todos' }]} />
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus | 'all')} aria-label="Status">
          <option value="all">Todos os status</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PROJECT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      {live.length > 0 && scope !== 'done' && (
        <div className="urgency-bar" role="group" aria-label="Filtrar por prioridade">
          {URGENCY.map((u, i) => (
            <button key={u.id} type="button" className="urgency-chip" data-urgency={u.id} data-zero={counts[i] === 0} aria-pressed={urgency === u.id} onClick={() => setUrgency(urgency === u.id ? null : u.id)}>
              <span className="lane-mark" />
              {u.label}
              <b className="num">{counts[i]}</b>
            </button>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <div className="card">
          <Empty icon={<FolderKanban />} title={data.projects.length ? 'Nenhum projeto aqui' : 'Nenhum projeto ainda'} text={data.projects.length ? 'Ajuste os filtros.' : 'Crie projetos a partir de uma venda ou do zero.'} action={!data.projects.length && <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>Novo projeto</Button>} />
        </div>
      ) : (
        <div className="project-grid">
          {rows.map((p) => {
            const d = p.deadline ? daysBetween(t, p.deadline) : null;
            const late = d !== null && d < 0 && !DONE.has(p.status);
            const stepIdx = PROJECT_STATUSES.indexOf(p.status);
            return (
              <article key={p.id} className="card project-card" data-urgency={DONE.has(p.status) ? 'done' : urgencyOf(p, t)} onClick={() => setForm({ p })}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600 }} className="truncate">{p.name}</div>
                    <div className="faint truncate" style={{ fontSize: 12 }}>
                      {customer(p.customer_id) || 'Sem cliente'}
                      {p.website_type && ` · ${p.website_type}`}
                    </div>
                  </div>
                  <Badge tone={PROJECT_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Badge>
                </div>
                <div className="steps-wrap">
                  <div className="steps" aria-label={`Etapa ${stepIdx + 1} de ${PROJECT_STATUSES.length}`}>
                    {PROJECT_STATUSES.map((s, i) => (
                      <span key={s} data-on={i <= stepIdx} data-current={i === stepIdx} />
                    ))}
                  </div>
                  <span className="steps-count num">{stepIdx + 1}/{PROJECT_STATUSES.length}</span>
                </div>
                <div className="row" style={{ fontSize: 12.5 }}>
                  <span className="num">{money(p.value)}</span>
                  <span className="spacer" />
                  {p.status === 'entregue' && p.delivered_at ? (
                    <span className="muted">Entregue em {fmtDate(p.delivered_at)}</span>
                  ) : p.deadline ? (
                    <span className="due-chip" data-tone={late ? 'bad' : d !== null && d <= 7 && !DONE.has(p.status) ? 'warn' : 'muted'} title={`Prazo ${fmtDate(p.deadline)}`}>
                      {DONE.has(p.status) ? `Prazo ${fmtDate(p.deadline)}` : deadlineLabel(p, t)}
                    </span>
                  ) : (
                    <span className="faint">Sem prazo</span>
                  )}
                </div>
                <div className="row" onClick={(e) => e.stopPropagation()} style={{ gap: 6 }}>
                  <select className="select" style={{ height: 30, fontSize: 12.5, flex: 1 }} value={p.status} aria-label="Alterar status" onChange={(e) => {
                    const s = e.target.value as ProjectStatus;
                    update('projects', p.id, { status: s, delivered_at: s === 'entregue' ? p.delivered_at || t : null }).catch(() => undefined);
                  }}>
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {PROJECT_STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                  {p.preview_url && (
                    <a className="btn sm" href={p.preview_url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={13} /> Preview
                    </a>
                  )}
                  {p.published_url && (
                    <a className="btn sm" href={p.published_url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={13} /> Site
                    </a>
                  )}
                  <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label="Excluir projeto" onClick={async () => (await confirmDialog({ title: `Excluir “${p.name}”?` })) && attempt(() => remove('projects', p.id))} />
                </div>
              </article>
            );
          })}
        </div>
      )}
      {form && <ProjectForm project={form.p} onClose={() => setForm(null)} />}
    </>
  );
}
