import { describe, expect, it } from 'vitest';
import { countUpAt } from './countup';

describe('countUpAt', () => {
  it('starts at zero and ends exactly at the target', () => {
    expect(countUpAt(1000, 0)).toBe(0);
    expect(countUpAt(1000, 1)).toBe(1000);
  });
  it('eases out (ahead of linear halfway)', () => {
    expect(countUpAt(1000, 0.5)).toBe(875);
  });
  it('clamps past the end and works with money in cents', () => {
    expect(countUpAt(7, 2)).toBe(7);
    expect(Number.isInteger(countUpAt(123456, 0.37))).toBe(true);
  });
  it('counts down for negative values', () => {
    expect(countUpAt(-500, 1)).toBe(-500);
    expect(countUpAt(-1000, 0.5)).toBe(-875);
  });
});

describe('tweenAt', () => {
  it('goes from the old value to the new one, eased out', async () => {
    const { tweenAt } = await import('./countup');
    expect(tweenAt(1000, 2000, 0)).toBe(1000);
    expect(tweenAt(1000, 2000, 0.5)).toBe(1875);
    expect(tweenAt(1000, 2000, 1)).toBe(2000);
    expect(tweenAt(2000, -1000, 1.4)).toBe(-1000);
  });
});
