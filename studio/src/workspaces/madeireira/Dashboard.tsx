import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, Check, CheckCircle2, Clapperboard, Lightbulb, ListChecks, Plus } from 'lucide-react';
import { CountUp } from '../../components/CountUp';
import { FORMAT_LABEL, PubThumb, pubFormat } from './PubThumb';
import { Badge, Button, Empty, PageHeader, Stat, Thumb } from '../../components/ui';
import { addDays, fmtDate, fmtRelative, fmtTime, isoDate, MONTHS, parseLocal, today, WEEKDAYS } from '../../lib/format';
import { usePrefs } from '../../lib/hooks';
import { WORKSPACES } from '../../nav';
import { useAccess } from '../../lib/user-context';
import { PUB_TONE, PUBLICATION_STATUS_LABEL, IDEA_STATUS_LABEL } from '../../lib/labels';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { IDEA_STATUSES, type Publication } from '../../lib/types';
import { PublicationForm } from './shared';

export function greeting(name: string) {
  const h = new Date().getHours();
  const g = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  return name ? `${g}, ${name.split(' ')[0]}` : g;
}

/** "em 2 h", "em 3 dias", "há 40 min": how far a scheduled time is from now. */
function untilLabel(at: string, now: Date) {
  const mins = Math.round((parseLocal(at).getTime() - now.getTime()) / 60000);
  const abs = Math.abs(mins);
  const txt = abs < 60 ? `${abs} min` : abs < 60 * 24 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} dias`;
  return mins >= 0 ? `em ${txt}` : `há ${txt}`;
}

const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function MDashboard() {
  const { data, update } = useStore();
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
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  const [next, ...queue] = upcoming;
  const ideasOpen = data.marketing_ideas.filter((i) => i.status !== 'publicado');
  const ideasReady = data.marketing_ideas.filter((i) => i.status === 'pronto');

  const activity = useMemo(() => {
    const items: { id: string; at: string; text: string; href: string }[] = [];
    data.marketing_publications.forEach((p) =>
      items.push({ id: p.id, at: p.updated_at, text: `${p.created_at === p.updated_at ? 'Publicação criada' : 'Publicação atualizada'}: ${p.title}`, href: href('madeireira', 'publicacoes', { open: p.id }) }),
    );
    data.marketing_stories.forEach((s) => items.push({ id: s.id, at: s.created_at, text: `Story adicionado em ${fmtDate(s.story_date)}`, href: href('madeireira', 'stories', { open: s.story_date }) }));
    data.marketing_ideas.forEach((i) => items.push({ id: i.id, at: i.updated_at, text: `Ideia “${i.title}” · ${IDEA_STATUS_LABEL[i.status]}`, href: href('madeireira', 'planejamento', { open: i.id }) }));
    data.marketing_media.forEach((m) => items.push({ id: m.id, at: m.created_at, text: `Mídia enviada: ${m.name}`, href: href('madeireira', 'midia', { open: m.id }) }));
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  }, [data]);

  const todayLine = todayPubs.length
    ? `${pl(todayPubs.length, 'publicação', 'publicações')} hoje${todayPubs[0] ? `, a primeira às ${fmtTime(todayPubs[0].scheduled_at)}` : ''}`
    : 'Nada agendado para hoje';

  return (
    <>
      <PageHeader
        hero
        logo={<img src={WORKSPACES.madeireira.logo} alt="Madeireira Ideal" width={56} height={56} />}
        eyebrow={`${WEEKDAYS[now.getDay()]}, ${now.getDate()} de ${MONTHS[now.getMonth()].toLowerCase()} · Madeireira Ideal`}
        title={greeting(user?.name ?? prefs.displayName)}
        subtitle={`${todayLine} · ${pl(weekPubs.length, 'na semana', 'na semana')} · ${pl(ideasOpen.length, 'ideia em andamento', 'ideias em andamento')}`}
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>
            Nova publicação
          </Button>
        }
      />
      <div className="stats kpis">
        <Stat icon={<ListChecks />} label="Publicações de hoje" value={<CountUp id="madeireira:kpi-hoje" value={todayPubs.length} />} hint={`${todayPubs.filter((p) => p.status === 'publicado').length} publicadas`} />
        <Stat icon={<CalendarDays />} label="Publicações da semana" value={<CountUp id="madeireira:kpi-semana" value={weekPubs.length} />} hint={`${fmtDate(wFrom)} – ${fmtDate(wTo)}`} />
        <Stat icon={<Clapperboard />} label="Stories produzidos" value={<CountUp id="madeireira:kpi-stories" value={storiesMonth} />} hint={`${storiesWeek} nesta semana · ${storiesMonth} no mês`} />
        <Stat icon={<Lightbulb />} label="Ideias em andamento" value={<CountUp id="madeireira:kpi-ideias" value={ideasOpen.length} />} hint={`${ideasReady.length} prontas para publicar`} />
      </div>

      <div className="dash-grid">
        <div className="stack dash-col">
          <section className="card feature" aria-label="Próxima publicação">
            {next ? (
              <>
                <button className="feature-media" onClick={() => setForm({ pub: next })} aria-label={`Abrir ${next.title}`}>
                  <Thumb path={next.media_path} ratio="4 / 5" />
                </button>
                <div className="feature-body">
                  <div className="eyebrow">Próxima publicação</div>
                  <h2 className="feature-title">{next.title}</h2>
                  <div className="feature-when">
                    <strong>{next.scheduled_at.slice(0, 10) === t ? 'Hoje' : `${WEEKDAYS[parseLocal(next.scheduled_at).getDay()]}, ${fmtDate(next.scheduled_at)}`}</strong>
                    <span> às {fmtTime(next.scheduled_at)}</span>
                    <span className="feature-until" data-late={parseLocal(next.scheduled_at) < now}>
                      {parseLocal(next.scheduled_at) < now ? `Atrasada · ${untilLabel(next.scheduled_at, now)}` : untilLabel(next.scheduled_at, now)}
                    </span>
                  </div>
                  {next.caption && <p className="feature-caption">{next.caption}</p>}
                  <div className="row wrap feature-actions">
                    {next.category && <Badge tone="muted" plain>{next.category}</Badge>}
                    <span className="spacer" />
                    <Button size="sm" onClick={() => setForm({ pub: next })}>Editar</Button>
                    <Button size="sm" variant="primary" icon={<CheckCircle2 />} onClick={() => update('marketing_publications', next.id, { status: 'publicado' }).catch(() => undefined)}>
                      Marcar como publicada
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <Empty title="Sem publicações planejadas" text="Planeje os próximos posts para manter a constância." action={<Button size="sm" icon={<Plus />} onClick={() => setForm({})}>Planejar publicação</Button>} />
            )}
          </section>

          <WeekStrip from={weekStart} onOpen={(p) => setForm({ pub: p })} />

          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Na fila</h2>
              <span className="section-count">{queue.length}</span>
              <span className="spacer" />
              <a className="btn ghost sm" href={href('madeireira', 'publicacoes')}>Ver todas</a>
            </div>
            {queue.length === 0 ? (
              <div className="faint quiet">{next ? 'Só a próxima publicação está planejada por enquanto.' : 'Nenhuma publicação na fila.'}</div>
            ) : (
              <div className="list">
                {queue.slice(0, 5).map((p) => (
                  <PubLine key={p.id} p={p} onClick={() => setForm({ pub: p })} />
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="stack dash-col">
          <IdeaPipeline />
          <MiniCalendar />
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Atividade recente</h2>
            </div>
            {activity.length === 0 ? (
              <div className="faint quiet">Nenhuma atividade ainda.</div>
            ) : (
              <div className="list activity">
                {activity.map((a) => (
                  <a key={a.id + a.at} href={a.href} className="list-row">
                    <span className="truncate">{a.text}</span>
                    <span className="faint when">{fmtRelative(a.at)}</span>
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

function PubLine({ p, onClick }: { p: Publication; onClick: () => void }) {
  return (
    <button className="list-row pub-line" onClick={onClick}>
      <Thumb path={p.media_path} ratio="4 / 5" className="pub-line-thumb" />
      <div className="pub-line-body">
        <div className="truncate pub-line-title">{p.title}</div>
        <div className="meta">
          {WEEKDAYS[parseLocal(p.scheduled_at).getDay()]}, {fmtDate(p.scheduled_at)} · {fmtTime(p.scheduled_at)}
          {p.category && ` · ${p.category}`}
        </div>
      </div>
      <Badge tone={PUB_TONE[p.status]}>{PUBLICATION_STATUS_LABEL[p.status]}</Badge>
    </button>
  );
}

/** The current week, one column per day: what goes out when, at a glance. */
function WeekStrip({ from, onOpen }: { from: Date; onOpen: (p: Publication) => void }) {
  const { data } = useStore();
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const strip = useRef<HTMLDivElement>(null);
  // on a phone the week scrolls sideways: open it with today at the left edge
  useLayoutEffect(() => {
    const el = strip.current;
    const day = el?.querySelector<HTMLElement>('[data-today="true"]');
    if (el && day && el.scrollWidth > el.clientWidth) el.scrollLeft += day.getBoundingClientRect().left - el.getBoundingClientRect().left - 14;
  }, []);
  return (
    <section className="card">
      <div className="section-head">
        <h2 className="section-title">Esta semana</h2>
        <span className="spacer" />
        <a className="btn ghost sm" href={href('madeireira', 'calendario')}>Calendário</a>
      </div>
      <div className="week" ref={strip}>
        {days.map((d) => {
          const iso = isoDate(d);
          const dayPubs = data.marketing_publications.filter((p) => p.scheduled_at.slice(0, 10) === iso && p.status !== 'arquivado').sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
          const stories = data.marketing_stories.filter((s) => s.story_date === iso).length;
          return (
            <div key={iso} className="week-day" data-today={iso === t} data-past={iso < t}>
              <a className="week-date" href={href('madeireira', 'calendario', { open: iso })} aria-label={`Abrir ${fmtDate(iso)} no calendário`}>
                <span>{WEEKDAYS[d.getDay()]}</span>
                <b>{d.getDate()}</b>
              </a>
              <div className="week-items">
                {dayPubs.slice(0, 3).map((p) => (
                  <button
                    key={p.id}
                    className="week-pub"
                    data-status={p.status}
                    onClick={() => onOpen(p)}
                    title={`${fmtTime(p.scheduled_at)} · ${p.title}`}
                    aria-label={`${fmtTime(p.scheduled_at)} · ${p.title} · ${FORMAT_LABEL[pubFormat(p)]}${p.status === 'publicado' ? ' · publicada' : ''}`}
                  >
                    <PubThumb pub={p} size={40} />
                    <span className="num">
                      {fmtTime(p.scheduled_at)}
                      {p.status === 'publicado' && <Check aria-hidden />}
                    </span>
                  </button>
                ))}
                {dayPubs.length > 3 && <a className="week-more" href={href('madeireira', 'calendario', { open: iso })}>+{dayPubs.length - 3}</a>}
                {stories > 0 && <span className="week-stories">{pl(stories, 'story', 'stories')}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Ideas by stage, as one proportional bar: where the backlog is piling up. */
function IdeaPipeline() {
  const { data } = useStore();
  const stages = IDEA_STATUSES.filter((s) => s !== 'publicado');
  const counts = stages.map((s) => data.marketing_ideas.filter((i) => i.status === s).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const ready = data.marketing_ideas.filter((i) => i.status === 'pronto').slice(0, 3);
  return (
    <section className="card">
      <div className="section-head">
        <h2 className="section-title">Ideias</h2>
        <span className="section-count">{total}</span>
        <span className="spacer" />
        <a className="btn ghost sm" href={href('madeireira', 'planejamento')}>Planejamento</a>
      </div>
      {total === 0 ? (
        <div className="faint quiet">Nenhuma ideia em andamento. Use “Adicionar” para anotar uma.</div>
      ) : (
        <>
          <div className="pipe" role="img" aria-label={stages.map((s, i) => `${IDEA_STATUS_LABEL[s]}: ${counts[i]}`).join(', ')}>
            {stages.map((s, i) => counts[i] > 0 && <span key={s} data-stage={s} style={{ flexGrow: counts[i] }} />)}
          </div>
          <dl className="pipe-legend">
            {stages.map((s, i) => (
              <div key={s} data-stage={s} data-zero={counts[i] === 0}>
                <dt>{IDEA_STATUS_LABEL[s]}</dt>
                <dd className="num">{counts[i]}</dd>
              </div>
            ))}
          </dl>
          {ready.length > 0 && (
            <div className="list ready">
              {ready.map((i) => (
                <a key={i.id} className="list-row" href={href('madeireira', 'planejamento', { open: i.id })}>
                  <CheckCircle2 size={14} className="ready-icon" />
                  <span className="truncate">{i.title}</span>
                  <ArrowUpRight size={14} className="faint" />
                </a>
              ))}
            </div>
          )}
        </>
      )}
    </section>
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
