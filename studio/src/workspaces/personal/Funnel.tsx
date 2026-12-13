import { useCallback, useMemo, useRef, useState } from 'react';
import { BellRing, MessageCircle, Plus, Trash2, UserCheck, Undo2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Kanban } from '../../components/Kanban';
import { SchemaNotice } from '../../components/SchemaNotice';
import { Button, confirmDialog, Field, FormModal, Modal, MoneyInput, PageHeader } from '../../components/ui';
import { daysBetween, money, today } from '../../lib/format';
import { usePrefs, useOpenParam } from '../../lib/hooks';
import { approachLink, leadMessage } from '../../lib/jazz-settings';
import { BOARD_STAGES, closeLeadFlow, daysInStage, funnelStats, matchCustomer, positionBetween, STAGE_LABEL } from '../../lib/leads';
import { attempt, useStore } from '../../lib/store';
import type { Lead, LeadStage, NewRow, WebsiteProduct } from '../../lib/types';
import { useJazzSettings } from '../../lib/use-jazz-settings';
import { useAccess } from '../../lib/user-context';

const SOURCES = ['Instagram', 'Indicação', 'Google', 'WhatsApp', 'Site', 'Outro'];
const firstName = (n: string) => n.trim().split(/\s+/)[0] || '';
const priceOf = (p?: WebsiteProduct | null) => (p ? (p.promo_price ?? p.price) : 0);

type Closing = { lead: Lead; position: number; resolve: (ok: boolean) => void };

