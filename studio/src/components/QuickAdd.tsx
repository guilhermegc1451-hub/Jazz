import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CircleDollarSign, FolderKanban, Lightbulb, Megaphone, Receipt, Tags, UserPlus, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Modal } from './ui';
import { addDays, fmtDate, isoDate, money, today } from '../lib/format';
import { IDEA_FORMAT_LABEL, IDEA_PRIORITY_LABEL, PAYMENT_METHOD_LABEL, SALE_STATUS_LABEL } from '../lib/labels';
import { detectKind, PAGE_KIND, parseQuick, QUICK_KIND_LABEL, QUICK_KINDS, quickLines, type QuickDraft, type QuickKind } from '../lib/quick-parse';
import { useRoute } from '../lib/route-context';
import { navigate } from '../lib/router';
import { useStore } from '../lib/store';

const ICON: Record<QuickKind, typeof Receipt> = {
  sale: Receipt,
  customer: UserPlus,
  expense: CircleDollarSign,
  project: FolderKanban,
  price: Tags,
  idea: Lightbulb,
  post: Megaphone,
  note: CalendarDays,
};

const EXAMPLES = {
  personal: ['venda landing page Padaria Sol 1500 pix pago', 'cliente Mercado Bom contato João (12) 99999-0000', 'gastei 49,90 hospedagem ontem', 'projeto site Padaria Sol prazo sexta'],
  price: ['landing page 1500 promo 1200', 'site institucional 2500 manutenção 80/mês + domínio 50', 'loja virtual 4,5k - catálogo com carrinho e pagamento'],
  madeireira: ['ideia reels promoção de pisos alta até sexta', 'post lançamento do deck sábado 18h', 'lembrete feira da construção dia 20'],
};

const PLURAL: Record<QuickKind, string> = { sale: 'vendas', customer: 'clientes', expense: 'despesas', project: 'projetos', price: 'preços', idea: 'ideias', post: 'publicações', note: 'lembretes' };

const KIND_PAGE: Record<QuickKind, string> = { sale: 'vendas', customer: 'clientes', expense: 'financeiro', project: 'projetos', price: 'precos', idea: 'planejamento', post: 'publicacoes', note: 'calendario' };

const PROJECT_PREF = 'ideal-studio:quick-project';
const SYNC_PREF = 'ideal-studio:quick-sync-products';

function when(iso: string | null) {
  if (!iso) return null;
  const now = new Date();
  const rel: Record<string, string> = { [isoDate(now)]: 'hoje', [isoDate(addDays(now, 1))]: 'amanhã', [isoDate(addDays(now, -1))]: 'ontem' };
  return rel[iso] || fmtDate(iso);
}

/**
 * `initialText` pre-fills the box (Tabela de Preços uses it to list every service
 * still "a definir", so only the numbers need typing).
 */
