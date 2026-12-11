import type { Customer, Lead, LeadStage, NewRow, Sale } from './types';

/** Columns of the board, in order. "Perdido" is a filter, not a column. */
export const BOARD_STAGES: LeadStage[] = ['prospeccao', 'whatsapp', 'proposta', 'fechado'];

export const STAGE_LABEL: Record<LeadStage, string> = {
  prospeccao: 'Prospecção',
  whatsapp: 'Contato WhatsApp',
  proposta: 'Proposta',
  fechado: 'Fechado',
  perdido: 'Perdido',
};

export function funnelStats(leads: Lead[]) {
  const byStage = Object.fromEntries(Object.keys(STAGE_LABEL).map((s) => [s, { count: 0, total: 0 }])) as Record<LeadStage, { count: number; total: number }>;
  for (const l of leads) {
    byStage[l.stage].count++;
    byStage[l.stage].total += l.value || 0;
  }
  return { byStage, conversion: leads.length ? byStage.fechado.count / leads.length : null };
}

export function daysInStage(l: Lead, today: Date): number {
  const since = Date.parse(l.stage_changed_at || l.created_at);
  return Math.max(0, Math.floor((today.getTime() - since) / 86_400_000));
}

/** Sort key for a card dropped between two neighbours. */
export function positionBetween(before?: number, after?: number): number {
  if (before == null && after == null) return 1000;
  if (before == null) return after! - 1000;
  if (after == null) return before + 1000;
  return (before + after) / 2;
}

const digits = (p: string) => {
  const d = (p || '').replace(/\D/g, '');
  return d.length >= 12 && d.startsWith('55') ? d.slice(2) : d;
};
const norm = (s: string) =>
  (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** The customer this lead already is: same phone (≥ 10 digits) or same name. */
export function matchCustomer(customers: Customer[], l: Pick<Lead, 'phone' | 'company' | 'name'>): Customer | null {
  const phone = digits(l.phone);
  if (phone.length >= 10) {
    const byPhone = customers.find((c) => digits(c.phone) === phone);
    if (byPhone) return byPhone;
  }
  const names = [norm(l.company), norm(l.name)].filter(Boolean);
  if (!names.length) return null;
  return customers.find((c) => names.some((n) => n === norm(c.company) || n === norm(c.contact_name))) ?? null;
}

export interface CloseInput {
  lead: Lead;
  customers: Customer[];
  /** cents */
  amount: number;
  productId: string | null;
  productName: string;
  /** YYYY-MM-DD */
  today: string;
  /** The person said the matching customer is someone else: register a new one. */
  newCustomer?: boolean;
}
export interface CloseIO {
  createCustomer(r: NewRow<Customer>): Promise<Customer>;
  createSale(r: NewRow<Sale>): Promise<Sale>;
  updateLead(id: string, p: Partial<NewRow<Lead>>): Promise<unknown>;
}
export type CloseResult =
  | { ok: true; customerCreated: boolean }
  | { ok: false; step: 'customer' | 'sale' | 'lead'; customerCreated: boolean; message: string };

/**
 * Closing a lead: customer (reused when it already exists) → closed sale → lead.
 * Stops at the first failure and says which step failed, so nothing is half-made silently.
 */
export async function closeLeadFlow(input: CloseInput, io: CloseIO): Promise<CloseResult> {
  const { lead } = input;
  let customer = input.newCustomer ? null : matchCustomer(input.customers, lead);
  let customerCreated = false;
  const fail = (step: 'customer' | 'sale' | 'lead', e: unknown): CloseResult => ({ ok: false, step, customerCreated, message: (e as Error)?.message || String(e) });
  if (!customer) {
    try {
      customer = await io.createCustomer({
        company: lead.company.trim() || lead.name.trim(),
        contact_name: lead.company.trim() ? lead.name.trim() : '',
        email: '',
        phone: lead.phone,
        document: '',
        city: '',
        notes: lead.notes,
      });
      customerCreated = true;
    } catch (e) {
      return fail('customer', e);
    }
  }
  let sale: Sale;
  try {
    sale = await io.createSale({
      customer_id: customer.id,
      company: customer.company,
      contact_name: customer.contact_name,
      product_id: input.productId,
      product_name: input.productName,
      amount: input.amount,
      sale_date: input.today,
      payment_method: 'pix',
      status: 'fechada',
      notes: '',
    });
  } catch (e) {
    return fail('sale', e);
  }
  const now = new Date().toISOString();
  try {
    await io.updateLead(lead.id, { stage: 'fechado', customer_id: customer.id, sale_id: sale.id, closed_at: now, stage_changed_at: now });
  } catch (e) {
    return fail('lead', e);
  }
  return { ok: true, customerCreated };
}
