import { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Copy, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, confirmDialog, DateRangeFilter, Empty, PageHeader, SearchInput, Segmented, Thumb, useDateRange } from '../../components/ui';
import { fmtDate, fmtTime, inRange, matches, parseLocal, today, WEEKDAYS } from '../../lib/format';
import { useOpenParam } from '../../lib/hooks';
import { PUB_TONE, PUBLICATION_STATUS_LABEL } from '../../lib/labels';
import { useRoute } from '../../lib/route-context';
import { useStore } from '../../lib/store';
import { PUBLICATION_STATUSES, type Publication, type PublicationStatus } from '../../lib/types';
import { PublicationForm } from './shared';

export function Publications() {
  const { data, update, create, remove } = useStore();
  const route = useRoute();
  const [q, setQ] = useState(route.params.get('q') || '');
  const [status, setStatus] = useState<PublicationStatus | 'all'>('all');
  const [category, setCategory] = useState('all');
  const [when, setWhen] = useState<'upcoming' | 'past' | 'all'>('all');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const range = useDateRange('all');
  const [editing, setEditing] = useState<Publication | 'new' | null>(null);

  useOpenParam((id) => {
    const p = data.marketing_publications.find((x) => x.id === id);
    if (p) setEditing(p);
  });

  const categories = useMemo(() => [...new Set(data.marketing_publications.map((p) => p.category).filter(Boolean))].sort(), [data.marketing_publications]);
  const t = today();
  const filtered = useMemo(
    () =>
      data.marketing_publications
        .filter(
          (p) =>
            (status === 'all' || p.status === status) &&
            (category === 'all' || p.category === category) &&
            (when === 'all' || (when === 'upcoming' ? p.scheduled_at.slice(0, 10) >= t : p.scheduled_at.slice(0, 10) < t)) &&
            inRange(p.scheduled_at, range.range) &&
            matches(q, p.title, p.caption, p.category),
        )
        .sort((a, b) => (order === 'desc' ? b.scheduled_at.localeCompare(a.scheduled_at) : a.scheduled_at.localeCompare(b.scheduled_at))),
    [data.marketing_publications, status, category, when, range.range, q, order, t],
  );
  const groups = useMemo(() => {
    const m = new Map<string, Publication[]>();
    for (const p of filtered) {
      const d = p.scheduled_at.slice(0, 10);
      m.set(d, [...(m.get(d) || []), p]);
    }
    return [...m.entries()];
  }, [filtered]);

  const duplicate = (p: Publication) =>
    create('marketing_publications', {
      title: `${p.title} (cópia)`,
      caption: p.caption,
      category: p.category,
      status: 'planejado',
      scheduled_at: p.scheduled_at,
      media_path: p.media_path,
      media_width: p.media_width,
      media_height: p.media_height,
    }).catch(() => undefined);

  const del = async (p: Publication) => {
    if (await confirmDialog({ title: `Excluir “${p.title}”?`, text: 'A imagem continua disponível na biblioteca de mídia.' })) remove('marketing_publications', p.id).catch(() => undefined);
  };

  return (
    <>
      <PageHeader
        title="Publicações"
        subtitle={`${data.marketing_publications.length} publicações · organizadas por data`}
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
            Nova publicação
          </Button>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por título, legenda ou categoria" />
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value as PublicationStatus | 'all')} aria-label="Status">
          <option value="all">Todos os status</option>
          {PUBLICATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PUBLICATION_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Categoria">
          <option value="all">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <Segmented value={when} onChange={setWhen} options={[{ value: 'all', label: 'Todas' }, { value: 'upcoming', label: 'Próximas' }, { value: 'past', label: 'Dias anteriores' }]} />
        <Segmented value={order} onChange={setOrder} options={[{ value: 'desc', label: 'Recentes' }, { value: 'asc', label: 'Antigas' }]} />
      </div>
      <div className="toolbar">
        <DateRangeFilter ctl={range} />
      </div>

      {groups.length === 0 ? (
        <div className="card">
          <Empty
            icon={<ListChecks />}
            title={data.marketing_publications.length ? 'Nenhuma publicação encontrada' : 'Nenhuma publicação ainda'}
            text={data.marketing_publications.length ? 'Ajuste os filtros para ver outros resultados.' : 'Crie a primeira publicação com imagem, legenda e data.'}
            action={
              !data.marketing_publications.length && (
                <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
                  Nova publicação
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="stack" style={{ gap: 20 }}>
          {groups.map(([day, items]) => (
            <section key={day}>
              <div className="section-head">
                <h2 className="section-title">
                  {day === t ? 'Hoje' : WEEKDAYS[parseLocal(day).getDay()]}, {fmtDate(day)}
                </h2>
                <span className="faint" style={{ fontSize: 12 }}>
                  {items.length} {items.length === 1 ? 'publicação' : 'publicações'}
                </span>
              </div>
              <div className="card flush">
                {items.map((p) => (
                  <div key={p.id} className="pub-row" onClick={() => setEditing(p)}>
                    <Thumb path={p.media_path} ratio="3 / 4" style={{ width: 54, borderRadius: 5, flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row" style={{ gap: 8 }}>
                        <strong className="truncate" style={{ fontWeight: 550 }}>
                          {p.title}
                        </strong>
                        <Badge tone={PUB_TONE[p.status]}>{PUBLICATION_STATUS_LABEL[p.status]}</Badge>
                      </div>
                      <div className="muted truncate" style={{ fontSize: 13 }}>
                        {p.caption || 'Sem legenda'}
                      </div>
                      <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>
                        {fmtTime(p.scheduled_at)}
                        {p.category && ` · ${p.category}`}
                      </div>
                    </div>
                    <div className="row pub-actions" onClick={(e) => e.stopPropagation()}>
                      {p.status === 'planejado' && (
                        <Button size="sm" icon={<CheckCircle2 />} onClick={() => update('marketing_publications', p.id, { status: 'publicado' }).catch(() => undefined)}>
                          Publicado
                        </Button>
                      )}
                      {p.status !== 'arquivado' && (
                        <Button size="sm" variant="ghost" iconOnly icon={<Archive />} title="Arquivar" aria-label="Arquivar" onClick={() => update('marketing_publications', p.id, { status: 'arquivado' }).catch(() => undefined)} />
                      )}
                      <Button size="sm" variant="ghost" iconOnly icon={<Copy />} title="Duplicar" aria-label="Duplicar" onClick={() => duplicate(p)} />
                      <Button size="sm" variant="ghost" iconOnly icon={<Pencil />} title="Editar" aria-label="Editar" onClick={() => setEditing(p)} />
                      <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} title="Excluir" aria-label="Excluir" onClick={() => del(p)} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {editing && <PublicationForm publication={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
