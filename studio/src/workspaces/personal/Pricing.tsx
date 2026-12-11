import { useState } from 'react';
import { Copy, Plus, Tags, Trash2, X, Zap } from 'lucide-react';
import { QuickAdd } from '../../components/QuickAdd';
import { toast } from 'sonner';
import { Button, confirmDialog, copyText, Empty, Field, FormModal, MoneyInput, PageHeader, SearchInput } from '../../components/ui';
import { matches, money } from '../../lib/format';
import { useOpenParam } from '../../lib/hooks';
import { attempt, useStore } from '../../lib/store';
import { SiteImportButton } from './SiteImport';
import { ProposalButton } from './Proposal';
import { PRICING_CATEGORIES, type NewRow, type PricingEntry, type PricingExtra } from '../../lib/types';

function entryText(e: PricingEntry) {
  if (e.price === 0 && e.promo_price == null) return `${e.service}: a definir`;
  const parts = [`${e.service}: ${money(e.promo_price ?? e.price)}`];
  if (e.promo_price != null) parts[0] += ` (de ${money(e.price)})`;
  if (e.maintenance_fee) parts.push(`Manutenção: ${money(e.maintenance_fee)}/mês`);
  e.extras.forEach((x) => parts.push(`${x.label}: ${money(x.value)}`));
  return parts.join('\n');
}

