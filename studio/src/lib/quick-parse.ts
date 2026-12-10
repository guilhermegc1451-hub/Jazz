/**
 * "Adicionar rápido": turns one line of plain Portuguese into a record.
 *
 *   venda landing page Padaria Sol 1500 pix pago
 *   cliente Mercado Bom contato João 12 99999-0000
 *   gastei 49,90 hospedagem ontem
 *   projeto site Padaria Sol prazo sexta 2000
 *   ideia reels promoção de pisos alta até sexta
 *   post lançamento do deck sábado 18h
 *   lembrete feira da construção dia 20
 *
 * Pure functions (no DOM, no store) so they can be tested on their own.
 * Nothing is invented: a value that isn't in the line stays empty, and the
 * catalog price is only used when the line names a product from the catalog.
 */
import { addDays, isoDate, parseMoney } from './format';
import { serviceCategory } from './site-import';
import type { IdeaFormat, IdeaPriority, PaymentMethod, PricingExtra, SaleStatus, WorkspaceId } from './types';

export type QuickKind = 'sale' | 'customer' | 'expense' | 'project' | 'price' | 'idea' | 'post' | 'note';

export const QUICK_KINDS: Record<WorkspaceId, QuickKind[]> = {
  personal: ['sale', 'customer', 'expense', 'project', 'price'],
  madeireira: ['idea', 'post', 'note'],
};
export const QUICK_KIND_LABEL: Record<QuickKind, string> = {
  sale: 'Venda',
  customer: 'Cliente',
  expense: 'Despesa',
  project: 'Projeto',
  price: 'Preço',
  idea: 'Ideia',
  post: 'Publicação',
  note: 'Lembrete',
};
/** Which kind a page suggests when a line doesn't say. */
export const PAGE_KIND: Record<string, QuickKind> = {
  vendas: 'sale',
  clientes: 'customer',
  financeiro: 'expense',
  projetos: 'project',
  precos: 'price',
  planejamento: 'idea',
  publicacoes: 'post',
  instagram: 'post',
  calendario: 'note',
};

export interface QuickContext {
  now: Date;
  customers: { id: string; company: string; contact_name: string }[];
  products: { id: string; name: string; price: number; promo_price: number | null }[];
  pricing?: { id: string; service: string; category: string; price: number; promo_price: number | null; maintenance_fee: number | null; extras: PricingExtra[] }[];
}

export type QuickDraft =
  | { kind: 'sale'; company: string; customer_id: string | null; contact_name: string; product_id: string | null; product_name: string; amount: number | null; amountFromCatalog: boolean; sale_date: string; payment_method: PaymentMethod; status: SaleStatus }
  | { kind: 'customer'; company: string; contact_name: string; email: string; phone: string }
  | { kind: 'expense'; description: string; category: string; amount: number | null; expense_date: string }
  | { kind: 'project'; name: string; customer_id: string | null; company: string; website_type: string; value: number | null; deadline: string | null }
  | {
      kind: 'price';
      service: string;
      category: string;
      description: string;
      price: number | null;
      promo_price: number | null;
      maintenance_fee: number | null;
      extras: PricingExtra[];
      /** pricing entry with the same service: the line updates it instead of adding a new one */
      existingId: string | null;
      /** catalog products with the same name, whose price can follow */
      productIds: string[];
    }
  | { kind: 'idea'; title: string; format: IdeaFormat; priority: IdeaPriority; due_date: string | null }
  | { kind: 'post'; title: string; date: string; time: string; timeGiven: boolean }
  | { kind: 'note'; title: string; note_date: string };

export interface QuickResult {
  draft: QuickDraft;
  /** Required things the line is missing; the record can't be saved until they're there. */
  missing: string[];
}

/* ---------------------------------------------------------------- scanner */

/** Lower-case, accent-free copy with exactly the same length as the input. */
const fold = (s: string) =>
  s
    .split('')
    .map((c) => {
      const d = (c.normalize('NFD')[0] || c).toLowerCase();
      return d.length === 1 ? d : c;
    })
    .join('');