export function Funnel() {
  const { data, schema, update, create } = useStore();
  const [form, setForm] = useState<{ lead?: Lead } | null>(null);
  const [closing, setClosing] = useState<Closing | null>(null);
  const [showLost, setShowLost] = useState(false);

  const leads = data.leads;
  const board = useMemo(
    () => leads.filter((l) => l.stage !== 'perdido').sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)),
    [leads],
  );
  const lost = useMemo(() => leads.filter((l) => l.stage === 'perdido'), [leads]);
  const stats = useMemo(() => funnelStats(leads), [leads]);
  const now = new Date();
  const t = today();
  const { settings } = useJazzSettings();
  const prefs = usePrefs();
  const { user } = useAccess();
  const nome = firstName(user?.name ?? prefs.displayName);
  const cols = { city: !schema.missingColumns.leads?.includes('city'), next: !schema.missingColumns.leads?.includes('next_contact') };

  // #/personal/funil?open=<id> (from the Dashboard's "Para chamar hoje")
  useOpenParam((id) => {
    const lead = leads.find((l) => l.id === id);
    if (lead) setForm({ lead });
    else toast('Esse lead não existe mais');
  });

  const lastPosition = (stage: LeadStage) => board.filter((l) => l.stage === stage).reduce((m, l) => Math.max(m, l.position), 0);

  const onMove = useCallback(
    async (id: string, to: string, before?: Lead, after?: Lead) => {
      const lead = data.leads.find((l) => l.id === id);
      if (!lead) return false;
      const stage = to as LeadStage;
      const position = positionBetween(before?.position, after?.position);
      if (stage === 'fechado' && lead.stage !== 'fechado') {
        // Closing creates a customer and a sale: the person confirms first.
        return new Promise<boolean>((resolve) => setClosing({ lead, position, resolve }));
      }
      const patch: Partial<NewRow<Lead>> = { stage, position };
      if (stage !== lead.stage) patch.stage_changed_at = new Date().toISOString();
      await update('leads', id, patch, { silent: true });
      return true;
    },
    [data.leads, update],
  );

  const columns = BOARD_STAGES.map((s) => ({
    id: s,
    label: STAGE_LABEL[s],
    meta: stats.byStage[s].total ? money(stats.byStage[s].total) : undefined,
  }));

  if (schema.missingTables.includes('leads')) {
    return (
      <>
        <PageHeader title="Funil de vendas" subtitle="Seus contatos, da primeira conversa até o fechamento." />
        <SchemaNotice variant="full" phase={1} />
      </>
    );
  }

  const conversion = stats.conversion == null ? null : Math.round(stats.conversion * 100);
  return (
    <>
      <PageHeader
        title="Funil de vendas"
        subtitle={leads.length ? `${leads.length} ${leads.length === 1 ? 'lead' : 'leads'} · conversão ${conversion}%` : 'Nenhum lead ainda · cadastre o primeiro contato'}
        actions={
          <>
            {lost.length > 0 && (
              <Button variant="ghost" icon={<XCircle />} aria-pressed={showLost} data-testid="lost-toggle" onClick={() => setShowLost((v) => !v)}>
                Perdidos ({lost.length})
              </Button>
            )}
            <Button variant="primary" icon={<Plus />} data-testid="lead-new" onClick={() => setForm({})}>
              Novo lead
            </Button>
          </>
        }
      />

      {showLost && lost.length > 0 && (
        <section className="card lost-list" aria-label="Leads perdidos">
          <ul data-testid="lost-list">
            {lost.map((l) => (
              <li key={l.id}>
                <span>
                  <strong>{l.name}</strong>
                  {l.company && <span className="faint"> · {l.company}</span>}
                </span>
                <span className="num faint">{l.value ? money(l.value) : ''}</span>
                <Button
                  size="sm"
                  icon={<Undo2 />}
                  onClick={() =>
                    attempt(() =>
                      update('leads', l.id, { stage: 'prospeccao', position: lastPosition('prospeccao') + 1000, stage_changed_at: new Date().toISOString() }, { silent: true }),
                    ).then((ok) => ok && toast.success(`${l.name} voltou para Prospecção`))
                  }
                >
                  Reabrir
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Kanban<Lead>
        label="Funil de vendas"
        columns={columns}
        items={board}
        columnOf={(l) => l.stage}
        labelOf={(l) => l.name}
        onMove={onMove}
        onOpen={(l) => setForm({ lead: l })}
        empty={(c) => <div className="kanban-empty">{c === 'prospeccao' && !leads.length ? 'Clique em “Novo lead” para começar' : 'Arraste um cartão para cá'}</div>}
        renderCard={(l) => <LeadCard lead={l} now={now} today={t} wa={l.customer_id ? null : approachLink(l.phone, 'br', leadMessage(l, settings.approach, nome))} />}
      />

      {form && <LeadForm lead={form.lead} cols={cols} products={data.website_products} nextPosition={lastPosition('prospeccao') + 1000} onClose={() => setForm(null)} />}
      {closing && (
        <CloseDialog
          closing={closing}
          products={data.website_products}
          onDone={(ok) => {
            closing.resolve(ok);
            setClosing(null);
          }}
          run={(input) =>
            closeLeadFlow(
              { ...input, lead: closing.lead, customers: data.customers, today: today() },
              {
                createCustomer: (r) => create('customers', r, { silent: true }),
                createSale: (r) => create('sales', r, { silent: true }),
                updateLead: (id, p) => update('leads', id, { ...p, position: closing.position }, { silent: true }),
              },
            )
          }
        />
      )}
    </>
  );
}

function LeadCard({ lead, now, today: t, wa }: { lead: Lead; now: Date; today: string; wa: string | null }) {
  const days = daysInStage(lead, now);
  const due = lead.next_contact && lead.next_contact <= t && lead.stage !== 'fechado' ? daysBetween(lead.next_contact, t) : null;
  return (
    <div className="lead-card">
      {due != null && (
        <span className="lead-due" data-late={due > 0 || undefined} title={due > 0 ? `Atrasado ${due} ${due === 1 ? 'dia' : 'dias'}` : 'Próximo contato é hoje'}>
          <BellRing aria-hidden /> Chamar hoje
        </span>
      )}
      <div className="lead-card-top">
        <strong className="lead-name">{lead.name}</strong>
        {lead.value > 0 && <span className="lead-value num">{money(lead.value)}</span>}
      </div>
      {(lead.company || lead.city) && <div className="lead-company faint">{[lead.company, lead.city].filter(Boolean).join(' · ')}</div>}
      <div className="lead-card-foot">
        <span className="faint" title="Tempo nesta etapa">
          {days === 0 ? 'Desde hoje' : `Há ${days} ${days === 1 ? 'dia' : 'dias'}`}
        </span>
        {lead.customer_id ? (
          <a className="lead-chip" href={`#/personal/clientes?open=${lead.customer_id}`}>
            <UserCheck /> Cliente criado
          </a>
        ) : (
          wa && (
            <a
              className="lead-wa"
              href={wa}
              target="_blank"
              rel="noreferrer"
              aria-label={`Chamar ${lead.name} no WhatsApp`}
              title="Chamar no WhatsApp"
            >
              <MessageCircle />
            </a>
          )
        )}
      </div>
    </div>
  );
}

function LeadForm({ lead, cols, products, nextPosition, onClose }: { lead?: Lead; cols: { city: boolean; next: boolean }; products: WebsiteProduct[]; nextPosition: number; onClose: () => void }) {
  const { create, update, remove } = useStore();
  const [d, setD] = useState({
    name: lead?.name ?? '',
    company: lead?.company ?? '',
    phone: lead?.phone ?? '',
    source: lead?.source ?? '',
    product_id: lead?.product_id ?? null,
    value: lead ? lead.value : (null as number | null),
    notes: lead?.notes ?? '',
    city: lead?.city ?? '',
    next_contact: lead?.next_contact ?? null,
  });
  const active = products.filter((p) => p.active || p.id === d.product_id);
  const product = products.find((p) => p.id === d.product_id) ?? null;

  const save = () =>
    attempt(async () => {
      const { city, next_contact, ...base } = d;
      const row = {
        ...base,
        name: d.name.trim(),
        company: d.company.trim(),
        phone: d.phone.trim(),
        source: d.source.trim(),
        value: d.value ?? priceOf(product),
        // only sent when the database has the columns (phase 3)
        ...(cols.city ? { city: city.trim() } : {}),
        ...(cols.next ? { next_contact: next_contact || null } : {}),
      };
      if (lead) await update('leads', lead.id, row);
      else
        await create('leads', {
          ...row,
          stage: 'prospeccao',
          position: nextPosition,
          stage_changed_at: new Date().toISOString(),
          customer_id: null,
          sale_id: null,
          closed_at: null,
        });
    });

  return (
    <FormModal
      title={lead ? 'Editar lead' : 'Novo lead'}
      onClose={onClose}
      onSubmit={save}
      extraFooter={
        lead && (
          <>
            {lead.stage !== 'perdido' && (
              <Button
                variant="ghost"
                icon={<XCircle />}
                data-testid="lead-lost"
                onClick={async () => {
                  if (await attempt(() => update('leads', lead.id, { stage: 'perdido', stage_changed_at: new Date().toISOString() }, { silent: true }))) {
                    toast.success(`${lead.name} marcado como perdido`);
                    onClose();
                  }
                }}
              >
                Marcar como perdido
              </Button>
            )}
            <Button
              variant="ghost"
              icon={<Trash2 />}
              iconOnly
              aria-label="Excluir lead"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Excluir ${lead.name}?`,
                  text: lead.customer_id ? 'O cliente e a venda criados a partir dele continuam salvos.' : 'Esta ação não pode ser desfeita.',
                  confirm: 'Excluir',
                });
                if (ok && (await attempt(() => remove('leads', lead.id)))) onClose();
              }}
            />
          </>
        )
      }
    >
      <div className="grid-2">
        <Field label="Nome">
          <input className="input" autoFocus value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={120} placeholder="Quem você está atendendo" />
        </Field>
        <Field label="Empresa">
          <input className="input" value={d.company} onChange={(e) => setD({ ...d, company: e.target.value })} maxLength={120} />
        </Field>
        <Field label="WhatsApp">
          <input className="input" type="tel" inputMode="tel" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} maxLength={40} placeholder="(11) 99999-0000" />
        </Field>
        <Field label="Origem">
          <input className="input" list="lead-sources" value={d.source} onChange={(e) => setD({ ...d, source: e.target.value })} maxLength={60} />
          <datalist id="lead-sources">
            {SOURCES.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field label="Serviço de interesse">
          <select className="select" value={d.product_id ?? ''} onChange={(e) => setD({ ...d, product_id: e.target.value || null })}>
            <option value="">Ainda não definido</option>
            {active.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {cols.city && (
          <Field label="Cidade">
            <input className="input" value={d.city} onChange={(e) => setD({ ...d, city: e.target.value })} maxLength={80} placeholder="Ex.: Mogi das Cruzes" />
          </Field>
        )}
        {cols.next && (
          <Field label="Próximo contato" hint="Aparece em “Para chamar hoje” no Dashboard.">
            <input className="input" type="date" value={d.next_contact ?? ''} onChange={(e) => setD({ ...d, next_contact: e.target.value || null })} />
          </Field>
        )}
        <Field label="Valor estimado" hint={d.value == null && product ? `Sem valor, usa o preço de ${product.name}: ${money(priceOf(product))}` : undefined}>
          <MoneyInput value={d.value} onChange={(v) => setD({ ...d, value: v })} allowEmpty />
        </Field>
      </div>
      <Field label="Observações">
        <textarea className="textarea" value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
      </Field>
    </FormModal>
  );
}

function CloseDialog({
  closing,
  products,
  run,
  onDone,
}: {
  closing: Closing;
  products: WebsiteProduct[];
  run: (i: { amount: number; productId: string | null; productName: string; newCustomer: boolean }) => ReturnType<typeof closeLeadFlow>;
  onDone: (ok: boolean) => void;
}) {
  const { data } = useStore();
  const { lead } = closing;
  const [productId, setProductId] = useState<string | null>(lead.product_id);
  const product = products.find((p) => p.id === productId) ?? null;
  const [amount, setAmount] = useState<number | null>(lead.value || priceOf(product) || null);
  const [name, setName] = useState(product?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [someoneElse, setSomeoneElse] = useState(false);
  const done = useRef(false);
  const finish = (ok: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(ok);
  };
  const existing = matchCustomer(data.customers, lead);

  const confirm = async () => {
    if (saving) return;
    if (!amount) return void toast.error('Informe o valor do negócio.');
    setSaving(true);
    const r = await run({ amount, productId, productName: name.trim() || product?.name || 'Serviço', newCustomer: someoneElse });
    setSaving(false);
    if (r.ok) {
      toast.success(r.customerCreated ? 'Cliente e venda criados' : `Venda criada para o cliente ${existing?.company ?? lead.name}`);
      finish(true);
      return;
    }
    const msg =
      r.step === 'customer'
        ? `Não foi possível criar o cliente: ${r.message}`
        : r.step === 'sale'
          ? r.customerCreated
            ? `O cliente foi criado, mas a venda não: ${r.message}`
            : `Não foi possível criar a venda: ${r.message}`
          : `Cliente e venda criados, mas o lead não foi atualizado: ${r.message}`;
    toast.error(msg);
    finish(false);
  };

  return (
    <Modal
      title="Fechar negócio"
      onClose={() => finish(false)}
      footer={
        <>
          <span className="spacer" />
          <Button variant="ghost" data-testid="close-cancel" onClick={() => finish(false)}>
            Cancelar
          </Button>
          <Button variant="primary" loading={saving} data-testid="close-confirm" onClick={confirm}>
            Fechar e criar venda
          </Button>
        </>
      }
    >
      <form
        className="stack"
        style={{ gap: 14 }}
        data-testid="close-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          void confirm();
        }}
      >
        <p className="muted" style={{ margin: 0 }}>
          {existing && !someoneElse ? (
            <>
              <b>{lead.name}</b> já é cliente (<b>{existing.company}</b>). Vou criar só a venda.
            </>
          ) : (
            <>
              Vou cadastrar <b>{lead.company || lead.name}</b> como cliente e criar a venda como <b>fechada</b>.
            </>
          )}
        </p>
        {existing && (
          <label className="check-row">
            <input type="checkbox" checked={someoneElse} onChange={(e) => setSomeoneElse(e.target.checked)} data-testid="close-new-customer" />
            É outra pessoa: cadastrar como cliente novo
          </label>
        )}
        <div className="grid-2">
          <Field label="Serviço">
            <select
              className="select"
              value={productId ?? ''}
              onChange={(e) => {
                const p = products.find((x) => x.id === e.target.value) ?? null;
                setProductId(p?.id ?? null);
                setName(p?.name ?? name);
                if (p && !lead.value) setAmount(priceOf(p));
              }}
            >
              <option value="">Outro serviço</option>
              {products
                .filter((p) => p.active || p.id === productId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Valor">
            <MoneyInput value={amount} onChange={setAmount} allowEmpty />
          </Field>
        </div>
        {!productId && (
          <Field label="Descrição do serviço">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Ex.: Site institucional" />
          </Field>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
