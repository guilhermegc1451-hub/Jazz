import { useMemo, useState } from 'react';
import { Field, FormModal, MoneyInput } from '../../components/ui';
import { today } from '../../lib/format';
import { paidBySale } from '../../lib/finance';
import { PAYMENT_METHOD_LABEL, PROJECT_STATUS_LABEL, SALE_STATUS_LABEL } from '../../lib/labels';
import { attempt, useStore } from '../../lib/store';
import {
  PAYMENT_METHODS, PROJECT_STATUSES, SALE_STATUSES,
  type Customer, type NewRow, type PaymentMethod, type Project, type ProjectStatus, type Sale, type SaleStatus,
} from '../../lib/types';

/* ---------------- Payments: keep sale status in sync ---------------- */
export function usePayments() {
  const { data, create, update, remove } = useStore();
  const paidOf = (saleId: string, extra = 0) => (paidBySale(data.payments).get(saleId) || 0) + extra;

  const addPayment = async (sale: Sale, amount: number, paid_at: string, method: PaymentMethod, notes = '') => {
    await create('payments', { sale_id: sale.id, amount, paid_at, method, notes });
    const total = paidOf(sale.id, amount);
    if (total >= sale.amount && sale.status !== 'pago') await update('sales', sale.id, { status: 'pago' }, { silent: true });
    else if (total < sale.amount && sale.status === 'fechada') await update('sales', sale.id, { status: 'aguardando' }, { silent: true });
  };
  const deletePayment = async (sale: Sale, paymentId: string, amount: number) => {
    await remove('payments', paymentId);
    if (sale.status === 'pago' && paidOf(sale.id, -amount) < sale.amount) await update('sales', sale.id, { status: 'aguardando' }, { silent: true });
  };
  const settle = async (sale: Sale, method: PaymentMethod = sale.payment_method, date = today()) => {
    const due = sale.amount - paidOf(sale.id);
    if (due > 0) await addPayment(sale, due, date, method, 'Quitação');
    else if (sale.status !== 'pago') await update('sales', sale.id, { status: 'pago' });
  };
  return { addPayment, deletePayment, settle, paidOf };
}

/* ---------------- Customer form ---------------- */
export function CustomerForm({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved?: (c: Customer) => void }) {
  const { create, update } = useStore();
  const [d, setD] = useState<NewRow<Customer>>(
    customer
      ? { company: customer.company, contact_name: customer.contact_name, email: customer.email, phone: customer.phone, document: customer.document, city: customer.city, notes: customer.notes }
      : { company: '', contact_name: '', email: '', phone: '', document: '', city: '', notes: '' },
  );
  const set = (k: keyof NewRow<Customer>, v: string) => setD((x) => ({ ...x, [k]: v }));
  return (
    <FormModal
      title={customer ? 'Editar cliente' : 'Novo cliente'}
      onClose={onClose}
      onSubmit={() =>
        attempt(async () => {
          const row = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, k === 'notes' ? v : String(v).trim()])) as NewRow<Customer>;
          const saved = customer ? await update('customers', customer.id, row) : await create('customers', row);
          onSaved?.(saved);
        })
      }
    >
      <div className="grid-2">
        <Field label="Empresa ou cliente">
          <input className="input" autoFocus value={d.company} onChange={(e) => set('company', e.target.value)} maxLength={120} />
        </Field>
        <Field label="Responsável">
          <input className="input" value={d.contact_name} onChange={(e) => set('contact_name', e.target.value)} maxLength={120} />
        </Field>
        <Field label="E-mail">
          <input className="input" type="email" value={d.email} onChange={(e) => set('email', e.target.value)} maxLength={160} />
        </Field>
        <Field label="Telefone / WhatsApp">
          <input className="input" type="tel" value={d.phone} onChange={(e) => set('phone', e.target.value)} maxLength={40} />
        </Field>
        <Field label="CPF / CNPJ">
          <input className="input" value={d.document} onChange={(e) => set('document', e.target.value)} maxLength={30} />
        </Field>
        <Field label="Cidade">
          <input className="input" value={d.city} onChange={(e) => set('city', e.target.value)} maxLength={80} />
        </Field>
      </div>
      <Field label="Observações internas">
        <textarea className="textarea" value={d.notes} onChange={(e) => set('notes', e.target.value)} />
      </Field>
    </FormModal>
  );
}

