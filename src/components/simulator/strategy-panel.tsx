'use client';
import { useState } from 'react';
import { Button, cx } from '@/components/ui';
import { distance } from '@/lib/geometry';
import { describeAim, explain, PROFILES, weightsFor, type Plan, type Recommendation } from '@/lib/sim/strategy';
import { MIN_SHOTS_TO_RECOMMEND } from '@/lib/stats';
import { formatDistance, formatPercent, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { LieBar } from './lies';
import type { Simulator, StrategyState } from './use-simulator';

export function StrategyPanel({ s, strategy, onUse }: { s: Simulator; strategy: StrategyState; onUse: (p: Plan) => void }) {
  const { units, risk } = useApp((a) => a.settings);
  const update = useApp((a) => a.updateSettings);
  const [draft, setDraft] = useState<number | null>(null);
  const value = draft ?? risk;
  const u = unitLabel(units);
  const { result, stale } = strategy;
  const commit = (v: number) => {
    setDraft(null);
    void update({ risk: v }).catch(() => {});
  };
  const mine = result?.recommendations.at(-1);
  const profiles = result?.recommendations.slice(0, 3) ?? [];
  const w = weightsFor(value);

  return (
    <div className="flex flex-col gap-6 px-5 pt-5 pb-7 sm:px-6">
      <section aria-label="Risk preference">
        <div className="flex items-baseline justify-between">
          <label htmlFor="risk" className="font-semibold">Risk preference</label>
          <span className="text-[14px] text-ink-2">{value < 0.17 ? 'Conservative' : value < 0.34 ? 'Leaning safe' : value <= 0.66 ? 'Balanced' : value <= 0.83 ? 'Leaning bold' : 'Aggressive'}</span>
        </div>
        <input
          id="risk" type="range" min={0} max={1} step={0.05} value={value} className="app-range mt-1"
          style={{ '--track': `linear-gradient(90deg, var(--color-forest-700) ${value * 100}%, var(--color-rule) ${value * 100}%)` } as React.CSSProperties}
          onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={() => commit(value)} onKeyUp={() => commit(value)} onBlur={() => draft !== null && commit(value)}
        />
        <div className="flex justify-between text-[13px] text-ink-2"><span>Avoid trouble</span><span>Chase distance</span></div>
      </section>

      {!result ? (
        <p role="status" className="py-10 text-center text-ink-2">Comparing clubs and aims…</p>
      ) : !mine ? (
        <div className="rounded-xl bg-amber-soft px-4 py-4 text-[14.5px] text-amber-ink">
          No recommendation yet. A club needs at least {MIN_SHOTS_TO_RECOMMEND} recorded shots before Pinpoint will suggest it.
        </div>
      ) : (
        <div className={cx('flex flex-col gap-6 transition-opacity duration-200', stale && 'opacity-60')} aria-busy={stale}>
          <section aria-label="Recommended plan" data-testid="recommendation" data-stale={stale}>
            <h2 className="display text-[31px]">{mine.keepCurrent ? `Stay with ${mine.plan.clubName}` : mine.plan.clubName}</h2>
            <p className="mt-2 text-[15px]" data-testid="explanation">{explain(mine, s.start, s.hole.flag, units)}</p>
            <Against rec={mine} />
            {!mine.keepCurrent && <Button variant="primary" className="mt-4 w-full" disabled={stale} onClick={() => onUse(mine.plan)}>Use this plan</Button>}
          </section>

          <section aria-label="Strategy profiles" className="border-t border-rule pt-5">
            <h3 className="font-semibold">Three ways to play it</h3>
            <ul className="mt-2 divide-y divide-rule">
              {profiles.map((r, i) => (
                <li key={PROFILES[i].id} className="py-3.5" data-testid={`profile-${PROFILES[i].id}`} data-club={r.plan.clubId}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] text-ink-2">{PROFILES[i].label}</div>
                      <div className="font-semibold">{r.plan.clubName}</div>
                      <div className="text-[13.5px] text-ink-2 first-letter:uppercase">{describeAim(r.plan.theta, s.start, s.hole.flag, r.plan.meanCarry, units)}</div>
                    </div>
                    <Button size="sm" disabled={stale} onClick={() => onUse(r.plan)} aria-label={`Use the ${PROFILES[i].label.toLowerCase()} plan`}>Use</Button>
                  </div>
                  <LieBar prob={r.plan.outcome.prob} className="mt-2.5 h-2" />
                  <div className="tnum mt-1.5 flex justify-between text-[13px] text-ink-2">
                    <span>{formatPercent(r.plan.outcome.prob.fairway + r.plan.outcome.prob.green)} short grass</span>
                    <span>{formatPercent(r.plan.outcome.prob.water + r.plan.outcome.prob.ob)} penalty</span>
                    <span>{formatDistance(r.plan.outcome.meanRemaining, units)} {u} left</span>
                  </div>
                </li>
              ))}
            </ul>
            {result.skipped.length > 0 && (
              <p className="text-[13px] text-ink-2">
                Not considered: {result.skipped.map((c) => `${c.name} (${c.shots})`).join(', ')}. Fewer than {MIN_SHOTS_TO_RECOMMEND} usable shots.
              </p>
            )}
          </section>
        </div>
      )}

      <details className="border-t border-rule pt-4 text-[13.5px] text-ink-2">
        <summary className="font-medium text-ink">How the score works</summary>
        <p className="mt-2">
          The score is a planning rule of thumb, not strokes gained, and it has not been checked against real scoring data. From 0 (out of bounds every time) to 100 (at the flag), it charges for distance left and for where the ball lands. At your risk setting:
        </p>
        <table className="tnum mt-2 w-full">
          <tbody>
            {([['Each 100 yards left', w.distancePer100], ['Rough', w.lie.rough], ['Bunker', w.lie.bunker], ['Water', w.lie.water], ['Out of bounds, plus replaying the distance', w.lie.ob], ['Green', w.lie.green]] as const).map(([k, v]) => (
              <tr key={k}><td className="py-0.5">{k}</td><td className="text-right">{v < 0 ? '−' : '+'}{Math.abs(v).toFixed(2)}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2">
          Pinpoint tried {result ? result.evaluated.toLocaleString('en-US') : 'hundreds of'} club and aim combinations from {formatDistance(distance(s.start, s.hole.flag), units)} {u} out. Every plan faces the same random draws, and finalists are scored again on 10,000 fresh ones.
        </p>
      </details>
    </div>
  );
}

function Against({ rec }: { rec: Recommendation }) {
  const units = useApp((a) => a.settings.units);
  const { plan, current } = rec;
  if (!current || rec.keepCurrent) return null;
  const rows: [string, (p: Plan) => string][] = [
    ['Fairway or green', (p) => formatPercent(p.outcome.prob.fairway + p.outcome.prob.green)],
    ['Water or out of bounds', (p) => formatPercent(p.outcome.prob.water + p.outcome.prob.ob)],
    ['Bunker', (p) => formatPercent(p.outcome.prob.bunker)],
    ['Average left', (p) => `${formatDistance(p.outcome.meanRemaining, units)} ${unitLabel(units)}`],
    ['Plan score', (p) => p.score.toFixed(0)],
  ];
  return (
    <table className="tnum mt-4 w-full text-[14px]">
      <thead>
        <tr className="border-b border-rule text-[13px] text-ink-2">
          <th className="py-1.5 text-left font-normal"><span className="sr-only">Measure</span></th>
          <th className="py-1.5 text-right font-normal">Now, {current.clubName}</th>
          <th className="py-1.5 text-right font-semibold text-ink">Suggested</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, f]) => (
          <tr key={k} className="border-b border-rule/60">
            <th scope="row" className="py-1.5 text-left font-normal">{k}</th>
            <td className="text-right text-ink-2">{f(current)}</td>
            <td className="text-right font-semibold">{f(plan)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
