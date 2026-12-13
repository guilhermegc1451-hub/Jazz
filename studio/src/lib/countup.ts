/** Value shown at progress t (0..1) of a count-up from 0 to target, eased out. */
export function countUpAt(target: number, t: number): number {
  if (t >= 1) return target;
  if (t <= 0) return 0;
  return Math.round(target * (1 - (1 - t) ** 3));
}

/** Value shown at progress t (0..1) of a move from one number to another, eased out. */
export function tweenAt(from: number, to: number, t: number): number {
  if (t >= 1) return to;
  if (t <= 0) return from;
  return Math.round(from + (to - from) * (1 - (1 - t) ** 3));
}
