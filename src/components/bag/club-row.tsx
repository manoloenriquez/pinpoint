'use client';
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Pencil, Trash2 } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import Link from 'next/link';
import { useId } from 'react';
import { Button, cx, SampleBadge, Stat } from '@/components/ui';
import { clubStats, type ClubStats } from '@/lib/stats';
import type { Club, Hand, Shot, Units } from '@/lib/types';
import { formatDistance, formatPercent, unitLabel } from '@/lib/units';
import { distance } from '@/components/practice/format';

export interface Scale {
  lo: number;
  hi: number;
  ticks: { at: number; label: number }[];
}
export const position = (scale: Scale, yards: number) => `${((yards - scale.lo) / (scale.hi - scale.lo)) * 100}%`;

/** Every recorded carry as a tick, the average marked, one standard deviation shaded. */
function CarryStrip({ shots, stats, scale }: { shots: Shot[]; stats: ClubStats; scale: Scale }) {
  return (
    <div aria-hidden className="relative h-10 w-full">
      {scale.ticks.map((t) => <span key={t.label} className="absolute inset-y-0 w-px bg-rule/70" style={{ left: position(scale, t.at) }} />)}
      <span className="absolute inset-x-0 top-1/2 h-px bg-rule" />
      {stats.carrySd !== null && (
        <span
          className="absolute top-2 h-6 rounded bg-sage-soft/80"
          style={{ left: position(scale, stats.meanCarry! - stats.carrySd), width: `${((2 * stats.carrySd) / (scale.hi - scale.lo)) * 100}%` }}
        />
      )}
      {shots.map((s) => <span key={s.id} className="absolute top-3 h-4 w-px bg-forest-800/40" style={{ left: position(scale, s.carry) }} />)}
      {stats.meanCarry !== null && <span className="absolute top-1 h-8 w-[3px] -translate-x-1/2 rounded-sm bg-forest-900" style={{ left: position(scale, stats.meanCarry) }} />}
    </div>
  );
}

function missText(s: ClubStats, hand: Hand, units: Units): string {
  if (s.tendency === 'right' || s.tendency === 'left') {
    const shape = (s.tendency === 'right') === (hand === 'right') ? 'fade' : 'draw';
    return `Misses ${s.tendency} (${shape} side), ${distance(Math.abs(s.meanLateral!), units)} on average`;
  }
  if (s.tendency === 'centered') return 'No consistent miss to either side';
  return 'Needs 10 shots before a side can be called';
}

function recentText(s: ClubStats, units: Units): string {
  const { carryDelta, absLateralDelta } = s.recent!;
  const part = (d: number, more: string, less: string) =>
    Number(formatDistance(Math.abs(d), units)) === 0 ? null : `${distance(Math.abs(d), units)} ${d > 0 ? more : less}`;
  const parts = [part(carryDelta, 'longer', 'shorter'), part(absLateralDelta, 'further offline', 'straighter')].filter(Boolean);
  return parts.length ? `Last ${s.recent!.n} shots are ${parts.join(' and ')} than before.` : `Last ${s.recent!.n} shots match your earlier ones.`;
}

