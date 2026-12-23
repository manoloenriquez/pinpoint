'use client';
import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { cx, IconButton } from '@/components/ui';
import type { Shot } from '@/lib/types';
import { formatDistance, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';
import { distance, side } from './format';
import { QUALITY_LABEL, ShotEditor } from './shot-editor';

/** Delete with a way back: the same record, id and time included, is put back. */
export function removeShot(shot: Shot): void {
  useApp
    .getState()
    .deleteShot(shot.id)
    .then(() =>
      toast('Shot deleted', 'info', {
        label: 'Undo',
        run: () => {
          const { sessions, clubs, shots, importBatch } = useApp.getState();
          if (shots.some((s) => s.id === shot.id)) return;
          if (!sessions.some((s) => s.id === shot.sessionId) || !clubs.some((c) => c.id === shot.clubId)) return toast('That session or club no longer exists.', 'error');
          importBatch(() => ({ clubs: [], sessions: [], shots: [shot] })).catch(() => {});
        },
      }),
    )
    .catch(() => {});
}

/** `shots` are shown in the order given. */
export function ShotTable({ shots, caption }: { shots: Shot[]; caption: string }) {
  const units = useApp((s) => s.settings.units);
  const clubs = useApp((s) => s.clubs);
  const [editing, setEditing] = useState<string | null>(null);
  const club = new Map(clubs.map((c) => [c.id, c]));

  return (
    <>
      <table className="tnum w-full border-collapse text-[14px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-rule text-left text-[13px] text-ink-2">
            <th scope="col" className="py-2 pr-2 font-medium">Club</th>
            <th scope="col" className="px-2 py-2 text-right font-medium">Carry ({unitLabel(units)})</th>
            <th scope="col" className="px-2 py-2 font-medium">Side</th>
            <th scope="col" className="hidden px-2 py-2 font-medium sm:table-cell">Quality</th>
            <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {shots.map((s) => {
            const c = club.get(s.clubId);
            const label = `${c?.name ?? 'Unknown club'}, ${distance(s.carry, units)}, ${side(s.lateral, units)}`;
            return (
              <tr key={s.id} className="border-b border-rule/70 align-middle">
                <th scope="row" className="py-1 pr-2 text-left font-medium">
                  <span className="flex items-center gap-2">
                    <span
                      role="img"
                      aria-label={s.source === 'measured' ? 'Measured' : 'Estimated'}
                      title={s.source === 'measured' ? 'Measured' : 'Estimated'}
                      className={cx('size-2 shrink-0 rounded-full', s.source === 'measured' ? 'bg-forest-700' : 'ring-[1.5px] ring-ink-2 ring-inset')}
                    />
                    <span title={c?.name}>{c?.shortName ?? '?'}</span>
                  </span>
                </th>
                <td className="figure px-2 text-right text-[19px]">{formatDistance(s.carry, units)}</td>
                <td className="px-2">
                  {side(s.lateral, units)}
                  {s.quality !== 'ok' && <span className="block text-[12.5px] text-ink-2 sm:hidden">{QUALITY_LABEL[s.quality]}</span>}
                  {s.notes && <span className="block max-w-[16ch] truncate text-[12.5px] text-ink-2 sm:max-w-[28ch]" title={s.notes}>{s.notes}</span>}
                </td>
                <td className="hidden px-2 text-ink-2 sm:table-cell">{QUALITY_LABEL[s.quality]}</td>
                <td className="w-[88px] py-0.5">
                  <span className="flex justify-end">
                    <IconButton label={`Edit shot: ${label}`} className="!size-11" onClick={() => setEditing(s.id)}><Pencil size={17} /></IconButton>
                    <IconButton label={`Delete shot: ${label}`} className="!size-11" onClick={() => removeShot(s)}><Trash2 size={17} /></IconButton>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ShotEditor shot={shots.find((s) => s.id === editing) ?? null} onClose={() => setEditing(null)} />
    </>
  );
}
