import { useMemo, useState } from 'react';
import { Download, Info } from 'lucide-react';
import { BarChart } from '../../components/BarChart';
import { Button, DateRangeFilter, PageHeader, Segmented, Stat, useDateRange } from '../../components/ui';
import { bucketKeys, downloadCsv } from '../../lib/csv';
import { fmtDate, inRange, MONTHS_SHORT, today } from '../../lib/format';
import { useStore } from '../../lib/store';

export function Reports() {
  const { data } = useStore();
  const range = useDateRange('month');
  const [mode, setMode] = useState<'day' | 'month'>('day');

  const pubs = data.marketing_publications.filter((p) => inRange(p.scheduled_at, range.range));
  const stories = data.marketing_stories.filter((s) => inRange(s.story_date, range.range));
  const ideasDone = data.marketing_ideas.filter((i) => i.status === 'publicado' && inRange(i.updated_at.slice(0, 10), range.range)).length;
  const published = pubs.filter((p) => p.status === 'publicado').length;
  const planned = pubs.filter((p) => p.status === 'planejado').length;

  const rows = useMemo(() => {
    const allDates = [...pubs.map((p) => p.scheduled_at.slice(0, 10)), ...stories.map((s) => s.story_date)].sort();
    const from = range.range.from || allDates[0] || today();
    const to = range.range.to || allDates[allDates.length - 1] || today();
    const len = mode === 'month' ? 7 : 10;
    const keys = bucketKeys(from, to, mode);
    return keys.map((k) => {
      const ps = pubs.filter((p) => p.scheduled_at.slice(0, len) === k);
      return {
        key: k,
        label: mode === 'month' ? `${MONTHS_SHORT[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}` : `${k.slice(8, 10)}/${k.slice(5, 7)}`,
        posts: ps.length,
        published: ps.filter((p) => p.status === 'publicado').length,
        planned: ps.filter((p) => p.status === 'planejado').length,
        stories: stories.filter((s) => s.story_date.slice(0, len) === k).length,
      };
    });
  }, [pubs, stories, range.range, mode]);

  const nonEmpty = rows.filter((r) => r.posts || r.stories).reverse();
  const count = (v: number) => String(Math.round(v));

  return (
    <>
      <PageHeader
        title="Relatórios"
        subtitle="Produção de conteúdo registrada no estúdio."
        actions={
          <Button
            icon={<Download />}
            disabled={!nonEmpty.length}
            onClick={() =>
              downloadCsv(`relatorio-marketing-${today()}.csv`, [
                [mode === 'month' ? 'Mês' : 'Dia', 'Publicações', 'Publicadas', 'Planejadas', 'Stories'],
                ...rows.map((r) => [mode === 'month' ? r.key : fmtDate(r.key), r.posts, r.published, r.planned, r.stories]),
              ])
            }
          >
            Exportar CSV
          </Button>
        }
      />
      <div className="toolbar">
        <DateRangeFilter ctl={range} />
        <span className="spacer" />
        <Segmented value={mode} onChange={setMode} options={[{ value: 'day', label: 'Diário' }, { value: 'month', label: 'Mensal' }]} />
      </div>
      <div className="stats">
        <Stat label="Posts produzidos" value={pubs.length} hint="Publicações com data no período" />
        <Stat label="Publicados" value={published} />
        <Stat label="Planejados" value={planned} />
        <Stat label="Stories produzidos" value={stories.length} />
        <Stat label="Ideias concluídas" value={ideasDone} />
      </div>
      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="section-head">
            <h2 className="section-title">Publicações por {mode === 'month' ? 'mês' : 'dia'}</h2>
          </div>
          <BarChart data={rows.map((r) => ({ key: r.key, label: r.label, value: r.posts, detail: `${r.published} publicadas · ${r.planned} planejadas` }))} format={count} ariaLabel="Publicações por período" />
        </div>
        <div className="card">
          <div className="section-head">
            <h2 className="section-title">Stories por {mode === 'month' ? 'mês' : 'dia'}</h2>
          </div>
          <BarChart data={rows.map((r) => ({ key: r.key, label: r.label, value: r.stories }))} format={count} ariaLabel="Stories por período" />
        </div>
      </div>
      <div className="card flush">
        <div className="card-head">
          <h2 className="section-title">Histórico {mode === 'month' ? 'mensal' : 'diário'}</h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{mode === 'month' ? 'Mês' : 'Dia'}</th>
                <th className="right">Publicações</th>
                <th className="right">Publicadas</th>
                <th className="right">Planejadas</th>
                <th className="right">Stories</th>
              </tr>
            </thead>
            <tbody>
              {nonEmpty.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 28 }}>
                    Nenhum conteúdo no período.
                  </td>
                </tr>
              )}
              {nonEmpty.map((r) => (
                <tr key={r.key}>
                  <td>{mode === 'month' ? r.label : fmtDate(r.key)}</td>
                  <td className="right num">{r.posts}</td>
                  <td className="right num">{r.published}</td>
                  <td className="right num">{r.planned}</td>
                  <td className="right num">{r.stories}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="row faint" style={{ fontSize: 12, marginTop: 14 }}>
        <Info size={14} /> Métricas de engajamento (alcance, curtidas) não são exibidas: o estúdio registra apenas a produção, sem estimar dados do Instagram.
      </p>
    </>
  );
}
