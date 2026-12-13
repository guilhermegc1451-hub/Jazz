import type { WorkspaceSettings } from './types';

/** Jazzbit settings (área Pessoal), kept in workspace_settings.data. */
export interface JazzSettings {
  /** R$ per US$ */
  usd: number;
  /** R$ per € */
  eur: number;
  /** WhatsApp approach message; {empresa}, {cidade} and {nome} are filled in */
  approach: string;
  /** cents; 0 = no goal */
  monthGoal: number;
}

export const DEFAULT_SETTINGS: JazzSettings = {
  usd: 5.4,
  eur: 5.9,
  approach:
    'Olá, tudo bem? Aqui é o {nome}, da JAZZBIT. Vi a {empresa} aqui em {cidade} e notei que vocês ainda não têm um site. Faço sites profissionais e posso te mostrar uma prévia sem compromisso. Posso te mandar?',
  monthGoal: 0,
};

const positive = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d);

export function readSettings(rows: WorkspaceSettings[]): JazzSettings {
  const d = (rows[0]?.data ?? {}) as Partial<Record<keyof JazzSettings, unknown>>;
  return {
    usd: positive(d.usd, DEFAULT_SETTINGS.usd),
    eur: positive(d.eur, DEFAULT_SETTINGS.eur),
    approach: typeof d.approach === 'string' && d.approach.trim() ? d.approach : DEFAULT_SETTINGS.approach,
    monthGoal: typeof d.monthGoal === 'number' && Number.isInteger(d.monthGoal) && d.monthGoal >= 0 ? d.monthGoal : 0,
  };
}

export type Currency = 'BRL' | 'USD' | 'EUR';
export const CURRENCIES: Currency[] = ['BRL', 'USD', 'EUR'];

/** Display-only conversion of a value in reais (cents) to the chosen currency (cents). */
export function convert(cents: number, cur: Currency, s: Pick<JazzSettings, 'usd' | 'eur'>): number {
  if (cur === 'USD') return Math.round(cents / s.usd);
  if (cur === 'EUR') return Math.round(cents / s.eur);
  return cents;
}

const FMT: Record<Currency, Intl.NumberFormat> = {
  BRL: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }),
  USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }),
  EUR: new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }),
};
export function fmtCurrency(cents: number, cur: Currency, s: Pick<JazzSettings, 'usd' | 'eur'>): string {
  return FMT[cur].format(convert(cents, cur, s) / 100);
}

export type Country = 'br' | 'us' | 'pt';

/** International digits for wa.me: first number only, country code added when missing. */
export function normPhone(phone: string, country: Country): string {
  if (!phone) return '';
  const raw = String(phone).split(/[;,/]/)[0];
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (raw.trim().startsWith('+')) return d;
  if (country === 'us') return d.length === 10 ? `1${d}` : d;
  if (country === 'pt') return d.length === 9 ? `351${d}` : d;
  d = d.replace(/^0+/, '');
  if (d.startsWith('55') && d.length >= 12) return d;
  return `55${d}`;
}

export function approachText(tpl: string, v: { empresa: string; cidade: string; nome: string }): string {
  return tpl
    .replace(/\{empresa\}/g, v.empresa.trim() || 'sua empresa')
    .replace(/\{cidade\}/g, v.cidade.trim() || 'sua cidade')
    .replace(/\{nome\}/g, v.nome.trim());
}

export function approachLink(phone: string, country: Country, text: string): string | null {
  const n = normPhone(phone, country);
  const local = n.replace(/^(55|351|1)/, '');
  if (local.length < 8 || n.length < 10) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

/** The WhatsApp text for a lead: the cold approach while it is in Prospecção, a plain greeting after that. */
export function leadMessage(lead: { name: string; company: string; city?: string; stage: string }, tpl: string, nome: string): string {
  if (lead.stage === 'prospeccao') return approachText(tpl, { empresa: lead.company || lead.name, cidade: lead.city ?? '', nome });
  return `Olá, ${lead.name.trim().split(/\s+/)[0] || ''}!`;
}
