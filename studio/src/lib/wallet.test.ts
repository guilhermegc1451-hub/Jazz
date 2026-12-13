import { describe, expect, it } from 'vitest';
import { lastMonthsProfit, pctChange, periodRange, periodSeries, profitIn, summaryText, todaySales, dueLeads } from './wallet';
import type { Expense, Lead, Payment, Sale } from './types';

const now = new Date(2026, 11, 13, 15, 30);
const base = { workspace_id: 'personal' as const, created_at: '2026-12-01T10:00:00', updated_at: '2026-12-01T10:00:00' };
const sale = (id: string, p: Partial<Sale>): Sale => ({
  ...base,
  id,
  customer_id: null,
  company: 'Padaria',
  contact_name: '',
  product_id: null,
  product_name: 'Landing page',
  amount: 50000,
  sale_date: '2026-12-12',
  payment_method: 'pix',
  status: 'fechada',
  notes: '',
  ...p,
});
const pay = (id: string, sale_id: string, amount: number, paid_at: string): Payment => ({ ...base, id, sale_id, amount, paid_at, method: 'pix', notes: '' });
const exp = (id: string, amount: number, expense_date: string): Expense => ({ ...base, id, description: 'x', category: '', amount, expense_date, notes: '' });

describe('pctChange', () => {
  it('compares against the previous value', () => {
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(-50, 100)).toBe(-150);
  });
  it('never divides by zero', () => {
    expect(pctChange(0, 0)).toBe(0);
    expect(pctChange(5, 0)).toBe(100);
    // from nothing to a loss is a fall, not a rise
    expect(pctChange(-5, 0)).toBe(-100);
  });
});

describe('periodRange', () => {
  it('counts today as the last day and the previous period right before it', () => {
    expect(periodRange(7, now)).toEqual({ from: '2026-12-07', to: '2026-12-13', prevFrom: '2026-11-30', prevTo: '2026-12-06' });
    expect(periodRange(1, now)).toEqual({ from: '2026-12-13', to: '2026-12-13', prevFrom: '2026-12-12', prevTo: '2026-12-12' });
  });
});

describe('profitIn', () => {
  it('is money received minus expenses, ignoring cancelled sales', () => {
    const sales = [sale('a', {}), sale('b', { status: 'cancelada' })];
    const payments = [pay('p1', 'a', 10000, '2026-12-12'), pay('p2', 'b', 9999, '2026-12-12')];
    const r = profitIn(payments, sales, [exp('e1', 3000, '2026-12-12'), exp('e2', 500, '2026-11-01')], '2026-12-07', '2026-12-13');
    expect(r).toEqual({ revenue: 10000, profit: 7000, count: 1, closedTotal: 50000 });
  });
});

describe('periodSeries', () => {
  it('uses one point per month above 31 days', () => {
    const s = periodSeries(180, now, [], [], []);
    expect(s.labels).toEqual(['Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']);
    expect(s.profit).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it('uses one point per day up to 31 days', () => {
    const s = periodSeries(7, now, [pay('p', 'a', 10000, '2026-12-12')], [sale('a', {})], [exp('e', 2500, '2026-12-13')]);
    expect(s.labels).toEqual(['7/12', '8/12', '9/12', '10/12', '11/12', '12/12', '13/12']);
    expect(s.revenue[5]).toBe(10000);
    expect(s.profit[6]).toBe(-2500);
  });
  it('draws today as a line from midnight to now', () => {
    const s = periodSeries(1, now, [pay('p', 'a', 10000, '2026-12-13')], [sale('a', {})], []);
    expect(s.labels).toEqual(['00h', 'Agora']);
    expect(s.revenue).toEqual([0, 10000]);
  });
});

describe('lastMonthsProfit', () => {
  it('ends on the current month', () => {
    const m = lastMonthsProfit(6, now, [pay('p', 'a', 10000, '2026-11-05')], [sale('a', {})], []);
    expect(m.map((x) => x.label)).toEqual(['Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']);
    expect(m[4].value).toBe(10000);
    expect(m[5].current).toBe(true);
    expect(m[4].current).toBe(false);
  });
});

describe('todaySales', () => {
  const sales = [
    sale('t', { sale_date: '2026-12-13', amount: 50000, created_at: '2026-12-13T10:20:00' }),
    sale('c', { sale_date: '2026-12-13', amount: 90000, status: 'cancelada', created_at: '2026-12-13T09:00:00' }),
    sale('n', { sale_date: '2026-12-13', amount: 70000, status: 'negociacao', created_at: '2026-12-13T09:00:00' }),
    sale('y', { sale_date: '2026-12-12', amount: 25000, created_at: '2026-12-12T20:00:00' }),
  ];
  it('adds up today and yesterday, leaving out cancelled and negotiating sales', () => {
    const r = todaySales(sales, now);
    expect(r.total).toBe(50000);
    expect(r.count).toBe(1);
    expect(r.yTotal).toBe(25000);
    expect(r.today.map((s) => s.id)).toEqual(['t']);
  });
  it('accumulates by the hour the sale was registered, up to now', () => {
    const r = todaySales(sales, now);
    expect(r.hourly.length).toBe(16);
    expect(r.hourly[9]).toBe(0);
    expect(r.hourly[10]).toBe(50000);
    expect(r.hourly[15]).toBe(50000);
    expect(r.yHourly.length).toBe(24);
    expect(r.yHourly[20]).toBe(25000);
  });
});

describe('summaryText', () => {
  it('writes the period summary to paste on WhatsApp', () => {
    const t = summaryText('últimos 7 dias', { revenue: 50000, profit: 40000, count: 2, closedTotal: 100000 }, { best: ['Landing page', 2], openLeads: 3 });
    expect(t.split('\n')).toEqual([
      'JAZZBIT · Resumo (últimos 7 dias)',
      'Vendas: 2',
      'Receita: R$ 500,00',
      'Lucro: R$ 400,00',
      'Ticket médio: R$ 500,00',
      'Serviço mais vendido: Landing page (2)',
      'Leads em aberto: 3',
    ]);
  });
});

describe('dueLeads', () => {
  const lead = (id: string, stage: string, next_contact: string | null) => ({ id, stage, next_contact }) as unknown as Lead;
  it('lists open leads whose next contact is today or late, oldest first', () => {
    const leads = [
      lead('a', 'prospeccao', '2026-12-13'),
      lead('b', 'proposta', '2026-12-10'),
      lead('c', 'contato', '2026-12-14'),
      lead('d', 'fechado', '2026-12-01'),
      lead('e', 'perdido', '2026-12-01'),
      lead('f', 'contato', null),
    ];
    expect(dueLeads(leads, '2026-12-13').map((l) => l.id)).toEqual(['b', 'a']);
  });
});
