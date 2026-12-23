'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { cx, EmptyState, Page, SampleBadge, Segmented, Select, Field, Switch } from '@/components/ui';
import {
  clubStats, correlation, covariance, densityEllipse, MIN_SHOTS_TO_SIMULATE, OUTLIER_MIN_SHOTS, OUTLIER_THRESHOLD, outlierFlags, shareInsideEllipse, type Deviate,
} from '@/lib/stats';
import type { ShotSource } from '@/lib/types';
import { formatDistance, formatLateral, formatPercent, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { toDeviates, useShotsByClub } from '@/store/selectors';
import { DispersionChart, type ChartSeries } from './chart';
import { CLUB_COLORS } from './colors';

type SourceFilter = 'all' | ShotSource;
const MAX_CLUBS = CLUB_COLORS.length;
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

export function DispersionView() {
  const { clubs, sessions, settings } = useApp();
  const byClub = useShotsByClub();
  const { units, excludeOutliers } = settings;
  const u = unitLabel(units);
  // Slots keep each club's colour fixed while others come and go.
  const [slots, setSlots] = useState<(string | null)[] | null>(null);
  const [session, setSession] = useState('all');
  const [source, setSource] = useState<SourceFilter>('all');
  const [coverage, setCoverage] = useState(0.8);

  const firstUsed = clubs.find((c) => (byClub.get(c.id)?.length ?? 0) > 0)?.id ?? null;
  const active = useMemo(() => slots ?? [firstUsed, null, null], [slots, firstUsed]);
  const toggle = (id: string) => {
    const at = active.indexOf(id);
    const next = [...active];
    if (at >= 0) next[at] = null;
    else {
      const free = next.indexOf(null);
      if (free < 0) return;
      next[free] = id;
    }
    setSlots(next);
  };

  const recentIds = useMemo(() => new Set(sessions.slice(0, 3).map((s) => s.id)), [sessions]);
  const series = useMemo<ChartSeries[]>(
    () =>
      active.flatMap((id, slot) => {
        const club = clubs.find((c) => c.id === id);
        if (!club) return [];
        const shots = (byClub.get(club.id) ?? []).filter(
          (s) => (source === 'all' || s.source === source) && (session === 'all' || (session === 'recent' ? recentIds.has(s.sessionId) : s.sessionId === session)),
        );
        const all = toDeviates(shots);
        const excluded = excludeOutliers ? outlierFlags(all) : all.map(() => false);
        const kept = all.filter((_, i) => !excluded[i]);
        const cov = kept.length >= MIN_SHOTS_TO_SIMULATE ? covariance(kept) : null;
        const mean: Deviate | null = kept.length ? { x: kept.reduce((a, p) => a + p.x, 0) / kept.length, y: kept.reduce((a, p) => a + p.y, 0) / kept.length } : null;
        return [{ club, color: CLUB_COLORS[slot], shots, excluded, mean, cov, ellipse: cov && mean ? densityEllipse(mean, cov, coverage) : null, tentative: kept.length < 10 }];
      }),
    [active, clubs, byClub, source, session, recentIds, excludeOutliers, coverage],
  );
  const total = series.reduce((n, s) => n + s.shots.length, 0);
  const left = series.reduce((n, s) => n + s.excluded.filter(Boolean).length, 0);

  if (!firstUsed)
    return (
      <Page title="Dispersion">
        <EmptyState
          title="No shots to plot yet" body="Log a few shots and their pattern appears here: where they average, how far they spread, and which side they favor."
          action={<Link href="/practice" className="inline-flex h-11 items-center rounded-lg bg-forest-800 px-4 font-medium text-paper">Log shots</Link>}
        />
      </Page>
    );

  return (
    <Page title="Dispersion" intro="Every shot you have logged, seen from behind the ball. Straight up is the target line.">
      <div className="mb-5 flex flex-col gap-4">
        <div>
          <div className="mb-2 text-[13.5px] text-ink-2">Clubs, up to {MAX_CLUBS} at a time</div>
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {clubs.map((c) => {
              const slot = active.indexOf(c.id);
              const n = byClub.get(c.id)?.length ?? 0;
              return (
                <button
                  key={c.id} type="button" aria-pressed={slot >= 0} aria-label={c.name} onClick={() => toggle(c.id)}
                  disabled={n === 0 || (slot < 0 && !active.includes(null))}
                  className={cx('flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-[14.5px] font-medium ring-1 ring-inset disabled:opacity-40', slot >= 0 ? 'bg-forest-900 text-paper ring-forest-900' : 'bg-paper ring-rule hover:bg-white')}
                >
                  {slot >= 0 && <span className="size-2.5 rounded-full" style={{ background: CLUB_COLORS[slot] }} />}
                  {c.shortName}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,240px)_auto] sm:items-end sm:justify-start">
          <Field label="Sessions">
            {(p) => (
              <Select {...p} value={session} onChange={(e) => setSession(e.target.value)}>
                <option value="all">All sessions</option>
                {sessions.length > 3 && <option value="recent">Last 3 sessions</option>}
                {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}, {dateFormat.format(s.startedAt)}</option>)}
              </Select>
            )}
          </Field>
          <Segmented<SourceFilter> label="Data source" value={source} onChange={setSource} options={[{ value: 'all', label: 'All data' }, { value: 'measured', label: 'Measured' }, { value: 'estimated', label: 'Estimated' }]} />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <div className="rounded-2xl bg-forest-900 p-2 text-paper shadow-lift sm:p-4">
            {total ? (
              <DispersionChart series={series} coverage={coverage} units={units} sessionName={(id) => sessions.find((s) => s.id === id)?.name ?? 'Unknown session'} />
            ) : (
              <p className="grid min-h-80 place-items-center px-6 text-center text-paper/80">No shots match these filters. Try another session or data source.</p>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-2 pt-3 pb-1 text-[13px] text-paper/80">
              {series.map((s) => <span key={s.club.id} className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: s.color }} />{s.club.name}</span>)}
              <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-paper/85" />Measured</span>
              <span className="flex items-center gap-2"><span className="size-2.5 rounded-full ring-[1.8px] ring-paper/85 ring-inset" />Estimated</span>
              {left > 0 && <span className="flex items-center gap-2"><svg width="10" height="10" aria-hidden><path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="2" /></svg>Left out</span>}
            </div>
          </div>
        </div>

        <aside className="flex flex-col gap-5">
          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor="coverage" className="font-semibold">Ellipse coverage</label>
              <span className="figure text-[21px]" data-testid="coverage">{Math.round(coverage * 100)}%</span>
            </div>
            <input
              id="coverage" type="range" min={50} max={95} step={5} value={Math.round(coverage * 100)} onChange={(e) => setCoverage(Number(e.target.value) / 100)} className="app-range"
              style={{ '--track': `linear-gradient(90deg, var(--color-forest-700) ${((coverage - 0.5) / 0.45) * 100}%, var(--color-rule) 0)` } as React.CSSProperties}
            />
            <Switch
              label="Leave out outliers" hint={excludeOutliers ? `${left} of ${total} shots left out. All of them stay in your log.` : 'Shots stay in your log either way.'}
              checked={excludeOutliers} onChange={(v) => void useApp.getState().updateSettings({ excludeOutliers: v }).catch(() => {})}
            />
          </div>
          {series.map((s) => <Summary key={s.club.id} s={s} coverage={coverage} units={units} u={u} />)}
        </aside>
      </div>

      <details className="mt-10 border-t border-rule pt-5">
        <summary className="font-semibold">Show the shots as a table</summary>
        <div className="mt-4 max-h-96 overflow-auto rounded-xl bg-paper">
          <table className="tnum w-full text-[14px]">
            <thead className="sticky top-0 bg-paper text-left text-ink-2"><tr>{['Club', `Carry, ${u}`, `Side, ${u}`, 'Source', 'Session'].map((h) => <th key={h} className="px-4 py-2.5 font-normal">{h}</th>)}</tr></thead>
            <tbody>
              {series.flatMap((s) => s.shots.map((q, i) => (
                <tr key={q.id} className="border-t border-rule/60">
                  <td className="px-4 py-2">{s.club.shortName}{s.excluded[i] ? ' (left out)' : ''}</td>
                  <td className="px-4">{formatDistance(q.carry, units)}</td><td className="px-4">{formatLateral(q.lateral, units)}</td>
                  <td className="px-4 capitalize">{q.source}</td><td className="px-4 whitespace-nowrap">{sessions.find((x) => x.id === q.sessionId)?.name}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </details>

      <section className="mt-10 grid gap-x-12 gap-y-7 border-t border-rule pt-8 text-[15px] md:grid-cols-2" aria-label="How to read this">
        <h2 className="display text-[30px] md:col-span-2">How to read this</h2>
        <div>
          <h3 className="font-semibold">The ellipse is a model, the dots are facts</h3>
          <p className="mt-1.5 text-ink-2">The ellipse assumes your misses follow a tilted bell curve, fitted from the average, the spread in each direction and how the two move together. At {Math.round(coverage * 100)}%, a golfer who fits that curve lands {Math.round(coverage * 10)} of 10 shots inside. Compare it with the share of your own shots inside, shown beside each club: a big gap means the curve is a poor fit.</p>
        </div>
        <div>
          <h3 className="font-semibold">A tilt tells a story</h3>
          <p className="mt-1.5 text-ink-2">When the ellipse leans down to the right, the shots that miss right also come up short. That is common with a fade or slice. An upright ellipse means direction and distance vary independently.</p>
        </div>
        <div>
          <h3 className="font-semibold">Sample size matters more than precision</h3>
          <p className="mt-1.5 text-ink-2">With fewer than 10 shots the ellipse is dashed, because one swing can redraw it. The center settles after about 20 shots. The edges, where the penalties live, take 40 or more. Below {MIN_SHOTS_TO_SIMULATE} shots no ellipse is drawn.</p>
        </div>
        <div>
          <h3 className="font-semibold">What counts as an outlier</h3>
          <p className="mt-1.5 text-ink-2">A shot whose carry or side sits more than {OUTLIER_THRESHOLD} robust deviations from the club&rsquo;s median, checked only from {OUTLIER_MIN_SHOTS} shots up. Leaving outliers out shows your normal pattern; keeping them shows your real risk. Estimated shots are rounded by eye, so treat them as softer evidence than measured ones.</p>
        </div>
      </section>
    </Page>
  );
}

function Summary({ s, coverage, units, u }: { s: ChartSeries; coverage: number; units: 'yards' | 'meters'; u: string }) {
  const kept = s.shots.filter((_, i) => !s.excluded[i]);
  const st = clubStats(kept);
  const rho = s.cov ? correlation(s.cov) : null;
  const inside = s.ellipse ? shareInsideEllipse(toDeviates(kept), s.ellipse) : null;
  const estimated = kept.filter((x) => x.source === 'estimated').length;
  const rows: [string, string][] = [
    ['Average landing', s.mean ? `${formatDistance(s.mean.y, units)} ${u}, ${formatLateral(s.mean.x, units)}` : '–'],
    ['Carry spread', st.carrySd === null ? '–' : `±${formatDistance(st.carrySd, units, 1)} ${u}`],
    ['Side-to-side, middle 80%', st.width80 === null ? '–' : `${formatDistance(st.width80, units)} ${u}`],
    ['Finish left / right', st.n ? `${formatPercent(st.leftShare!)} / ${formatPercent(st.rightShare!)}` : '–'],
    ['Side and distance linked', rho === null ? '–' : Math.abs(rho) < 0.2 ? 'Barely' : `${rho < 0 ? 'Right misses fall short' : 'Right misses run long'}`],
    [`Inside the ${Math.round(coverage * 100)}% ellipse`, inside === null ? '–' : `${formatPercent(inside)} of your shots`],
  ];
  return (
    <section className="border-t border-rule pt-4" data-testid={`summary-${s.club.id}`} aria-label={`${s.club.name} summary`}>
      <div className="flex items-center gap-2.5">
        <span className="size-3 rounded-full" style={{ background: s.color }} />
        <h2 className="display flex-1 text-[24px]">{s.club.name}</h2>
        <SampleBadge n={kept.length} />
      </div>
      <dl className="tnum mt-3 text-[14.5px]">
        {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-rule/60 py-1.5"><dt className="text-ink-2">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
      </dl>
      <p className="mt-2 text-[13px] text-ink-2">
        {kept.length} {kept.length === 1 ? 'shot' : 'shots'}{estimated > 0 && `, ${estimated} estimated by eye`}.
        {kept.length < 10 && ' Too few to rely on: read this as anecdote.'}
        {s.ellipse && s.ellipse.major > 0 && s.ellipse.minor < 1e-6 && ' These shots fall on a single line, so the ellipse is flat.'}
      </p>
    </section>
  );
}
