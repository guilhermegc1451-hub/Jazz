import { inRange, type DateRange } from './format';
import type { Payment, Sale } from './types';

/** Statuses where the deal is closed and money is owed. */
export const OWED_STATUSES = new Set(['fechada', 'aguardando', 'pago']);

export function paidBySale(payments: Payment[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of payments) m.set(p.sale_id, (m.get(p.sale_id) || 0) + p.amount);
  return m;
}

export interface SaleFinance {
  received: number;
  pending: number;
}
export function saleFinance(sale: Sale, paid: Map<string, number>): SaleFinance {
  if (sale.status === 'cancelada') return { received: 0, pending: 0 };
  const received = paid.get(sale.id) || 0;
  const pending = OWED_STATUSES.has(sale.status) ? Math.max(0, sale.amount - received) : 0;
  return { received, pending };
}

/**
 * Financial summary. Received revenue only counts confirmed payments (by payment date);
 * pending amounts are kept separately (by sale date). Negotiations are not revenue.
 */
export function summarize(sales: Sale[], payments: Payment[], range: DateRange) {
  const paid = paidBySale(payments);
  const cancelled = new Set(sales.filter((s) => s.status === 'cancelada').map((s) => s.id));
  const received = payments.filter((p) => !cancelled.has(p.sale_id) && inRange(p.paid_at, range)).reduce((a, p) => a + p.amount, 0);
  const inPeriod = sales.filter((s) => inRange(s.sale_date, range));
  const closed = inPeriod.filter((s) => OWED_STATUSES.has(s.status));
  const pending = closed.reduce((a, s) => a + saleFinance(s, paid).pending, 0);
  const negotiating = inPeriod.filter((s) => s.status === 'negociacao');
  const closedTotal = closed.reduce((a, s) => a + s.amount, 0);
  return {
    received,
    pending,
    closedCount: closed.length,
    closedTotal,
    avgTicket: closed.length ? Math.round(closedTotal / closed.length) : 0,
    pendingCount: closed.filter((s) => saleFinance(s, paid).pending > 0).length,
    negotiatingCount: negotiating.length,
    negotiatingTotal: negotiating.reduce((a, s) => a + s.amount, 0),
    paid,
  };
}
