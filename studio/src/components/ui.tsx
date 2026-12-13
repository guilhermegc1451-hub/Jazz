import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ImageIcon, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { centsToInput, parseMoney } from '../lib/format';
import type { Tone } from '../lib/labels';
import { useStore } from '../lib/store';

/* ---------------- Buttons ---------------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'ghost' | 'danger' | 'danger-solid';
  size?: 'md' | 'sm';
  icon?: ReactNode;
  iconOnly?: boolean;
  loading?: boolean;
};
export function Button({ variant = 'default', size = 'md', icon, iconOnly, loading, className = '', children, disabled, ...rest }: BtnProps) {
  const v = variant === 'danger-solid' ? 'danger solid' : variant === 'default' ? '' : variant;
  return (
    <button type="button" className={`btn ${v} ${size === 'sm' ? 'sm' : ''} ${iconOnly ? 'icon' : ''} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <span className="spinner" style={{ width: 13, height: 13 }} /> : icon}
      {!iconOnly && children}
    </button>
  );
}

/* ---------------- Layout ---------------- */
export function PageHeader({ title, subtitle, actions, logo, eyebrow, hero }: { title: string; subtitle?: ReactNode; actions?: ReactNode; logo?: ReactNode; eyebrow?: ReactNode; hero?: boolean }) {
  return (
    <header className={`page-head${hero ? ' hero' : ''}`}>
      {logo && <span className="page-logo">{logo}</span>}
      <div className="page-title">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

export function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">
        {icon}
        {label}
      </div>
      <div className="stat-value">{value}</div>
      {hint != null && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Badge({ tone = 'neutral', children, plain }: { tone?: Tone; children: ReactNode; plain?: boolean }) {
  return (
    <span className={`badge ${plain ? 'plain' : ''}`} data-tone={tone}>
      {children}
    </span>
  );
}

export function Loading() {
  return (
    <div className="empty">
      <span className="spinner" />
    </div>
  );
}

/* ---------------- Form fields ---------------- */
/**
 * Labelled form field. Use `group` when the control is a set of buttons (Segmented):
 * a <label> would lend its whole text to the first button's accessible name.
 */
export function Field({ label, hint, children, group }: { label: string; hint?: string; children: ReactNode; group?: boolean }) {
  const id = useId();
  if (group)
    return (
      <div className="field" role="group" aria-labelledby={id}>
        <span id={id}>{label}</span>
        {children}
        {hint && <small>{hint}</small>}
      </div>
    );
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Buscar…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="search">
      <Search />
      <input className="input" type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />
    </div>
  );
}

/**
 * Segmented control. One thumb slides behind the chosen option (transform only,
 * ease-in-out: it moves across the screen), so changing the filter reads as one
 * object moving instead of one button dimming and another lighting up. The thumb
 * is placed without animation on first paint and whenever the control resizes.
 */
export function Segmented<T extends string>({ value, onChange, options, radio, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; /** behave as a radio group (arrow keys move the choice) */ radio?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const idx = options.findIndex((o) => o.value === value);
  useLayoutEffect(() => {
    const root = ref.current;
    const th = thumb.current;
    if (!root || !th) return;
    const place = (animate: boolean) => {
      const b = root.querySelectorAll<HTMLButtonElement>(':scope > button')[idx];
      if (!b) return void (th.style.opacity = '0');
      th.style.transition = animate ? '' : 'none';
      th.style.opacity = '1';
      // base width 100px, scaled: the thumb never triggers layout while it moves
      th.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
      if (!animate) void th.offsetWidth;
    };
    place(root.dataset.ready === 'true');
    root.dataset.ready = 'true';
    let first = true; // observe() reports the current size once; that is not a resize
    const ro = new ResizeObserver(() => (first ? (first = false) : place(false)));
    ro.observe(root);
    return () => ro.disconnect();
  }, [idx, options.length]);
  return (
    <div
      className="seg"
      role={radio ? 'radiogroup' : 'group'}
      aria-label={label}
      ref={ref}
      onKeyDown={
        radio
          ? (e) => {
              const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              const next = (idx + d + options.length) % options.length;
              onChange(options[next].value);
              ref.current?.querySelectorAll<HTMLButtonElement>(':scope > button')[next]?.focus();
            }
          : undefined
      }
    >
      <span className="seg-thumb" ref={thumb} aria-hidden />
      {options.map((o) =>
        radio ? (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ) : (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ),
      )}
    </div>
  );
}

/** Money input in BRL; value is integer cents (or null when empty). */
export function MoneyInput({ value, onChange, placeholder = '0,00', allowEmpty }: { value: number | null; onChange: (v: number | null) => void; placeholder?: string; allowEmpty?: boolean }) {
  const [text, setText] = useState(centsToInput(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      setText(centsToInput(value));
      last.current = value;
    }
  }, [value]);
  return (
    <div style={{ position: 'relative' }}>
      <span className="muted" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', fontSize: 13 }}>
        R$
      </span>
      <input
        className="input num"
        style={{ paddingLeft: 34 }}
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          const c = e.target.value.trim() === '' ? (allowEmpty ? null : 0) : parseMoney(e.target.value);
          if (c !== null || allowEmpty) {
            last.current = c;
            onChange(c);
          }
        }}
        onBlur={() => setText(centsToInput(value))}
      />
    </div>
  );
}

