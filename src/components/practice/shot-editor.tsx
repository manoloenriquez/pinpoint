'use client';
import { useState } from 'react';
import { Button, Dialog, Field, Input, Segmented, Select, Textarea } from '@/components/ui';
import { LIMITS, SHOT_QUALITIES, type Shot, type ShotQuality, type ShotSource } from '@/lib/types';
import { formatDistance, fromDisplay, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';

export type Side = 'left' | 'straight' | 'right';
export const SIDE_OPTIONS = [
  { value: 'left', label: 'Left' },
  { value: 'straight', label: 'Straight' },
  { value: 'right', label: 'Right' },
] as const;
export const QUALITY_LABEL: Record<ShotQuality, string> = { flush: 'Flush', ok: 'OK', mishit: 'Mishit' };
export const QUALITY_OPTIONS = SHOT_QUALITIES.map((value) => ({ value, label: QUALITY_LABEL[value] }));

/** Display-unit text to yards. Returns an error message when it is not a usable distance. */
export function readDistance(text: string, units: 'yards' | 'meters', max: number, what: string): number | string {
  const n = Number(text.trim());
  if (!text.trim() || !Number.isFinite(n) || n <= 0) return `Enter a ${what} above 0.`;
  const yards = fromDisplay(n, units);
  return yards > max + 0.5 ? `${what[0].toUpperCase()}${what.slice(1)} can be at most ${formatDistance(max, units)} ${unitLabel(units)}.` : Math.min(yards, max);
}

const tidy = (yards: number, units: 'yards' | 'meters') => String(Number(formatDistance(yards, units, 1)));

function EditorForm({ shot: current, formId, onDone }: { shot: Shot; formId: string; onDone: () => void }) {
  // Fixed while the form is open: another tab can change the units or the shot, and "150" must not turn into meters.
  const [shot] = useState(current);
  const [units] = useState(() => useApp.getState().settings.units);
  const clubs = useApp((s) => s.clubs);
  const updateShot = useApp((s) => s.updateShot);
  const initialCarry = tidy(shot.carry, units);
  const initialAmount = shot.lateral === 0 ? '' : tidy(Math.abs(shot.lateral), units);
  const [clubId, setClubId] = useState(shot.clubId);
  const [carry, setCarry] = useState(initialCarry);
  const [dir, setDir] = useState<Side>(shot.lateral > 0 ? 'right' : shot.lateral < 0 ? 'left' : 'straight');
  const [amount, setAmount] = useState(initialAmount);
  const [quality, setQuality] = useState<ShotQuality>(shot.quality);
  const [source, setSource] = useState<ShotSource>(shot.source);
  const [notes, setNotes] = useState(shot.notes);
  const [errors, setErrors] = useState<{ carry?: string; amount?: string }>({});

  return (
    <form
      id={formId}
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // Untouched fields keep the stored value, so display rounding never drifts a shot.
        const c = carry === initialCarry ? shot.carry : readDistance(carry, units, LIMITS.maxCarry, 'carry');
        const a = dir === 'straight' ? 0 : amount === initialAmount && amount ? Math.abs(shot.lateral) : readDistance(amount, units, LIMITS.maxLateral, 'side distance');
        if (typeof c === 'string' || typeof a === 'string') {
          setErrors({ carry: typeof c === 'string' ? c : undefined, amount: typeof a === 'string' ? a : undefined });
          return;
        }
        const next = { clubId, carry: c, lateral: dir === 'left' ? -a : a, quality, source, notes: notes.trim() };
        // Send only what was edited, so a change made elsewhere to another field survives.
        const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== shot[k as keyof typeof next])) as Partial<typeof next>;
        updateShot(shot.id, patch)
          .then(onDone)
          .catch(() => {});
      }}
    >
      <Field label="Club">
        {(p) => (
          <Select {...p} value={clubId} onChange={(e) => setClubId(e.target.value)}>
            {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        )}
      </Field>
      <Field label={`Carry (${unitLabel(units)})`} error={errors.carry}>
        {(p) => <Input {...p} inputMode="decimal" value={carry} onChange={(e) => setCarry(e.target.value)} />}
      </Field>
      <Segmented label="Side" value={dir} onChange={setDir} options={SIDE_OPTIONS} />
      {dir !== 'straight' && (
        <Field label={`Distance offline (${unitLabel(units)})`} error={errors.amount}>
          {(p) => <Input {...p} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
      )}
      <Segmented label="Quality" value={quality} onChange={setQuality} options={QUALITY_OPTIONS} />
      <Segmented label="Source" value={source} onChange={setSource} options={[{ value: 'estimated', label: 'Estimated' }, { value: 'measured', label: 'Measured' }]} />
      <Field label="Notes">
        {(p) => <Textarea {...p} maxLength={LIMITS.maxNotes} value={notes} onChange={(e) => setNotes(e.target.value)} />}
      </Field>
    </form>
  );
}

/** Edit every field of one shot. Open while `shot` is set. */
export function ShotEditor({ shot, onClose }: { shot: Shot | null; onClose: () => void }) {
  return (
    <Dialog
      open={shot !== null}
      onClose={onClose}
      title="Edit shot"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" form="shot-editor" variant="primary">Save shot</Button>
        </>
      }
    >
      {shot && <EditorForm key={shot.id} shot={shot} formId="shot-editor" onDone={onClose} />}
    </Dialog>
  );
}