export function QuickAdd({ onClose, initialText = '' }: { onClose: () => void; initialText?: string }) {
  const route = useRoute();
  const ws = route.ws;
  const { data, create, update } = useStore();
  const [text, setText] = useState(initialText);
  const [forced, setForced] = useState<QuickKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [withProject, setWithProject] = useState(() => localStorage.getItem(PROJECT_PREF) === '1');
  const ref = useRef<HTMLTextAreaElement>(null);
  const kinds = QUICK_KINDS[ws];
  const fallback = PAGE_KIND[route.page] && kinds.includes(PAGE_KIND[route.page]) ? PAGE_KIND[route.page] : kinds[0];

  const [syncProducts, setSyncProducts] = useState(() => localStorage.getItem(SYNC_PREF) !== '0');
  useEffect(() => localStorage.setItem(PROJECT_PREF, withProject ? '1' : '0'), [withProject]);
  useEffect(() => localStorage.setItem(SYNC_PREF, syncProducts ? '1' : '0'), [syncProducts]);
  // pre-filled text: put the caret at the end of the first line, ready for the price
  useEffect(() => {
    const el = ref.current;
    if (!el || !initialText) return;
    const end = initialText.indexOf('\n');
    el.setSelectionRange(end < 0 ? initialText.length : end, end < 0 ? initialText.length : end);
  }, [initialText]);

  const knownCustomers = useMemo(() => new Set(data.customers.map((c) => c.company.trim().toLowerCase())), [data.customers]);

  const rows = useMemo(() => {
    const ctx = { now: new Date(), customers: data.customers, products: data.website_products, pricing: data.pricing_entries };
    return quickLines(text).map((line) => {
        const kind = forced || detectKind(line, ws) || fallback;
        const r = parseQuick(line, kind, ctx);
        const missing = [...r.missing];
        if (r.draft.kind === 'customer' && r.draft.company && knownCustomers.has(r.draft.company.trim().toLowerCase())) missing.push('já está cadastrado');
        return { line, draft: r.draft, missing };
      });
  }, [text, forced, ws, fallback, data.customers, data.website_products, data.pricing_entries, knownCustomers]);
  const ready = rows.filter((r) => !r.missing.length);
  const hasSales = ready.some((r) => r.draft.kind === 'sale');
  const hasProductPrices = ready.some((r) => r.draft.kind === 'price' && r.draft.productIds.length > 0 && (r.draft.price != null || r.draft.promo_price != null));

  const saveOne = async (d: QuickDraft) => {
    switch (d.kind) {
      case 'sale': {
        let customerId = d.customer_id;
        if (!customerId && d.company) {
          const existing = data.customers.find((c) => c.company.trim().toLowerCase() === d.company.trim().toLowerCase());
          customerId = (existing || (await create('customers', { company: d.company, contact_name: d.contact_name, email: '', phone: '', document: '', city: '', notes: '' }, { silent: true }))).id;
        }
        const sale = await create(
          'sales',
          { customer_id: customerId, company: d.company, contact_name: d.contact_name, product_id: d.product_id, product_name: d.product_name, amount: d.amount ?? 0, sale_date: d.sale_date, payment_method: d.payment_method, status: d.status, notes: '' },
          { silent: true },
        );
        if (d.status === 'pago' && sale.amount > 0)
          await create('payments', { sale_id: sale.id, amount: sale.amount, paid_at: sale.sale_date, method: sale.payment_method, notes: 'Pagamento integral' }, { silent: true });
        if (withProject && d.status !== 'cancelada' && d.status !== 'negociacao')
          await create(
            'projects',
            { name: `${sale.product_name} · ${sale.company}`, customer_id: customerId, sale_id: sale.id, website_type: sale.product_name, value: sale.amount, start_date: today(), deadline: null, status: 'novo', preview_url: '', published_url: '', notes: '', delivered_at: null },
            { silent: true },
          );
        return;
      }
      case 'customer':
        await create('customers', { company: d.company, contact_name: d.contact_name, email: d.email, phone: d.phone, document: '', city: '', notes: '' }, { silent: true });
        return;
      case 'expense':
        await create('expenses', { description: d.description, category: d.category, amount: d.amount ?? 0, expense_date: d.expense_date, notes: '' }, { silent: true });
        return;
      case 'project':
        await create(
          'projects',
          { name: d.name, customer_id: d.customer_id, sale_id: null, website_type: d.website_type, value: d.value ?? 0, start_date: today(), deadline: d.deadline, status: 'novo', preview_url: '', published_url: '', notes: '', delivered_at: null },
          { silent: true },
        );
        return;
      case 'price': {
        const old = d.existingId ? data.pricing_entries.find((e) => e.id === d.existingId) : undefined;
        const price = d.price ?? old?.price ?? 0;
        // a promo that is no longer below the new price is dropped
        const keptPromo = old?.promo_price != null && old.promo_price < price ? old.promo_price : null;
        const promo = d.promo_price ?? (d.price != null ? keptPromo : old?.promo_price ?? null);
        if (old) {
          const extras = [...old.extras.filter((x) => !d.extras.some((n) => n.label.toLowerCase() === x.label.toLowerCase())), ...d.extras];
          await update(
            'pricing_entries',
            old.id,
            {
              price,
              promo_price: promo,
              ...(d.maintenance_fee != null ? { maintenance_fee: d.maintenance_fee } : {}),
              ...(d.extras.length ? { extras } : {}),
              ...(d.description ? { description: d.description } : {}),
            },
            { silent: true },
          );
        } else {
          await create('pricing_entries', { category: d.category, service: d.service, description: d.description, price, promo_price: promo, maintenance_fee: d.maintenance_fee, extras: d.extras }, { silent: true });
        }
        if (syncProducts && (d.price != null || d.promo_price != null))
          for (const id of d.productIds) await update('website_products', id, { price, promo_price: promo }, { silent: true });
        return;
      }
      case 'idea':
        await create('marketing_ideas', { title: d.title, description: '', priority: d.priority, format: d.format, status: 'ideia', progress: 0, due_date: d.due_date }, { silent: true });
        return;
      case 'post':
        await create('marketing_publications', { title: d.title, caption: '', category: '', status: 'planejado', scheduled_at: `${d.date}T${d.time}`, media_path: null, media_width: null, media_height: null }, { silent: true });
        return;
      case 'note':
        await create('marketing_calendar', { note_date: d.note_date, title: d.title, description: '' }, { silent: true });
        return;
    }
  };

  const save = async () => {
    if (!ready.length || saving) return;
    setSaving(true);
    const left: string[] = rows.filter((r) => r.missing.length).map((r) => r.line);
    const counts = new Map<QuickKind, number>();
    for (const r of ready) {
      try {
        await saveOne(r.draft);
        counts.set(r.draft.kind, (counts.get(r.draft.kind) || 0) + 1);
      } catch {
        left.push(r.line);
      }
    }
    setSaving(false);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    if (total)
      toast.success(total === 1 ? 'Salvo' : `${total} itens salvos`, {
        description: [...counts].map(([k, n]) => `${n} ${n > 1 ? PLURAL[k] : QUICK_KIND_LABEL[k].toLowerCase()}`).join(' · '),
        action:
          counts.size === 1 && KIND_PAGE[[...counts.keys()][0]] !== route.page
            ? { label: 'Ver', onClick: () => (onClose(), navigate(ws, KIND_PAGE[[...counts.keys()][0]])) }
            : undefined,
      });
    setText(left.join('\n'));
    requestAnimationFrame(() => ref.current?.focus());
  };

  return (
    <Modal
      title={
        <span className="row" style={{ gap: 8 }}>
          <Zap size={16} /> Adicionar rápido
        </span>
      }
      size="wide"
      onClose={onClose}
      footer={
        <>
          <span className="faint quick-hint">Enter salva · Shift+Enter nova linha</span>
          <span className="spacer" />
          <Button onClick={onClose}>Fechar</Button>
          <Button variant="primary" loading={saving} disabled={!ready.length} onClick={save} data-testid="quick-save">
            {ready.length > 1 ? `Salvar ${ready.length}` : 'Salvar'}
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Tipo">
          <button className="chip" aria-pressed={!forced} onClick={() => setForced(null)}>
            Automático
          </button>
          {kinds.map((k) => (
            <button key={k} className="chip" aria-pressed={forced === k} onClick={() => setForced(forced === k ? null : k)}>
              {QUICK_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <textarea
          ref={ref}
          autoFocus
          className="textarea quick-input"
          rows={3}
          value={text}
          aria-label="O que você quer adicionar?"
          placeholder={(fallback === 'price' && !forced) || forced === 'price' ? EXAMPLES.price.join('\n') : EXAMPLES[ws].join('\n')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              save();
            }
          }}
          data-testid="quick-input"
        />
        {!rows.length && ((fallback === 'price' && !forced) || forced === 'price') ? (
          <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>
            Um serviço por linha: nome e preço. Se quiser: “promo 1200” ou “de 1500 por 1200”, “manutenção 80/mês”, extras com “+ domínio 50” e uma descrição depois de “ - ”. Se o serviço já existe na tabela, só o que você escrever muda.
          </p>
        ) : !rows.length ? (
          <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>
            Escreva do seu jeito, uma coisa por linha. Eu entendo {forced ? QUICK_KIND_LABEL[forced].toLowerCase() : kinds.map((k) => QUICK_KIND_LABEL[k].toLowerCase()).join(', ')}, valores (1500, R$ 2.500, 3k), datas (hoje, ontem, sexta, dia 20, 15/01)
            {ws === 'personal' ? ', pix/cartão e “pago”.' : ', horário (18h) e prioridade (alta).'} Também dá para colar uma lista inteira.
          </p>
        ) : (
          <div className="stack" style={{ gap: 6 }} data-testid="quick-preview">
            {rows.map((r, i) => (
              <Preview key={i} draft={r.draft} missing={r.missing} isNewCustomer={r.draft.kind === 'sale' && !r.draft.customer_id && !!r.draft.company && !knownCustomers.has(r.draft.company.trim().toLowerCase())} />
            ))}
          </div>
        )}
        {hasProductPrices && (
          <label className="row" style={{ gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={syncProducts} onChange={(e) => setSyncProducts(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
            Usar o mesmo preço em Meus Sites
          </label>
        )}
        {hasSales && (
          <label className="row" style={{ gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={withProject} onChange={(e) => setWithProject(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
            Criar também o projeto de cada venda fechada
          </label>
        )}
      </div>
    </Modal>
  );
}

function Preview({ draft: d, missing, isNewCustomer }: { draft: QuickDraft; missing: string[]; isNewCustomer: boolean }) {
  const Icon = ICON[d.kind];
  const parts: (string | null | false)[] = [];
  let title = '';
  switch (d.kind) {
    case 'sale':
      title = [d.product_name, d.company].filter(Boolean).join(' · ');
      parts.push(d.amount != null ? money(d.amount) + (d.amountFromCatalog ? ' (do catálogo)' : '') : 'sem valor', when(d.sale_date), PAYMENT_METHOD_LABEL[d.payment_method], SALE_STATUS_LABEL[d.status], isNewCustomer && 'cliente novo', d.contact_name && `contato ${d.contact_name}`);
      break;
    case 'customer':
      title = d.company;
      parts.push(d.contact_name, d.phone, d.email);
      break;
    case 'expense':
      title = d.description;
      parts.push(d.amount != null ? money(d.amount) : null, when(d.expense_date), d.category);
      break;
    case 'project':
      title = d.name;
      parts.push(d.company && `cliente ${d.company}`, d.value != null && money(d.value), d.deadline ? `prazo ${when(d.deadline)}` : 'sem prazo');
      break;
    case 'price':
      title = d.service;
      parts.push(
        d.existingId ? 'atualiza a tabela' : `novo · ${d.category}`,
        d.price != null && money(d.price),
        d.promo_price != null && `promo ${money(d.promo_price)}`,
        d.maintenance_fee != null && `manutenção ${money(d.maintenance_fee)}/mês`,
        ...d.extras.map((x) => `+ ${x.label} ${money(x.value)}`),
        d.description && `“${d.description}”`,
        d.productIds.length > 0 && (d.price != null || d.promo_price != null) && 'também em Meus Sites',
      );
      break;
    case 'idea':
      title = d.title;
      parts.push(IDEA_FORMAT_LABEL[d.format], `prioridade ${IDEA_PRIORITY_LABEL[d.priority].toLowerCase()}`, d.due_date && `até ${when(d.due_date)}`);
      break;
    case 'post':
      title = d.title;
      parts.push(`${when(d.date)} às ${d.time}${d.timeGiven ? '' : ' (horário padrão)'}`, 'planejado');
      break;
    case 'note':
      title = d.title;
      parts.push(when(d.note_date));
      break;
  }
  return (
    <div className="quick-row" data-missing={missing.length > 0}>
      <span className="quick-kind">
        <Icon />
        {QUICK_KIND_LABEL[d.kind]}
      </span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span className="quick-title">{title || <span className="faint">—</span>}</span>
        <span className="quick-parts">
          {parts.filter(Boolean).map((p, i) => (
            <span key={i}>{p}</span>
          ))}
          {missing.length > 0 && <span className="quick-missing">falta: {missing.join(', ')}</span>}
        </span>
      </span>
    </div>
  );
}
