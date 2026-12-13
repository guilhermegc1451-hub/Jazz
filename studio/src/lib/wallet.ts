import { addDays, isoDate, money } from './format';
import { OWED_STATUSES } from './finance';
import type { Expense, Lead, Payment, Sale } from './types';

/**
 * Minha carteira: profit is money received (payments) minus expenses, the same
 * "Resultado estimado" the dashboard already shows, so the numbers always agree.
 */

export type Period = 1 | 7 | 30 | 90 | 180 | 365;
export const PERIODS: { days: Period; label: string; long: string }[] = [
  { days: 1, label: 'Hoje', long: 'hoje' },
  { days: 7, label: '7 dias', long: 'últimos 7 dias' },
  { days: 30, label: '1 mês', long: 'último mês' },
  { days: 90, label: '3 meses', long: 'últimos 3 meses' },
  { days: 180, label: '6 meses', long: 'últimos 6 meses' },
  { days: 365, label: '1 ano', long: 'último ano' },
];

const MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function pctChange(a: number, b: number): number {
  return b ? Math.round(((a - b) / Math.abs(b)) * 100) : Math.sign(a) * 100;
}

export function periodRange(days: Period, now: Date) {
  const start = addDays(now, -(days - 1));
  return { from: isoDate(start), to: isoDate(now), prevFrom: isoDate(addDays(start, -days)), prevTo: isoDate(addDays(start, -1)) };
}

export interface Money {
  revenue: number;
  profit: number;
  count: number;
  closedTotal: number;
}

const within = (d: string, from: string, to: string) => {
  const x = d.slice(0, 10);
  return x >= from && x <= to;
};

export function profitIn(payments: Payment[], sales: Sale[], expenses: Expense[], from: string, to: string): Money {
  const cancelled = new Set(sales.filter((s) => s.status === 'cancelada').map((s) => s.id));
  const revenue = payments.filter((p) => !cancelled.has(p.sale_id) && within(p.paid_at, from, to)).reduce((a, p) => a + p.amount, 0);
  const spent = expenses.filter((e) => within(e.expense_date, from, to)).reduce((a, e) => a + e.amount, 0);
  const closed = sales.filter((s) => OWED_STATUSES.has(s.status) && within(s.sale_date, from, to));
  return { revenue, profit: revenue - spent, count: closed.length, closedTotal: closed.reduce((a, s) => a + s.amount, 0) };
}

const monthBounds = (now: Date, back: number) => {
  const a = new Date(now.getFullYear(), now.getMonth() - back, 1);
  const b = new Date(now.getFullYear(), now.getMonth() - back + 1, 0);
  return { a, from: isoDate(a), to: isoDate(b) };
};

export function periodSeries(days: Period, now: Date, payments: Payment[], sales: Sale[], expenses: Expense[]) {
  const labels: string[] = [];
  const revenue: number[] = [];
  const profit: number[] = [];
  if (days === 1) {
    const t = profitIn(payments, sales, expenses, isoDate(now), isoDate(now));
    return { labels: ['00h', 'Agora'], revenue: [0, t.revenue], profit: [0, t.profit] };
  }
  if (days <= 31) {
    for (let i = days - 1; i >= 0; i--) {
      const d = addDays(now, -i);
      const k = isoDate(d);
      const t = profitIn(payments, sales, expenses, k, k);
      labels.push(`${d.getDate()}/${d.getMonth() + 1}`);
      revenue.push(t.revenue);
      profit.push(t.profit);
    }
  } else {
    for (let i = Math.round(days / 30) - 1; i >= 0; i--) {
      const m = monthBounds(now, i);
      const t = profitIn(payments, sales, expenses, m.from, m.to);
      labels.push(MES[m.a.getMonth()]);
      revenue.push(t.revenue);
      profit.push(t.profit);
    }
  }
  return { labels, revenue, profit };
}

export function lastMonthsProfit(n: number, now: Date, payments: Payment[], sales: Sale[], expenses: Expense[]) {
  const out: { label: string; value: number; current: boolean }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = monthBounds(now, i);
    out.push({ label: MES[m.a.getMonth()], value: profitIn(payments, sales, expenses, m.from, m.to).profit, current: i === 0 });
  }
  return out;
}

/** Sales that count as sold today: everything but cancelled deals and open negotiations. */
const counts = (s: Sale) => s.status !== 'cancelada' && s.status !== 'negociacao';

function cumulative(list: Sale[]): number[] {
  const a = Array<number>(24).fill(0);
  for (const s of list) a[new Date(s.created_at).getHours()] += s.amount;
  for (let i = 1; i < 24; i++) a[i] += a[i - 1];
  return a;
}

export function todaySales(sales: Sale[], now: Date) {
  const t = isoDate(now);
  const y = isoDate(addDays(now, -1));
  const today = sales.filter((s) => counts(s) && s.sale_date === t).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const yesterday = sales.filter((s) => counts(s) && s.sale_date === y);
  return {
    total: today.reduce((a, s) => a + s.amount, 0),
    count: today.length,
    yTotal: yesterday.reduce((a, s) => a + s.amount, 0),
    today,
    hourly: cumulative(today).slice(0, now.getHours() + 1),
    yHourly: cumulative(yesterday),
  };
}

export function summaryText(label: string, r: Money, extra: { best?: [string, number]; openLeads: number }): string {
  return [
    `JAZZBIT · Resumo (${label})`,
    `Vendas: ${r.count}`,
    `Receita: ${money(r.revenue)}`,
    `Lucro: ${money(r.profit)}`,
    `Ticket médio: ${money(r.count ? Math.round(r.closedTotal / r.count) : 0)}`,
    ...(extra.best ? [`Serviço mais vendido: ${extra.best[0]} (${extra.best[1]})`] : []),
    `Leads em aberto: ${extra.openLeads}`,
  ].join('\n');
}

/** Open leads (not closed, not lost) whose next contact is today or already late, oldest first. */
export function dueLeads<L extends Pick<Lead, 'stage' | 'next_contact'>>(leads: L[], today: string): L[] {
  return leads
    .filter((l) => l.stage !== 'fechado' && l.stage !== 'perdido' && !!l.next_contact && l.next_contact <= today)
    .sort((a, b) => a.next_contact!.localeCompare(b.next_contact!));
}
