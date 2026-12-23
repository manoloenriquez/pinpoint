'use client';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { Button, cx, IconButton, SampleBadge, Segmented, Select, Switch } from '@/components/ui';
import { DEG, distance, holeToShot, pointAt } from '@/lib/geometry';
import { classify } from '@/lib/sim/classify';
import { describeAim } from '@/lib/sim/strategy';
import { MIN_SHOTS_TO_SIMULATE, wilson } from '@/lib/stats';
import { LIES, SIM_COUNTS, type Lie, type Point, type SamplingModel, type SimCount } from '@/lib/types';
import { formatDistance, formatLateral, formatPercent, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { LieBar, LIE_COLOR, LIE_LABEL } from './lies';
import type { Simulator } from './use-simulator';

const MODEL_HELP: Record<SamplingModel, string> = {
  smoothed: 'Picks one of your shots, then nudges it slightly. Keeps your average, spread and shot shape, and fills the gaps between recorded shots.',
  empirical: 'Replays only the exact shots you recorded. No assumptions, but nothing you have not already hit can happen.',
  normal: 'Fits a tilted bell curve to your shots. Smooth, but it hides skew and can miss occasional wild shots.',
};

export function OutcomePanel({ s, onTarget, onRun, onNextShot, onTee }: {
  s: Simulator;
  onTarget: (p: Point) => void;
  onRun: () => void;
  onNextShot: (p: Point) => void;
  onTee: () => void;
}) {
  const settings = useApp((a) => a.settings);
  const update = useApp((a) => a.updateSettings);
  const { units } = settings;
  const u = unitLabel(units);
  const { result, club, model } = s;

  if (!club || !result || !model)
    return (
      <div className="px-6 py-8">
        <h2 className="display text-[27px]">{club ? `Not enough ${club.name.toLowerCase()} shots` : 'Your bag is empty'}</h2>
        <p className="mt-2 text-ink-2">
          {club
            ? `A simulation needs at least ${MIN_SHOTS_TO_SIMULATE} recorded shots with a club, and this one has ${s.recorded}. Log a few more, or pick another club.`
            : 'Add a club and log some shots to see where they would land on this hole.'}
        </p>
      </div>
    );

  const toFlag = distance(s.start, s.hole.flag);
  const main: Lie = s.hole.fairways.length === 0 || toFlag - model.mean.y < 25 ? 'green' : 'fairway';
  const trouble = result.prob.water + result.prob.ob;
  const out = distance(s.start, s.target);
  const landing = holeToShot(s.start, s.theta, result.meanLanding);
  const nextLie = classify(s.compiled, result.meanLanding);
  const canPlayOn = nextLie !== 'water' && nextLie !== 'ob' && nextLie !== 'green';
  const nudge = (deg: number) => onTarget(pointAt(s.start, s.theta + deg * DEG, out));

  return (
    <div className="flex flex-col gap-6 px-5 pt-5 pb-7 sm:px-6">
      <section aria-label="Landing probabilities">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="figure text-[64px] leading-[0.86]" data-testid="headline-prob">{formatPercent(result.prob[main])}</div>
            <div className="mt-2 text-[14.5px] text-ink-2">find the {main}</div>
          </div>
          <div className="text-right">
            <div className={cx('figure text-[30px]', trouble >= 0.1 && 'text-clay')}>{formatPercent(trouble)}</div>
            <div className="mt-1 text-[14.5px] text-ink-2">water or out of bounds</div>
          </div>
        </div>
        <LieBar prob={result.prob} className="mt-5 h-3.5" />
        <table className="mt-3 w-full text-[14.5px]">
          <thead className="sr-only"><tr><th>Lands in</th><th>Chart</th><th>Probability</th><th>Range your sample supports</th></tr></thead>
          <tbody>
            {LIES.map((l) => {
              const p = result.prob[l];
              const [lo, hi] = wilson(p, model.n);
              return (
                <tr key={l} data-testid={`prob-${l}`} data-value={p} className={cx('h-8', p === 0 && 'text-ink-2')}>
                  <th scope="row" className="w-[7.4rem] text-left font-normal whitespace-nowrap">
                    <span className="mr-2 inline-block size-2.5 rounded-[3px] align-baseline" style={{ background: LIE_COLOR[l] }} />{LIE_LABEL[l]}
                  </th>
                  <td aria-hidden="true">
                    <span className="relative block h-2 rounded-r bg-ink/6">
                      <span className="absolute inset-y-0 left-0 rounded-r" style={{ width: `${p * 100}%`, background: LIE_COLOR[l] }} />
                      <span className="absolute top-1/2 h-[11px] -translate-y-1/2 border-x-[1.5px] border-ink/55" style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }}>
                        <span className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-ink/35" />
                      </span>
                    </span>
                  </td>
                  <td className="figure w-13 text-right text-[17px]">{formatPercent(p)}</td>
                  <td className="tnum w-[3.9rem] text-right text-[12.5px] text-ink-2">{Math.round(lo * 100)}–{Math.round(hi * 100)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-3 flex items-start gap-2.5 text-[13px] text-ink-2">
          <SampleBadge n={model.n} />
          <p>Brackets show the 95% range {model.n} recorded shots can support. More simulations do not narrow it; more practice does.</p>
        </div>
      </section>

      <section aria-label="Aim" className="border-t border-rule pt-5">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">Aim</h3>
            <p className="text-[14.5px] text-ink-2 first-letter:uppercase" data-testid="aim-text">{describeAim(s.theta, s.start, s.hole.flag, out, units)}</p>
          </div>
          <IconButton label="Aim half a degree left" className="size-11 ring-1 ring-rule" onClick={() => nudge(-0.5)}><ChevronLeft size={20} /></IconButton>
          <IconButton label="Aim half a degree right" className="size-11 ring-1 ring-rule" onClick={() => nudge(0.5)}><ChevronRight size={20} /></IconButton>
        </div>
        {Math.abs(out - model.mean.y) > 12 && (
          <p className="mt-3 rounded-lg bg-forest-100 px-3 py-2.5 text-[13.5px]" data-testid="direction-note">
            The target is {formatDistance(out, units)} {u} away, but it only sets direction. Your {club.name.toLowerCase()} still carries {formatDistance(model.mean.y, units)} {u} on average.
          </p>
        )}
        <dl className="mt-4 grid grid-cols-3 gap-3">
          {[
            ['Average carry', formatDistance(result.meanCarry, units), u, 'mean-carry'],
            ['Average miss', formatLateral(landing.x, units), u, 'mean-lateral'],
            ['Average left', formatDistance(result.meanRemaining, units), u, 'mean-remaining'],
          ].map(([label, v, unit, id]) => (
            <div key={id}>
              <dt className="text-[13px] text-ink-2">{label}</dt>
              <dd className="figure mt-1 text-[27px]" data-testid={id}>{v}<span className="ml-1 text-[14px] text-ink-2">{unit}</span></dd>
            </div>
          ))}
        </dl>
        <p className="mt-2.5 text-[13px] text-ink-2">Left is measured to the flag. A ball out of bounds counts the full distance again, because it is replayed.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" disabled={!canPlayOn} onClick={() => onNextShot(result.meanLanding)}>Play on from the average landing</Button>
          {!s.onTee && <Button size="sm" variant="ghost" onClick={onTee}><RotateCcw size={15} />Back to the tee</Button>}
        </div>
      </section>

      <section aria-label="Simulation" className="border-t border-rule pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-semibold">Simulation</h3>
          <p className="tnum text-[13.5px] text-ink-2" data-testid="sim-count" data-settled={s.settled} role="status">
            {result.n.toLocaleString('en-US')} shots{s.settled ? '' : ', preview'}
          </p>
        </div>
        <Segmented<SimCount>
          label="Number of simulated shots" className="mt-3" value={settings.simCount} onChange={(simCount) => void update({ simCount }).catch(() => {})}
          options={SIM_COUNTS.map((c) => ({ value: c, label: c.toLocaleString('en-US') }))}
        />
        <Button variant="primary" className="mt-3 w-full" onClick={onRun}>Run simulation</Button>
        <label className="mt-4 block text-[13.5px] font-medium" htmlFor="sim-model">How shots are drawn</label>
        <Select id="sim-model" className="mt-1.5" value={settings.model} onChange={(e) => void update({ model: e.target.value as SamplingModel }).catch(() => {})}>
          <option value="smoothed">Your shots, smoothed</option>
          <option value="empirical">Your exact shots</option>
          <option value="normal">Bell curve fit</option>
        </Select>
        <p className="mt-1.5 text-[13px] text-ink-2">{MODEL_HELP[settings.model]}</p>
        <div className="mt-2">
          <Switch label="Leave out outliers" hint="Your log is never changed." checked={settings.excludeOutliers} onChange={(v) => void update({ excludeOutliers: v }).catch(() => {})} />
        </div>
        <p className="mt-3 text-[13px] text-ink-2">
          Landing points only: where the ball comes down, from your recorded carries. Bounce, roll, wind, slope and trees are not modeled.
        </p>
      </section>
    </div>
  );
}

