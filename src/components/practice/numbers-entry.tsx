'use client';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button, cx, Field, IconButton, Input, Segmented, Textarea } from '@/components/ui';
import { LIMITS, type Shot, type ShotQuality, type Units } from '@/lib/types';
import { formatDistance, unitLabel } from '@/lib/units';
import { QUALITY_OPTIONS, readDistance, SIDE_OPTIONS, type Side } from './shot-editor';

const CHIPS = [5, 10, 15, 20, 30];

export type NumberShot = Pick<Shot, 'carry' | 'lateral' | 'quality' | 'notes'>;

/** Keeps club and carry after logging, so a repeat shot is one tap. Remount with `key` when the club changes. */
export function NumbersEntry({ prefill, fallback, units, onLog }: {
  /** Last carry with this club, yards. */
  prefill: number | null;
  /** Where the stepper starts when there is nothing to prefill, yards. */
  fallback: number;
  units: Units;
  onLog: (s: NumberShot) => Promise<void>;
}) {
  const [carry, setCarry] = useState(prefill === null ? '' : formatDistance(prefill, units));
  const [dir, setDir] = useState<Side>('straight');
  const [amount, setAmount] = useState('');
  const [quality, setQuality] = useState<ShotQuality>('ok');
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [errors, setErrors] = useState<{ carry?: string; amount?: string }>({});
  const [busy, setBusy] = useState(false);

  const step = (d: number) => {
    const n = Number(carry);
    setCarry(carry.trim() && Number.isFinite(n) ? String(Math.max(1, n + d)) : formatDistance(fallback, units));
    setErrors((e) => ({ ...e, carry: undefined }));
  };

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const c = readDistance(carry, units, LIMITS.maxCarry, 'carry');
        const a = dir === 'straight' ? 0 : readDistance(amount, units, LIMITS.maxLateral, 'side distance');
        if (typeof c === 'string' || typeof a === 'string') {
          setErrors({ carry: typeof c === 'string' ? c : undefined, amount: typeof a === 'string' ? a : undefined });
          return;
        }
        setErrors({});
        setBusy(true);
        onLog({ carry: c, lateral: dir === 'left' ? -a : a, quality, notes: notes.trim() })
          .then(() => {
            setDir('straight');
            setAmount('');
            setQuality('ok');
            setNotes('');
            setShowNotes(false);
          })
          .catch(() => {})
          .finally(() => setBusy(false));
      }}
    >
      <Field label={`Carry (${unitLabel(units)})`} error={errors.carry}>
        {(p) => (
          <div className="flex items-stretch gap-2">
            <IconButton label="Carry down 1" className="!size-16 bg-paper ring-1 ring-rule ring-inset" onClick={() => step(-1)}><Minus size={24} /></IconButton>
            <Input {...p} inputMode="decimal" autoComplete="off" value={carry} onChange={(e) => setCarry(e.target.value)} className="figure !h-16 min-w-0 flex-1 text-center !text-[40px]" />
            <IconButton label="Carry up 1" className="!size-16 bg-paper ring-1 ring-rule ring-inset" onClick={() => step(1)}><Plus size={24} /></IconButton>
          </div>
        )}
      </Field>
      <Segmented label="Side" value={dir} onChange={(v) => { setDir(v); setErrors((e) => ({ ...e, amount: undefined })); }} options={SIDE_OPTIONS} className="[&_label]:min-h-12" />
      {dir !== 'straight' && (
        <div>
          <div role="group" aria-label="Common side distances" className="grid grid-cols-5 gap-1.5">
            {CHIPS.map((n) => (
              <button
                key={n} type="button" aria-pressed={amount === String(n)} onClick={() => { setAmount(String(n)); setErrors((e) => ({ ...e, amount: undefined })); }}
                className={cx('tnum h-11 rounded-lg font-medium ring-1 ring-inset', amount === String(n) ? 'bg-forest-800 text-paper ring-forest-800' : 'bg-paper ring-rule')}
              >
                {n}
              </button>
            ))}
          </div>
          <Field label={`Distance offline (${unitLabel(units)})`} error={errors.amount} className="mt-2">
            {(p) => <Input {...p} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </Field>
        </div>
      )}
      <Segmented label="Quality" value={quality} onChange={setQuality} options={QUALITY_OPTIONS} className="[&_label]:min-h-11" />
      {showNotes ? (
        <Field label="Notes">{(p) => <Textarea {...p} autoFocus maxLength={LIMITS.maxNotes} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      ) : (
        <Button variant="ghost" className="self-start" onClick={() => setShowNotes(true)}>Add a note</Button>
      )}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-1 bg-ivory px-1 py-2 lg:static lg:bg-transparent">
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>Log shot</Button>
      </div>
    </form>
  );
}
