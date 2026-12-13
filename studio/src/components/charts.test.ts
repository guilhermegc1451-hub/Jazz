import { describe, expect, it } from 'vitest';
import { niceMax } from './charts';

describe('niceMax', () => {
  it('rounds the top of the scale up to a clean step', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(73)).toBe(100);
    expect(niceMax(180)).toBe(200);
    expect(niceMax(2100)).toBe(2500);
    expect(niceMax(40000)).toBe(50000);
    expect(niceMax(50000)).toBe(50000);
  });
});