export function ClubRow({ club, shots, scale, units, hand, open, gap, first, last, onToggle, onMove, onDragEnd, onEdit, onDelete }: {
  club: Club;
  shots: Shot[];
  scale: Scale;
  units: Units;
  hand: Hand;
  open: boolean;
  /** Average carry difference to the next club in the bag, yards. */
  gap: { yards: number; to: string } | null;
  first: boolean;
  last: boolean;
  onToggle: () => void;
  onMove: (delta: -1 | 1) => void;
  onDragEnd: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const controls = useDragControls();
  const panel = useId();
  const stats = clubStats(shots);
  const unit = unitLabel(units);

  return (
    <Reorder.Item as="li" value={club.id} dragListener={false} dragControls={controls} onDragEnd={onDragEnd} className="relative border-b border-rule bg-ivory">
      <div className="grid grid-cols-[44px_minmax(0,1fr)_auto_44px] items-center gap-x-2 py-2 md:grid-cols-[44px_190px_96px_minmax(0,1fr)_44px] md:gap-x-4">
        <button
          type="button"
          aria-label={`Reorder ${club.name}`}
          title="Drag, or press the up and down arrow keys"
          className="flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-lg text-ink-2 hover:bg-ink/7 active:cursor-grabbing"
          onPointerDown={(e) => controls.start(e)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            onMove(e.key === 'ArrowUp' ? -1 : 1);
          }}
        >
          <GripVertical size={18} aria-hidden />
        </button>
        <div className="min-w-0">
          <h2 className="display truncate text-[21px]">{club.name}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-ink-2">
            <SampleBadge n={stats.n} />
            {stats.n > 0 && <span className="tnum">{stats.n} {stats.n === 1 ? 'shot' : 'shots'}</span>}
          </div>
        </div>
        {stats.n ? (
          <div className="text-right">
            <div className="figure text-[30px]">{formatDistance(stats.meanCarry, units)}<span className="ml-1 text-[14px] font-medium text-ink-2">{unit}</span></div>
            <span className="sr-only">average carry</span>
            {(stats.tendency === 'left' || stats.tendency === 'right') && (
              <div className="tnum mt-1 text-[13px] text-ink-2">{formatDistance(Math.abs(stats.meanLateral!), units)} {stats.tendency}</div>
            )}
          </div>
        ) : (
          <p className="text-right text-[13.5px] text-ink-2 md:col-span-2 md:text-left">
            No shots yet. <Link href="/practice" className="inline-flex min-h-11 items-center font-medium text-forest-800 underline underline-offset-4">Log shots</Link>
          </p>
        )}
        {stats.n > 0 && (
          <div className="col-span-3 col-start-2 row-start-2 md:col-span-1 md:col-start-4 md:row-start-1">
            <CarryStrip shots={shots} stats={stats} scale={scale} />
          </div>
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          aria-label={`${club.name} details`}
          onClick={onToggle}
          className="col-start-4 row-start-1 flex size-11 items-center justify-center rounded-lg hover:bg-ink/7 md:col-start-5"
        >
          <ChevronDown size={20} aria-hidden className={cx('transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      {open && (
        <div id={panel} className="rounded-xl bg-paper px-4 py-4 mb-3 sm:px-6">
          {stats.n > 0 && (
            <>
              <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
                <Stat label="Average carry" value={formatDistance(stats.meanCarry, units)} unit={unit} />
                <Stat label="Median carry" value={formatDistance(stats.medianCarry, units)} unit={unit} />
                <Stat label="Carry consistency" value={stats.carrySd === null ? '–' : `±${formatDistance(stats.carrySd, units, 1)}`} unit={unit} note="One standard deviation" />
                <Stat label="Average miss offline" value={formatDistance(stats.meanAbsLateral, units)} unit={unit} note="Either side" />
                <Stat label="Dispersion width" value={formatDistance(stats.width80, units)} unit={unit} note="Middle 80%, side to side" />
                <Stat label="Finished left" value={formatPercent(stats.leftShare!)} />
                <Stat label="Finished right" value={formatPercent(stats.rightShare!)} />
                <Stat label="Sample" value={stats.n} unit={stats.n === 1 ? 'shot' : 'shots'} />
              </div>
              <p className="mt-5 font-medium">{missText(stats, hand, units)}</p>
              {stats.recent && <p className="mt-1 text-[14px] text-ink-2">{recentText(stats, units)}</p>}
              {gap && <p className="mt-1 text-[14px] text-ink-2">Average carry is {distance(Math.abs(gap.yards), units)} {gap.yards >= 0 ? 'longer' : 'shorter'} than your {gap.to}.</p>}
            </>
          )}
          <p className="mt-2 text-[13.5px] text-ink-2">{club.category[0].toUpperCase() + club.category.slice(1)}{club.loft !== null && `, ${club.loft}° loft`}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={onEdit} aria-label={`Edit ${club.name}`}><Pencil size={16} aria-hidden />Edit</Button>
            <Button disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${club.name} up`}><ArrowUp size={16} aria-hidden />Move up</Button>
            <Button disabled={last} onClick={() => onMove(1)} aria-label={`Move ${club.name} down`}><ArrowDown size={16} aria-hidden />Move down</Button>
            <Button variant="ghost" className="text-clay" onClick={onDelete} aria-label={`Delete ${club.name}`}><Trash2 size={16} aria-hidden />Delete</Button>
          </div>
        </div>
      )}
    </Reorder.Item>
  );
}
