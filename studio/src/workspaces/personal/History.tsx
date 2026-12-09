import { useMemo, useState } from 'react';
import { CheckCircle2, FolderCheck, History as HistoryIcon, Receipt, UserPlus } from 'lucide-react';
import { DateRangeFilter, Empty, PageHeader, SearchInput, Segmented, useDateRange } from '../../components/ui';
import { fmtDate, inRange, matches, money, MONTHS } from '../../lib/format';
import { PAYMENT_METHOD_LABEL, SALE_STATUS_LABEL } from '../../lib/labels';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';

type Kind = 'sale' | 'payment' | 'customer' | 'project';
interface Event {
  id: string;
  kind: Kind;
  date: string;
  title: string;
  detail: string;
  amount?: number;
  href: string;
}
const ICON = { sale: Receipt, payment: CheckCircle2, customer: UserPlus, project: FolderCheck };
const LABEL: Record<Kind, string> = { sale: 'Venda', payment: 'Pagamento', customer: 'Cliente', project: 'Projeto' };

export function HistoryPage() {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const range = useDateRange('all');

  const events = useMemo<Event[]>(() => {
    const out: Event[] = [];
    const sale = new Map(data.sales.map((s) => [s.id, s]));
    data.sales.forEach((s) => out.push({ id: `s${s.id}`, kind: 'sale', date: s.sale_date, title: `${s.company} · ${s.product_name}`, detail: SALE_STATUS_LABEL[s.status], amount: s.amount, href: href('personal', 'vendas', { open: s.id }) }));
    data.payments.forEach((p) => {
      const s = sale.get(p.sale_id);
      out.push({ id: `p${p.id}`, kind: 'payment', date: p.paid_at, title: `Pagamento confirmado · ${s?.company ?? 'venda removida'}`, detail: `${PAYMENT_METHOD_LABEL[p.method]}${s ? ` · ${s.product_name}` : ''}`, amount: p.amount, href: href('personal', 'vendas', { open: p.sale_id }) });
    });
    data.customers.forEach((c) => out.push({ id: `c${c.id}`, kind: 'customer', date: c.created_at.slice(0, 10), title: `Cliente cadastrado · ${c.company}`, detail: c.contact_name || c.email || '', href: href('personal', 'clientes', { open: c.id }) }));
    data.projects
      .filter((p) => p.status === 'concluido' || p.status === 'entregue')
      .forEach((p) => out.push({ id: `j${p.id}`, kind: 'project', date: p.delivered_at || p.updated_at.slice(0, 10), title: `Projeto ${p.status === 'entregue' ? 'entregue' : 'concluído'} · ${p.name}`, detail: p.published_url || p.website_type, amount: p.value, href: href('personal', 'projetos', { open: p.id }) }));
    return out.sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
  }, [data]);

  const filtered = events.filter((e) => (kind === 'all' || e.kind === kind) && inRange(e.date, range.range) && matches(q, e.title, e.detail));
  const groups = useMemo(() => {
    const m = new Map<string, Event[]>();
    filtered.forEach((e) => {
      const k = e.date.slice(0, 7);
      m.set(k, [...(m.get(k) || []), e]);
    });
    return [...m.entries()];
  }, [filtered]);

  return (
    <>
      <PageHeader title="Histórico" subtitle="Tudo o que aconteceu no seu negócio, em ordem cronológica." />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar no histórico" />
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: 'Tudo' },
            { value: 'sale', label: 'Vendas' },
            { value: 'payment', label: 'Pagamentos' },
            { value: 'customer', label: 'Clientes' },
            { value: 'project', label: 'Projetos' },
          ]}
        />
      </div>
      <div className="toolbar">
        <DateRangeFilter ctl={range} />
      </div>
      {groups.length === 0 ? (
        <div className="card">
          <Empty icon={<HistoryIcon />} title="Nenhum registro" text={events.length ? 'Ajuste os filtros.' : 'Vendas, pagamentos, clientes e entregas aparecerão aqui.'} />
        </div>
      ) : (
        <div className="stack" style={{ gap: 20 }}>
          {groups.map(([month, evs]) => (
            <section key={month}>
              <div className="section-head">
                <h2 className="section-title">
                  {MONTHS[Number(month.slice(5, 7)) - 1]} {month.slice(0, 4)}
                </h2>
                <span className="faint" style={{ fontSize: 12 }}>{evs.length}</span>
              </div>
              <div className="card flush timeline">
                {evs.map((e) => {
                  const Icon = ICON[e.kind];
                  return (
                    <a key={e.id} href={e.href} className="tl-row">
                      <span className="tl-icon" data-kind={e.kind}>
                        <Icon size={14} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="truncate" style={{ fontSize: 13.5 }}>{e.title}</div>
                        <div className="faint truncate" style={{ fontSize: 12 }}>
                          {LABEL[e.kind]} · {fmtDate(e.date)}
                          {e.detail && ` · ${e.detail}`}
                        </div>
                      </div>
                      {e.amount != null && <span className="num" style={{ fontSize: 13, color: e.kind === 'payment' ? 'var(--good)' : undefined }}>{e.kind === 'payment' ? '+' : ''}{money(e.amount)}</span>}
                    </a>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