/* ---------------- Sale form ---------------- */
export function SaleForm({ sale, presetCustomerId, onClose }: { sale?: Sale; presetCustomerId?: string; onClose: () => void }) {
  const { data, create, update } = useStore();
  const { addPayment, paidOf } = usePayments();
  const initialCustomer = data.customers.find((c) => c.id === (sale?.customer_id || presetCustomerId));
  const [d, setD] = useState<NewRow<Sale>>(
    sale
      ? { customer_id: sale.customer_id, company: sale.company, contact_name: sale.contact_name, product_id: sale.product_id, product_name: sale.product_name, amount: sale.amount, sale_date: sale.sale_date, payment_method: sale.payment_method, status: sale.status, notes: sale.notes }
      : {
          customer_id: initialCustomer?.id || null,
          company: initialCustomer?.company || '',
          contact_name: initialCustomer?.contact_name || '',
          product_id: null,
          product_name: '',
          amount: 0,
          sale_date: today(),
          payment_method: 'pix',
          status: 'fechada',
          notes: '',
        },
  );
  const [registerCustomer, setRegisterCustomer] = useState(true);
  const set = <K extends keyof NewRow<Sale>>(k: K, v: NewRow<Sale>[K]) => setD((x) => ({ ...x, [k]: v }));
  const customers = useMemo(() => [...data.customers].sort((a, b) => a.company.localeCompare(b.company)), [data.customers]);
  const products = useMemo(() => [...data.website_products].sort((a, b) => a.name.localeCompare(b.name)), [data.website_products]);

  const submit = () =>
    attempt(async () => {
      let row: NewRow<Sale> = { ...d, company: d.company.trim(), contact_name: d.contact_name.trim(), product_name: d.product_name.trim() };
      if (!row.customer_id && registerCustomer && row.company) {
        const existing = data.customers.find((c) => c.company.trim().toLowerCase() === row.company.toLowerCase());
        const c = existing || (await create('customers', { company: row.company, contact_name: row.contact_name, email: '', phone: '', document: '', city: '', notes: '' }, { silent: true }));
        row = { ...row, customer_id: c.id };
      }
      if (sale) {
        const paid = paidOf(sale.id);
        const wantsPaid = row.status === 'pago' && paid < row.amount;
        const saved = await update('sales', sale.id, wantsPaid ? { ...row, status: sale.status === 'pago' ? 'aguardando' : sale.status } : row);
        if (wantsPaid) await addPayment(saved, row.amount - paid, today(), row.payment_method, 'Quitação');
      } else {
        const saved = await create('sales', row);
        if (row.status === 'pago' && row.amount > 0) await create('payments', { sale_id: saved.id, amount: row.amount, paid_at: row.sale_date, method: row.payment_method, notes: 'Pagamento integral' }, { silent: true });
      }
    });

  return (
    <FormModal title={sale ? 'Editar venda' : 'Nova venda'} onClose={onClose} onSubmit={submit} size="wide">
      <div className="grid-2">
        <Field label="Cliente cadastrado">
          <select
            className="select"
            value={d.customer_id || ''}
            onChange={(e) => {
              const c = data.customers.find((x) => x.id === e.target.value);
              setD((x) => ({ ...x, customer_id: c?.id || null, company: c ? c.company : x.company, contact_name: c ? c.contact_name || x.contact_name : x.contact_name }));
            }}
          >
            <option value="">— Novo / sem cadastro —</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.company}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Empresa ou cliente">
          <input className="input" value={d.company} onChange={(e) => set('company', e.target.value)} maxLength={120} disabled={!!d.customer_id} />
        </Field>
        <Field label="Nome do responsável">
          <input className="input" value={d.contact_name} onChange={(e) => set('contact_name', e.target.value)} maxLength={120} />
        </Field>
        <Field label="Site do catálogo">
          <select
            className="select"
            value={d.product_id || ''}
            onChange={(e) => {
              const p = data.website_products.find((x) => x.id === e.target.value);
              setD((x) => ({ ...x, product_id: p?.id || null, product_name: p ? p.name : x.product_name, amount: p && !sale ? (p.promo_price ?? p.price) : x.amount }));
            }}
          >
            <option value="">— Personalizado / fora do catálogo —</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Site vendido" hint="Nome registrado nesta venda (não muda se o catálogo mudar).">
          <input className="input" value={d.product_name} onChange={(e) => set('product_name', e.target.value)} maxLength={120} />
        </Field>
        <Field label="Valor da venda" hint="Preço histórico desta venda.">
          <MoneyInput value={d.amount} onChange={(v) => set('amount', v ?? 0)} />
        </Field>
        <Field label="Data da venda">
          <input className="input" type="date" value={d.sale_date} onChange={(e) => set('sale_date', e.target.value)} />
        </Field>
        <Field label="Forma de pagamento">
          <select className="select" value={d.payment_method} onChange={(e) => set('payment_method', e.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABEL[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" hint={d.status === 'pago' ? 'Registra automaticamente o pagamento do valor restante.' : undefined}>
          <select className="select" value={d.status} onChange={(e) => set('status', e.target.value as SaleStatus)}>
            {SALE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {SALE_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {!d.customer_id && (
        <label className="row" style={{ fontSize: 13, color: 'var(--text-2)', cursor: 'pointer' }}>
          <input type="checkbox" checked={registerCustomer} onChange={(e) => setRegisterCustomer(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
          Cadastrar “{d.company || 'cliente'}” em Clientes
        </label>
      )}
      <Field label="Observações">
        <textarea className="textarea" value={d.notes} onChange={(e) => set('notes', e.target.value)} />
      </Field>
    </FormModal>
  );
}

/* ---------------- Project form ---------------- */
export function ProjectForm({ project, presetSale, onClose }: { project?: Project; presetSale?: Sale; onClose: () => void }) {
  const { data, create, update } = useStore();
  const [d, setD] = useState<NewRow<Project>>(
    project
      ? { name: project.name, customer_id: project.customer_id, sale_id: project.sale_id, website_type: project.website_type, value: project.value, start_date: project.start_date, deadline: project.deadline, status: project.status, preview_url: project.preview_url, published_url: project.published_url, notes: project.notes, delivered_at: project.delivered_at }
      : {
          name: presetSale ? `${presetSale.product_name} · ${presetSale.company}` : '',
          customer_id: presetSale?.customer_id || null,
          sale_id: presetSale?.id || null,
          website_type: presetSale?.product_name || '',
          value: presetSale?.amount || 0,
          start_date: today(),
          deadline: null,
          status: 'novo',
          preview_url: '',
          published_url: '',
          notes: '',
          delivered_at: null,
        },
  );
  const set = <K extends keyof NewRow<Project>>(k: K, v: NewRow<Project>[K]) => setD((x) => ({ ...x, [k]: v }));
  const sales = data.sales.filter((s) => s.status !== 'cancelada' && (!d.customer_id || s.customer_id === d.customer_id)).sort((a, b) => b.sale_date.localeCompare(a.sale_date));
  const types = [...new Set([...data.website_products.map((p) => p.name), ...data.projects.map((p) => p.website_type)].filter(Boolean))];

  return (
    <FormModal
      title={project ? 'Editar projeto' : 'Novo projeto'}
      size="wide"
      onClose={onClose}
      onSubmit={() =>
        attempt(async () => {
          const delivered_at = d.status === 'entregue' ? d.delivered_at || today() : null;
          const row = { ...d, name: d.name.trim(), preview_url: d.preview_url.trim(), published_url: d.published_url.trim(), delivered_at };
          if (project) await update('projects', project.id, row);
          else await create('projects', row);
        })
      }
    >
      <div className="grid-2">
        <Field label="Nome do projeto">
          <input className="input" autoFocus value={d.name} onChange={(e) => set('name', e.target.value)} maxLength={140} />
        </Field>
        <Field label="Cliente">
          <select className="select" value={d.customer_id || ''} onChange={(e) => setD((x) => ({ ...x, customer_id: e.target.value || null, sale_id: null }))}>
            <option value="">— Sem cliente —</option>
            {[...data.customers]
              .sort((a, b) => a.company.localeCompare(b.company))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Venda associada">
          <select
            className="select"
            value={d.sale_id || ''}
            onChange={(e) => {
              const s = data.sales.find((x) => x.id === e.target.value);
              setD((x) => ({ ...x, sale_id: s?.id || null, customer_id: s?.customer_id ?? x.customer_id, value: s ? s.amount : x.value, website_type: s && !x.website_type ? s.product_name : x.website_type }));
            }}
          >
            <option value="">— Nenhuma —</option>
            {sales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.company} · {s.product_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tipo de site">
          <input className="input" list="project-types" value={d.website_type} onChange={(e) => set('website_type', e.target.value)} maxLength={80} />
          <datalist id="project-types">
            {types.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Field label="Valor">
          <MoneyInput value={d.value} onChange={(v) => set('value', v ?? 0)} />
        </Field>
        <Field label="Status">
          <select className="select" value={d.status} onChange={(e) => set('status', e.target.value as ProjectStatus)}>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Início">
          <input className="input" type="date" value={d.start_date || ''} onChange={(e) => set('start_date', e.target.value || null)} />
        </Field>
        <Field label="Prazo de entrega">
          <input className="input" type="date" value={d.deadline || ''} onChange={(e) => set('deadline', e.target.value || null)} />
        </Field>
        <Field label="Link de preview">
          <input className="input" type="url" value={d.preview_url} onChange={(e) => set('preview_url', e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Link publicado">
          <input className="input" type="url" value={d.published_url} onChange={(e) => set('published_url', e.target.value)} placeholder="https://" />
        </Field>
        {d.status === 'entregue' && (
          <Field label="Entregue em">
            <input className="input" type="date" value={d.delivered_at || today()} onChange={(e) => set('delivered_at', e.target.value || null)} />
          </Field>
        )}
      </div>
      <Field label="Notas de desenvolvimento">
        <textarea className="textarea" rows={4} value={d.notes} onChange={(e) => set('notes', e.target.value)} />
      </Field>
    </FormModal>
  );
}
