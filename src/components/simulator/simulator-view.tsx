'use client';
import { ChevronDown, Layers, Maximize2, Minus, Plus, ScanSearch, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CourseStage, type StageHandle } from '@/components/course/course-stage';
import { HoleThumb } from '@/components/course/hole-thumb';
import { cx, Dialog, EmptyState, Segmented, Switch } from '@/components/ui';
import { boundsOf, distance, pointAt, shotToHole } from '@/lib/geometry';
import type { Plan } from '@/lib/sim/strategy';
import { mean } from '@/lib/stats';
import type { Club, Point } from '@/lib/types';
import { formatDistance, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { useMediaQuery } from '@/components/ui/use-media-query';
import { useSim, type Overlays } from '@/store/sim';
import { ComparePanel } from './compare-panel';
import { AimLayer, EllipseLayer, GhostPlan, RecordedLayer, ShotsLayer } from './layers';
import { OutcomePanel } from './outcome-panel';
import { StrategyPanel } from './strategy-panel';
import { useSimulator, useStrategy, type Simulator } from './use-simulator';

type Tab = 'outcome' | 'strategy' | 'compare';
const OVERLAYS: { key: keyof Overlays; label: string }[] = [
  { key: 'shots', label: 'Simulated shots' },
  { key: 'ellipses', label: 'Dispersion ellipses' },
  { key: 'recorded', label: 'My recorded shots' },
  { key: 'markers', label: 'Yardage arcs' },
];

export function SimulatorView() {
  const ready = useSim((s) => s.ready);
  const [dragging, setDragging] = useState(false);
  const s = useSimulator(dragging);

  useEffect(() => {
    void useSim.getState().hydrate().then(() => {
      const wanted = new URLSearchParams(location.search).get('hole');
      if (wanted && useApp.getState().holes.some((h) => h.id === wanted)) useSim.getState().patch({ holeId: wanted });
    });
  }, []);

  if (!ready) return <div className="min-h-[70dvh] bg-[#1d3b2a] lg:h-dvh" />;
  if (!s)
    return (
      <div className="mx-auto max-w-xl px-5 py-20">
        <EmptyState
          title="No holes to play" body="Draw a hole of your own, or bring the six sample holes back from Settings."
          action={<Link href="/designer" className="inline-flex h-11 items-center rounded-lg bg-forest-800 px-4 font-medium text-paper">Open the Hole Designer</Link>}
        />
      </div>
    );
  return <Loaded s={s} dragging={dragging} setDragging={setDragging} />;
}

function Loaded({ s, dragging, setDragging }: { s: Simulator; dragging: boolean; setDragging: (v: boolean) => void }) {
  const stage = useRef<StageHandle>(null);
  const [tab, setTab] = useState<Tab>('outcome');
  const [picking, setPicking] = useState(false);
  const [layers, setLayers] = useState(false);
  const [flight, setFlight] = useState(0);
  const { units } = useApp((a) => a.settings);
  const holes = useApp((a) => a.holes);
  const sim = useSim();
  const strategy = useStrategy(s, dragging);
  const { hole, model, result, start, theta, target } = s;
  const u = unitLabel(units);
  const wide = useMediaQuery('(min-width: 1024px)');

  const setTarget = (p: Point) => {
    // On top of the ball there is no direction to read, so keep the last one.
    if (distance(p, start) >= 3) sim.setTarget(hole.id, p);
  };
  const run = () => {
    sim.patch({ seed: sim.seed + 1 });
    setFlight((f) => f + 1);
  };
  /** Longest club that does not fly the green; the closest one when everything does. */
  const clubFor = (left: number): Club | undefined => {
    const known = s.clubs.map((c) => ({ c, carry: mean(s.shotsFor(c.id).map((d) => d.y)) ?? 0, n: s.shotsFor(c.id).length })).filter((x) => x.n >= 10);
    return known.filter((x) => x.carry <= left + 6).sort((a, b) => b.carry - a.carry)[0]?.c ?? known.sort((a, b) => a.carry - b.carry)[0]?.c;
  };
  const playOn = (p: Point) => {
    const next = clubFor(distance(p, hole.flag));
    sim.setStart(hole.id, p);
    if (next) sim.patch({ clubId: next.id });
  };
  const usePlan = (p: Plan) => {
    sim.play(hole.id, { clubId: p.clubId, target: p.target });
    setFlight((f) => f + 1);
  };
  const pickClub = (c: Club) => {
    sim.patch({ clubId: c.id });
    setFlight((f) => f + 1);
  };
  const focusShot = () => {
    const pts = [start, target];
    if (model) for (const o of model.observations) pts.push(shotToHole(start, theta, o.x, o.y));
    const b = boundsOf(pts);
    stage.current?.fit({ minX: b.minX - 14, minY: b.minY - 10, maxX: b.maxX + 14, maxY: b.maxY + 14 });
  };

  const best = strategy.result?.recommendations.at(-1);
  const ghost = tab === 'strategy' && best && !best.keepCurrent && !strategy.stale ? best.plan : null;
  const strip = <ClubStrip s={s} onPick={pickClub} />;
  const summary = useMemo(
    () => `${hole.name}, par ${hole.par}, seen from above.${result ? ' Dots are a sample of the simulated landing points.' : ''}`,
    [hole.name, hole.par, result],
  );

  return (
    <div className="sideways:grid sideways:grid-cols-[minmax(0,1fr)_minmax(320px,44%)] lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_396px]">
      <h1 className="sr-only">Course Simulator</h1>
      <div className="sticky top-0 h-[60dvh] min-h-[340px] sideways:h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] sideways:min-h-0 lg:relative lg:h-dvh">
        <CourseStage
          ref={stage} hole={hole} fitKey={hole.id} markers={sim.overlays.markers} onTap={setTarget} label={summary}
          insets={wide ? INSETS : INSETS_SMALL} className="size-full"
        >
          {result && sim.overlays.shots && <ShotsLayer shots={result} start={start} flight={flight} />}
          {model && sim.overlays.ellipses && <EllipseLayer model={model} start={start} theta={theta} />}
          {model && sim.overlays.recorded && <RecordedLayer shots={model.observations} start={start} theta={theta} />}
          {ghost && <GhostPlan start={start} target={ghost.target} label={ghost.clubName} near={target} />}
          <AimLayer
            start={start} target={target} flag={hole.flag} carry={model?.mean.y ?? null} meanLanding={result?.meanLanding ?? null} units={units}
            clubName={s.club?.name ?? 'No club'} onTarget={setTarget} onDragging={setDragging}
            onStart={(p) => {
              // Keep pointing the same way while the ball moves.
              useSim.setState((st) => ({ starts: { ...st.starts, [hole.id]: p }, targets: { ...st.targets, [hole.id]: pointAt(p, theta, distance(start, target)) } }));
            }}
          />
        </CourseStage>

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 sm:p-5">
          <button type="button" onClick={() => setPicking(true)} aria-label={`Choose a hole. Playing ${hole.name}`} className="pointer-events-auto rounded-xl px-2 py-1 text-left text-paper [text-shadow:0_1px_14px_rgb(12_36_25/0.9),0_0_3px_rgb(12_36_25/0.7)] hover:bg-forest-950/35">
            <span className="display flex items-center gap-2 text-[27px] sm:text-[38px]">{hole.name}<ChevronDown size={22} className="mt-1 opacity-80" /></span>
            <span className="tnum mt-1 block text-[14px] text-paper/85">
              Par {hole.par}, {formatDistance(hole.distance, units)} {u}{s.onTee ? '' : `. ${formatDistance(distance(start, hole.flag), units)} ${u} to the flag`}
            </span>
          </button>
          <div className="pointer-events-auto flex flex-col overflow-hidden rounded-xl bg-forest-900/90 text-paper shadow-float">
            <Tool label="Zoom in" icon={Plus} onClick={() => stage.current?.zoomBy(1.4)} />
            <Tool label="Zoom out" icon={Minus} onClick={() => stage.current?.zoomBy(1 / 1.4)} />
            <Tool label="Reset view" icon={Maximize2} onClick={() => stage.current?.fit()} />
            <Tool label="Zoom to this shot" icon={ScanSearch} onClick={focusShot} />
            <Tool label="Choose overlays" icon={Layers} onClick={() => setLayers((v) => !v)} expanded={layers} />
          </div>
        </div>
        {layers && (
          <div className="absolute top-3 right-17 w-60 rounded-xl bg-paper px-4 py-2 shadow-float sm:top-5 sm:right-20">
            {OVERLAYS.map((o) => (
              <Switch key={o.key} label={o.label} checked={sim.overlays[o.key]} onChange={(v) => sim.patch({ overlays: { ...sim.overlays, [o.key]: v } })} />
            ))}
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden p-5 lg:block">{strip}</div>
      </div>

      <div className="relative z-10 -mt-4 rounded-t-2xl bg-paper shadow-[0_-10px_30px_-12px_rgb(10_26_18/0.5)] sideways:mt-0 sideways:rounded-none lg:mt-0 lg:shadow-none lg:flex lg:h-dvh lg:flex-col lg:rounded-none">
        <div className="px-3 pt-3 lg:hidden">{strip}</div>
        <div className="px-4 pt-3 sm:px-5 lg:pt-5">
          <Segmented<Tab> label="Panel" value={tab} onChange={setTab} options={[{ value: 'outcome', label: 'Outcome' }, { value: 'strategy', label: 'Strategy' }, { value: 'compare', label: 'Compare' }]} />
        </div>
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {tab === 'outcome' && <OutcomePanel s={s} onTarget={setTarget} onRun={run} onNextShot={playOn} onTee={() => sim.setStart(hole.id, null)} />}
          {tab === 'strategy' && <StrategyPanel s={s} strategy={strategy} onUse={usePlan} />}
          {tab === 'compare' && (
            <ComparePanel
              s={s} dragging={dragging}
              onUse={(p) => {
                sim.play(hole.id, { clubId: p.clubId, target: p.target, start: distance(p.start, hole.tee) < 0.5 ? null : p.start });
                setFlight((f) => f + 1);
              }}
            />
          )}
        </div>
      </div>

      <Dialog open={picking} onClose={() => setPicking(false)} title="Choose a hole" wide footer={<Link href="/designer" className="inline-flex h-11 items-center rounded-lg px-4 font-medium ring-1 ring-rule ring-inset hover:bg-white">Design a hole</Link>}>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {holes.map((h) => (
            <li key={h.id}>
              <button
                type="button" aria-current={h.id === hole.id}
                onClick={() => {
                  sim.patch({ holeId: h.id });
                  setPicking(false);
                }}
                className="group block w-full rounded-xl p-1.5 text-left aria-[current=true]:bg-forest-100 hover:bg-ink/5"
              >
                <HoleThumb hole={h} className="aspect-[4/5] w-full rounded-lg bg-forest-900" />
                <span className="mt-2 block px-1 leading-tight font-semibold">{h.name}</span>
                <span className="tnum block px-1 pb-1 text-[13px] text-ink-2">Par {h.par}, {formatDistance(h.distance, units)} {u}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}

const INSETS = { top: 40, right: 0, bottom: 74, left: 0 };
const INSETS_SMALL = { top: 34, right: 0, bottom: 12, left: 0 };

function Tool({ label, icon: Icon, onClick, expanded }: { label: string; icon: LucideIcon; onClick: () => void; expanded?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-expanded={expanded} onClick={onClick} className={cx('grid size-11 place-items-center hover:bg-forest-700', expanded && 'bg-forest-700')}>
      <Icon size={18} strokeWidth={1.9} />
    </button>
  );
}

function ClubStrip({ s, onPick }: { s: Simulator; onPick: (c: Club) => void }) {
  const { units } = useApp((a) => a.settings);
  const list = useRef<HTMLDivElement>(null);
  const activeId = s.club?.id;
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const box = list.current;
    if (el && box) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2 });
  }, [activeId]);
  if (!s.clubs.length)
    return (
      <div className="pointer-events-auto rounded-xl bg-forest-900 p-4 text-paper">
        Your bag is empty. <Link href="/bag" className="font-semibold text-sand underline underline-offset-4">Add a club</Link>
      </div>
    );
  return (
    <div ref={list} role="group" aria-label="Club" className="pointer-events-auto relative mx-auto flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-xl bg-forest-900 p-1 text-paper [scrollbar-width:none] lg:shadow-float">
      {s.clubs.map((c) => {
        const shots = s.shotsFor(c.id);
        const carry = mean(shots.map((d) => d.y));
        const on = c.id === activeId;
        return (
          <button
            key={c.id} type="button" aria-pressed={on} aria-label={c.name} title={c.name} onClick={() => onPick(c)}
            className={cx('flex h-14 min-w-[52px] flex-col items-center justify-center gap-1 rounded-lg px-1.5 transition-colors', on ? 'bg-paper text-ink' : 'hover:bg-forest-700')}
          >
            <span className="text-[14.5px] leading-none font-semibold">{c.shortName}</span>
            <span className={cx('figure text-[13px]', on ? 'text-ink-2' : 'text-paper/70')}>{formatDistance(carry, units)}</span>
          </button>
        );
      })}
    </div>
  );
}