const foldWord = (s: string) => fold(s.normalize('NFC')).trim();

class Scanner {
  readonly src: string;
  readonly low: string;
  private used: boolean[];
  constructor(text: string) {
    this.src = text.normalize('NFC');
    this.low = fold(this.src);
    this.used = new Array(this.src.length).fill(false);
  }
  /** First match (on the folded text) that doesn't overlap something already taken. */
  take(re: RegExp, group = 0): { m: RegExpExecArray; text: string } | null {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(this.low))) {
      if (!m[0]) {
        g.lastIndex++;
        continue;
      }
      const start = m.index;
      const end = start + m[0].length;
      if (this.used.slice(start, end).some(Boolean)) continue;
      for (let i = start; i < end; i++) this.used[i] = true;
      const gi = m[group] != null ? this.low.indexOf(m[group], start) : start;
      return { m, text: this.src.slice(gi, gi + (m[group] ?? m[0]).length) };
    }
    return null;
  }
  /** Like take(), but the last free match wins (amounts usually close the line). */
  takeLast(re: RegExp): RegExpExecArray | null {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let best: RegExpExecArray | null = null;
    let m: RegExpExecArray | null;
    while ((m = g.exec(this.low))) {
      if (!m[0]) {
        g.lastIndex++;
        continue;
      }
      if (!this.used.slice(m.index, m.index + m[0].length).some(Boolean)) best = m;
    }
    if (best) for (let i = best.index; i < best.index + best[0].length; i++) this.used[i] = true;
    return best;
  }
  /** Marks a plain (folded) phrase as taken; returns whether it was found. */
  takePhrase(phrase: string): boolean {
    const p = foldWord(phrase);
    if (!p) return false;
    const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return !!this.take(new RegExp(`(?<![\\w])${esc}(?![\\w])`));
  }
  rest(): string {
    let out = '';
    for (let i = 0; i < this.src.length; i++) out += this.used[i] ? ' ' : this.src[i];
    return out;
  }
}

/* ---------------------------------------------------------------- pieces */

const W = '(?<![\\w])';
const E = '(?![\\w])';

const KIND_WORDS: [QuickKind, RegExp][] = [
  ['sale', /^\s*(nova venda|venda|vendi|vendido|vendida)\b[:\s-]*/],
  ['customer', /^\s*(novo cliente|nova cliente|cliente)\b[:\s-]*/],
  ['expense', /^\s*(nova despesa|despesa|gasto|gastei|paguei|compra|comprei)\b[:\s-]*/],
  ['project', /^\s*(novo projeto|projeto)\b[:\s-]*/],
  ['price', /^\s*(novo preco|preco|precos|tabela|valor de|valor)\b[:\s-]*/],
  ['idea', /^\s*(nova ideia|ideia)\b[:\s-]*/],
  ['post', /^\s*(nova publicacao|novo post|publicacao|publicar|postar|post)\b[:\s-]*/],
  ['note', /^\s*(lembrete|lembrar|evento|nota|anotacao|anotar)\b[:\s-]*/],
];
/** An idea can also start with its format: "reels ...", "carrossel ..." */
const FORMAT_START = /^\s*(reels?|carrossel|stories|story|banner|campanha)\b/;

const WEEKDAYS: [RegExp, number][] = [
  [/domingo/, 0],
  [/segunda(?:-feira)?/, 1],
  [/terca(?:-feira)?/, 2],
  [/quarta(?:-feira)?/, 3],
  [/quinta(?:-feira)?/, 4],
  [/sexta(?:-feira)?/, 5],
  [/sabado/, 6],
];
const DATE_LEAD = `(?:(?:ate|prazo(?: de| para| pra)?|entrega|entregar|para|pra|no dia|dia|em|na|no|proxima|proximo|data)\\s+)*`;

