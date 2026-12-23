'use client';
import { useState } from 'react';
import { Field, Input, Select } from '@/components/ui';
import { CLUB_CATEGORIES, LIMITS, type Club, type ClubCategory } from '@/lib/types';
import { useApp } from '@/store/app';

const CATEGORY: Record<ClubCategory, string> = { driver: 'Driver', wood: 'Wood', hybrid: 'Hybrid', iron: 'Iron', wedge: 'Wedge', custom: 'Custom' };

/** Add (no `club`) or edit. Submitted by a button with form="club-form". */
export function ClubForm({ club, onDone }: { club: Club | null; onDone: () => void }) {
  const addClub = useApp((s) => s.addClub);
  const updateClub = useApp((s) => s.updateClub);
  const [name, setName] = useState(club?.name ?? '');
  const [shortName, setShort] = useState(club?.shortName ?? '');
  const [category, setCategory] = useState<ClubCategory>(club?.category ?? 'iron');
  const [loft, setLoft] = useState(club?.loft == null ? '' : String(club.loft));
  const [errors, setErrors] = useState<{ name?: string; short?: string; loft?: string }>({});
  const [busy, setBusy] = useState(false);

  return (
    <form
      id="club-form"
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const l = loft.trim() ? Number(loft) : null;
        const next = {
          name: name.trim() ? undefined : 'Enter a name.',
          short: shortName.trim() ? undefined : 'Enter a short name, up to 4 characters.',
          loft: l === null || (Number.isFinite(l) && l >= 0 && l <= 80) ? undefined : 'Loft is a number from 0 to 80.',
        };
        setErrors(next);
        if (next.name || next.short || next.loft) return;
        const values = { name: name.trim(), shortName: shortName.trim(), category, loft: l };
        setBusy(true);
        (club ? updateClub(club.id, values) : addClub(values)).then(onDone).catch(() => setBusy(false));
      }}
    >
      <Field label="Club name" error={errors.name}>
        {(p) => <Input {...p} autoFocus maxLength={LIMITS.maxName} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Short name" hint="Shown on the club picker, such as 7i or 56°." error={errors.short}>
        {(p) => <Input {...p} maxLength={4} value={shortName} onChange={(e) => setShort(e.target.value)} />}
      </Field>
      <Field label="Category">
        {(p) => (
          <Select {...p} value={category} onChange={(e) => setCategory(e.target.value as ClubCategory)}>
            {CLUB_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY[c]}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Loft in degrees (optional)" error={errors.loft}>
        {(p) => <Input {...p} inputMode="decimal" value={loft} onChange={(e) => setLoft(e.target.value)} />}
      </Field>
    </form>
  );
}
