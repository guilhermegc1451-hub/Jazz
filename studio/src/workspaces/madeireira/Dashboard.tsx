import { useMemo, useState } from 'react';
import { CalendarDays, Clapperboard, Lightbulb, ListChecks, Plus } from 'lucide-react';
import { Badge, Button, Empty, PageHeader, Stat, Thumb } from '../../components/ui';
import { addDays, fmtDate, fmtRelative, fmtTime, isoDate, MONTHS, parseLocal, today, WEEKDAYS } from '../../lib/format';
import { usePrefs } from '../../lib/hooks';
import { WORKSPACES } from '../../nav';
import { useAccess } from '../../lib/user-context';
import { PUB_TONE, PUBLICATION_STATUS_LABEL, IDEA_STATUS_LABEL } from '../../lib/labels';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import type { Publication } from '../../lib/types';
import { PublicationForm } from './shared';

export function greeting(name: string) {
  const h = new Date().getHours();
  const g = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  return name ? `${g}, ${name.split(' ')[0]}` : g;
}

export function MDashboard() {
  const { data } = useStore();
  const prefs = usePrefs();
  const { user } = useAccess();
  const [form, setForm] = useState<{ pub?: Publication } | null>(null);
  const t = today();
  const now = new Date();
  const weekStart = addDays(now, -((now.getDay() - prefs.weekStartsOn + 7) % 7));
  const wFrom = isoDate(weekStart);
  const wTo = isoDate(addDays(weekStart, 6));

  const pubs = data.marketing_publications;
  const todayPubs = pubs.filter((p) => p.scheduled_at.slice(0, 10) === t && p.status !== 'arquivado').sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  const weekPubs = pubs.filter((p) => p.scheduled_at.slice(0, 10) >= wFrom && p.scheduled_at.slice(0, 10) <= wTo && p.status !== 'arquivado');
  const monthKey = t.slice(0, 7);
  const storiesMonth = data.marketing_stories.filter((s) => s.story_date.startsWith(monthKey)).length;
  const storiesWeek = data.marketing_stories.filter((s) => s.story_date >= wFrom && s.story_date <= wTo).length;
  const upcoming = pubs
    .filter((p) => p.status === 'planejado' && p.scheduled_at >= `${t}T00:00`)
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
    .slice(0, 6);

  const activity = useMemo(() => {
    const items: { id: string; at: string; text: string; href: string }[] = [];
    data.marketing_publications.forEach((p) =>
      items.push({ id: p.id, at: p.updated_at, text: `${p.created_at === p.updated_at ? 'Publicação criada' : 'Publicação atualizada'}: ${p.title}`, href: href('madeireira', 'publicacoes', { open: p.id }) }),
    );
    data.marketing_stories.forEach((s) => items.push({ id: s.id, at: s.created_at, text: `Story adicionado em ${fmtDate(s.story_date)}`, href: href('madeireira', 'stories', { open: s.story_date }) }));
    data.marketing_ideas.forEach((i) => items.push({ id: i.id, at: i.updated_at, text: `Ideia “${i.title}” · ${IDEA_STATUS_LABEL[i.status]}`, href: href('madeireira', 'planejamento', { open: i.id }) }));
    data.marketing_media.forEach((m) => items.push({ id: m.id, at: m.created_at, text: `Mídia enviada: ${m.name}`, href: href('madeireira', 'midia', { open: m.id }) }));
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  }, [data]);

  return (
    <>
      <PageHeader
        logo={<img src={WORKSPACES.madeireira.logo} alt="Madeireira Ideal" width={56} height={56} />}
        title={greeting(user?.name ?? prefs.displayName)}
        subtitle={`${WEEKDAYS[now.getDay()]}, ${now.getDate()} de ${MONTHS[now.getMonth()].toLowerCase()} · Madeireira Ideal`}
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>
            Nova publicação
          </Button>
        }
      />
      <div className="stats">
        <Stat icon={<ListChecks />} label="Publicações de hoje" value={todayPubs.length} hint={`${todayPubs.filter((p) => p.status === 'publicado').length} publicadas`} />
        <Stat icon={<CalendarDays />} label="Publicações da semana" value={weekPubs.length} hint={`${fmtDate(wFrom)} – ${fmtDate(wTo)}`} />
        <Stat icon={<Clapperboard />} label="Stories produzidos" value={storiesMonth} hint={`${storiesWeek} nesta semana · ${storiesMonth} no mês`} />
        <Stat icon={<Lightbulb />} label="Ideias em andamento" value={data.marketing_ideas.filter((i) => i.status !== 'publicado').length} hint={`${data.marketing_ideas.filter((i) => i.status === 'pronto').length} prontas para publicar`} />
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="section-head">
            <h2 className="section-title">Hoje</h2>
            <span className="spacer" />
            <a className="btn ghost sm" href={href('madeireira', 'calendario')}>Calendário</a>
          </div>
          {todayPubs.length === 0 ? (
            <div className="faint" style={{ fontSize: 13, padding: '12px 0' }}>Nada agendado para hoje.</div>
          ) : (
            <div className="list">
              {todayPubs.map((p) => (
                <PubLine key={p.id} p={p} onClick={() => setForm({ pub: p })} />
              ))}
            </div>
          )}
          <div className="section-head" style={{ marginTop: 18 }}>
            <h2 className="section-title">Próximas publicações</h2>
            <span className="spacer" />
            <a className="btn ghost sm" href={href('madeireira', 'publicacoes')}>Ver todas</a>
          </div>
          {upcoming.length === 0 ? (
            <Empty title="Sem publicações planejadas" text="Planeje os próximos posts para manter a constância." action={<Button size="sm" icon={<Plus />} onClick={() => setForm({})}>Planejar publicação</Button>} />
          ) : (
            <div className="list">
              {upcoming.map((p) => (
                <PubLine key={p.id} p={p} showDate onClick={() => setForm({ pub: p })} />
              ))}
            </div>
          )}
        </section>

        <div className="stack" style={{ gap: 16 }}>
          <MiniCalendar />
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Atividade recente</h2>
            </div>
            {activity.length === 0 ? (
              <div className="faint" style={{ fontSize: 13 }}>Nenhuma atividade ainda.</div>
            ) : (
              <div className="list">
                {activity.map((a) => (
                  <a key={a.id + a.at} href={a.href} className="list-row" style={{ padding: '8px 0' }}>
                    <span className="truncate" style={{ flex: 1, fontSize: 13 }}>{a.text}</span>
                    <span className="faint" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{fmtRelative(a.at)}</span>
                  </a>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      {form && <PublicationForm publication={form.pub} onClose={() => setForm(null)} />}
    </>
  );
}

function PubLine({ p, onClick, showDate }: { p: Publication; onClick: () => void; showDate?: boolean }) {
  return (
    <button className="list-row" onClick={onClick} style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', width: '100%', textAlign: 'left', cursor: 'pointer', color: 'inherit' }}>
      <Thumb path={p.media_path} ratio="3 / 4" style={{ width: 38, borderRadius: 4, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="truncate" style={{ fontSize: 13.5 }}>{p.title}</div>
        <div className="meta">
          {showDate ? `${WEEKDAYS[parseLocal(p.scheduled_at).getDay()]}, ${fmtDate(p.scheduled_at)} · ` : ''}
          {fmtTime(p.scheduled_at)}
          {p.category && ` · ${p.category}`}
        </div>
      </div>
      <Badge tone={PUB_TONE[p.status]}>{PUBLICATION_STATUS_LABEL[p.status]}</Badge>
    </button>
  );
}

function MiniCalendar() {
  const { data } = useStore();
  const prefs = usePrefs();
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const offset = (first.getDay() - prefs.weekStartsOn + 7) % 7;
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const t = today();
  const pubDays = new Set(data.marketing_publications.filter((p) => p.status !== 'arquivado').map((p) => p.scheduled_at.slice(0, 10)));
  const storyDays = new Set(data.marketing_stories.map((s) => s.story_date));
  const wd = [...WEEKDAYS.slice(prefs.weekStartsOn), ...WEEKDAYS.slice(0, prefs.weekStartsOn)];
  return (
    <section className="card">
      <div className="section-head">
        <h2 className="section-title">{MONTHS[now.getMonth()]}</h2>
        <span className="spacer" />
        <a className="btn ghost sm" href={href('madeireira', 'calendario')}>Abrir</a>
      </div>
      <div className="mini-cal">
        {wd.map((w) => (
          <span key={w} className="faint">{w[0]}</span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`o${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = isoDate(new Date(now.getFullYear(), now.getMonth(), i + 1));
          return (
            <a key={d} href={href('madeireira', 'calendario', { open: d })} data-today={d === t} className="num">
              {i + 1}
              <i>
                {pubDays.has(d) && <b className="dot post" />}
                {storyDays.has(d) && <b className="dot story" />}
              </i>
            </a>
          );
        })}
      </div>
    </section>
  );
}