/** Reads a date. `future` decides what a bare weekday or dd/mm means. */
function takeDate(sc: Scanner, now: Date, future: boolean): string | null {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let r = sc.take(new RegExp(`${W}${DATE_LEAD}(depois de amanha)${E}`));
  if (r) return isoDate(addDays(base, 2));
  r = sc.take(new RegExp(`${W}${DATE_LEAD}(hoje|amanha|ontem|anteontem)${E}`));
  if (r) return isoDate(addDays(base, { hoje: 0, amanha: 1, ontem: -1, anteontem: -2 }[r.m[1]] ?? 0));
  r = sc.take(new RegExp(`${W}${DATE_LEAD}(?:em|daqui(?: a)?)\\s+(\\d{1,3})\\s+dias?${E}`));
  if (r) return isoDate(addDays(base, Number(r.m[1])));
  r = sc.take(new RegExp(`${W}${DATE_LEAD}semana que vem${E}`));
  if (r) return isoDate(addDays(base, 7));
  r = sc.take(new RegExp(`${W}${DATE_LEAD}(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{2,4}))?${E}`));
  if (r) {
    const d = Number(r.m[1]);
    const mo = Number(r.m[2]);
    let y = r.m[3] ? Number(r.m[3]) : base.getFullYear();
    if (y < 100) y += 2000;
    const date = new Date(y, mo - 1, d);
    if (date.getMonth() === mo - 1 && date.getDate() === d) {
      if (!r.m[3] && future && date < base) date.setFullYear(y + 1);
      if (!r.m[3] && !future && date > base) date.setFullYear(y - 1);
      return isoDate(date);
    }
  }
  r = sc.take(new RegExp(`${W}(?:(?:ate|prazo|para|pra|no|em)\\s+)*dia\\s+(\\d{1,2})${E}`));
  if (r) {
    const d = Number(r.m[1]);
    const date = new Date(base.getFullYear(), base.getMonth(), d);
    if (d >= 1 && d <= 31 && date.getDate() === d) {
      if (future && date < base) date.setMonth(date.getMonth() + 1);
      if (!future && date > base) date.setMonth(date.getMonth() - 1);
      return isoDate(date);
    }
  }
  for (const [word, dow] of WEEKDAYS) {
    r = sc.take(new RegExp(`${W}${DATE_LEAD}(?:(?:na|no|nesta|neste|essa|esse|proxima|proximo)\\s+)?${word.source}${E}`));
    if (r) {
      const delta = future ? (dow - base.getDay() + 7) % 7 : -((base.getDay() - dow + 7) % 7);
      return isoDate(addDays(base, delta));
    }
  }
  return null;
}

function takeTime(sc: Scanner): string | null {
  const r = sc.take(new RegExp(`${W}(?:(?:as|a partir das|por volta das)\\s+)?([01]?\\d|2[0-3])(?:h([0-5]\\d)?|:([0-5]\\d))(?:min)?${E}`));
  if (!r) return null;
  return `${r.m[1].padStart(2, '0')}:${r.m[2] || r.m[3] || '00'}`;
}

const NUM = `\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?`;
/** One money amount with its optional "R$" and "k"/"mil" suffix, as a capture group set. */
const AMOUNT = `(?:r\\$\\s*)?(${NUM})(?:\\s*(k|mil|reais))?`;
const amount = (n: string, suffix?: string) => {
  const v = parseMoney(n);
  return v == null ? null : suffix === 'k' || suffix === 'mil' ? v * 1000 : v;
};

/** "landing page" ≈ "Landing pages": accents, case and plural s don't matter. */
export const sameName = (a: string, b: string) => {
  const sing = (w: string) => (/(ais|eis|oes|aes|ns)$/.test(w) ? w.replace(/ais$/, 'al').replace(/eis$/, 'el').replace(/[oa]es$/, 'ao').replace(/ns$/, 'm') : w.replace(/s$/, ''));
  const k = (x: string) => foldWord(x).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(sing).join(' ');
  return k(a) === k(b) && k(a) !== '';
};

