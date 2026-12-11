import { describe, expect, it, vi } from 'vitest';
import { closeLeadFlow, daysInStage, funnelStats, matchCustomer, positionBetween } from './leads';
import type { Customer, Lead, Sale } from './types';

const base = { workspace_id: 'personal' as const, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
const lead = (p: Partial<Lead> = {}): Lead => ({
  ...base,
  id: p.id ?? 'l1',
  name: 'Padaria Teste',
  company: '',
  phone: '',
  source: '',
  product_id: null,
  value: 0,
  notes: '',
  stage: 'prospeccao',
  position: 1000,
  stage_changed_at: '2026-12-01T10:00:00Z',
  customer_id: null,
  sale_id: null,
  closed_at: null,
  ...p,
});
const customer = (p: Partial<Customer>): Customer => ({ ...base, id: 'c1', company: '', contact_name: '', email: '', phone: '', document: '', city: '', notes: '', ...p });

describe('funnelStats', () => {
  it('counts and sums each stage and computes conversion over all leads', () => {
    const s = funnelStats([lead({ id: 'a', value: 100 }), lead({ id: 'b', value: 200 }), lead({ id: 'c', value: 500, stage: 'fechado' })]);
    expect(s.byStage.prospeccao).toEqual({ count: 2, total: 300 });
    expect(s.byStage.fechado).toEqual({ count: 1, total: 500 });
    expect(s.byStage.whatsapp).toEqual({ count: 0, total: 0 });
    expect(s.conversion).toBeCloseTo(1 / 3);
  });
  it('has no conversion without leads', () => {
    expect(funnelStats([]).conversion).toBeNull();
  });
});

describe('daysInStage', () => {
  it('counts whole days since the stage changed', () => {
    expect(daysInStage(lead({ stage_changed_at: '2026-12-01T10:00:00Z' }), new Date('2026-12-04T09:00:00Z'))).toBe(2);
    expect(daysInStage(lead({ stage_changed_at: '2026-12-01T10:00:00Z' }), new Date('2026-12-01T12:00:00Z'))).toBe(0);
  });
});

describe('positionBetween', () => {
  it('places between, after, before, or alone', () => {
    expect(positionBetween(1000, 2000)).toBe(1500);
    expect(positionBetween(undefined, undefined)).toBe(1000);
    expect(positionBetween(3000)).toBe(4000);
    expect(positionBetween(undefined, 500)).toBe(-500);
  });
});

describe('matchCustomer', () => {
  it('matches by phone digits', () => {
    const c = customer({ id: 'x', phone: '11988887777' });
    expect(matchCustomer([c], { phone: '(11) 98888-7777', company: '', name: 'Outro nome' })).toBe(c);
  });
  it('matches by phone with country code', () => {
    const c = customer({ id: 'x', phone: '(11) 98888-7777' });
    expect(matchCustomer([c], { phone: '+55 11 98888-7777', company: '', name: '' })).toBe(c);
  });
  it('matches by normalized company or contact name', () => {
    const c = customer({ id: 'y', company: 'padaria sao joao ' });
    expect(matchCustomer([c], { phone: '', company: 'Padaria São  João', name: 'Ana' })).toBe(c);
    const d = customer({ id: 'z', contact_name: 'Ana Souza' });
    expect(matchCustomer([d], { phone: '', company: '', name: 'ana souza' })).toBe(d);
  });
  it('does not match short phones or different names', () => {
    const c = customer({ id: 'x', phone: '98887777', company: 'Mercado' });
    expect(matchCustomer([c], { phone: '98887777', company: '', name: 'Padaria' })).toBeNull();
  });
});

describe('closeLeadFlow', () => {
  const input = (customers: Customer[]) => ({
    lead: lead({ phone: '11988887777', company: 'Padaria Teste', name: 'João' }),
    customers,
    amount: 150000,
    productId: 'p1',
    productName: 'Landing page',
    today: '2026-12-11',
  });
  const io = () => ({
    createCustomer: vi.fn(async (r: object) => customer({ ...r, id: 'new-c' })),
    createSale: vi.fn(async (r: object) => ({ ...base, ...r, id: 'new-s' }) as Sale),
    updateLead: vi.fn(async (_id: string, _p: object) => undefined),
  });

  it('reuses an existing customer and creates a closed sale', async () => {
    const x = io();
    const r = await closeLeadFlow(input([customer({ id: 'old', phone: '(11) 98888-7777', company: 'Padaria' })]), x);
    expect(r).toEqual({ ok: true, customerCreated: false });
    expect(x.createCustomer).not.toHaveBeenCalled();
    expect(x.createSale.mock.calls[0][0]).toMatchObject({ customer_id: 'old', status: 'fechada', amount: 150000, product_id: 'p1', product_name: 'Landing page', sale_date: '2026-12-11' });
    expect(x.updateLead.mock.calls[0][1]).toMatchObject({ stage: 'fechado', customer_id: 'old', sale_id: 'new-s' });
  });

  it('creates the customer when none matches', async () => {
    const x = io();
    const r = await closeLeadFlow(input([]), x);
    expect(r).toEqual({ ok: true, customerCreated: true });
    expect(x.createCustomer.mock.calls[0][0]).toMatchObject({ company: 'Padaria Teste', contact_name: 'João', phone: '11988887777' });
    expect(x.createSale.mock.calls[0][0]).toMatchObject({ customer_id: 'new-c', company: 'Padaria Teste', contact_name: 'João' });
  });

  it('stops before touching the lead when the sale fails', async () => {
    const x = io();
    x.createSale.mockRejectedValueOnce(new Error('rede caiu'));
    const r = await closeLeadFlow(input([]), x);
    expect(r).toMatchObject({ ok: false, step: 'sale', customerCreated: true });
    expect(x.updateLead).not.toHaveBeenCalled();
  });

  it('reports a customer failure without creating a sale', async () => {
    const x = io();
    x.createCustomer.mockRejectedValueOnce(new Error('sem permissão'));
    const r = await closeLeadFlow(input([]), x);
    expect(r).toMatchObject({ ok: false, step: 'customer', customerCreated: false, message: 'sem permissão' });
    expect(x.createSale).not.toHaveBeenCalled();
  });
});

describe('closeLeadFlow with a different person of the same name', () => {
  it('creates a new customer when told the match is someone else', async () => {
    const createCustomer = vi.fn(async (r: object) => customer({ ...r, id: 'new-c' }));
    const createSale = vi.fn(async (r: object) => ({ ...base, ...r, id: 's' }) as Sale);
    const r = await closeLeadFlow(
      { lead: lead({ name: 'João', phone: '' }), customers: [customer({ id: 'other', contact_name: 'João', company: 'Outra Empresa' })], amount: 100, productId: null, productName: 'Site', today: '2026-12-11', newCustomer: true },
      { createCustomer, createSale, updateLead: vi.fn(async () => undefined) },
    );
    expect(r).toEqual({ ok: true, customerCreated: true });
    expect(createSale.mock.calls[0][0]).toMatchObject({ customer_id: 'new-c' });
  });
});
