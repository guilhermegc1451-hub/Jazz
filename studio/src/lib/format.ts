import { getPrefs } from './prefs';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlCompact = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });

/** Money is stored as integer cents everywhere. */
export function money(cents: number | null | undefined): string {
  return brl.format((cents ?? 0) / 100);
}
export function moneyCompact(cents: number): string {
  return Math.abs(cents) >= 1_000_000 ? brlCompact.format(cents / 100) : money(cents);
}

/** Parses "1.234,56", "1234.56", "R$ 1.234" → cents. Returns null when invalid. */
export function parseMoney(input: string): number | null {
  const s = input.replace(/[^\d,.-]/g, '').trim();
  if (!s) return null;
  let normalized = s;
  if (s.includes(',')) normalized = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) normalized = s.replace(/\./g, '');
  else if (/^\d{1,3}\.\d{3}$/.test(s)) normalized = s.replace('.', '');
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}
export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return '';
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const pad = (n: number) => String(n).padStart(2, '0');
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function isoDateTime(d: Date): string {
  return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const today = () => isoDate(new Date());

/** Parse "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" as LOCAL time. */
export function parseLocal(s: string): Date {
  const [d, t] = s.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = (t || '00:00').split(':').map(Number);
  return new Date(y, (m || 1) - 1, day || 1, hh || 0, mm || 0);
}
export function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseLocal(b).getTime() - parseLocal(a).getTime()) / 86_400_000);
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  const d = parseLocal(s);
  if (getPrefs().dateFormat === 'long') return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
  return d.toLocaleDateString('pt-BR');
}
export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return '—';
  const d = parseLocal(s);
  return `${fmtDate(s)} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fmtTime(s: string): string {
  const d = parseLocal(s);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fmtRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `há ${d} d`;
  return new Date(iso).toLocaleDateString('pt-BR');
}
export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
export function matches(q: string, ...fields: (string | null | undefined)[]): boolean {
  if (!q.trim()) return true;
  const n = normalize(q.trim());
  return fields.some((f) => f && normalize(f).includes(n));
}

export interface DateRange {
  from: string | null;
  to: string | null;
}
export function inRange(date: string | null | undefined, r: DateRange): boolean {
  if (!date) return !r.from && !r.to;
  const d = date.slice(0, 10);
  if (r.from && d < r.from) return false;
  if (r.to && d > r.to) return false;
  return true;
}
