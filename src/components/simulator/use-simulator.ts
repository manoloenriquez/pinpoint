'use client';
import { useEffect, useMemo, useState } from 'react';
import { bearing } from '@/lib/geometry';
import { defaultTarget } from '@/lib/sim/aim';
import { compileHole, type CompiledHole } from '@/lib/sim/classify';
import { simRunner, strategyRunner } from '@/lib/sim/client';
import { buildModel, drawDeviates, evaluate, type ShotModel, type SimulatedShots } from '@/lib/sim/engine';
import { PROFILES, type OptimizeResult } from '@/lib/sim/strategy';
import type { Deviate } from '@/lib/stats';
import type { Club, Hole, Point } from '@/lib/types';
import { useApp } from '@/store/app';
import { usableDeviates, useShotsByClub } from '@/store/selectors';
import { useSim } from '@/store/sim';

export const PREVIEW_COUNT = 1000;
const SETTLE_MS = 140;

export interface Simulator {
  hole: Hole;
  compiled: CompiledHole;
  /** null when the bag is empty. */
  club: Club | null;
  clubs: Club[];
  shotsFor: (clubId: string) => Deviate[];
  start: Point;
  onTee: boolean;
  target: Point;
  theta: number;
  model: ShotModel | null;
  /** Always current: a light preview while the plan is moving, then the full run. null with too few shots. */
  result: SimulatedShots | null;
  settled: boolean;
  recorded: number;
}

/** Derives everything the simulator shows from the stores. Nothing here is cached state that could drift. */
export function useSimulator(dragging: boolean): Simulator | null {
  const { holes, clubs, settings } = useApp();
  const sim = useSim();
  const byClub = useShotsByClub();
  const { model: kind, excludeOutliers, simCount } = settings;

  const hole = holes.find((h) => h.id === sim.holeId) ?? holes[0];
  const deviates = useMemo(() => new Map(clubs.map((c) => [c.id, usableDeviates(byClub.get(c.id) ?? [], excludeOutliers)])), [clubs, byClub, excludeOutliers]);
  const club = clubs.find((c) => c.id === sim.clubId) ?? clubs.find((c) => (deviates.get(c.id)?.length ?? 0) >= 5) ?? clubs[0] ?? null;
  const shots = club ? deviates.get(club.id) : undefined;

  const compiled = useMemo(() => (hole ? compileHole(hole) : null), [hole]);
  const model = useMemo(() => (shots ? buildModel(shots, kind) : null), [shots, kind]);
  const previewDraws = useMemo(() => (model ? drawDeviates(model, PREVIEW_COUNT, sim.seed) : null), [model, sim.seed]);

  const start = hole ? (sim.starts[hole.id] ?? hole.tee) : null;
  const chosen = hole ? sim.targets[hole.id] : undefined;
  const carry = model?.mean.y ?? 200;
  const target = useMemo(() => chosen ?? (compiled && start ? defaultTarget(compiled, start, carry) : null), [chosen, compiled, start, carry]);
  const theta = start && target ? bearing(start, target) : 0;

  const preview = useMemo(
    () => (compiled && previewDraws && start ? evaluate(previewDraws, compiled, start, theta, true) : null),
    [compiled, previewDraws, start, theta],
  );

  // The full run belongs to exactly this preview; anything else on screen would be stale.
  const [full, setFull] = useState<{ of: SimulatedShots; count: number; result: SimulatedShots } | null>(null);
  useEffect(() => {
    if (dragging || !preview || !shots || !hole || !start || !target) return;
    let cancelled = false;
    const t = setTimeout(() => {
      simRunner
        .run({ kind: 'simulate', hole, shots, model: kind, count: simCount, seed: sim.seed, start, target })
        .then((r) => {
          if (r && !cancelled) setFull({ of: preview, count: simCount, result: r });
        })
        .catch((e) => console.error('Pinpoint: simulation failed', e));
    }, SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [dragging, preview, shots, hole, start, target, kind, simCount, sim.seed]);

  if (!hole || !compiled || !start || !target) return null;
  const settled = full !== null && full.of === preview && full.count === simCount;
  return {
    hole, compiled, club, clubs, start, target, theta, model, settled,
    shotsFor: (id) => deviates.get(id) ?? [],
    onTee: !sim.starts[hole.id],
    result: settled ? full.result : preview,
    recorded: shots?.length ?? 0,
  };
}

export interface StrategyState {
  /** Order: conservative, balanced, aggressive, then the golfer's own risk setting. */
  result: OptimizeResult | null;
  /** The aim, club or risk has changed since `result` was computed. Nothing in it may be applied until it catches up. */
  stale: boolean;
}

/** Re-runs the strategy search shortly after anything it depends on stops changing. */
export function useStrategy(s: Simulator | null, dragging: boolean): StrategyState {
  const { settings, clubs } = useApp();
  const byClub = useShotsByClub();
  const seed = useSim((x) => x.seed);
  const { model, excludeOutliers, risk } = settings;
  const pool = useMemo(() => clubs.map((c) => ({ id: c.id, name: c.name, shots: usableDeviates(byClub.get(c.id) ?? [], excludeOutliers) })), [clubs, byClub, excludeOutliers]);
  const hole = s?.hole;
  const start = s?.start;
  const theta = s?.theta;
  const clubId = s?.club?.id;
  const key = useMemo(() => ({ hole, start, theta, clubId, pool, model, risk, seed }), [hole, start, theta, clubId, pool, model, risk, seed]);
  const [done, setDone] = useState<{ key: typeof key; result: OptimizeResult } | null>(null);

  useEffect(() => {
    if (dragging || !key.hole || !key.start || key.theta === undefined || !key.clubId) return;
    const { hole: h, start: st, theta: th, clubId: id } = key;
    let cancelled = false;
    const t = setTimeout(() => {
      strategyRunner
        .run({
          kind: 'optimize', hole: h, start: st, clubs: key.pool, current: { clubId: id, theta: th }, model: key.model,
          risks: [...PROFILES.map((p) => p.risk), key.risk], seed: key.seed,
        })
        .then((r) => {
          if (r && !cancelled) setDone({ key, result: r });
        })
        .catch((e) => console.error('Pinpoint: strategy search failed', e));
    }, 320);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [dragging, key]);

  // A different hole, ball position, set of shots or model makes the old answer meaningless, not just out of date.
  const same = done !== null && done.key.hole === hole && done.key.start === start && done.key.pool === pool && done.key.model === model && done.key.seed === seed;
  return { result: same ? done.result : null, stale: done?.key !== key };
}
