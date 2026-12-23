'use client';
import { X } from 'lucide-react';
import {
  useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { RELIABILITY_TEXT, reliability } from '@/lib/stats';
import type { ShotSource } from '@/lib/types';

export const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(' ');

const BUTTON = {
  primary: 'bg-forest-800 text-paper hover:bg-forest-700 active:bg-forest-900',
  secondary: 'bg-paper text-ink ring-1 ring-inset ring-rule hover:bg-white active:bg-ivory-deep',
  ghost: 'text-ink hover:bg-ink/6 active:bg-ink/10',
  danger: 'bg-clay text-white hover:bg-[#8f2c1f]',
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON;
  size?: 'sm' | 'md' | 'lg';
}
export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...p }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-[background-color,scale] duration-150 select-none active:scale-[0.985] disabled:opacity-45 disabled:active:scale-100',
        size === 'sm' ? 'h-9 px-3 text-[13.5px]' : size === 'lg' ? 'h-13 px-6 text-base' : 'h-11 px-4 text-[14.5px]',
        BUTTON[variant],
        className,
      )}
      {...p}
    />
  );
}

/** Square icon button. `label` is required: it is the accessible name and the tooltip. */
export function IconButton({ label, className, type = 'button', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx('inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-ink/7 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent', className)}
      {...p}
    />
  );
}

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: ReactNode;
  /** Needed when `label` is not plain text. */
  ariaLabel?: string;
  disabled?: boolean;
}
/** Single choice from a few options. Real radio inputs, so arrow keys and screen readers work. */
export function Segmented<T extends string | number>({ label, value, options, onChange, tone = 'light', className, size = 'md' }: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (v: T) => void;
  tone?: 'light' | 'dark';
  className?: string;
  size?: 'sm' | 'md';
}) {
  const name = useId();
  return (
    <fieldset className={cx('flex min-w-0 rounded-[10px] p-[3px]', tone === 'dark' ? 'bg-black/25' : 'bg-ink/7', className)}>
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className={cx(
            'relative flex flex-1 cursor-pointer items-center justify-center rounded-[7px] text-center font-medium whitespace-nowrap transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-lake',
            size === 'sm' ? 'min-h-8 px-2.5 text-[13px]' : 'min-h-10 px-3 text-sm',
            o.disabled && 'cursor-not-allowed opacity-40',
            o.value === value
              ? tone === 'dark' ? 'bg-paper text-ink' : 'bg-paper text-ink shadow-[0_1px_2px_rgb(38_48_32/0.18)]'
              : tone === 'dark' ? 'text-paper/80 hover:text-paper' : 'text-ink-2 hover:text-ink',
          )}
        >
          <input type="radio" name={name} className="sr-only" checked={o.value === value} disabled={o.disabled} onChange={() => onChange(o.value)} aria-label={o.ariaLabel} />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

const CONTROL =
  'w-full rounded-lg bg-white/70 ring-1 ring-inset ring-rule placeholder:text-ink-2/60 focus:bg-white focus:outline-2 focus:outline-offset-0 focus:outline-lake aria-invalid:ring-clay';

/** Label + control + hint or error, wired for assistive tech. `children` receives the props to spread on the control. */
export function Field({ label, hint, error, className, children }: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode;
}) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13.5px] font-medium text-ink">{label}</label>
      {children({ id, ...(note ? { 'aria-describedby': `${id}-note` } : {}), ...(error ? { 'aria-invalid': true as const } : {}) })}
      {note && (
        <p id={`${id}-note`} role={error ? 'alert' : undefined} className={cx('text-[13px]', error ? 'text-clay' : 'text-ink-2')}>{note}</p>
      )}
    </div>
  );
}
/** Text inputs are 16px so iOS does not zoom on focus. */
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input className={cx(CONTROL, 'h-11 px-3 text-base', className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea className={cx(CONTROL, 'min-h-20 px-3 py-2.5 text-base', className)} {...p} />
);
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select className={cx(CONTROL, 'select-chevron h-11 appearance-none pr-10 pl-3 text-base', className)} {...p} />
);

export function Switch({ label, hint, checked, onChange, disabled }: { label: ReactNode; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={cx('flex min-h-11 items-center justify-between gap-4', disabled && 'opacity-50')}>
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-[14.5px]">
        {label}
        {hint && <span className="block text-[13px] text-ink-2">{hint}</span>}
      </label>
      <button
        id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx('relative h-[26px] w-11 shrink-0 rounded-full transition-colors duration-200', checked ? 'bg-forest-700' : 'bg-sage')}
      >
        <span className={cx('absolute top-[3px] left-[3px] size-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out-soft', checked && 'translate-x-[18px]')} />
      </button>
    </div>
  );
}