/* ---------------- Modal ---------------- */
/**
 * Dialog. When the person dismisses it (Escape, the X, a click on the backdrop) the
 * parent is told at once, so state is never stuck "closing" and an immediate reopen
 * always works; what fades out (140ms, faster than the 220ms entrance: they already
 * decided) is an inert snapshot of the dialog, not the dialog itself. Closing from
 * the parent's own buttons (Salvar, Cancelar) unmounts at once, as before.
 */
export function Modal({ title, onClose, children, footer, size }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'wide' | 'xl' }) {
  const id = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dismiss = () => {
    const el = overlayRef.current;
    if (el && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) leaveSnapshot(el);
    closeRef.current();
  };
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => {
    // with stacked modals (e.g. crop over a form) only the front-most one closes
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const all = document.querySelectorAll('.overlay');
      if (all[all.length - 1] === overlayRef.current) dismissRef.current();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []);
  // Portaled to <body>: a modal opened from inside an animated/transformed block
  // would otherwise be positioned and clipped relative to that block.
  return createPortal(
    <div className="overlay" ref={overlayRef} onMouseDown={(e) => e.target === e.currentTarget && dismiss()}>
      <div className={`modal ${size || ''}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="modal-head">
          <h2 id={id}>{title}</h2>
          <span className="spacer" />
          <Button variant="ghost" size="sm" iconOnly icon={<X />} onClick={dismiss} aria-label="Fechar" />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Plays a dialog's exit on a detached copy: no ids, test hooks or accessibility
 * tree (inert + aria-hidden), no pointer events, removed once the fade ends.
 */
function leaveSnapshot(el: HTMLElement) {
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.className = 'overlay-exit';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.querySelectorAll('[id], [data-testid]').forEach((n) => {
    n.removeAttribute('id');
    n.removeAttribute('data-testid');
  });
  // object URLs may be revoked as the dialog unmounts; hide those images instead of flashing a broken icon
  ghost.querySelectorAll<HTMLImageElement>('img[src^="blob:"]').forEach((img) => (img.style.visibility = 'hidden'));
  const modal = ghost.querySelector('.modal');
  if (modal) modal.classList.replace('modal', 'modal-exit');
  document.body.appendChild(ghost);
  const from = el.querySelector('.modal-body');
  const to = ghost.querySelector('.modal-body');
  if (from && to) to.scrollTop = from.scrollTop;
  setTimeout(() => ghost.remove(), 170);
}

/** Form modal: Enter submits, shows saving state, closes on success. */
export function FormModal({
  title,
  onClose,
  onSubmit,
  children,
  submitLabel = 'Salvar',
  size,
  extraFooter,
}: {
  title: string;
  onClose: () => void;
  onSubmit: () => Promise<boolean>;
  children: ReactNode;
  submitLabel?: string;
  size?: 'wide' | 'xl';
  extraFooter?: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const ok = await onSubmit();
    setSaving(false);
    if (ok) onClose();
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      size={size}
      footer={
        <>
          {extraFooter}
          <span className="spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={saving} onClick={submit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        className="stack"
        style={{ gap: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {children}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/* ---------------- Confirm ---------------- */
let confirmImpl: ((msg: ConfirmOpts) => Promise<boolean>) | null = null;
interface ConfirmOpts {
  title: string;
  text?: string;
  confirm?: string;
}
export function confirmDialog(opts: ConfirmOpts): Promise<boolean> {
  return confirmImpl ? confirmImpl(opts) : Promise.resolve(window.confirm(opts.title));
}
export function ConfirmHost() {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  useEffect(() => {
    confirmImpl = (o) => new Promise((resolve) => setState({ ...o, resolve }));
    return () => {
      confirmImpl = null;
    };
  }, []);
  if (!state) return null;
  const done = (v: boolean) => {
    state.resolve(v);
    setState(null);
  };
  return (
    <Modal
      title={state.title}
      onClose={() => done(false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => done(false)}>
            Cancelar
          </Button>
          <Button variant="danger-solid" onClick={() => done(true)} autoFocus>
            {state.confirm || 'Excluir'}
          </Button>
        </>
      }
    >
      <p style={{ margin: 0, color: 'var(--text-2)' }}>{state.text || 'Esta ação não pode ser desfeita.'}</p>
    </Modal>
  );
}

/* ---------------- Images ---------------- */
export function useFileUrl(path: string | null | undefined) {
  const { backend } = useStore();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    setFailed(false);
    if (!path) return;
    backend
      .fileUrl(path)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [backend, path]);
  return { url, failed };
}

export function Thumb({ path, ratio = '1 / 1', className = '', style, alt = '', fit = 'cover' }: { path: string | null | undefined; ratio?: string; className?: string; style?: React.CSSProperties; alt?: string; fit?: 'cover' | 'contain' }) {
  const { url, failed } = useFileUrl(path);
  return (
    <div className={`thumb ${path && !url && !failed ? 'skeleton' : ''} ${className}`} style={{ aspectRatio: ratio, ...style }}>
      {url ? (
        <img src={url} alt={alt} loading="lazy" draggable={false} style={{ objectFit: fit }} />
      ) : (
        (!path || failed) && (
          <div className="ph">
            <ImageIcon />
          </div>
        )
      )}
    </div>
  );
}


/* ---------------- Date range ---------------- */
import type { DateRange } from '../lib/format';
import { addDays, isoDate } from '../lib/format';

export type RangePreset = 'all' | 'month' | '30d' | 'year' | 'custom';
export function presetRange(p: RangePreset): DateRange {
  const now = new Date();
  if (p === 'month') return { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  if (p === '30d') return { from: isoDate(addDays(now, -29)), to: isoDate(now) };
  if (p === 'year') return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
  return { from: null, to: null };
}
export function useDateRange(initial: RangePreset = 'all') {
  const [preset, setPreset] = useState<RangePreset>(initial);
  const [range, setRange] = useState<DateRange>(presetRange(initial));
  return {
    preset,
    range,
    setPreset: (p: RangePreset) => {
      setPreset(p);
      if (p !== 'custom') setRange(presetRange(p));
    },
    setRange: (r: DateRange) => {
      setPreset('custom');
      setRange(r);
    },
  };
}
export function DateRangeFilter({ ctl }: { ctl: ReturnType<typeof useDateRange> }) {
  return (
    <div className="row wrap">
      {/* five chips are wider than a 320px phone: they scroll sideways inside their own row */}
      <div className="scroll-x">
        <Segmented
          value={ctl.preset}
          onChange={ctl.setPreset}
          options={[
            { value: 'all', label: 'Tudo' },
            { value: 'month', label: 'Este mês' },
            { value: '30d', label: '30 dias' },
            { value: 'year', label: 'Este ano' },
            { value: 'custom', label: 'Período' },
          ]}
        />
      </div>
      {ctl.preset === 'custom' && (
        <div className="row">
          <input className="input" type="date" style={{ height: 34, width: 150 }} value={ctl.range.from || ''} onChange={(e) => ctl.setRange({ ...ctl.range, from: e.target.value || null })} aria-label="De" />
          <span className="faint">–</span>
          <input className="input" type="date" style={{ height: 34, width: 150 }} value={ctl.range.to || ''} onChange={(e) => ctl.setRange({ ...ctl.range, to: e.target.value || null })} aria-label="Até" />
        </div>
      )}
    </div>
  );
}

/* ---------------- Copy ---------------- */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function CopyButton({ text, testid, label = 'Copiar', variant = 'primary', className = 'prop-copy' }: { text: string; testid: string; label?: string; variant?: BtnProps['variant']; className?: string }) {
  const [done, setDone] = useState(false);
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <Button
      variant={variant}
      className={className}
      data-done={done}
      data-testid={testid}
      icon={
        <span className="swap" data-on={done}>
          <Copy />
          <Check />
        </span>
      }
      onClick={async () => {
        if (!(await copyText(text))) return void toast.error('Não foi possível copiar');
        setDone(true);
        clearTimeout(t.current);
        t.current = window.setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? 'Copiado' : label}
    </Button>
  );
}
