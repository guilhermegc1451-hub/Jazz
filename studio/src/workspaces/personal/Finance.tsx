import { useMemo, useState } from 'react';
import { Download, Plus, Trash2, Wallet } from 'lucide-react';
import { BarChart } from '../../components/BarChart';
import { Badge, Button, confirmDialog, DateRangeFilter, Empty, Field, FormModal, MoneyInput, PageHeader, Segmented, Stat, useDateRange } from '../../components/ui';
import { bucketKeys, downloadCsv } from '../../lib/csv';
import { fmtDate, inRange, money, moneyCompact, MONTHS_SHORT, today } from '../../lib/format';
import { saleFinance, summarize } from '../../lib/finance';
import { useOpenParam } from '../../lib/hooks';
import { PAYMENT_METHOD_LABEL, SALE_STATUS_LABEL, SALE_TONE } from '../../lib/labels';
import { href } from '../../lib/router';
import { attempt, useStore } from '../../lib/store';
import type { Expense, NewRow } from '../../lib/types';

export function Finance() {
  const { data, remove } = useStore();
  const range = useDateRange('year');
  const [tab, setTab] = useState<'payments' | 'pending' | 'expenses'>('payments');
  const [form, setForm] = useState<{ e?: Expense } | null>(null);

  useOpenParam((id) => {
    const e = data.expenses.find((x) => x.id === id);
    if (e) {
      setTab('expenses');
      setForm({ e });
    }
  });

  const sum = summarize(data.sales, data.payments, range.range);
  const expenses = data.expenses.filter((e) => inRange(e.expense_date, range.range)).sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  const expTotal = expenses.reduce((a, e) => a + e.amount, 0);
  const result = sum.received - expTotal;
  const saleById = new Map(data.sales.map((s) => [s.id, s]));
  const payments = data.payments
    .filter((p) => inRange(p.paid_at, range.range) && saleById.get(p.sale_id)?.status !== 'cancelada')
    .sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  const pending = data.sales
    .filter((s) => inRange(s.sale_date, range.range))
    .map((s) => ({ s, f: saleFinance(s, sum.paid) }))
    .filter((x) => x.f.pending > 0)
    .sort((a, b) => a.s.sale_date.localeCompare(b.s.sale_date));

  const months = useMemo(() => {
    const dates = [...payments.map((p) => p.paid_at), ...expenses.map((e) => e.expense_date)].sort();
    const from = range.range.from || dates[0] || today();
    const to = range.range.to || dates[dates.length - 1] || today();
    return bucketKeys(from, to, 'month').slice(-24).map((k) => ({
      key: k,
      label: `${MONTHS_SHORT[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`,
      received: payments.filter((p) => p.paid_at.startsWith(k)).reduce((a, p) => a + p.amount, 0),
      expenses: expenses.filter((e) => e.expense_date.startsWith(k)).reduce((a, e) => a + e.amount, 0),
    }));
  }, [payments, expenses, range.range]);

  return (
    <>
      <PageHeader
        title="Financeiro"
        subtitle="Somente pagamentos confirmados contam como faturamento. Valores pendentes ficam separados."
        actions={
          <>
            <Button
              icon={<Download />}
              onClick={() =>
                downloadCsv(`financeiro-${today()}.csv`, [
                  ['Tipo', 'Data', 'Descrição', 'Forma', 'Valor (R$)'],
                  ...payments.map((p) => ['Recebimento', fmtDate(p.paid_at), `${saleById.get(p.sale_id)?.company ?? ''} · ${saleById.get(p.sale_id)?.product_name ?? ''}`, PAYMENT_METHOD_LABEL[p.method], (p.amount / 100).toFixed(2).replace('.', ',')]),
                  ...expenses.map((e) => ['Despesa', fmtDate(e.expense_date), e.description, e.category, (-e.amount / 100).toFixed(2).replace('.', ',')]),
                ])
              }
            >
              Exportar CSV
            </Button>
            <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>
              Nova despesa
            </Button>
          </>
        }
      />
      <div className="toolbar">
        <DateRangeFilter ctl={range} />
      </div>
      <div className="stats">
        <Stat label="Faturamento recebido" value={money(sum.received)} hint={`${payments.length} pagamentos confirmados`} />
        <Stat label="Valores a receber" value={money(sum.pending)} hint={`${pending.length} vendas com saldo`} />
        <Stat label="Despesas cadastradas" value={money(expTotal)} hint={`${expenses.length} lançamentos`} />
        <Stat label="Resultado estimado" value={<span style={{ color: result < 0 ? 'var(--bad)' : undefined }}>{money(result)}</span>} hint="Recebido − despesas" />
      </div>
      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="section-head">
            <h2 className="section-title">Faturamento recebido por mês</h2>
          </div>
          <BarChart data={months.map((m) => ({ key: m.key, label: m.label, value: m.received / 100 }))} format={(v) => moneyCompact(Math.round(v * 100)).replace(',00', '')} ariaLabel="Faturamento recebido por mês" />
        </div>
        <div className="card">
          <div className="section-head">
            <h2 className="section-title">Despesas por mês</h2>
          </div>
          <BarChart data={months.map((m) => ({ key: m.key, label: m.label, value: m.expenses / 100 }))} format={(v) => moneyCompact(Math.round(v * 100)).replace(',00', '')} ariaLabel="Despesas por mês" />
        </div>
      </div>

      <div className="toolbar">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'payments', label: `Recebimentos · ${payments.length}` },
            { value: 'pending', label: `A receber · ${pending.length}` },
            { value: 'expenses', label: `Despesas · ${expenses.length}` },
          ]}
        />
      </div>
      <div className="card flush">
        <div className="table-wrap">
          {tab === 'payments' &&
            (payments.length === 0 ? (
              <Empty icon={<Wallet />} title="Nenhum pagamento no período" text="Registre pagamentos na tela de cada venda." />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Cliente</th>
                    <th>Site</th>
                    <th>Forma</th>
                    <th className="right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => {
                    const s = saleById.get(p.sale_id);
                    return (
                      <tr key={p.id} className="clickable" onClick={() => (location.hash = href('personal', 'vendas', { open: p.sale_id }))}>
                        <td className="num">{fmtDate(p.paid_at)}</td>
                        <td>{s?.company ?? '—'}</td>
                        <td>{s?.product_name ?? '—'}</td>
                        <td>{PAYMENT_METHOD_LABEL[p.method]}</td>
                        <td className="right num">{money(p.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ))}
          {tab === 'pending' &&
            (pending.length === 0 ? (
              <Empty title="Nada a receber" text="Todas as vendas fechadas no período estão quitadas." />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Venda</th>
                    <th>Cliente</th>
                    <th>Status</th>
                    <th className="right">Valor</th>
                    <th className="right">Recebido</th>
                    <th className="right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.map(({ s, f }) => (
                    <tr key={s.id} className="clickable" onClick={() => (location.hash = href('personal', 'vendas', { open: s.id }))}>
                      <td className="num">{fmtDate(s.sale_date)}</td>
                      <td>
                        {s.company} <span className="faint">· {s.product_name}</span>
                      </td>
                      <td>
                        <Badge tone={SALE_TONE[s.status]}>{SALE_STATUS_LABEL[s.status]}</Badge>
                      </td>
                      <td className="right num">{money(s.amount)}</td>
                      <td className="right num">{money(f.received)}</td>
                      <td className="right num" style={{ color: 'var(--warn)' }}>{money(f.pending)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          {tab === 'expenses' &&
            (expenses.length === 0 ? (
              <Empty title="Nenhuma despesa no período" text="Cadastre custos como hospedagem, domínios, ferramentas e anúncios." action={<Button icon={<Plus />} onClick={() => setForm({})}>Nova despesa</Button>} />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Descrição</th>
                    <th>Categoria</th>
                    <th className="right">Valor</th>
                    <th className="actions-cell" />
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((e) => (
                    <tr key={e.id} className="clickable" onClick={() => setForm({ e })}>
                      <td className="num">{fmtDate(e.expense_date)}</td>
                      <td>{e.description}</td>
                      <td className="muted">{e.category || '—'}</td>
                      <td className="right num">{money(e.amount)}</td>
                      <td className="actions-cell" onClick={(ev) => ev.stopPropagation()}>
                        <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label="Excluir despesa" onClick={async () => (await confirmDialog({ title: `Excluir “${e.description}”?` })) && attempt(() => remove('expenses', e.id))} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
        </div>
      </div>
      {form && <ExpenseForm expense={form.e} onClose={() => setForm(null)} />}
    </>
  );
}

function ExpenseForm({ expense, onClose }: { expense?: Expense; onClose: () => void }) {
  const { data, create, update } = useStore();
  const [d, setD] = useState<NewRow<Expense>>(expense ? { description: expense.description, category: expense.category, amount: expense.amount, expense_date: expense.expense_date, notes: expense.notes } : { description: '', category: '', amount: 0, expense_date: today(), notes: '' });
  const set = <K extends keyof NewRow<Expense>>(k: K, v: NewRow<Expense>[K]) => setD((x) => ({ ...x, [k]: v }));
  const cats = [...new Set([...data.expenses.map((e) => e.category).filter(Boolean), 'Hospedagem', 'Domínios', 'Ferramentas', 'Anúncios', 'Equipamentos', 'Impostos'])];
  return (
    <FormModal
      title={expense ? 'Editar despesa' : 'Nova despesa'}
      onClose={onClose}
      onSubmit={() => attempt(() => (expense ? update('expenses', expense.id, { ...d, description: d.description.trim() }) : create('expenses', { ...d, description: d.description.trim() })))}
    >
      <Field label="Descrição">
        <input className="input" autoFocus value={d.description} onChange={(e) => set('description', e.target.value)} maxLength={140} />
      </Field>
      <div className="grid-2">
        <Field label="Valor">
          <MoneyInput value={d.amount} onChange={(v) => set('amount', v ?? 0)} />
        </Field>
        <Field label="Data">
          <input className="input" type="date" value={d.expense_date} onChange={(e) => set('expense_date', e.target.value)} />
        </Field>
      </div>
      <Field label="Categoria">
        <input className="input" list="exp-cats" value={d.category} onChange={(e) => set('category', e.target.value)} maxLength={60} />
        <datalist id="exp-cats">
          {cats.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label="Observações">
        <textarea className="textarea" value={d.notes} onChange={(e) => set('notes', e.target.value)} />
      </Field>
    </FormModal>
  );
}
