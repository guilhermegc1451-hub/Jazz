import { describe, expect, it } from 'vitest';
import { money } from './format';

describe('money', () => {
  it('formats cents as BRL', () => {
    expect(money(123456)).toMatch(/R\$\s1\.234,56/);
  });
});