export function Pricing() {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ e?: PricingEntry; category?: string } | null>(null);
  const [quick, setQuick] = useState<string | null>(null);
  const undefinedPrices = data.pricing_entries.filter((e) => e.price === 0 && e.promo_price == null);

  useOpenParam((id) => {
    const e = data.pricing_entries.find((x) => x.id === id);
    if (e) setForm({ e });
  });

  const all = [...new Set([...PRICING_CATEGORIES, ...data.pricing_entries.map((e) => e.category)])];
  const filtered = data.pricing_entries.filter((e) => matches(q, e.service, e.description, e.category));
  const copy = async (text: string) => ((await copyText(text)) ? toast.success('Copiado para a área de transferência') : toast.error('Não foi possível copiar'));

  return (
    <>
      <PageHeader
        title="Tabela de Preços"
        subtitle="Sua referência de valores para orçamentos."
        actions={
          <>
            <SiteImportButton />
            {data.pricing_entries.some((e) => e.price > 0) && <ProposalButton />}
            <Button icon={<Plus />} onClick={() => setForm({})}>
              Novo preço
            </Button>
            <Button variant="primary" icon={<Zap />} onClick={() => setQuick('')} data-testid="pricing-quick">
              Adicionar rápido
            </Button>
          </>
        }
      />
      {undefinedPrices.length > 0 && (
        <div className="card pricing-todo">
          <Zap size={16} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{undefinedPrices.length === 1 ? '1 serviço está' : `${undefinedPrices.length} serviços estão`} com preço a definir.</b>{' '}
            <span className="muted">Abro a lista com os nomes prontos — é só escrever o valor no fim de cada linha.</span>
          </span>
          <Button size="sm" variant="primary" onClick={() => setQuick(undefinedPrices.map((e) => `${e.service} `).join('\n'))} data-testid="pricing-fill">
            Definir preços
          </Button>
        </div>
      )}
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar serviço" />
        <Button icon={<Copy />} disabled={!filtered.length} onClick={() => copy(all.map((c) => { const es = filtered.filter((e) => e.category === c); return es.length ? `${c.toUpperCase()}\n${es.map(entryText).join('\n\n')}` : ''; }).filter(Boolean).join('\n\n'))}>
          Copiar tabela
        </Button>
      </div>
      {data.pricing_entries.length === 0 ? (
        <div className="card">
          <Empty icon={<Tags />} title="Nenhum preço cadastrado" text="Monte sua tabela por categoria: landing pages, sites institucionais, lojas, manutenção e adicionais." action={<div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}><Button variant="primary" icon={<Zap />} onClick={() => setQuick('')}>Adicionar rápido</Button><SiteImportButton /><Button icon={<Plus />} onClick={() => setForm({})}>Novo preço</Button></div>} />
        </div>
      ) : (
        <div className="stack" style={{ gap: 20 }}>
          {all.map((cat) => {
            const entries = filtered.filter((e) => e.category === cat).sort((a, b) => (a.promo_price ?? a.price) - (b.promo_price ?? b.price));
            if (!entries.length && q) return null;
            return (
              <section key={cat}>
                <div className="section-head">
                  <h2 className="section-title">{cat}</h2>
                  <span className="faint" style={{ fontSize: 12 }}>{entries.length}</span>
                  <span className="spacer" />
                  <Button size="sm" variant="ghost" icon={<Plus />} onClick={() => setForm({ category: cat })}>
                    Adicionar
                  </Button>
                </div>
                {entries.length === 0 ? (
                  <div className="faint" style={{ fontSize: 13, padding: '4px 0 8px' }}>Nenhum serviço nesta categoria.</div>
                ) : (
                  <div className="card flush">
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Serviço</th>
                            <th className="right">Preço</th>
                            <th className="right">Promocional</th>
                            <th className="right">Manutenção/mês</th>
                            <th>Adicionais</th>
                            <th className="actions-cell" />
                          </tr>
                        </thead>
                        <tbody>
                          {entries.map((e) => (
                            <tr key={e.id} className="clickable" onClick={() => setForm({ e })}>
                              <td>
                                <div style={{ fontWeight: 500 }}>{e.service}</div>
                                {e.description && <div className="faint truncate" style={{ fontSize: 12, maxWidth: 360 }}>{e.description}</div>}
                              </td>
                              <td className="right num" style={{ textDecoration: e.promo_price != null ? 'line-through' : undefined, color: e.promo_price != null ? 'var(--faint)' : undefined }}>{e.price === 0 && e.promo_price == null ? <span style={{ color: 'var(--warn)' }}>A definir</span> : money(e.price)}</td>
                              <td className="right num">{e.promo_price != null ? money(e.promo_price) : '—'}</td>
                              <td className="right num">{e.maintenance_fee ? money(e.maintenance_fee) : '—'}</td>
                              <td style={{ fontSize: 12.5 }} className="muted">{e.extras.length ? e.extras.map((x) => `${x.label} ${money(x.value)}`).join(' · ') : '—'}</td>
                              <td className="actions-cell" onClick={(ev) => ev.stopPropagation()}>
                                <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
                                  {e.price > 0 && <ProposalButton entry={e} compact />}
                                  <Button size="sm" variant="ghost" iconOnly icon={<Copy />} aria-label="Copiar preço" title="Copiar preço" onClick={() => copy(entryText(e))} />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      {form && <PricingForm entry={form.e} category={form.category} onClose={() => setForm(null)} />}
      {quick != null && <QuickAdd initialText={quick} onClose={() => setQuick(null)} />}
    </>
  );
}

function PricingForm({ entry, category, onClose }: { entry?: PricingEntry; category?: string; onClose: () => void }) {
  const { create, update, remove } = useStore();
  const [d, setD] = useState<NewRow<PricingEntry>>(
    entry
      ? { category: entry.category, service: entry.service, description: entry.description, price: entry.price, promo_price: entry.promo_price, maintenance_fee: entry.maintenance_fee, extras: entry.extras }
      : { category: category || PRICING_CATEGORIES[0], service: '', description: '', price: 0, promo_price: null, maintenance_fee: null, extras: [] },
  );
  const set = <K extends keyof NewRow<PricingEntry>>(k: K, v: NewRow<PricingEntry>[K]) => setD((x) => ({ ...x, [k]: v }));
  const setExtra = (i: number, patch: Partial<PricingExtra>) => set('extras', d.extras.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <FormModal
      title={entry ? 'Editar preço' : 'Novo preço'}
      onClose={onClose}
      onSubmit={() =>
        attempt(async () => {
          const row = { ...d, service: d.service.trim(), extras: d.extras.filter((x) => x.label.trim()).map((x) => ({ label: x.label.trim(), value: x.value })) };
          if (row.promo_price != null && row.promo_price > row.price) {
            toast.error('O preço promocional deve ser menor que o padrão.');
            throw new Error('promo');
          }
          if (entry) await update('pricing_entries', entry.id, row);
          else await create('pricing_entries', row);
        })
      }
      extraFooter={
        entry && (
          <Button
            variant="danger"
            icon={<Trash2 />}
            onClick={async () => {
              if ((await confirmDialog({ title: `Excluir “${entry.service}”?` })) && (await attempt(() => remove('pricing_entries', entry.id)))) onClose();
            }}
          >
            Excluir
          </Button>
        )
      }
    >
      <div className="grid-2">
        <Field label="Serviço">
          <input className="input" autoFocus value={d.service} onChange={(e) => set('service', e.target.value)} maxLength={100} />
        </Field>
        <Field label="Categoria">
          <select className="select" value={d.category} onChange={(e) => set('category', e.target.value)}>
            {[...new Set([...PRICING_CATEGORIES, d.category])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Preço padrão">
          <MoneyInput value={d.price} onChange={(v) => set('price', v ?? 0)} />
        </Field>
        <Field label="Preço promocional">
          <MoneyInput allowEmpty value={d.promo_price} onChange={(v) => set('promo_price', v)} />
        </Field>
        <Field label="Manutenção mensal">
          <MoneyInput allowEmpty value={d.maintenance_fee} onChange={(v) => set('maintenance_fee', v)} />
        </Field>
      </div>
      <Field label="Descrição">
        <textarea className="textarea" value={d.description} onChange={(e) => set('description', e.target.value)} />
      </Field>
      <div className="stack" style={{ gap: 8 }}>
        <div className="row">
          <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-2)' }}>Custos adicionais</span>
          <span className="spacer" />
          <Button size="sm" variant="ghost" icon={<Plus />} onClick={() => set('extras', [...d.extras, { label: '', value: 0 }])}>
            Adicionar
          </Button>
        </div>
        {d.extras.map((x, i) => (
          <div key={i} className="row">
            <input className="input" placeholder="Ex.: Página extra, domínio, copywriting" value={x.label} onChange={(e) => setExtra(i, { label: e.target.value })} maxLength={80} />
            <div style={{ width: 160, flexShrink: 0 }}>
              <MoneyInput value={x.value} onChange={(v) => setExtra(i, { value: v ?? 0 })} />
            </div>
            <Button size="sm" variant="ghost" iconOnly icon={<X />} aria-label="Remover" onClick={() => set('extras', d.extras.filter((_, j) => j !== i))} />
          </div>
        ))}
      </div>
    </FormModal>
  );
}
