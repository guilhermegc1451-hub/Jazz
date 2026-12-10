import { useMemo, useState } from 'react';
import { CircleDollarSign, Clock, FolderKanban, Plus, Receipt, TrendingUp, Users, Wallet } from 'lucide-react';
import { Badge, Button, DateRangeFilter, Empty, PageHeader, Stat, useDateRange } from '../../components/ui';
import { daysBetween, fmtDate, inRange, money, MONTHS, today, WEEKDAYS } from '../../lib/format';
import { summarize, saleFinance } from '../../lib/finance';
import { usePrefs } from '../../lib/hooks';
import { WORKSPACES } from '../../nav';
import { useAccess } from '../../lib/user-context';
import { PROJECT_STATUS_LABEL, PROJECT_TONE, SALE_STATUS_LABEL, SALE_TONE } from '../../lib/labels';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { greeting } from '../madeireira/Dashboard';
import { SaleForm } from './shared';

const ACTIVE = new Set(['novo', 'aguardando_info', 'desenvolvimento', 'revisao', 'aprovacao']);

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
  const recentProjects = [...data.projects].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const deadlines = activeProjects.filter((p) => p.deadline).sort((a, b) => a.deadline!.localeCompare(b.deadline!)).slice(0, 5);
  const newCustomers = data.customers.filter((c) => inRange(c.created_at.slice(0, 10), range.range)).length;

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

  return (
    <>
      <PageHeader
        logo={<img src={WORKSPACES.personal.logo} alt="Jazzbit" width={56} height={56} />}
        title={greeting(user?.name ?? prefs.displayName)}
        subtitle={`${WEEKDAYS[now.getDay()]}, ${now.getDate()} de ${MONTHS[now.getMonth()].toLowerCase()} · Jazzbit`}
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setNewSale(true)}>
            Nova venda
          </Button>
        }
      />
      <div className="toolbar">
        <DateRangeFilter ctl={range} />
      </div>
      <div className="stats cols-3">
        <Stat icon={<CircleDollarSign />} label="Faturamento recebido" value={money(sum.received)} hint="Pagamentos confirmados" />
        <Stat icon={<Receipt />} label="Vendas realizadas" value={sum.closedCount} hint={`${money(sum.closedTotal)} em contratos`} />
        <Stat icon={<Wallet />} label="Vendas pendentes" value={sum.pendingCount} hint={`${money(sum.pending)} a receber`} />
        <Stat icon={<Users />} label="Clientes cadastrados" value={data.customers.length} hint={`${newCustomers} novos no período`} />
        <Stat icon={<FolderKanban />} label="Projetos em andamento" value={activeProjects.length} />
        <Stat icon={<TrendingUp />} label="Valor médio por venda" value={money(sum.avgTicket)} hint="Vendas fechadas no período" />
      </div>

      <div className="dash-grid">
        <div className="stack" style={{ gap: 16 }}>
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
                    <a key={s.id} className="list-row" href={href('personal', 'vendas', { open: s.id })}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="truncate" style={{ fontSize: 13.5 }}>{s.company}</div>
                        <div className="meta truncate">{s.product_name} · {fmtDate(s.sale_date)}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="num" style={{ fontSize: 13.5 }}>{money(s.amount)}</div>
                        {f.pending > 0 && <div className="num" style={{ fontSize: 11.5, color: 'var(--warn)' }}>falta {money(f.pending)}</div>}
                      </div>
                      <Badge tone={SALE_TONE[s.status]}>{SALE_STATUS_LABEL[s.status]}</Badge>
                    </a>
                  );
                })}
              </div>
            )}
          </section>
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Projetos recentes</h2>
              <span className="spacer" />
              <a className="btn ghost sm" href={href('personal', 'projetos')}>Ver todos</a>
            </div>
            {recentProjects.length === 0 ? (
              <div className="faint" style={{ fontSize: 13 }}>Nenhum projeto ainda.</div>
            ) : (
              <div className="list">
                {recentProjects.map((p) => (
                  <a key={p.id} className="list-row" href={href('personal', 'projetos', { open: p.id })}>
                    <span className="truncate" style={{ flex: 1, fontSize: 13.5 }}>{p.name}</span>
                    <Badge tone={PROJECT_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Badge>
                  </a>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="stack" style={{ gap: 16 }}>
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Resumo financeiro</h2>
              <span className="spacer" />
              <a className="btn ghost sm" href={href('personal', 'financeiro')}>Detalhes</a>
            </div>
            <dl className="kv" style={{ gridTemplateColumns: '1fr auto' }}>
              <dt>Recebido</dt>
              <dd className="num" style={{ color: 'var(--good)' }}>{money(sum.received)}</dd>
              <dt>A receber</dt>
              <dd className="num" style={{ color: 'var(--warn)' }}>{money(sum.pending)}</dd>
              <dt>Em negociação</dt>
              <dd className="num muted">{money(sum.negotiatingTotal)}</dd>
              <dt>Despesas</dt>
              <dd className="num">−{money(expenses)}</dd>
              <dt style={{ color: 'var(--text)', fontWeight: 500, borderTop: '1px solid var(--border)', paddingTop: 8 }}>Resultado estimado</dt>
              <dd className="num" style={{ fontWeight: 600, borderTop: '1px solid var(--border)', paddingTop: 8, color: sum.received - expenses < 0 ? 'var(--bad)' : undefined }}>{money(sum.received - expenses)}</dd>
            </dl>
          </section>
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Produtos mais vendidos</h2>
            </div>
            {topProducts.length === 0 ? (
              <div className="faint" style={{ fontSize: 13 }}>Sem vendas fechadas no período.</div>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {topProducts.map((p) => (
                  <div key={p.name}>
                    <div className="row" style={{ fontSize: 13 }}>
                      <span className="truncate" style={{ flex: 1 }}>{p.name}</span>
                      <span className="num muted">{p.count} · {money(p.total)}</span>
                    </div>
                    <div className="progress" style={{ marginTop: 5 }}>
                      <div style={{ transform: `scaleX(${p.count / maxCount})` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card">
            <div className="section-head">
              <h2 className="section-title">Próximos prazos</h2>
            </div>
            {deadlines.length === 0 ? (
              <div className="faint" style={{ fontSize: 13 }}>Nenhum prazo definido em projetos ativos.</div>
            ) : (
              <div className="list">
                {deadlines.map((p) => {
                  const d = daysBetween(t, p.deadline!);
                  return (
                    <a key={p.id} className="list-row" href={href('personal', 'projetos', { open: p.id })}>
                      <Clock size={14} style={{ color: d < 0 ? 'var(--bad)' : d <= 3 ? 'var(--warn)' : 'var(--faint)', flexShrink: 0 }} />
                      <span className="truncate" style={{ flex: 1, fontSize: 13.5 }}>{p.name}</span>
                      <span className="num" style={{ fontSize: 12, color: d < 0 ? 'var(--bad)' : 'var(--muted)' }}>
                        {d < 0 ? `${-d} d atrasado` : d === 0 ? 'hoje' : `${fmtDate(p.deadline)}`}
                      </span>
                    </a>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
      {newSale && <SaleForm onClose={() => setNewSale(false)} />}
    </>
  );
}