function takeMoney(sc: Scanner): number | null {
  // "R$ 1.500", "1500 reais", "1,5k", "2 mil"
  let r =
    sc.take(new RegExp(`${W}(?:(?:por|de|valor|no valor de|custou|custa)\\s+)?r\\$\\s*(${NUM})${E}`)) ||
    sc.take(new RegExp(`${W}(?:(?:por|de|valor|no valor de|custou|custa)\\s+)?(${NUM})\\s*(k|mil|reais|real|conto|contos|pila)${E}`));
  if (r) {
    const v = parseMoney(r.m[1]);
    if (v == null) return null;
    return r.m[2] === 'k' || r.m[2] === 'mil' ? v * 1000 : v;
  }
  // Otherwise the last stand-alone number (not "10%", not "2x", not part of a word).
  const last = sc.takeLast(new RegExp(`${W}(?<!\\d[-/.])(?:(?:por|valor|no valor de|custou|custa)\\s+)?(${NUM})(?![\\w%ºª°]|[-/]\\d)`));
  return last ? parseMoney(last[1]) : null;
}

function takeMethod(sc: Scanner): PaymentMethod | null {
  const r = sc.take(new RegExp(`${W}(?:(?:no|na|via|pelo|pela|em|com)\\s+)?(pix|dinheiro|especie|cartao(?: de credito| de debito)?|credito|debito|transferencia|ted|doc|boleto)${E}`));
  if (!r) return null;
  const w = r.m[1];
  if (w === 'pix') return 'pix';
  if (w === 'dinheiro' || w === 'especie') return 'dinheiro';
  if (w.startsWith('cartao') || w === 'credito' || w === 'debito') return 'cartao';
  if (w === 'transferencia' || w === 'ted' || w === 'doc') return 'transferencia';
  return 'outro';
}

function takeSaleStatus(sc: Scanner): SaleStatus | null {
  const pairs: [RegExp, SaleStatus][] = [
    [/(?:ja\s+)?(?:pago|paga|pagou|quitado|quitada|recebido|recebi)/, 'pago'],
    [/cancelad[oa]|cancelou/, 'cancelada'],
    [/(?:em\s+)?(?:negociacao|negociando|orcamento|proposta)/, 'negociacao'],
    [/aguardando(?: pagamento)?|a receber|pendente|fiado/, 'aguardando'],
    [/fechad[oa]|fechou/, 'fechada'],
  ];
  for (const [re, st] of pairs) if (sc.take(new RegExp(`${W}${re.source}${E}`))) return st;
  return null;
}

function takeFormat(sc: Scanner): IdeaFormat | null {
  // "Campanha de Natal", "Banner da promoção": the word belongs to the title too
  const named = sc.low.match(new RegExp(`${W}(campanha|banner)${E}`));
  if (named) return named[1] as IdeaFormat;
  const r = sc.take(new RegExp(`${W}(?:(?:de|em|no|formato)\\s+)?(reels?|carrossel|stories|story|banner|campanha|post)${E}`));
  if (!r) return null;
  const w = r.m[1];
  return w.startsWith('reel') ? 'reels' : w === 'stories' ? 'story' : (w as IdeaFormat);
}

function takePriority(sc: Scanner): IdeaPriority | null {
  const r = sc.take(new RegExp(`${W}(?:(?:prioridade|urgencia)\\s+)?(alta|urgente|media|baixa)(?:\\s+prioridade)?${E}`));
  if (!r) return null;
  return r.m[1] === 'urgente' ? 'alta' : (r.m[1] as IdeaPriority);
}

const PRODUCT_WORDS: [RegExp, string][] = [
  [/landing\s*pages?|\blp\b/, 'Landing Page'],
  [/(?:site\s+)?institucional/, 'Site institucional'],
  [/loja\s+virtual|e-?commerce|loja\s+online/, 'Loja virtual'],
  [/(?:site\s+)?comercial/, 'Site comercial'],
  [/redesign(?:\s+de\s+site)?/, 'Redesign de site'],
  [/video(?:\s+profissional)?/, 'Vídeo profissional'],
  [/site(?:\s+personalizado)?/, 'Site'],
];

