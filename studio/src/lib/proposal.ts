import { addDays, fmtDate, isoDate, money } from './format';
import type { PricingEntry } from './types';

/**
 * Proposta em 3 etapas: the same service offered three times while negotiating.
 * Inicial is the table price; Intermediária and Final come down from it. Each stage
 * has its own message, written from a template the user can rewrite and keep.
 * Templates live in this browser (localStorage): nothing is added to the database.
 */
export const STAGES = [
  { id: 'inicial', label: 'Inicial', hint: 'Primeiro contato · preço da tabela' },
  { id: 'media', label: 'Intermediária', hint: 'Se o cliente pedir desconto' },
  { id: 'final', label: 'Final', hint: 'Última oferta para fechar' },
] as const;
export type StageId = (typeof STAGES)[number]['id'];

export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: 'cliente', label: 'nome do cliente' },
  { key: 'servico', label: 'serviço' },
  { key: 'preco', label: 'preço desta etapa' },
  { key: 'preco_normal', label: 'preço da tabela' },
  { key: 'economia', label: 'quanto o cliente economiza' },
  { key: 'descricao', label: 'descrição do serviço' },
  { key: 'manutencao', label: 'linha da manutenção' },
  { key: 'adicionais', label: 'linhas dos adicionais' },
  { key: 'validade', label: 'data limite da oferta' },
];

export const DEFAULT_TEMPLATES: Record<StageId, string> = {
  inicial: `Olá, {cliente}! Tudo bem?

Segue o orçamento para *{servico}*:
{descricao}

Investimento: *{preco}*
{manutencao}
{adicionais}

Qualquer dúvida é só me chamar. Quando quiser, já começamos!`,
  media: `Oi, {cliente}! Revi o orçamento e consegui uma condição melhor para *{servico}*:

De {preco_normal} por *{preco}*. Você economiza {economia}.
{manutencao}

Se fizer sentido, já reservo um espaço na minha agenda para o seu projeto.`,
  final: `{cliente}, essa é a minha melhor condição para *{servico}*:

*{preco}* à vista, {economia} a menos que o valor normal.
{manutencao}

Consigo manter esse valor até {validade}. Vamos fechar?`,
};

export const DEFAULT_PCTS: Record<StageId, number> = { inicial: 0, media: 10, final: 20 };

const KEY = 'ideal-studio:proposta';
export interface ProposalPrefs {
  templates: Record<StageId, string>;
  pcts: Record<StageId, number>;
  validDays: number;
}
export function loadPrefs(): ProposalPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      templates: { ...DEFAULT_TEMPLATES, ...(raw.templates || {}) },
      pcts: { ...DEFAULT_PCTS, ...(raw.pcts || {}) },
      validDays: Number.isFinite(raw.validDays) ? raw.validDays : 3,
    };
  } catch {
    return { templates: { ...DEFAULT_TEMPLATES }, pcts: { ...DEFAULT_PCTS }, validDays: 3 };
  }
}
export function savePrefs(p: ProposalPrefs) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

/** Rounds a price to a friendly figure: whole R$ 10 from R$ 200 up, whole reais below. */
export function friendly(cents: number) {
  const step = cents >= 20000 ? 1000 : 100;
  return Math.max(0, Math.round(cents / step) * step);
}

/**
 * Starting prices for the three stages. With a promotional price in the table, the
 * promo is the floor (Final) and Intermediária sits halfway; otherwise the saved
 * percentages are applied to the table price.
 */
export function suggestPrices(e: PricingEntry, pcts: Record<StageId, number>): Record<StageId, number> {
  const base = e.price;
  if (e.promo_price != null && e.promo_price < base) {
    return { inicial: base, media: friendly((base + e.promo_price) / 2), final: e.promo_price };
  }
  return {
    inicial: friendly(base * (1 - pcts.inicial / 100)),
    media: friendly(base * (1 - pcts.media / 100)),
    final: friendly(base * (1 - pcts.final / 100)),
  };
}

export interface RenderCtx {
  entry: PricingEntry;
  price: number;
  client: string;
  validDays: number;
}

export function values(c: RenderCtx): Record<string, string> {
  const e = c.entry;
  const save = Math.max(0, e.price - c.price);
  return {
    cliente: c.client.trim(),
    servico: e.service,
    preco: money(c.price),
    preco_normal: money(e.price),
    economia: money(save),
    descricao: e.description.trim(),
    manutencao: e.maintenance_fee ? `Manutenção mensal: ${money(e.maintenance_fee)}` : '',
    adicionais: e.extras.map((x) => `${x.label}: ${money(x.value)}`).join('\n'),
    validade: fmtDate(isoDate(addDays(new Date(), c.validDays))).slice(0, 5),
  };
}

/**
 * Fills a template. A line that held only empty fields disappears, and an empty
 * {cliente} takes its comma with it ("Olá, {cliente}!" → "Olá!").
 */
export function render(template: string, c: RenderCtx): string {
  const v = values(c);
  const lines = template.split('\n').flatMap((line) => {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => k in v);
    if (keys.length && keys.every((k) => !v[k]) && !line.replace(/\{\w+\}/g, '').trim()) return [];
    let out = line.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? v[k] : m));
    if (!v.cliente) out = out.replace(/,\s*(?=[!.?])/g, '').replace(/^\s*,\s*/, '');
    return [out];
  });
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s+|\s+$/g, '')
    .replace(/^([a-zà-ú])/, (m) => m.toUpperCase());
}

/**
 * Turns an edited message back into a template, so a rewrite done for one client
 * works for every service: the concrete values (name, prices, dates…) become
 * fields again. Longer values first, so "R$ 1.500,00" is not split by "R$ 150,00".
 */
export function toTemplate(text: string, c: RenderCtx): string {
  const v = values(c);
  const order = ['adicionais', 'descricao', 'manutencao', 'servico', 'cliente', 'preco', 'preco_normal', 'economia', 'validade'];
  const pairs = order
    .map((k) => [k, v[k]] as const)
    // zero savings is not worth a field; when the stage price is the table price, {preco} wins
    .filter(([k, val]) => val && !(k === 'economia' && val === money(0)) && !(k === 'preco_normal' && val === v.preco))
    .sort((a, b) => b[1].length - a[1].length);
  let out = text;
  const marks: string[] = [];
  for (const [k, val] of pairs) {
    // whole words only: a client called "Sol" must not turn "Solução" into a field
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s\u00a0]+/g, '[\\s\\u00a0]+')}(?![\\p{L}\\p{N}])`, 'gu');
    if (!re.test(out)) continue;
    marks.push(k);
    re.lastIndex = 0;
    out = out.replace(re, `\u0000${marks.length - 1}\u0000`);
  }
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => `{${marks[Number(i)]}}`);
}

/** wa.me link: to the customer's phone when we have a usable Brazilian number, else the share picker. */
export function whatsappLink(text: string, phone?: string) {
  let d = (phone || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  const to = d.length >= 12 && d.length <= 13 ? d : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
