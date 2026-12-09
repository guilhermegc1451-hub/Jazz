import { useMemo, useState } from 'react';
import { Mail, Pencil, Phone, Plus, Receipt, Trash2, Users } from 'lucide-react';
import { Badge, Button, confirmDialog, Empty, Modal, PageHeader, SearchInput, Segmented, Stat } from '../../components/ui';
import { fmtDate, matches, money } from '../../lib/format';
import { paidBySale, saleFinance } from '../../lib/finance';
import { useOpenParam } from '../../lib/hooks';
import { PROJECT_STATUS_LABEL, PROJECT_TONE, SALE_STATUS_LABEL, SALE_TONE } from '../../lib/labels';
import { href } from '../../lib/router';
import { attempt, useStore } from '../../lib/store';
import type { Customer } from '../../lib/types';
import { CustomerForm, SaleForm } from './shared';

const ACTIVE_PROJECT = new Set(['novo', 'aguardando_info', 'desenvolvimento', 'revisao', 'aprovacao']);

export function useCustomerStats() {
  const { data } = useStore();
  return useMemo(() => {
    const paid = paidBySale(data.payments);
    const m = new Map<string, { purchases: number; spent: number; pending: number; active: number; last: string | null }>();
    for (const c of data.customers) m.set(c.id, { purchases: 0, spent: 0, pending: 0, active: 0, last: null });
    for (const s of data.sales) {
      const st = s.customer_id && m.get(s.customer_id);
      if (!st || s.status === 'cancelada') continue;
      const f = saleFinance(s, paid);
      if (s.status !== 'negociacao') st.purchases++;
      st.spent += f.received;
      st.pending += f.pending;
      if (!st.last || s.sale_date > st.last) st.last = s.sale_date;
    }
    for (const p of data.projects) {
      const st = p.customer_id && m.get(p.customer_id);
      if (st && ACTIVE_PROJECT.has(p.status)) st.active++;
    }
    return m;
  }, [data]);
}

