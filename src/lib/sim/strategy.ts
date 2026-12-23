import { bearing, DEG, distance, pointAt, wrapAngle } from '../geometry';
import { hashSeed } from '../rng';
import { MIN_SHOTS_TO_RECOMMEND, type Deviate } from '../stats';
import type { Lie, Point, SamplingModel, Units } from '../types';
import { formatDistance, formatPercent, unitLabel } from '../units';
import type { CompiledHole } from './classify';
import { buildModel, drawDeviates, evaluate, type Outcome, type ShotModel } from './engine';

/**
 * A transparent planning heuristic, not strokes gained: the constants are judgement calls, not fitted to scoring data.
 *
 *   cost = distanceWeight · (mean yards left / 100) + Σ p(lie) · lieCost(lie)
 *
 * `risk` in [0, 1] scales the penalties (×2 at 0, ×1 at 0.5, ×½ at 1) and the value of distance (÷1.3 … ×1.3).
 */
export const BASE = {
  distancePer100: 0.65,
  lie: { green: -0.35, fairway: 0, rough: 0.25, bunker: 0.45, water: 1.15, ob: 1.2 } satisfies Record<Lie, number>,
};

export interface Weights {
  distancePer100: number;
  lie: Record<Lie, number>;
}

export function weightsFor(risk: number): Weights {
  const r = Math.min(1, Math.max(0, risk));
  const penalty = 2 ** (1 - 2 * r);
  const lie = { ...BASE.lie };
  for (const k of ['rough', 'bunker', 'water', 'ob'] as const) lie[k] *= penalty;
  return { distancePer100: BASE.distancePer100 * 1.3 ** (2 * r - 1), lie };
}

export function planCost(o: Pick<Outcome, 'prob' | 'meanRemaining'>, w: Weights): number {
  let c = (w.distancePer100 * o.meanRemaining) / 100;
  for (const k of Object.keys(w.lie) as Lie[]) c += w.lie[k] * o.prob[k];
  return c;
}

/** 100 = at the flag on the green every time; 0 = out of bounds every time. Comparable only from the same start and risk. */
export function planScore(o: Pick<Outcome, 'prob' | 'meanRemaining'>, w: Weights, startToFlag: number): number {
  const worst = (w.distancePer100 * startToFlag) / 100 + w.lie.ob;
  const best = w.lie.green;
  return Math.min(100, Math.max(0, (100 * (worst - planCost(o, w))) / (worst - best)));
}

export const PROFILES = [
  { id: 'conservative', label: 'Conservative', risk: 0 },
  { id: 'balanced', label: 'Balanced', risk: 0.5 },
  { id: 'aggressive', label: 'Aggressive', risk: 1 },
] as const;
export type ProfileId = (typeof PROFILES)[number]['id'];

export interface StrategyClub {
  id: string;
  name: string;
  shots: readonly Deviate[];
}

export interface Plan {
  clubId: string;
  clubName: string;
  /** Bearing, radians. */
  theta: number;
  /** On the aim line at the club's mean carry, so it can be dropped straight onto the course. */
  target: Point;
  meanCarry: number;
  sampleSize: number;
  outcome: Outcome;
  score: number;
}

export interface Recommendation {
  risk: number;
  plan: Plan;
  /** The current plan scored with the same weights and the same simulated shots. null if it cannot be simulated. */
  current: Plan | null;
  /** true when nothing found beats the current plan by at least MEANINGFUL_GAIN points. */
  keepCurrent: boolean;
}

export const MEANINGFUL_GAIN = 0.5;
export const FINAL_DRAWS = 10_000;
const SEARCH_DRAWS = 800;
const REFINE_DRAWS = 2_500;
const SWEEP = 60;
const STEP = 3;

export interface OptimizeInput {
  hole: CompiledHole;
  start: Point;
  clubs: readonly StrategyClub[];
  current: { clubId: string; theta: number };
  model: SamplingModel;
  /** One recommendation per entry; none at all when no club has enough shots. */
  risks: readonly number[];
  seed: number;
}
export interface OptimizeResult {
  recommendations: Recommendation[];
  /** Clubs left out because they have fewer than MIN_SHOTS_TO_RECOMMEND shots. */
  skipped: { id: string; name: string; shots: number }[];
  evaluated: number;
}

interface Candidate {
  club: StrategyClub;
  model: ShotModel;
  theta: number;
  outcome: Outcome;
}