/** Catalog product named in the line (longest name first), else a generic site word. */
function takeProduct(sc: Scanner, ctx: QuickContext): { id: string | null; name: string; catalogPrice: number | null } | null {
  const sorted = [...ctx.products].sort((a, b) => b.name.length - a.name.length);
  for (const p of sorted) if (p.name.trim().length > 1 && sc.takePhrase(p.name)) return { id: p.id, name: p.name, catalogPrice: p.promo_price ?? (p.price || null) };
  for (const [re, name] of PRODUCT_WORDS) {
    if (sc.take(new RegExp(`${W}(?:(?:um|uma|de|do|da)\\s+)?(?:${re.source})${E}`))) {
      const p = ctx.products.find((x) => foldWord(x.name) === foldWord(name));
      return p ? { id: p.id, name: p.name, catalogPrice: p.promo_price ?? (p.price || null) } : { id: null, name, catalogPrice: null };
    }
  }
  return null;
}

function takeCustomer(sc: Scanner, ctx: QuickContext) {
  const sorted = [...ctx.customers].sort((a, b) => b.company.length - a.company.length);
  for (const c of sorted) if (c.company.trim().length > 1 && sc.takePhrase(c.company)) return c;
  return null;
}

const EXPENSE_CATEGORIES: [RegExp, string][] = [
  [/hospedagem|servidor|hostinger|hostgator|vercel|netlify|locaweb|vps/, 'Hospedagem'],
  [/dominio|registro\.br|godaddy/, 'Domínios'],
  [/anuncio|ads|impulsion|trafego|patrocin/, 'Anúncios'],
  [/imposto|\bdas\b|\bmei\b|taxa|tributo/, 'Impostos'],
  [/computador|notebook|celular|camera|microfone|mouse|teclado|monitor|equipamento|tripe|luz|ring\s*light/, 'Equipamentos'],
  [/ferramenta|assinatura|figma|canva|chatgpt|claude|adobe|software|plugin|template|tema|elementor|wordpress|licenca|internet/, 'Ferramentas'],
];

/** Leftover words → a name/title: drops connector words at the edges. */
function tidy(s: string, capitalize = false): string {
  let t = s.replace(/\s+/g, ' ').trim();
  const edge = /^(?:de|do|da|dos|das|para|pra|pro|no|na|em|com|o|a|os|as|e|um|uma|cliente|empresa|por|valor|-|–|,|:|;|\.)\s+|\s+(?:de|do|da|para|pra|pro|no|na|em|com|e|por|-|–|,|:|;)$|^[-–,:;.]+|[-–,:;]+$/i;
  for (let i = 0; i < 6; i++) {
    const n = t.replace(edge, '').trim();
    if (n === t) break;
    t = n;
  }
  if (capitalize && t) t = t[0].toUpperCase() + t.slice(1);
  return t.slice(0, 160);
}

/* ---------------------------------------------------------------- parse */

export function detectKind(line: string, ws: WorkspaceId): QuickKind | null {
  const low = fold(line.normalize('NFC'));
  for (const [k, re] of KIND_WORDS) if (QUICK_KINDS[ws].includes(k) && re.test(low)) return k;
  if (ws === 'madeireira' && FORMAT_START.test(low)) return 'idea';
  return null;
}

