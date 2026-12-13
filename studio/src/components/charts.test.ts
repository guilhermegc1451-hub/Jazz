import { describe, expect, it } from 'vitest';
import { niceTicks } from './charts';

describe('niceTicks', () => {
  it('uses round steps that pass through zero when values go negative', () => {
    expect(niceTicks(-230000, 1250000)).toEqual([-500000, 0, 500000, 1000000, 1500000]);
  });
  it('starts at zero for positive data', () => {
    expect(niceTicks(0, 2100)).toEqual([0, 500, 1000, 1500, 2000, 2500]);
  });
  it('still draws a scale with no data', () => {
    expect(niceTicks(0, 0)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });
});
