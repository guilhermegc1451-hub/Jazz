import { useMemo, useState } from 'react';
import { CircleDollarSign, FolderKanban, Plus, Receipt, TrendingUp, Users, Wallet } from 'lucide-react';
import { CountUp } from '../../components/CountUp';
import { Badge, Button, DateRangeFilter, Empty, PageHeader, Stat, useDateRange } from '../../components/ui';
import { fmtDate, inRange, money, MONTHS, today, WEEKDAYS } from '../../lib/format';
import { summarize, saleFinance } from '../../lib/finance';
import { usePrefs } from '../../lib/hooks';
import { WORKSPACES } from '../../nav';
import { useAccess } from '../../lib/user-context';
import { PROJECT_STATUS_LABEL, PROJECT_TONE, SALE_STATUS_LABEL, SALE_TONE } from '../../lib/labels';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { PROJECT_STATUSES, type Project } from '../../lib/types';
import { ACTIVE, deadlineLabel, URGENCY, urgencyOf, WAITING, type Urgency } from '../../lib/projects';
import { greeting } from '../madeireira/Dashboard';
import { SaleForm } from './shared';
import { WalletSection } from './Wallet';

export function PDashboard() {
  const { data } = useStore();
  const prefs = usePrefs();
  const { user } = useAccess();
  const range = useDateRange('month');
  const [newSale, setNewSale] = useState(false);
  const now = new Date();
  const t = today();

  const sum = summarize(data.sales, data.payments, range.range);
  const expenses = data.expenses.filter((e) => inRange(e.expense_date, range.range)).reduce((a, e) => a + e.amount, 0);
  const salesInRange = data.sales.filter((s) => inRange(s.sale_date, range.range));
  const latest = [...salesInRange].sort((a, b) => b.sale_date.localeCompare(a.sale_date) || b.created_at.localeCompare(a.created_at)).slice(0, 6);
  const activeProjects = data.projects.filter((p) => ACTIVE.has(p.status));
  const delivered = data.projects.filter((p) => !ACTIVE.has(p.status)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 3);
  const newCustomers = data.customers.filter((c) => inRange(c.created_at.slice(0, 10), range.range)).length;
  const customer = (id: string | null) => data.customers.find((c) => c.id === id)?.company;

  const buckets = useMemo(() => {
    const m = new Map<Urgency, Project[]>(URGENCY.map((u) => [u.id, []]));
    activeProjects.forEach((p) => m.get(urgencyOf(p, t))!.push(p));
    m.forEach((list) => list.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999')));
    return m;
  }, [activeProjects, t]);
  const late = buckets.get('late')!.length;
  const soon = buckets.get('soon')!.length;

  const topProducts = useMemo(() => {
    const m = new Map<string, { name: string; count: number; total: number }>();
    salesInRange
      .filter((s) => s.status !== 'cancelada' && s.status !== 'negociacao')
      .forEach((s) => {
        const k = s.product_id || `name:${s.product_name.toLowerCase()}`;
        const x = m.get(k) || { name: s.product_name, count: 0, total: 0 };
        x.count++;
        x.total += s.amount;
        m.set(k, x);
      });
    return [...m.values()].sort((a, b) => b.count - a.count || b.total - a.total).slice(0, 5);
  }, [salesInRange]);
  const maxCount = Math.max(1, ...topProducts.map((p) => p.count));
  const flow = sum.received + sum.pending + sum.negotiatingTotal;

  const status = late ? `${late} ${late === 1 ? 'projeto atrasado' : 'projetos atrasados'}` : soon ? `${soon} ${soon === 1 ? 'prazo' : 'prazos'} nos próximos 7 dias` : 'Nenhum prazo apertado';

  return (
    <>
      <PageHeader
        hero
        logo={<img src={WORKSPACES.personal.logo} alt="Jazzbit" width={56} height={56} />}
        eyebrow={`${WEEKDAYS[now.getDay()]}, ${now.getDate()} de ${MONTHS[now.getMonth()].toLowerCase()} · Jazzbit`}
        title={greeting(user?.name ?? prefs.displayName)}
        subtitle={
          <>
            <span className={late ? 'tone-bad' : soon ? 'tone-warn' : undefined}>{status}</span> · {activeProjects.length} em andamento · {money(sum.pending)} a receber
          </>
        }
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setNewSale(true)}>
            Nova venda
          </Button>
        }
      />
      <WalletSection />
      <div className="toolbar">
        <DateRangeFilter ctl={range} />
      </div>
      <div className="stats cols-3 kpis">
        <Stat icon={<CircleDollarSign />} label="Faturamento recebido" value={<CountUp id="personal:kpi-recebido" value={sum.received} format={money} />} hint="Pagamentos confirmados" />
        <Stat icon={<Receipt />} label="Vendas realizadas" value={<CountUp id="personal:kpi-vendas" value={sum.closedCount} />} hint={`${money(sum.closedTotal)} em contratos`} />
        <Stat icon={<Wallet />} label="Vendas pendentes" value={<CountUp id="personal:kpi-pendentes" value={sum.pendingCount} />} hint={`${money(sum.pending)} a receber`} />
        <Stat icon={<Users />} label="Clientes cadastrados" value={<CountUp id="personal:kpi-clientes" value={data.customers.length} />} hint={`${newCustomers} novos no período`} />
        <Stat icon={<FolderKanban />} label="Projetos em andamento" value={<CountUp id="personal:kpi-projetos" value={activeProjects.length} />} hint={late ? `${late} atrasado${late > 1 ? 's' : ''}` : undefined} />
        <Stat icon={<TrendingUp />} label="Valor médio por venda" value={<CountUp id="personal:kpi-ticket" value={sum.avgTicket} format={money} />} hint="Vendas fechadas no período" />
      </div>

      <div className="dash-grid">
        <div className="stack dash-col">
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Projetos por prioridade</h2>
              <span className="section-count">{activeProjects.length}</span>
              <span className="spacer" />
              <a className="btn ghost sm" href={href('personal', 'projetos')}>Ver todos</a>
            </div>
            <StageStrip />
            {activeProjects.length === 0 ? (
              <div className="faint quiet">Nenhum projeto em andamento.</div>
            ) : (
              <div className="lanes">
                {URGENCY.map((u) => {
                  const list = buckets.get(u.id)!;
                  if (!list.length) return null;
                  return (
                    <div key={u.id} className="lane" data-urgency={u.id}>
                      <div className="lane-head">
                        <span className="lane-mark" />
                        <span className="lane-title">{u.label}</span>
                        <span className="lane-count num">{list.length}</span>
                        <span className="faint lane-hint">{u.hint}</span>
                      </div>
                      {list.map((p) => {
                        const step = PROJECT_STATUSES.indexOf(p.status);
                        return (
                          <a key={p.id} className="proj-row" href={href('personal', 'projetos', { open: p.id })}>
                            <div className="proj-main">
                              <span className="truncate proj-name">{p.name}</span>
                              <span className="faint truncate proj-sub">{customer(p.customer_id) || 'Sem cliente'} · {PROJECT_STATUS_LABEL[p.status]}</span>
                            </div>
                            <span className="mini-steps" aria-label={`Etapa ${step + 1} de ${PROJECT_STATUSES.length}`}>
                              {PROJECT_STATUSES.slice(0, 5).map((s, i) => (
                                <i key={s} data-on={i <= step} />
                              ))}
                            </span>
                            <span className="proj-due num">{deadlineLabel(p, t)}</span>
                          </a>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
            {delivered.length > 0 && (
              <div className="delivered">
                <span className="faint">Concluídos recentemente</span>
                {delivered.map((p) => (
                  <a key={p.id} href={href('personal', 'projetos', { open: p.id })} className="delivered-chip">
                    <span className="truncate">{p.name}</span>
                    <Badge tone={PROJECT_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Badge>
                  </a>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Últimas vendas</h2>
              <span className="spacer" />
              <a className="btn ghost sm" href={href('personal', 'vendas')}>Ver todas</a>
            </div>
            {latest.length === 0 ? (
              <Empty title="Nenhuma venda no período" action={<Button size="sm" icon={<Plus />} onClick={() => setNewSale(true)}>Registrar venda</Button>} />
            ) : (
              <div className="list">
                {latest.map((s) => {
                  const f = saleFinance(s, sum.paid);
                  return (
                    <a key={s.id} className="list-row sale-line" href={href('personal', 'vendas', { open: s.id })}>
                      <div className="sale-line-body">
                        <div className="truncate sale-line-title">{s.company}</div>
                        <div className="meta truncate">{s.product_name} · {fmtDate(s.sale_date)}</div>
                      </div>
                      <div className="sale-line-amount">
                        <div className="num">{money(s.amount)}</div>
                        {f.pending > 0 && <div className="num tone-warn small">falta {money(f.pending)}</div>}
                      </div>
                      <Badge tone={SALE_TONE[s.status]}>{SALE_STATUS_LABEL[s.status]}</Badge>
                    </a>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="stack dash-col">
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Resumo financeiro</h2>
              <span className="spacer" />
              <a className="btn ghost sm" href={href('personal', 'financeiro')}>Detalhes</a>
            </div>
            {flow > 0 && (
              <div className="cash" role="img" aria-label={`Recebido ${money(sum.received)}, a receber ${money(sum.pending)}, em negociação ${money(sum.negotiatingTotal)}`}>
                {sum.received > 0 && <span data-k="good" style={{ flexGrow: sum.received }} />}
                {sum.pending > 0 && <span data-k="warn" style={{ flexGrow: sum.pending }} />}
                {sum.negotiatingTotal > 0 && <span data-k="muted" style={{ flexGrow: sum.negotiatingTotal }} />}
              </div>
            )}
            <dl className="kv fin">
              <dt><i data-k="good" />Recebido</dt>
              <dd className="num tone-good">{money(sum.received)}</dd>
              <dt><i data-k="warn" />A receber</dt>
              <dd className="num tone-warn">{money(sum.pending)}</dd>
              <dt><i data-k="muted" />Em negociação</dt>
              <dd className="num muted">{money(sum.negotiatingTotal)}</dd>
              <dt><i />Despesas</dt>
              <dd className="num">−{money(expenses)}</dd>
              <dt className="total">Resultado estimado</dt>
              <dd className={`num total${sum.received - expenses < 0 ? ' tone-bad' : ''}`}>{money(sum.received - expenses)}</dd>
            </dl>
          </section>
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Produtos mais vendidos</h2>
            </div>
            {topProducts.length === 0 ? (
              <div className="faint quiet">Sem vendas fechadas no período.</div>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {topProducts.map((p, i) => (
                  <div key={p.name}>
                    <div className="row" style={{ fontSize: 13 }}>
                      <span className="truncate" style={{ flex: 1 }}>{p.name}</span>
                      <span className="num muted">{p.count} · {money(p.total)}</span>
                    </div>
                    <div className="progress grow" style={{ marginTop: 5 }}>
                      <div style={{ transform: `scaleX(${p.count / maxCount})`, animationDelay: `${120 + Math.round(90 * (1 - 0.7 ** i))}ms` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      {newSale && <SaleForm onClose={() => setNewSale(false)} />}
    </>
  );
}

const STAGE_SHORT: Record<string, string> = { novo: 'Novos', aguardando_info: 'Aguard. info', desenvolvimento: 'Desenvolvimento', revisao: 'Revisão', aprovacao: 'Aprovação' };

/** Live projects per stage, left to right in the order the work flows. */
function StageStrip() {
  const { data } = useStore();
  const stages = PROJECT_STATUSES.filter((s) => ACTIVE.has(s));
  return (
    <div className="stage-strip">
      {stages.map((s) => {
        const n = data.projects.filter((p) => p.status === s).length;
        return (
          <div key={s} className="stage" data-zero={n === 0} data-waiting={WAITING.has(s)}>
            <b className="num">{n}</b>
            <span title={PROJECT_STATUS_LABEL[s]}>{STAGE_SHORT[s] ?? PROJECT_STATUS_LABEL[s]}</span>
          </div>
        );
      })}
    </div>
  );
}
