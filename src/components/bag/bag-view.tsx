'use client';
import { Plus } from 'lucide-react';
import { Reorder } from 'motion/react';
import { useState } from 'react';
import { Button, ConfirmDialog, Dialog, EmptyState, Page, Segmented } from '@/components/ui';
import { STARTER_BAG } from '@/lib/demo/starter-bag';
import { newId } from '@/lib/id';
import { mean } from '@/lib/stats';
import { fromDisplay, toDisplay, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { useShotsByClub } from '@/store/selectors';
import { toast } from '@/store/toast';
import { ClubForm } from './club-form';
import { ClubRow, position, type Scale } from './club-row';

export function BagView() {
  const clubs = useApp((s) => s.clubs);
  const units = useApp((s) => s.settings.units);
  const hand = useApp((s) => s.settings.hand);
  const updateSettings = useApp((s) => s.updateSettings);
  const byClub = useShotsByClub();
  const [open, setOpen] = useState<string | null>(null);
  /** null = closed, 'new' = adding, otherwise the club being edited. */
  const [form, setForm] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const ids = dragOrder ?? clubs.map((c) => c.id);
  const ordered = ids.flatMap((id) => clubs.find((c) => c.id === id) ?? []);
  const doomed = clubs.find((c) => c.id === deleting);
  const doomedShots = doomed ? (byClub.get(doomed.id)?.length ?? 0) : 0;

  // One distance scale for every row, so the gaps between clubs are visible.
  const carries = clubs.flatMap((c) => (byClub.get(c.id) ?? []).map((s) => s.carry));
  const lo = carries.length ? Math.floor((toDisplay(Math.min(...carries), units) - 5) / 25) * 25 : 0;
  const hi = carries.length ? Math.ceil((toDisplay(Math.max(...carries), units) + 5) / 25) * 25 : 250;
  const step = hi - lo > 150 ? 50 : 25;
  const scale: Scale = { lo: fromDisplay(Math.max(0, lo), units), hi: fromDisplay(hi, units), ticks: [] };
  for (let v = Math.ceil((Math.max(0, lo) + 1) / step) * step; v < hi; v += step) scale.ticks.push({ at: fromDisplay(v, units), label: v });

  const move = (id: string, delta: -1 | 1) => {
    const next = clubs.map((c) => c.id);
    const i = next.indexOf(id);
    const j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    const name = clubs[i].name;
    useApp.getState().reorderClubs(next).then(() => setAnnouncement(`${name} moved to position ${j + 1} of ${next.length}`)).catch(() => {});
  };

  const addStandard = async () => {
    setAdding(true);
    try {
      const now = Date.now();
      await useApp.getState().importBatch((stored) => ({ clubs: STARTER_BAG.map((c, i) => ({ ...c, id: newId(), order: stored.clubs.length + i, createdAt: now })), sessions: [], shots: [] }));
      toast('Standard set added');
    } catch {
      // The store has already reported it.
    }
    setAdding(false);
  };

  return (
    <Page
      title="My Bag"
      intro="How far each club carries and where it misses, on one scale."
      actions={clubs.length > 0 && <Button variant="primary" onClick={() => setForm('new')}><Plus size={18} aria-hidden />Add club</Button>}
    >
      <div className="mb-6 flex flex-wrap gap-x-6 gap-y-3">
        <div>
          <div className="mb-1 text-[13px] text-ink-2">Distances in</div>
          <Segmented label="Distance units" value={units} onChange={(v) => void updateSettings({ units: v }).catch(() => {})} options={[{ value: 'yards', label: 'Yards' }, { value: 'meters', label: 'Meters' }]} />
        </div>
        <div>
          <div className="mb-1 text-[13px] text-ink-2">You play</div>
          <Segmented label="Dominant hand" value={hand} onChange={(v) => void updateSettings({ hand: v }).catch(() => {})} options={[{ value: 'right', label: 'Right-handed' }, { value: 'left', label: 'Left-handed' }]} />
        </div>
      </div>

      {!clubs.length ? (
        <EmptyState
          title="No clubs in your bag"
          body="Start with a common 13-club set and edit it, or add clubs one at a time."
          action={
            <>
              <Button variant="primary" disabled={adding} onClick={() => void addStandard()}>Add standard set</Button>
              <Button onClick={() => setForm('new')}>Add one club</Button>
            </>
          }
        />
      ) : (
        <>
          {carries.length > 0 && (
            <div aria-hidden className="grid grid-cols-[44px_minmax(0,1fr)_auto_44px] gap-x-2 border-b border-rule pb-1 md:grid-cols-[44px_190px_96px_minmax(0,1fr)_44px] md:gap-x-4">
              <span className="col-start-2 text-[13px] text-ink-2 md:col-span-2">Average carry ({unitLabel(units)})</span>
              <div className="tnum relative col-span-3 col-start-2 h-5 text-[12.5px] text-ink-2 md:col-span-1 md:col-start-4">
                {scale.ticks.map((t) => <span key={t.label} className="absolute -translate-x-1/2" style={{ left: position(scale, t.at) }}>{t.label}</span>)}
              </div>
            </div>
          )}
          <Reorder.Group as="ol" axis="y" values={ids} onReorder={setDragOrder}>
            {ordered.map((club, i) => {
              const shots = byClub.get(club.id) ?? [];
              const next = ordered[i + 1];
              const here = mean(shots.map((s) => s.carry));
              const there = next ? mean((byClub.get(next.id) ?? []).map((s) => s.carry)) : null;
              return (
                <ClubRow
                  key={club.id}
                  club={club}
                  shots={shots}
                  scale={scale}
                  units={units}
                  hand={hand}
                  open={open === club.id}
                  gap={here !== null && there !== null ? { yards: here - there, to: next.name } : null}
                  first={i === 0}
                  last={i === ordered.length - 1}
                  onToggle={() => setOpen(open === club.id ? null : club.id)}
                  onMove={(d) => move(club.id, d)}
                  onDragEnd={() => {
                    if (dragOrder) void useApp.getState().reorderClubs(dragOrder).catch(() => {});
                    setDragOrder(null);
                  }}
                  onEdit={() => setForm(club.id)}
                  onDelete={() => setDeleting(club.id)}
                />
              );
            })}
          </Reorder.Group>
          <p className="mt-3 text-[13px] text-ink-2">Thin marks are recorded carries, the dark line is the average and the shaded band is one standard deviation either side.</p>
        </>
      )}
      <p aria-live="polite" className="sr-only">{announcement}</p>

      <Dialog
        open={form !== null}
        onClose={() => setForm(null)}
        title={form === 'new' ? 'Add club' : 'Edit club'}
        footer={
          <>
            <Button onClick={() => setForm(null)}>Cancel</Button>
            <Button type="submit" form="club-form" variant="primary">{form === 'new' ? 'Add club' : 'Save changes'}</Button>
          </>
        }
      >
        {form !== null && <ClubForm key={form} club={clubs.find((c) => c.id === form) ?? null} onDone={() => setForm(null)} />}
      </Dialog>
      <ConfirmDialog
        open={!!doomed}
        title={`Delete ${doomed?.name ?? 'club'}?`}
        body={doomedShots ? `Its ${doomedShots} logged ${doomedShots === 1 ? 'shot' : 'shots'} will be deleted too. This cannot be undone.` : 'No shots are logged with it.'}
        confirmLabel="Delete club"
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (doomed) void useApp.getState().deleteClub(doomed.id).then(() => toast(`${doomed.name} deleted`)).catch(() => {});
        }}
      />
    </Page>
  );
}