/** Modal on native <dialog>: focus trap, Escape and backdrop click included. A bottom sheet on phones. */
export function Dialog({ open, onClose, title, description, children, footer, wide }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { if (e.target === ref.current) onClose(); }}
      className={cx(
        'app-dialog m-auto w-[min(100%-2rem,var(--w))] overflow-hidden rounded-2xl bg-paper p-0 shadow-float max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none',
        wide ? '[--w:46rem]' : '[--w:29rem]',
      )}
    >
      {open && (
        <div className="flex max-h-[min(88dvh,54rem)] flex-col">
          <header className="flex items-start gap-3 px-6 pt-5 pb-3">
            <div className="min-w-0 flex-1">
              <h2 id={id} className="display text-[26px]">{title}</h2>
              {description && <p className="mt-1.5 text-[14.5px] text-ink-2">{description}</p>}
            </div>
            <IconButton label="Close" onClick={onClose} className="-mt-1 -mr-2"><X size={19} /></IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-1 pb-6">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-rule px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onClose, danger = true }: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  danger?: boolean;
}) {
  return (
    <Dialog
      open={open} onClose={onClose} title={title}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="text-[15px] text-ink-2">{body}</div>
    </Dialog>
  );
}

/** Page frame for every section except the simulator and designer, which are full-bleed. */
export function Page({ title, intro, actions, children }: { title: string; intro?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-7 pb-16 sm:px-8 lg:px-12 lg:pt-12">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 lg:mb-10">
        <div className="max-w-2xl">
          <h1 className="display text-[38px] sm:text-[48px]">{title}</h1>
          {intro && <p className="mt-2.5 max-w-[60ch] text-[15.5px] text-ink-2">{intro}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

/** Raised sheet of paper. Use for one focal group, not for every block on a page. */
export const Panel = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cx('rounded-2xl bg-paper shadow-lift', className)} {...p} />;

/** Label above a yardage-style figure. */
export function Stat({ label, value, unit, note, size = 'md', className }: {
  label: ReactNode; value: ReactNode; unit?: string; note?: ReactNode; size?: 'sm' | 'md' | 'lg'; className?: string;
}) {
  return (
    <div className={cx('min-w-0', className)}>
      <div className="text-[13px] text-ink-2">{label}</div>
      <div className={cx('figure mt-1', size === 'lg' ? 'text-[44px]' : size === 'sm' ? 'text-[21px]' : 'text-[30px]')}>
        {value}
        {unit && <span className="ml-1 text-[0.5em] font-medium text-ink-2">{unit}</span>}
      </div>
      {note && <div className="mt-1 text-[13px] text-ink-2">{note}</div>}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-sage/70 px-6 py-14 text-center">
      <h2 className="display text-[27px]">{title}</h2>
      <p className="mt-2 max-w-[46ch] text-ink-2">{body}</p>
      {action && <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

const Badge = ({ className, children, title }: { className: string; children: ReactNode; title?: string }) => (
  <span title={title} className={cx('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12.5px] font-medium whitespace-nowrap', className)}>{children}</span>
);

/** Measured = filled dot; estimated = hollow dot. The same convention marks shots on every chart. */
export function SourceBadge({ source }: { source: ShotSource }) {
  return source === 'measured' ? (
    <Badge className="bg-forest-100 text-forest-800" title="Recorded by a launch monitor or another device">
      <span className="size-[7px] rounded-full bg-forest-700" />Measured
    </Badge>
  ) : (
    <Badge className="bg-ink/6 text-ink-2" title="Judged by eye. Expect rounding of several yards.">
      <span className="size-[7px] rounded-full ring-[1.5px] ring-ink-2 ring-inset" />Estimated
    </Badge>
  );
}

/** Sample-size warning. Shows for every tier so silence is never mistaken for confidence. */
export function SampleBadge({ n }: { n: number }) {
  const r = reliability(n);
  const t = RELIABILITY_TEXT[r];
  return (
    <Badge title={t.detail} className={r === 'solid' ? 'bg-forest-100 text-forest-800' : r === 'developing' ? 'bg-ink/6 text-ink-2' : 'bg-amber-soft text-amber-ink'}>
      {t.label}
    </Badge>
  );
}
