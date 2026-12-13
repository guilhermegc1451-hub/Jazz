import { describe, expect, it } from 'vitest';
import { approachLink, approachText, convert, DEFAULT_SETTINGS, fmtCurrency, normPhone, readSettings, leadMessage } from './jazz-settings';
import type { WorkspaceSettings } from './types';

const row = (data: Record<string, unknown>): WorkspaceSettings => ({ id: 's', workspace_id: 'personal', created_at: '', updated_at: '', data });

describe('normPhone', () => {
  it('takes the first Brazilian number and adds 55', () => {
    expect(normPhone('(11) 98888-7777; 11 3333-4444', 'br')).toBe('5511988887777');
    expect(normPhone('011 98888-7777', 'br')).toBe('5511988887777');
    expect(normPhone('5511988887777', 'br')).toBe('5511988887777');
  });
  it('adds the Portuguese and American country codes', () => {
    expect(normPhone('+351 912 345 678', 'pt')).toBe('351912345678');
    expect(normPhone('912345678', 'pt')).toBe('351912345678');
    expect(normPhone('(407) 555-0100', 'us')).toBe('14075550100');
  });
  it('returns empty for no phone', () => {
    expect(normPhone('', 'br')).toBe('');
  });
});

describe('approachText', () => {
  it('fills company, city and name, with friendly fallbacks', () => {
    expect(approachText('Oi {empresa} de {cidade}, aqui é {nome}', { empresa: '', cidade: 'Mogi', nome: 'G' })).toBe('Oi sua empresa de Mogi, aqui é G');
    expect(approachText('{cidade}', { empresa: 'X', cidade: '  ', nome: '' })).toBe('sua cidade');
  });
});

describe('approachLink', () => {
  it('is null without a usable number', () => {
    expect(approachLink('', 'br', 'x')).toBeNull();
    expect(approachLink('1234', 'br', 'x')).toBeNull();
  });
  it('opens WhatsApp with the message', () => {
    expect(approachLink('(11) 98888-7777', 'br', 'Olá & tchau')).toBe('https://wa.me/5511988887777?text=Ol%C3%A1%20%26%20tchau');
  });
});

describe('readSettings', () => {
  it('uses the defaults when nothing is saved', () => {
    expect(readSettings([])).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.approach).toContain('{empresa}');
    expect(DEFAULT_SETTINGS.approach).toContain('{nome}');
  });
  it('replaces an exchange rate that is zero or not a number', () => {
    const s = readSettings([row({ usd: 0, eur: 'abc', monthGoal: 500000 })]);
    expect(s.usd).toBe(5.4);
    expect(s.eur).toBe(5.9);
    expect(s.monthGoal).toBe(500000);
  });
});

describe('currency', () => {
  const s = { ...DEFAULT_SETTINGS };
  it('converts reais for display only', () => {
    expect(convert(54000, 'USD', s)).toBe(10000);
    expect(convert(54000, 'BRL', s)).toBe(54000);
  });
  it('formats in each currency', () => {
    expect(fmtCurrency(54000, 'USD', s)).toBe('$100.00');
    expect(fmtCurrency(59000, 'EUR', s)).toBe('100,00 €');
    expect(fmtCurrency(54000, 'BRL', s)).toBe('R$ 540,00');
  });
});

describe('leadMessage', () => {
  const tpl = 'Oi, aqui é o {nome}. Vi a {empresa} em {cidade}.';
  it('uses the approach message while the lead is in Prospecção', () => {
    expect(leadMessage({ name: 'Bruna Souza', company: 'Pizzaria Bella', city: 'Mogi', stage: 'prospeccao' }, tpl, 'Guilherme')).toBe('Oi, aqui é o Guilherme. Vi a Pizzaria Bella em Mogi.');
  });
  it('falls back to the person name when there is no company', () => {
    expect(leadMessage({ name: 'Bruna', company: '', stage: 'prospeccao' }, tpl, 'G')).toBe('Oi, aqui é o G. Vi a Bruna em sua cidade.');
  });
  it('greets by first name once the conversation has started', () => {
    expect(leadMessage({ name: 'Bruna Souza', company: 'Pizzaria Bella', city: 'Mogi', stage: 'proposta' }, tpl, 'G')).toBe('Olá, Bruna!');
  });
});
