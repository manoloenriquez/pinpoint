'use client';
import { X } from 'lucide-react';
import { useMemo } from 'react';
import { Button, cx, IconButton } from '@/components/ui';
import { bearing, distance } from '@/lib/geometry';
import { hashSeed } from '@/lib/rng';
import { buildModel, drawDeviates, evaluate, type Outcome } from '@/lib/sim/engine';
import { describeAim, planScore, weightsFor } from '@/lib/sim/strategy';
import type { Point } from '@/lib/types';
import { formatDistance, formatPercent, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { MAX_PINS, useSim, type PinnedPlan } from '@/store/sim';
import { LieBar } from './lies';
import type { Simulator } from './use-simulator';

const DRAWS = 10_000;

interface Column {
  id: string;
  title: string;
  aim: string;
  outcome: Outcome | null;
  score: number | null;
  plan: PinnedPlan | null;
}

/** Side-by-side plans on the same hole. All columns share one set of random draws. */
export function ComparePanel({ s, dragging, onUse }: { s: Simulator; dragging: boolean; onUse: (p: { clubId: string; start: Point; target: Point }) => void }) {
  const { units, model: kind, risk } = useApp((a) => a.settings);
  const pinned = useSim((x) => x.pinned);
  const pin = useSim((x) => x.pin);
  const unpin = useSim((x) => x.unpin);
  const seed = useSim((x) => x.seed);
  const here = useMemo(() => pinned.filter((p) => p.holeId === s.hole.id), [pinned, s.hole.id]);
  const { compiled, clubs, shotsFor, club, start, target } = s;

  const columns = useMemo<Column[]>(() => {
    const w = weightsFor(risk);
    const column = (id: string, clubId: string, from: Point, to: Point, plan: PinnedPlan | null): Column => {
      const c = clubs.find((x) => x.id === clubId);
      const m = c ? buildModel(shotsFor(c.id), kind) : null;
      const theta = bearing(from, to);
      const outcome = m ? evaluate(drawDeviates(m, dragging ? 1000 : DRAWS, hashSeed(seed, 'compare')), compiled, from, theta) : null;
      return {
        id, plan, outcome, title: c?.name ?? 'Deleted club',
        aim: describeAim(theta, from, compiled.flag, m?.mean.y ?? distance(from, to), units),
        score: outcome ? planScore(outcome, w, distance(from, compiled.flag)) : null,
      };
    };
    return [...(club ? [column('current', club.id, start, target, null)] : []), ...here.map((p) => column(p.id, p.clubId, p.start, p.target, p))];
  }, [club, start, target, here, clubs, shotsFor, compiled, kind, risk, seed, units, dragging]);

  const sameStart = here.every((p) => distance(p.start, start) < 0.5);
  const rows: { label: string; get: (o: Outcome) => number; show: (v: number) => string; low?: boolean }[] = [
    { label: 'Fairway or green', get: (o) => o.prob.fairway + o.prob.green, show: (v) => formatPercent(v) },
    { label: 'Rough', get: (o) => o.prob.rough, show: (v) => formatPercent(v), low: true },
    { label: 'Bunker', get: (o) => o.prob.bunker, show: (v) => formatPercent(v), low: true },
    { label: 'Water', get: (o) => o.prob.water, show: (v) => formatPercent(v), low: true },
    { label: 'Out of bounds', get: (o) => o.prob.ob, show: (v) => formatPercent(v), low: true },
    { label: `Average left, ${unitLabel(units)}`, get: (o) => o.meanRemaining, show: (v) => formatDistance(v, units), low: true },
  ];

  return (
    <div className="px-5 pt-5 pb-7 sm:px-6">
      <p className="text-[14.5px] text-ink-2">Keep a plan, then change the club or the aim. Every plan is tested on the same {dragging ? '1,000 random draws while you drag' : '10,000 random draws'}, so the differences come from the plan.</p>
      <Button variant="primary" className="mt-4 w-full" disabled={!club || !s.result} onClick={() => club && pin({ holeId: s.hole.id, clubId: club.id, start, target })}>
        {here.length >= MAX_PINS ? 'Keep this plan, replace the oldest' : 'Keep this plan'}
      </Button>
      {columns.length > 0 && (
        <div className="-mx-5 mt-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
          <table className="tnum w-full text-[14px]" data-testid="compare-table">
            <thead>
              <tr className="align-top">
                <th className="min-w-[6.2rem]"><span className="sr-only">Measure</span></th>
                {columns.map((c) => (
                  <th key={c.id} scope="col" className={cx('relative min-w-[6.4rem] rounded-t-lg px-2.5 pt-2.5 pb-2 text-left font-normal', !c.plan && 'bg-forest-100')}>
                    <div className="flex items-start justify-between gap-1">
                      <span className="text-[13px] text-ink-2">{c.plan ? 'Kept' : 'Current'}</span>
                      {c.plan && <IconButton label={`Remove ${c.title} plan`} className="absolute top-1 right-0 size-8" onClick={() => unpin(c.id)}><X size={15} /></IconButton>}
                    </div>
                    <div className="leading-tight font-semibold">{c.title}</div>
                    <div className="mt-0.5 text-[12.5px] leading-snug text-ink-2 first-letter:uppercase">{c.aim}</div>
                    {c.outcome && <LieBar prob={c.outcome.prob} className="mt-2 h-2" />}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const vals = columns.map((c) => (c.outcome ? r.get(c.outcome) : null));
                const known = vals.filter((v) => v !== null);
                const best = r.low ? Math.min(...known) : Math.max(...known);
                const shown = new Set(known.map(r.show));
                return (
                  <tr key={r.label} className="border-t border-rule/70">
                    <th scope="row" className="py-2 pr-2 text-left font-normal text-ink-2">{r.label}</th>
                    {columns.map((c, i) => (
                      <td key={c.id} className={cx('px-2.5 py-2', !c.plan && 'bg-forest-100', shown.size > 1 && vals[i] !== null && r.show(vals[i]) === r.show(best) && 'font-bold')}>
                        {vals[i] === null ? 'Too few shots' : r.show(vals[i])}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {sameStart && (
                <tr className="border-t border-rule/70">
                  <th scope="row" className="py-2 pr-2 text-left font-normal text-ink-2">Plan score</th>
                  {columns.map((c) => <td key={c.id} className={cx('px-2.5 py-2', !c.plan && 'bg-forest-100')}>{c.score?.toFixed(0) ?? '–'}</td>)}
                </tr>
              )}
              <tr>
                <td />
                {columns.map((c) => (
                  <td key={c.id} className={cx('px-1.5 py-2.5', !c.plan && 'rounded-b-lg bg-forest-100')}>
                    {c.plan && c.outcome && <Button size="sm" onClick={() => onUse(c.plan!)} aria-label={`Use ${c.title} plan`}>Use</Button>}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[13px] text-ink-2">
        Bold marks the best value in a row. {sameStart ? 'Scores use your risk preference and are a planning rule of thumb, not strokes gained.' : 'Scores are hidden because these plans start from different spots.'}
      </p>
    </div>
  );
}
