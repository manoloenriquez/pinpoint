'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { LiveHole, patternFrame } from '@/components/course/live-hole';
import { cx, EmptyState } from '@/components/ui';
import { useMediaQuery } from '@/components/ui/use-media-query';
import { biggestBias, steadiest, summarise, widestGap, type ClubSummary } from '@/lib/insights';
import { reliability } from '@/lib/stats';
import type { Units } from '@/lib/types';
import { formatDistance, formatLateral, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { toDeviates, useShotsByClub } from '@/store/selectors';

const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const LINK = 'inline-flex h-12 items-center rounded-lg px-5 font-medium transition-colors';

export function OverviewView() {
  const { clubs, shots, sessions, holes, settings } = useApp();
  const { units, golferName } = settings;
  const u = unitLabel(units);
  const byClub = useShotsByClub();
  const summary = useMemo(() => summarise(clubs, byClub), [clubs, byClub]);
  const bias = biggestBias(summary);
  const gap = widestGap(summary);
  const steady = steadiest(summary);
  const featured = bias ?? summary.find((s) => s.stats.n >= 5) ?? null;
  // The hole where the featured club has the most to lose: sample water hole if present, else the newest.
  const hole = holes.find((h) => h.id === 'demo-gamblers-reach') ?? holes[0];
  const pattern = useMemo(() => (featured ? toDeviates(byClub.get(featured.club.id) ?? []) : []), [featured, byClub]);
  const carry = featured?.stats.meanCarry ?? 220;
  const frame = useMemo(() => (hole ? patternFrame(hole, carry) : undefined), [hole, carry]);
  const wide = useMediaQuery('(min-width: 1024px)');
  const open = sessions.find((s) => s.endedAt === null);
  const thin = summary.filter((s) => ['none', 'insufficient', 'early'].includes(reliability(s.stats.n)));

  const headline = bias
    ? `Your ${bias.club.name.toLowerCase()} finishes ${formatDistance(Math.abs(bias.stats.meanLateral!), units)} ${units === 'meters' ? 'meters' : 'yards'} ${bias.stats.tendency}.`
    : shots.length
      ? 'No club favors one side. Yet.'
      : `Welcome, ${golferName || 'golfer'}. Let’s find your pattern.`;
  const lead = bias
    ? `That is the average of ${bias.stats.n} shots, not one bad swing. Aim for it, and see what changes on the course.`
    : shots.length
      ? 'Keep logging. A side bias shows up once it is clearly larger than the noise.'
      : 'Log about ten shots with one club, then lay that pattern over a hole.';

  return (
    <div>
      <section className="relative isolate overflow-hidden bg-forest-900 text-paper">
        {hole && <LiveHole hole={hole} shots={pattern} frame={frame} insets={wide ? HERO_WIDE : HERO_NARROW} className="absolute! inset-0 -z-20" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-forest-950 from-45% via-forest-950/85 via-58% to-transparent to-72% lg:bg-gradient-to-r lg:from-forest-950/95 lg:from-0% lg:via-forest-950/75 lg:via-38% lg:to-transparent lg:to-62%" />
        <div className="flex min-h-[620px] max-w-[640px] flex-col justify-end px-5 pt-52 pb-9 sm:px-10 lg:min-h-[600px] lg:justify-center lg:px-14 lg:py-16">
          <h1 className="display text-[clamp(40px,4.6vw,64px)]">{headline}</h1>
          <p className="mt-5 max-w-[44ch] text-[17px] text-paper/85">{lead}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {shots.length > 0 && <Link href="/simulator" className={cx(LINK, 'bg-paper text-ink hover:bg-white')}>Open the simulator</Link>}
            <Link href="/practice" className={cx(LINK, shots.length ? 'text-paper ring-1 ring-paper/50 ring-inset hover:bg-paper/10' : 'bg-paper text-ink hover:bg-white')}>{open ? `Continue ${open.name}` : 'Log a practice session'}</Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1180px] px-4 pt-12 pb-16 sm:px-8 lg:px-12">
        {!shots.length ? (
          <EmptyState title="Your yardage book is blank" body="Once you have logged shots, this page shows your distances, gaps and habits." action={<Link href="/practice" className={cx(LINK, 'bg-forest-800 text-paper hover:bg-forest-700')}>Start practicing</Link>} />
        ) : (
          <>
            <section aria-labelledby="yardages">
              <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="yardages" className="display text-[34px]">Your yardages</h2>
                <Link href="/bag" className="font-medium underline decoration-sage underline-offset-4">Open My Bag</Link>
              </div>
              <Yardages summary={summary} units={units} />
            </section>

            <div className="mt-14 grid gap-x-16 gap-y-12 lg:grid-cols-[1.25fr_1fr]">
              <section aria-labelledby="notes">
                <h2 id="notes" className="display text-[34px]">Worth knowing</h2>
                <ul className="mt-4 divide-y divide-rule border-y border-rule">
                  {gap && (
                    <Note figure={formatDistance(gap.gap, units)} unit={u} title={`Your widest gap is ${gap.short.club.name} to ${gap.long.club.name}`}>
                      Shots of {formatDistance((gap.short.stats.meanCarry! + gap.long.stats.meanCarry!) / 2, units)} {u} fall between clubs.
                    </Note>
                  )}
                  {steady && (
                    <Note figure={`±${formatDistance(steady.stats.carrySd, units)}`} unit={u} title={`${steady.club.name} is your steadiest club`}>
                      Smallest carry spread for its distance, over {steady.stats.n} shots.
                    </Note>
                  )}
                  {featured?.stats.recent && (
                    <Note figure={formatLateral(featured.stats.recent.absLateralDelta, units).replace(/ [LR]$/, '').replace(/^(?=\d)/, featured.stats.recent.absLateralDelta < 0 ? '−' : '+')} unit={u} title={`Recent ${featured.club.name.toLowerCase()} shots are ${featured.stats.recent.absLateralDelta < 0 ? 'straighter' : 'wider'}`}>
                      Average distance offline, last {featured.stats.recent.n} shots against the ones before. Ten shots can swing this on luck alone.
                    </Note>
                  )}
                  {thin.length > 0 && (
                    <Note figure={String(thin.length)} title={`${thin.length === 1 ? 'club needs' : 'clubs need'} more shots`}>
                      {thin.map((s) => `${s.club.name} (${s.stats.n})`).join(', ')}. Under 20 shots, the spread is still a guess.
                    </Note>
                  )}
                </ul>
              </section>
              <section aria-labelledby="recent">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id="recent" className="display text-[34px]">Recent sessions</h2>
                  <Link href="/history" className="font-medium underline decoration-sage underline-offset-4">See all</Link>
                </div>
                <ul className="mt-4 divide-y divide-rule border-y border-rule">
                  {sessions.slice(0, 4).map((s) => {
                    const own = shots.filter((x) => x.sessionId === s.id);
                    return (
                      <li key={s.id} className="flex items-baseline justify-between gap-4 py-3.5">
                        <div><div className="font-semibold">{s.name}</div><div className="text-[13.5px] text-ink-2">{dateFormat.format(s.startedAt)}, {s.source === 'measured' ? 'launch monitor' : 'estimated by eye'}</div></div>
                        <div className="figure text-[21px]">{own.length}<span className="ml-1 text-[13px] text-ink-2">{own.length === 1 ? 'shot' : 'shots'}</span></div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Keep the shot pattern clear of the headline: beside it when wide, above it when narrow.
const HERO_WIDE = { top: 0, right: 0, bottom: 0, left: 480 };
const HERO_NARROW = { top: 0, right: 0, bottom: 330, left: 0 };

function Note({ figure, unit, title, children }: { figure: string; unit?: string; title: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[5.6rem_1fr] items-baseline gap-4 py-4">
      <div className="figure text-[32px]">{figure}{unit && <span className="ml-1 text-[14px] text-ink-2">{unit}</span>}</div>
      <div><h3 className="font-semibold">{title}</h3><p className="mt-0.5 text-[14.5px] text-ink-2">{children}</p></div>
    </li>
  );
}

/** All clubs on one distance scale, drawn as landing zones: width is side to side, height is carry spread. */
function Yardages({ summary, units }: { summary: ClubSummary[]; units: Units }) {
  const known = summary.filter((s) => s.stats.n > 0);
  const top = Math.max(...known.map((s) => s.stats.meanCarry!)) || 1;
  return (
    <>
    <ol className="divide-y divide-rule border-y border-rule sm:hidden">
      {known.map(({ club, stats }) => {
        const far = (yards: number) => `${(yards / top) * 88}%`;
        const deep = (stats.carrySd ?? 0) * 1.28;
        return (
          <li key={club.id} className="grid h-11 grid-cols-[2.4rem_1fr_3.2rem] items-center gap-2">
            <span className="text-[14px] text-ink-2">{club.shortName}</span>
            <span className="relative h-full" aria-hidden>
              <span className="absolute top-1/2 left-0 h-px bg-sage/70" style={{ width: far(stats.meanCarry!) }} />
              <span
                className={cx('absolute top-1/2 rounded-[50%] border', stats.n < 10 ? 'border-dashed border-ink-2' : 'border-forest-700 bg-forest-700/20')}
                style={{ left: far(stats.meanCarry! - deep), width: `max(6px, ${far(deep * 2)})`, height: `${Math.max(6, Math.min(34, (stats.width80 ?? 0) * 0.8))}px`, transform: `translateY(calc(-50% + ${Math.max(-8, Math.min(8, (stats.meanLateral ?? 0) * 0.8))}px))` }}
              />
            </span>
            <span className="figure text-right text-[21px]">{formatDistance(stats.meanCarry, units)}</span>
          </li>
        );
      })}
    </ol>
    <ol className="hidden grid-cols-[repeat(auto-fit,minmax(68px,1fr))] gap-x-1 gap-y-6 sm:grid">
      {known.map(({ club, stats }) => (
        <li key={club.id} className="flex flex-col">
          <div className="relative flex h-44 items-end justify-center border-b border-sage" title={`${club.name}: ${formatDistance(stats.meanCarry, units)} ${unitLabel(units)}`}>
            <div className="absolute bottom-0 w-px bg-sage/70" style={{ height: `${(stats.meanCarry! / top) * 88}%` }} />
            <div
              className={cx('absolute rounded-[50%] border', stats.n < 10 ? 'border-dashed border-ink-2 bg-transparent' : 'border-forest-700 bg-forest-700/20')}
              style={{
                bottom: `${((stats.meanCarry! - (stats.carrySd ?? 0) * 1.28) / top) * 88}%`, height: `${Math.max(2.5, (((stats.carrySd ?? 0) * 2.56) / top) * 88)}%`,
                width: `${Math.max(6, Math.min(66, stats.width80 ?? 0))}px`, transform: `translateX(${Math.max(-16, Math.min(16, stats.meanLateral ?? 0))}px)`,
              }}
            />
          </div>
          <div className="mt-2.5 text-center">
            <div className="figure text-[25px]">{formatDistance(stats.meanCarry, units)}</div>
            <div className="mt-1 text-[13.5px] text-ink-2">{club.shortName}</div>
            {stats.n < 10 && <div className="mt-1 text-[12px] text-amber-ink">{stats.n} shots</div>}
          </div>
        </li>
      ))}
    </ol>
    </>
  );
}
