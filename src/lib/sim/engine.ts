import { bearing } from '../geometry';
import { createRng, normalPair } from '../rng';
import { choleskyPSD, covariance, MIN_SHOTS_TO_SIMULATE, type Deviate } from '../stats';
import { LIES, type Lie, type Point, type SamplingModel } from '../types';
import { classifyIndex, LIE_INDEX, type CompiledHole } from './classify';

interface Chol {
  l11: number;
  l21: number;
  l22: number;
}

export interface ShotModel {
  kind: SamplingModel;
  /** Number of recorded shots behind the model. This, not the draw count, limits what it can tell you. */
  n: number;
  observations: Deviate[];
  mean: Deviate;
  /** Factor of the unbiased covariance, for the normal model. */
  normal: Chol;
  /** Smoothed bootstrap: shrink toward the mean by `shrink`, then add noise with factor `noise`. */
  shrink: number;
  noise: Chol;
}

/** Half of the Silverman bandwidth for d = 2 (n^(−1/6)): enough to fill gaps, little enough to keep skew and clusters. */
export const smoothingBandwidth = (n: number): number => 0.5 * n ** (-1 / 6);

/** null when there are too few finite observations to simulate (see MIN_SHOTS_TO_SIMULATE). */
export function buildModel(shots: readonly Deviate[], kind: SamplingModel): ShotModel | null {
  // Ordering by lateral rank makes results independent of log order, and lets shared random numbers
  // pick similar misses for different clubs when strategies are compared.
  const obs = shots
    .filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y))
    .map((s) => ({ x: s.x, y: s.y }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const n = obs.length;
  if (n < MIN_SHOTS_TO_SIMULATE) return null;
  const mean = { x: obs.reduce((s, p) => s + p.x, 0) / n, y: obs.reduce((s, p) => s + p.y, 0) / n };
  const h = smoothingBandwidth(n);
  const shrink = 1 / Math.sqrt(1 + h * h);
  const k = choleskyPSD(covariance(obs, 0)!);
  const f = h * shrink;
  return {
    kind,
    n,
    observations: obs,
    mean,
    normal: choleskyPSD(covariance(obs, 1)!),
    shrink,
    noise: { l11: k.l11 * f, l21: k.l21 * f, l22: k.l22 * f },
  };
}

/** Interleaved [lateral, carry, …] in shot space. Pure function of (model, count, seed); knows nothing about aim. */
export function drawDeviates(model: ShotModel, count: number, seed: number): Float64Array {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`Draw count must be a positive integer, got ${count}`);
  const rng = createRng(seed);
  const out = new Float64Array(count * 2);
  const { observations: obs, mean, normal: L, noise: K, shrink } = model;
  for (let i = 0; i < count; i++) {
    // All models consume three uniforms per draw so streams stay aligned across clubs and models.
    const pick = obs[Math.min(obs.length - 1, Math.floor(rng() * obs.length))];
    const [z1, z2] = normalPair(rng);
    let x: number;
    let y: number;
    if (model.kind === 'empirical') {
      x = pick.x;
      y = pick.y;
    } else if (model.kind === 'normal') {
      x = mean.x + L.l11 * z1;
      y = mean.y + L.l21 * z1 + L.l22 * z2;
    } else {
      x = mean.x + shrink * (pick.x - mean.x) + K.l11 * z1;
      y = mean.y + shrink * (pick.y - mean.y) + K.l21 * z1 + K.l22 * z2;
    }
    out[2 * i] = x;
    // A ball cannot carry backwards. Clamping censors the tail, so for a club whose carries reach down
    // near 0 the simulated mean and covariance drift slightly from the recorded ones.
    out[2 * i + 1] = y > 0 ? y : 0;
  }
  return out;
}

export interface Outcome {
  n: number;
  counts: Record<Lie, number>;
  prob: Record<Lie, number>;
  /** Mean of the simulated landing points, wherever they finished. */
  meanLanding: Point;
  /**
   * Mean yards left for the next shot. In play and water: from the landing point to the flag.
   * Out of bounds: the full distance from the start, because that shot is replayed.
   */
  meanRemaining: number;
  meanCarry: number;
}

export interface SimulatedShots extends Outcome {
  /** Interleaved hole-space [x, y, …]. */
  landings: Float32Array;
  /** Index into LIES per landing. */
  lies: Uint8Array;
}

/** Rotates draws into the aim direction, classifies and summarises. `keep` also returns every landing. */
export function evaluate(deviates: Float64Array, hole: CompiledHole, start: Point, theta: number, keep: true): SimulatedShots;
export function evaluate(deviates: Float64Array, hole: CompiledHole, start: Point, theta: number, keep?: false): Outcome;
export function evaluate(
  deviates: Float64Array,
  hole: CompiledHole,
  start: Point,
  theta: number,
  keep = false,
): Outcome | SimulatedShots {
  const n = deviates.length / 2;
  if (!Number.isInteger(n) || n < 1) throw new RangeError('Expected at least one [lateral, carry] pair');
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const tally = new Uint32Array(LIES.length);
  const landings = keep ? new Float32Array(n * 2) : null;
  const lies = keep ? new Uint8Array(n) : null;
  const replay = Math.hypot(hole.flag.x - start.x, hole.flag.y - start.y);
  let sx = 0;
  let sy = 0;
  let sr = 0;
  let sc = 0;
  for (let i = 0; i < n; i++) {
    const lat = deviates[2 * i];
    const carry = deviates[2 * i + 1];
    const x = start.x + carry * s + lat * c;
    const y = start.y + carry * c - lat * s;
    const lie = classifyIndex(hole, x, y);
    tally[lie]++;
    sx += x;
    sy += y;
    sc += carry;
    sr += lie === LIE_INDEX.ob ? replay : Math.hypot(hole.flag.x - x, hole.flag.y - y);
    if (landings && lies) {
      landings[2 * i] = x;
      landings[2 * i + 1] = y;
      lies[i] = lie;
    }
  }
  const base: Outcome = {
    n,
    counts: Object.fromEntries(LIES.map((l, i) => [l, tally[i]])) as Record<Lie, number>,
    prob: Object.fromEntries(LIES.map((l, i) => [l, tally[i] / n])) as Record<Lie, number>,
    meanLanding: { x: sx / n, y: sy / n },
    meanRemaining: sr / n,
    meanCarry: sc / n,
  };
  return landings && lies ? { ...base, landings, lies } : base;
}

export interface SimulationInput {
  shots: readonly Deviate[];
  model: SamplingModel;
  count: number;
  seed: number;
  start: Point;
  /** Sets direction only. Its distance from `start` has no effect on the result. */
  target: Point;
  hole: CompiledHole;
}

/** One-call convenience over the pipeline. null when there are too few shots. */
export function simulate(input: SimulationInput): SimulatedShots | null {
  const model = buildModel(input.shots, input.model);
  if (!model) return null;
  return evaluate(
    drawDeviates(model, input.count, input.seed),
    input.hole,
    input.start,
    bearing(input.start, input.target),
    true,
  );
}
