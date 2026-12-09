import { useMemo, useState } from 'react';
import { CheckCircle2, FolderPlus, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { Badge, Button, confirmDialog, DateRangeFilter, Empty, Field, Modal, MoneyInput, PageHeader, SearchInput, Stat, useDateRange } from '../../components/ui';
import { fmtDate, inRange, matches, money, today } from '../../lib/format';
import { saleFinance, summarize } from '../../lib/finance';
import { useOpenParam } from '../../lib/hooks';
import { PAYMENT_METHOD_LABEL, PROJECT_STATUS_LABEL, SALE_STATUS_LABEL, SALE_TONE } from '../../lib/labels';
import { useRoute } from '../../lib/route-context';
import { href } from '../../lib/router';
import { attempt, useStore } from '../../lib/store';
import { PAYMENT_METHODS, SALE_STATUSES, type PaymentMethod, type Sale, type SaleStatus } from '../../lib/types';
import { ProjectForm, SaleForm, usePayments } from './shared';

export function Sales() {
  const { data } = useStore();
  const route = useRoute();
  const [q, setQ] = useState(route.params.get('q') || '');
  const [status, setStatus] = useState<SaleStatus | 'all' | 'pendente'>('all');
  const range = useDateRange('all');
  const [form, setForm] = useState<{ sale?: Sale } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);

  useOpenParam((id) => data.sales.some((s) => s.id === id) && setDetail(id));

  const sum = summarize(data.sales, data.payments, range.range);
  const rows = useMemo(
    () =>
      data.sales
        .filter((s) => inRange(s.sale_date, range.range) && matches(q, s.company, s.contact_name, s.product_name, s.notes))
        .filter((s) => (status === 'all' ? true : status === 'pendente' ? saleFinance(s, sum.paid).pending > 0 : s.status === status))
        .sort((a, b) => b.sale_date.localeCompare(a.sale_date) || b.created_at.localeCompare(a.created_at)),
    [data.sales, range.range, q, status, sum.paid],
  );

  return (
    <>
      <PageHeader
        title="Minhas Vendas"
        subtitle="Cada venda de site, do fechamento ao pagamento."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>
            Nova venda
          </Button>
        }
      />
      <div className="toolbar">
        <DateRangeFilter ctl={range} />
      </div>
      <div className="stats">
        <Stat label="Recebido" value={money(sum.received)} hint="Pagamentos confirmados no período" />
        <Stat label="A receber" value={money(sum.pending)} hint={`${sum.pendingCount} vendas com saldo`} />
        <Stat label="Vendas fechadas" value={sum.closedCount} hint={money(sum.closedTotal)} />
        <Stat label="Em negociação" value={sum.negotiatingCount} hint={money(sum.negotiatingTotal)} />
      </div>
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por empresa, responsável ou site" />
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status do pagamento">
          <option value="all">Todos os status</option>
          <option value="pendente">Com saldo a receber</option>
          {SALE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {SALE_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <div className="card flush">
        {rows.length === 0 ? (
          <Empty
            icon={<Receipt />}
            title={data.sales.length ? 'Nenhuma venda encontrada' : 'Nenhuma venda registrada'}
            text={data.sales.length ? 'Ajuste a busca ou os filtros.' : 'Registre sua primeira venda de site.'}
            action={!data.sales.length && <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>Nova venda</Button>}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Empresa / cliente</th>
                  <th>Site vendido</th>
                  <th className="right">Valor</th>
                  <th className="right">Recebido</th>
                  <th>Pagamento</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const f = saleFinance(s, sum.paid);
                  return (
                    <tr key={s.id} className="clickable" onClick={() => setDetail(s.id)}>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{fmtDate(s.sale_date)}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{s.company}</div>
                        {s.contact_name && <div className="faint" style={{ fontSize: 12 }}>{s.contact_name}</div>}
                      </td>
                      <td>{s.product_name}</td>
                      <td className="right num">{money(s.amount)}</td>
                      <td className="right num">
                        {money(f.received)}
                        {f.pending > 0 && <div style={{ fontSize: 12, color: 'var(--warn)' }}>falta {money(f.pending)}</div>}
                      </td>
                      <td>{PAYMENT_METHOD_LABEL[s.payment_method]}</td>
                      <td>
                        <Badge tone={SALE_TONE[s.status]}>{SALE_STATUS_LABEL[s.status]}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {form && <SaleForm sale={form.sale} onClose={() => setForm(null)} />}
      {detail && data.sales.find((s) => s.id === detail) && (
        <SaleDetail
          sale={data.sales.find((s) => s.id === detail)!}
          onClose={() => setDetail(null)}
          onEdit={(s) => {
            setDetail(null);
            setForm({ sale: s });
          }}
        />
      )}
    </>
  );
}

export function SaleDetail({ sale, onClose, onEdit }: { sale: Sale; onClose: () => void; onEdit: (s: Sale) => void }) {
  const { data, remove, update } = useStore();
  const { addPayment, deletePayment, settle, paidOf } = usePayments();
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  const [method, setMethod] = useState<PaymentMethod>(sale.payment_method);
  const [project, setProject] = useState(false);
  const payments = data.payments.filter((p) => p.sale_id === sale.id).sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  const received = paidOf(sale.id);
  const due = Math.max(0, sale.amount - received);
  const projects = data.projects.filter((p) => p.sale_id === sale.id);
  const customer = data.customers.find((c) => c.id === sale.customer_id);
  const product = data.website_products.find((p) => p.id === sale.product_id);

  const del = async () => {
    if (!(await confirmDialog({ title: 'Excluir esta venda?', text: `Os ${payments.length} pagamentos registrados também serão excluídos. Projetos associados serão mantidos, sem vínculo com a venda.` }))) return;
    const ok = await attempt(async () => {
      for (const p of payments) await remove('payments', p.id, { silent: true });
      for (const p of projects) await update('projects', p.id, { sale_id: null }, { silent: true });
      await remove('sales', sale.id);
    });
    if (ok) onClose();
  };

  return (
    <Modal
      title={`${sale.company} · ${sale.product_name}`}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger" icon={<Trash2 />} onClick={del}>
            Excluir
          </Button>
          <span className="spacer" />
          <Button icon={<FolderPlus />} onClick={() => setProject(true)}>
            Criar projeto
          </Button>
          <Button icon={<Pencil />} onClick={() => onEdit(sale)}>
            Editar
          </Button>
          {due > 0 && sale.status !== 'cancelada' && sale.status !== 'negociacao' && (
            <Button variant="primary" icon={<CheckCircle2 />} onClick={() => attempt(() => settle(sale))}>
              Marcar como pago
            </Button>
          )}
        </>
      }
    >
      <div className="stats" style={{ margin: 0 }}>
        <Stat label="Valor da venda" value={money(sale.amount)} />
        <Stat label="Recebido" value={money(received)} />
        <Stat label="A receber" value={money(sale.status === 'cancelada' || sale.status === 'negociacao' ? 0 : due)} hint={sale.status === 'negociacao' ? 'Ainda em negociação' : undefined} />
      </div>
      <dl className="kv">
        <dt>Status</dt>
        <dd>
          <Badge tone={SALE_TONE[sale.status]}>{SALE_STATUS_LABEL[sale.status]}</Badge>
        </dd>
        <dt>Cliente</dt>
        <dd>{customer ? <a href={href('personal', 'clientes', { open: customer.id })} style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>{sale.company}</a> : sale.company}</dd>
        <dt>Responsável</dt>
        <dd>{sale.contact_name || '—'}</dd>
        <dt>Site vendido</dt>
        <dd>
          {sale.product_name}
          {product && product.price !== sale.amount && <span className="faint"> · catálogo atual {money(product.promo_price ?? product.price)}</span>}
        </dd>
        <dt>Data da venda</dt>
        <dd>{fmtDate(sale.sale_date)}</dd>
        <dt>Forma de pagamento</dt>
        <dd>{PAYMENT_METHOD_LABEL[sale.payment_method]}</dd>
        {projects.length > 0 && (
          <>
            <dt>Projetos</dt>
            <dd>
              {projects.map((p) => (
                <a key={p.id} href={href('personal', 'projetos', { open: p.id })} className="row" style={{ gap: 6 }}>
                  {p.name} <Badge plain>{PROJECT_STATUS_LABEL[p.status]}</Badge>
                </a>
              ))}
            </dd>
          </>
        )}
        {sale.notes && (
          <>
            <dt>Observações</dt>
            <dd style={{ whiteSpace: 'pre-line' }}>{sale.notes}</dd>
          </>
        )}
      </dl>

      <div className="stack" style={{ gap: 8 }}>
        <h3 className="section-title">Pagamentos</h3>
        {payments.length === 0 && <div className="faint" style={{ fontSize: 13 }}>Nenhum pagamento confirmado.</div>}
        {payments.map((p) => (
          <div key={p.id} className="list-row">
            <span className="num" style={{ width: 92 }}>{fmtDate(p.paid_at)}</span>
            <span style={{ flex: 1 }}>{PAYMENT_METHOD_LABEL[p.method]}{p.notes && <span className="faint"> · {p.notes}</span>}</span>
            <span className="num">{money(p.amount)}</span>
            <Button
              size="sm"
              variant="ghost"
              iconOnly
              icon={<Trash2 />}
              aria-label="Excluir pagamento"
              onClick={async () => (await confirmDialog({ title: `Excluir pagamento de ${money(p.amount)}?` })) && attempt(() => deletePayment(sale, p.id, p.amount))}
            />
          </div>
        ))}
        {sale.status !== 'cancelada' && sale.status !== 'negociacao' && due > 0 && (
          <form
            className="pay-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = amount ?? due;
              if (await attempt(() => addPayment(sale, v, date, method))) setAmount(null);
            }}
          >
            <Field label="Valor recebido">
              <MoneyInput value={amount ?? due} onChange={setAmount} />
            </Field>
            <Field label="Data">
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Forma">
              <select className="select" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABEL[m]}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit" icon={<Plus />}>
              Registrar
            </Button>
          </form>
        )}
      </div>
      {project && <ProjectForm presetSale={sale} onClose={() => setProject(false)} />}
    </Modal>
  );
}
