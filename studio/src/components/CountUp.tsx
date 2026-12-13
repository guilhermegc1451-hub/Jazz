import { useEffect, useRef, useState } from 'react';
import { countUpAt, tweenAt } from '../lib/countup';

const DURATION = 600;
/** KPIs already shown this session: they never count up again. */
const seen = new Set<string>();

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A number that counts from 0 to its value the first time it is shown in a session. */
export function CountUp({ value, format = String, id }: { value: number; format?: (n: number) => string; id: string }) {
  const animate = useRef(!seen.has(id) && !reduced() && value !== 0);
  const [shown, setShown] = useState(animate.current ? 0 : value);

  useEffect(() => {
    seen.add(id);
    if (!animate.current) {
      setShown(value);
      return;
    }
    // Only the very first value animates; later changes show directly.
    animate.current = false;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / DURATION;
      setShown(countUpAt(value, t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setShown(value);
    };
  }, [id, value]);

  return (
    <span className="num">
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden>{format(shown)}</span>
    </span>
  );
}

/**
 * A number that glides to its new value whenever it changes (e.g. switching the period).
 * Interruptible: a new value starts from whatever is on screen right now.
 */
export function Tween({ value, format = String, duration = 320, initial }: { value: number; format?: (n: number) => string; duration?: number; /** first number shown, e.g. 0 to count up on entry */ initial?: number }) {
  const [shown, setShown] = useState(initial ?? value);
  const shownRef = useRef(value);
  shownRef.current = shown;

  useEffect(() => {
    const from = shownRef.current;
    if (from === value || reduced()) {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / duration;
      setShown(tweenAt(from, value, t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return (
    <span className="num">
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden>{format(shown)}</span>
    </span>
  );
}