export function Customers() {
  const { data } = useStore();
  const stats = useCustomerStats();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'buyers' | 'pending' | 'active'>('all');
  const [sort, setSort] = useState<'name' | 'recent' | 'spent'>('name');
  const [form, setForm] = useState<{ c?: Customer } | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useOpenParam((id) => data.customers.some((c) => c.id === id) && setOpen(id));

  const rows = useMemo(() => {
    const r = data.customers.filter((c) => {
      const s = stats.get(c.id)!;
      if (filter === 'buyers' && !s.purchases) return false;
      if (filter === 'pending' && !s.pending) return false;
      if (filter === 'active' && !s.active) return false;
      return matches(q, c.company, c.contact_name, c.email, c.phone, c.city, c.document);
    });
    return r.sort((a, b) =>
      sort === 'name' ? a.company.localeCompare(b.company) : sort === 'recent' ? b.created_at.localeCompare(a.created_at) : stats.get(b.id)!.spent - stats.get(a.id)!.spent,
    );
  }, [data.customers, stats, filter, q, sort]);

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle={`${data.customers.length} clientes cadastrados`}
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>
            Novo cliente
          </Button>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por empresa, contato, e-mail ou telefone" />
        <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: 'Todos' }, { value: 'buyers', label: 'Compraram' }, { value: 'pending', label: 'Com saldo' }, { value: 'active', label: 'Projeto ativo' }]} />
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Ordenar">
          <option value="name">Ordem alfabética</option>
          <option value="recent">Cadastro mais recente</option>
          <option value="spent">Maior valor pago</option>
        </select>
      </div>
      <div className="card flush">
        {rows.length === 0 ? (
          <Empty icon={<Users />} title={data.customers.length ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'} action={!data.customers.length && <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>Novo cliente</Button>} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Empresa / cliente</th>
                  <th>Contato</th>
                  <th>Cadastro</th>
                  <th className="right">Compras</th>
                  <th className="right">Total pago</th>
                  <th className="right">A receber</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const s = stats.get(c.id)!;
                  return (
                    <tr key={c.id} className="clickable" onClick={() => setOpen(c.id)}>
                      <td>
                        <div style={{ fontWeight: 500 }}>{c.company}</div>
                        {c.contact_name && <div className="faint" style={{ fontSize: 12 }}>{c.contact_name}</div>}
                      </td>
                      <td>
                        <div style={{ fontSize: 13 }}>{c.email || '—'}</div>
                        {c.phone && <div className="faint" style={{ fontSize: 12 }}>{c.phone}</div>}
                      </td>
                      <td className="num">{fmtDate(c.created_at.slice(0, 10))}</td>
                      <td className="right num">{s.purchases}</td>
                      <td className="right num">{money(s.spent)}</td>
                      <td className="right num" style={{ color: s.pending ? 'var(--warn)' : undefined }}>{s.pending ? money(s.pending) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {form && <CustomerForm customer={form.c} onClose={() => setForm(null)} />}
      {open && data.customers.find((c) => c.id === open) && (
        <CustomerProfile
          customer={data.customers.find((c) => c.id === open)!}
          onClose={() => setOpen(null)}
          onEdit={(c) => {
            setOpen(null);
            setForm({ c });
          }}
        />
      )}
    </>
  );
}

function CustomerProfile({ customer, onClose, onEdit }: { customer: Customer; onClose: () => void; onEdit: (c: Customer) => void }) {
  const { data, update, remove } = useStore();
  const stats = useCustomerStats().get(customer.id)!;
  const [newSale, setNewSale] = useState(false);
  const paid = paidBySale(data.payments);
  const sales = data.sales.filter((s) => s.customer_id === customer.id).sort((a, b) => b.sale_date.localeCompare(a.sale_date));
  const projects = data.projects.filter((p) => p.customer_id === customer.id);
  const sites = [...new Set(sales.filter((s) => s.status !== 'cancelada').map((s) => s.product_name))];

  const del = async () => {
    const linked = sales.length + projects.length;
    if (!(await confirmDialog({ title: `Excluir ${customer.company}?`, text: linked ? `${sales.length} vendas e ${projects.length} projetos serão mantidos no histórico, sem vínculo com o cadastro.` : undefined }))) return;
    const ok = await attempt(async () => {
      for (const s of sales) await update('sales', s.id, { customer_id: null }, { silent: true });
      for (const p of projects) await update('projects', p.id, { customer_id: null }, { silent: true });
      await remove('customers', customer.id);
    });
    if (ok) onClose();
  };

  return (
    <Modal
      title={customer.company}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger" icon={<Trash2 />} onClick={del}>
            Excluir
          </Button>
          <span className="spacer" />
          <Button icon={<Pencil />} onClick={() => onEdit(customer)}>
            Editar
          </Button>
          <Button variant="primary" icon={<Receipt />} onClick={() => setNewSale(true)}>
            Nova venda
          </Button>
        </>
      }
    >
      <div className="row wrap" style={{ gap: 14 }}>
        {customer.contact_name && <span>{customer.contact_name}</span>}
        {customer.email && (
          <a className="row muted" href={`mailto:${customer.email}`} style={{ gap: 5 }}>
            <Mail size={14} /> {customer.email}
          </a>
        )}
        {customer.phone && (
          <a className="row muted" href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`} style={{ gap: 5 }}>
            <Phone size={14} /> {customer.phone}
          </a>
        )}
      </div>
      <div className="stats" style={{ margin: 0 }}>
        <Stat label="Compras" value={stats.purchases} />
        <Stat label="Total pago" value={money(stats.spent)} />
        <Stat label="A receber" value={money(stats.pending)} />
        <Stat label="Projetos ativos" value={stats.active} />
      </div>
      <dl className="kv">
        <dt>Cliente desde</dt>
        <dd>{fmtDate(customer.created_at.slice(0, 10))}</dd>
        {customer.document && (
          <>
            <dt>CPF / CNPJ</dt>
            <dd>{customer.document}</dd>
          </>
        )}
        {customer.city && (
          <>
            <dt>Cidade</dt>
            <dd>{customer.city}</dd>
          </>
        )}
        <dt>Sites</dt>
        <dd>{sites.length ? sites.join(', ') : '—'}</dd>
        {customer.notes && (
          <>
            <dt>Notas</dt>
            <dd style={{ whiteSpace: 'pre-line' }}>{customer.notes}</dd>
          </>
        )}
      </dl>
      <div className="stack" style={{ gap: 6 }}>
        <h3 className="section-title">Histórico de compras</h3>
        {sales.length === 0 && <div className="faint" style={{ fontSize: 13 }}>Nenhuma venda para este cliente.</div>}
        {sales.map((s) => {
          const f = saleFinance(s, paid);
          return (
            <a key={s.id} className="list-row" href={href('personal', 'vendas', { open: s.id })}>
              <span className="num faint" style={{ width: 88 }}>{fmtDate(s.sale_date)}</span>
              <span style={{ flex: 1 }} className="truncate">{s.product_name}</span>
              <span className="num">{money(s.amount)}</span>
              {f.pending > 0 && <span className="num" style={{ color: 'var(--warn)', fontSize: 12 }}>−{money(f.pending)}</span>}
              <Badge tone={SALE_TONE[s.status]}>{SALE_STATUS_LABEL[s.status]}</Badge>
            </a>
          );
        })}
      </div>
      {projects.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <h3 className="section-title">Projetos</h3>
          {projects.map((p) => (
            <a key={p.id} className="list-row" href={href('personal', 'projetos', { open: p.id })}>
              <span style={{ flex: 1 }} className="truncate">{p.name}</span>
              {p.deadline && <span className="faint" style={{ fontSize: 12 }}>prazo {fmtDate(p.deadline)}</span>}
              <Badge tone={PROJECT_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Badge>
            </a>
          ))}
        </div>
      )}
      {newSale && <SaleForm presetCustomerId={customer.id} onClose={() => setNewSale(false)} />}
    </Modal>
  );
}