export function optimize(input: OptimizeInput): OptimizeResult {
  const { hole, start, seed } = input;
  const startToFlag = distance(start, hole.flag);
  const direct = bearing(start, hole.flag);
  const skipped: OptimizeResult['skipped'] = [];
  const usable: { club: StrategyClub; model: ShotModel }[] = [];
  for (const club of input.clubs) {
    const model = buildModel(club.shots, input.model);
    if (model && model.n >= MIN_SHOTS_TO_RECOMMEND) usable.push({ club, model });
    else skipped.push({ id: club.id, name: club.name, shots: model?.n ?? club.shots.length });
  }

  let evaluated = 0;
  // The same seed for every club: common random numbers, so differences come from the plan rather than the draw.
  const drawer = (count: number, stream: string) => {
    const cache = new Map<string, Float64Array>();
    const s = hashSeed(seed, stream);
    return (club: StrategyClub, model: ShotModel, theta: number): Candidate => {
      let d = cache.get(club.id);
      if (!d) cache.set(club.id, (d = drawDeviates(model, count, s)));
      evaluated++;
      return { club, model, theta, outcome: evaluate(d, hole, start, theta) };
    };
  };
  const search = drawer(SEARCH_DRAWS, 'search');
  const refine = drawer(REFINE_DRAWS, 'refine');
  const final = drawer(FINAL_DRAWS, 'final');

  const toPlan = (c: Candidate, w: Weights): Plan => ({
    clubId: c.club.id,
    clubName: c.club.name,
    theta: c.theta,
    target: pointAt(start, c.theta, c.model.mean.y),
    meanCarry: c.model.mean.y,
    sampleSize: c.model.n,
    outcome: c.outcome,
    score: planScore(c.outcome, w, startToFlag),
  });

  const grid: Candidate[] = [];
  for (const { club, model } of usable)
    for (let a = -SWEEP; a <= SWEEP; a += STEP) grid.push(search(club, model, wrapAngle(direct + a * DEG)));

  const currentClub = input.clubs.find((c) => c.id === input.current.clubId);
  const currentModel = currentClub ? buildModel(currentClub.shots, input.model) : null;
  const current = currentClub && currentModel ? final(currentClub, currentModel, input.current.theta) : null;

  const recommendations: Recommendation[] = [];
  for (const risk of input.risks) {
    const w = weightsFor(risk);
    // Stable tie-break: cost, then the aim nearest the flag line.
    const best = (list: Candidate[]) =>
      list
        .map((c) => ({ c, cost: planCost(c.outcome, w), off: Math.abs(wrapAngle(c.theta - direct)) }))
        .sort((a, b) => a.cost - b.cost || a.off - b.off)
        .map((e) => e.c);
    // Refine the best aim of each of the four best clubs rather than four neighbours of one club.
    const heads: Candidate[] = [];
    for (const c of best(grid)) {
      if (heads.length === 4) break;
      if (!heads.some((h) => h.club.id === c.club.id)) heads.push(c);
    }
    const refined = heads.map(
      (h) => best(Array.from({ length: 13 }, (_, i) => refine(h.club, h.model, wrapAngle(h.theta + (i - 6) * 0.5 * DEG))))[0],
    );
    // Finalists are re-scored on fresh draws: the winner of a noisy search looks better than it is.
    const winner = best(refined.map((c) => final(c.club, c.model, c.theta)))[0];
    const cur = current ? toPlan(current, w) : null;
    if (!winner) continue;
    const plan = toPlan(winner, w);
    // A thinly sampled current plan is a baseline to compare against, never something to recommend.
    const keepCurrent = cur !== null && cur.sampleSize >= MIN_SHOTS_TO_RECOMMEND && plan.score - cur.score < MEANINGFUL_GAIN;
    recommendations.push({ risk, plan: keepCurrent ? cur : plan, current: cur, keepCurrent });
  }
  return { recommendations, skipped, evaluated };
}

/** Signed yards right (+) of the start-to-flag line at a point `out` yards along the aim. */
export const aimOffset = (theta: number, start: Point, flag: Point, out: number): number =>
  Math.sin(wrapAngle(theta - bearing(start, flag))) * out;

export function describeAim(theta: number, start: Point, flag: Point, atCarry: number, units: Units): string {
  const off = aimOffset(theta, start, flag, atCarry);
  if (Math.abs(off) < 1.5) return 'straight at the flag';
  const u = unitLabel(units);
  return `${formatDistance(Math.abs(off), units)} ${u} ${off > 0 ? 'right' : 'left'} of the flag line at ${formatDistance(atCarry, units)} ${u}`;
}

const LIE_NOUN: Record<Lie, string> = {
  green: 'the green',
  fairway: 'the fairway',
  rough: 'rough',
  bunker: 'sand',
  water: 'water',
  ob: 'out of bounds',
};

/** Plain-language reason, built only from the simulated numbers. */
export function explain(rec: Recommendation, start: Point, flag: Point, units: Units): string {
  const { plan, current } = rec;
  const trouble = (o: Outcome) => o.prob.water + o.prob.ob;
  const aim = describeAim(plan.theta, start, flag, plan.meanCarry, units);
  const left = (o: Outcome) => `${formatDistance(o.meanRemaining, units)} ${unitLabel(units)}`;
  if (rec.keepCurrent)
    return `Stay with the ${plan.clubName}, aimed ${aim}. Nothing else in the bag scores meaningfully better at this risk level: ${formatPercent(trouble(plan.outcome))} penalty trouble, ${left(plan.outcome)} left on average.`;
  const lead = `Hit the ${plan.clubName}, aimed ${aim}.`;
  if (!current)
    return `${lead} It finds the fairway or green ${formatPercent(plan.outcome.prob.fairway + plan.outcome.prob.green)} of the time and leaves ${left(plan.outcome)} on average.`;

  const parts = (['water', 'ob', 'bunker', 'green', 'fairway', 'rough'] as const)
    .map((l) => ({ l, from: current.outcome.prob[l], to: plan.outcome.prob[l] }))
    .map((d) => ({ ...d, weight: Math.abs(d.to - d.from) * (d.l === 'water' || d.l === 'ob' ? 3 : 1) }))
    .filter((d) => Math.abs(d.to - d.from) >= 0.02)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2)
    .map((d) => `${LIE_NOUN[d.l]} goes from ${formatPercent(d.from)} to ${formatPercent(d.to)}`);
  const gain = current.outcome.meanRemaining - plan.outcome.meanRemaining;
  const yards = `${formatDistance(Math.abs(gain), units)} ${unitLabel(units)}`;
  const distanceText =
    Math.abs(gain) < 2 ? 'Average distance left barely changes.' : gain > 0 ? `You also end up ${yards} closer on average.` : `The price is ${yards} more left on average.`;
  const change = parts.length ? `Against your current plan, ${parts.join(' and ')}.` : 'The landing mix is close to your current plan.';
  return `${lead} ${change} ${distanceText}`;
}
