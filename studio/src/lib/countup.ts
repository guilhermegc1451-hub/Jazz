/** Value shown at progress t (0..1) of a count-up from 0 to target, eased out. */
export function countUpAt(target: number, t: number): number {
  if (t >= 1) return target;
  if (t <= 0) return 0;
  return Math.round(target * (1 - (1 - t) ** 3));
}