export function parseQuick(line: string, kind: QuickKind, ctx: QuickContext): QuickResult {
  const sc = new Scanner(line);
  // the kind word itself ("venda", "gastei"…) is not part of the name
  const kindWord = KIND_WORDS.find(([k]) => k === kind);
  if (kindWord) sc.take(kindWord[1]);
  const now = ctx.now;
  const todayIso = isoDate(now);

  switch (kind) {
    case 'sale': {
      const date = takeDate(sc, now, false) || todayIso;
      const status = takeSaleStatus(sc) || 'fechada';
      const method = takeMethod(sc) || 'pix';
      const product = takeProduct(sc, ctx);
      const customer = takeCustomer(sc, ctx);
      const contact = sc.take(new RegExp(`${W}(?:contato|falar com|responsavel)\\s+([a-z]+(?:\\s+[a-z]+)?)`), 1);
      let amount = takeMoney(sc);
      let fromCatalog = false;
      if (amount == null && product?.catalogPrice) {
        amount = product.catalogPrice;
        fromCatalog = true;
      }
      const company = customer?.company || tidy(sc.rest());
      const draft: QuickDraft = {
        kind,
        company,
        customer_id: customer?.id || null,
        contact_name: contact ? tidy(contact.text, true) : customer?.contact_name || '',
        product_id: product?.id || null,
        product_name: product?.name || '',
        amount,
        amountFromCatalog: fromCatalog,
        sale_date: date,
        payment_method: method,
        status,
      };
      const missing = [!company && 'cliente', !product && 'o que foi vendido (ex.: landing page)'].filter(Boolean) as string[];
      return { draft, missing };
    }
    case 'customer': {
      const email = sc.take(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/);
      const phone = sc.take(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-\s.]?\d{4}(?!\d)/);
      const contact = sc.take(new RegExp(`${W}(?:contato|falar com|responsavel|dono|dona)\\s+([a-z]+(?:\\s+[a-z]+)?)`), 1);
      const company = tidy(sc.rest());
      const phoneDigits = phone ? phone.text.replace(/\D/g, '') : '';
      const draft: QuickDraft = {
        kind,
        company,
        contact_name: contact ? tidy(contact.text, true) : '',
        email: email ? email.text.trim() : '',
        phone: phone && phoneDigits.length >= 8 ? phone.text.trim() : '',
      };
      return { draft, missing: company ? [] : ['nome do cliente ou empresa'] };
    }
    case 'expense': {
      const date = takeDate(sc, now, false) || todayIso;
      const amount = takeMoney(sc);
      const rest = sc.rest();
      const low = fold(rest);
      const category = EXPENSE_CATEGORIES.find(([re]) => re.test(low))?.[1] || '';
      const description = tidy(rest, true);
      const draft: QuickDraft = { kind, description, category, amount, expense_date: date };
      const missing = [!description && 'descrição', !(amount && amount > 0) && 'valor'].filter(Boolean) as string[];
      return { draft, missing };
    }
    case 'project': {
      const deadline = takeDate(sc, now, true);
      const product = takeProduct(sc, ctx);
      const customer = takeCustomer(sc, ctx);
      const value = takeMoney(sc);
      const rest = tidy(sc.rest());
      const who = rest || customer?.company || '';
      const name = tidy([product?.name || (who && customer ? 'Site' : ''), who].filter(Boolean).join(' '), true);
      const draft: QuickDraft = { kind, name, customer_id: customer?.id || null, company: customer?.company || '', website_type: product?.name || '', value, deadline };
      return { draft, missing: name ? [] : ['nome do projeto'] };
    }
    case 'price': {
      // "Landing page 1500 promo 1200 manutenção 80/mês + domínio 50 - página única com formulário"
      let description = '';
      const dash = sc.low.search(/\s[-–—]\s|:\s/);
      if (dash > 0) {
        description = tidy(sc.src.slice(dash), true);
        sc.take(new RegExp(`(?<=^[\\s\\S]{${dash}})[\\s\\S]+$`));
      }
      const extras: PricingExtra[] = [];
      for (let i = 0; i < 10; i++) {
        const x = sc.take(new RegExp(`(?:\\+|${W}(?:extra|adicional|mais))\\s*([a-z][a-z /]*?)\\s+(?:de\\s+|por\\s+)?${AMOUNT}${E}`));
        if (!x) break;
        const v = amount(x.m[2], x.m[3]);
        const start = sc.low.indexOf(x.m[1], x.m.index);
        const label = tidy(sc.src.slice(start, start + x.m[1].length), true);
        if (v != null && label) extras.push({ label, value: v });
      }
      let maintenance: number | null = null;
      const mt =
        sc.take(new RegExp(`${W}(?:manutencao|mensalidade|mensal)\\s*(?:de\\s+)?${AMOUNT}(?:\\s*(?:/|por|ao)\\s*mes)?${E}`)) ||
        sc.take(new RegExp(`${W}${AMOUNT}\\s*(?:/|por|ao)\\s*mes(?:\\s+(?:de\\s+)?(?:manutencao|mensalidade))?${E}`));
      if (mt) maintenance = amount(mt.m[1], mt.m[2]);
      let price: number | null = null;
      let promo: number | null = null;
      const deFor = sc.take(new RegExp(`${W}de\\s+${AMOUNT}\\s+(?:por|sai por|fica)\\s+${AMOUNT}${E}`));
      if (deFor) {
        price = amount(deFor.m[1], deFor.m[2]);
        promo = amount(deFor.m[3], deFor.m[4]);
      } else {
        const pr = sc.take(new RegExp(`${W}(?:promo|promocao|promocional|desconto|com desconto|sai por|oferta)\\s*(?:de\\s+|por\\s+|:\\s*)?${AMOUNT}${E}`));
        if (pr) promo = amount(pr.m[1], pr.m[2]);
        price = takeMoney(sc);
      }
      let service = tidy(sc.rest(), true).replace(/\s+(?:a|por|custa|fica|preco|valor)$/i, '');
      let category = '';
      // "manutenção mensal 150": the monthly fee IS the price of a maintenance plan
      if (maintenance != null && price == null && (!service || /^(manuten|mensalidade|suporte)/.test(foldWord(service)))) {
        if (!service || /^manutencao$/.test(foldWord(service))) service = 'Manutenção mensal';
        price = maintenance;
        maintenance = null;
        category = 'Manutenção';
      }
      const existing = service ? ctx.pricing?.find((e) => sameName(e.service, service)) : undefined;
      if (existing) service = existing.service;
      category = existing?.category || category || (service ? serviceCategory(service) : '');
      const productIds = service ? ctx.products.filter((p) => sameName(p.name, service)).map((p) => p.id) : [];
      const draft: QuickDraft = { kind, service, category, description, price, promo_price: promo, maintenance_fee: maintenance, extras, existingId: existing?.id || null, productIds };
      const missing: string[] = [];
      if (!service) missing.push('nome do serviço');
      const basePrice = price ?? existing?.price ?? null;
      if (!existing && price == null) missing.push('preço');
      if (existing && price == null && promo == null && maintenance == null && !extras.length && !description) missing.push('o que mudar (preço, promo, manutenção…)');
      if (promo != null && basePrice != null && basePrice > 0 && promo >= basePrice) missing.push('promoção precisa ser menor que o preço');
      return { draft, missing };
    }
    case 'idea': {
      const due = takeDate(sc, now, true);
      const format = takeFormat(sc) || 'post';
      const priority = takePriority(sc) || 'media';
      const title = tidy(sc.rest(), true);
      return { draft: { kind, title, format, priority, due_date: due }, missing: title ? [] : ['título'] };
    }
    case 'post': {
      const time = takeTime(sc);
      const date = takeDate(sc, now, true) || todayIso;
      const title = tidy(sc.rest(), true);
      return { draft: { kind, title, date, time: time || '10:00', timeGiven: !!time }, missing: title ? [] : ['título'] };
    }
    case 'note': {
      const date = takeDate(sc, now, true) || todayIso;
      const title = tidy(sc.rest(), true);
      return { draft: { kind, title, note_date: date }, missing: title ? [] : ['título'] };
    }
  }
}

/** Splits pasted text into lines worth reading. */
export const quickLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
    .slice(0, 50);
