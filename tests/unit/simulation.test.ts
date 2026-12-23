import { describe, expect, it } from 'vitest';
import { bearing, DEG, pointInPolygon, shapeOutline } from '@/lib/geometry';
import { demoGolfer } from '@/lib/demo/golfer';
import { demoHoles } from '@/lib/demo/holes';
import { createRng } from '@/lib/rng';
import { classify, compileHole } from '@/lib/sim/classify';
import { buildModel, drawDeviates, evaluate, simulate } from '@/lib/sim/engine';
import { covariance, type Deviate } from '@/lib/stats';
import { LIES, type SamplingModel } from '@/lib/types';
import { rect, sharp, testHole } from './fixtures';

const golfer = demoGolfer(1_800_000_000_000);
const shotsOf = (id: string): Deviate[] => golfer.shots.filter((s) => s.clubId === id).map((s) => ({ x: s.lateral, y: s.carry }));
const driver = shotsOf('demo-d');
const MODELS: SamplingModel[] = ['smoothed', 'empirical', 'normal'];
const tee = { x: 0, y: 0 };

describe('seeded randomness', () => {
  it('repeats for a seed, differs between seeds, and is uniform', () => {
    const a = createRng(42);
    const b = createRng(42);
    const va = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(va);
    expect(Array.from({ length: 5 }, createRng(43))).not.toEqual(va);
    const r = createRng(1);
    const v = Array.from({ length: 50_000 }, r);
    expect(v.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(v.reduce((s, x) => s + x, 0) / v.length).toBeCloseTo(0.5, 2);
  });
  it.each(MODELS)('%s simulation is reproducible', (model) => {
    const input = { shots: driver, model, count: 1000, seed: 9, start: tee, target: { x: 0, y: 200 }, hole: compileHole(testHole()) };
    expect(simulate(input)).toEqual(simulate(input));
    // Order in which shots were logged must not matter either.
    expect(simulate({ ...input, shots: [...driver].reverse() })).toEqual(simulate(input));
  });
});

describe('classification', () => {
  const hole = testHole({ bunkers: [sharp('b', rect(10, 200, 30, 220))], water: [sharp('w', rect(-40, 250, 40, 300), [rect(-5, 270, 5, 280)])] });
  const c = compileHole(hole);
  it.each([
    [0, 150, 'fairway'], [15, 210, 'bunker'], [0, 255, 'water'], [0, 275, 'fairway'], [0, 400, 'green'], [50, 150, 'rough'], [61, 150, 'ob'], [0, 441, 'ob'],
  ] as const)('(%d, %d) is %s', (x, y, lie) => expect(classify(c, { x, y })).toBe(lie));

  it('resolves overlaps by fixed precedence: OB, green, bunker, water, fairway', () => {
    const all = rect(-10, 100, 10, 120);
    const stack = testHole({ green: sharp('g', all), bunkers: [sharp('b', all)], water: [sharp('w', all)], fairways: [sharp('f', all)] });
    const p = { x: 0, y: 110 };
    expect(classify(compileHole(stack), p)).toBe('green');
    expect(classify(compileHole({ ...stack, green: sharp('g', []) }), p)).toBe('bunker');
    expect(classify(compileHole({ ...stack, green: sharp('g', []), bunkers: [] }), p)).toBe('water');
    expect(classify(compileHole({ ...stack, boundary: sharp('o', rect(50, 0, 60, 10)) }), p)).toBe('ob');
  });
  it('treats a missing boundary as no out of bounds', () => {
    expect(classify(compileHole(testHole({ boundary: null })), { x: 5000, y: 5000 })).toBe('rough');
  });
  it('agrees with the reference point-in-polygon on every demo hole', () => {
    const rng = createRng(5);
    for (const h of demoHoles(0)) {
      const ch = compileHole(h);
      const within = (p: { x: number; y: number }, s: Parameters<typeof shapeOutline>[0]) => {
        const o = shapeOutline(s);
        return pointInPolygon(p.x, p.y, o.outer) && !o.islands.some((i) => pointInPolygon(p.x, p.y, i));
      };
      for (let i = 0; i < 1500; i++) {
        const p = { x: -220 + rng() * 440, y: -40 + rng() * 640 };
        const want = !within(p, h.boundary!) ? 'ob' : within(p, h.green) ? 'green' : h.bunkers.some((s) => within(p, s)) ? 'bunker'
          : h.water.some((s) => within(p, s)) ? 'water' : h.fairways.some((s) => within(p, s)) ? 'fairway' : 'rough';
        expect(classify(ch, p)).toBe(want);
      }
    }
  });
  it('moving a hazard changes the result', () => {
    const at = (x: number) => compileHole(testHole({ water: [sharp('w', rect(x, 200, x + 30, 280))] }));
    const run = (x: number) => simulate({ shots: driver, model: 'smoothed', count: 10_000, seed: 1, start: tee, target: { x: 0, y: 240 }, hole: at(x) })!;
    expect(classify(at(0), { x: 5, y: 240 })).toBe('water');
    expect(classify(at(30), { x: 5, y: 240 })).not.toBe('water');
    // The driver misses right, so water on the right catches more than the same water on the left.
    expect(run(10).prob.water).toBeGreaterThan(run(-45).prob.water + 0.2);
  });
});

describe('sampling', () => {
  const cov = (d: Float64Array) => covariance(Array.from({ length: d.length / 2 }, (_, i) => ({ x: d[2 * i], y: d[2 * i + 1] })), 0)!;
  it.each(MODELS)('%s draws keep the recorded mean, spread and correlation', (kind) => {
    const m = buildModel(driver, kind)!;
    const d = drawDeviates(m, 200_000, 3);
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < d.length; i += 2) {
      sx += d[i];
      sy += d[i + 1];
    }
    expect(Math.abs(sx / 200_000 - m.mean.x)).toBeLessThan(0.25);
    expect(Math.abs(sy / 200_000 - m.mean.y)).toBeLessThan(0.25);
    const want = covariance(driver, kind === 'normal' ? 1 : 0)!;
    const got = cov(d);
    expect(got.xx / want.xx).toBeCloseTo(1, 1);
    expect(got.yy / want.yy).toBeCloseTo(1, 1);
    expect(Math.abs(got.xy - want.xy)).toBeLessThan(0.04 * Math.sqrt(want.xx * want.yy));
  });
  it('empirical draws are only ever recorded shots', () => {
    const d = drawDeviates(buildModel(driver, 'empirical')!, 5000, 3);
    const known = new Set(driver.map((p) => `${p.x},${p.y}`));
    for (let i = 0; i < d.length; i += 2) expect(known.has(`${d[i]},${d[i + 1]}`)).toBe(true);
  });
  it('is unavailable below five shots and ignores non-finite values', () => {
    expect(buildModel([], 'smoothed')).toBeNull();
    expect(buildModel(driver.slice(0, 4), 'normal')).toBeNull();
    expect(buildModel([...driver.slice(0, 4), { x: NaN, y: 100 }], 'normal')).toBeNull();
    expect(buildModel(driver.slice(0, 5), 'normal')).not.toBeNull();
  });
  it.each(MODELS)('%s handles identical and collinear shots', (kind) => {
    const same = Array.from({ length: 6 }, () => ({ x: 3, y: 150 }));
    const d = drawDeviates(buildModel(same, kind)!, 500, 1);
    for (let i = 0; i < d.length; i += 2) {
      expect(d[i]).toBeCloseTo(3, 9);
      expect(d[i + 1]).toBeCloseTo(150, 9);
    }
    const line = Array.from({ length: 8 }, (_, i) => ({ x: i, y: 100 + 2 * i }));
    const e = drawDeviates(buildModel(line, kind)!, 500, 1);
    for (let i = 0; i < e.length; i += 2) expect(e[i + 1]).toBeCloseTo(100 + 2 * e[i], 6);
  });
  it('rejects impossible draw counts', () => {
    const m = buildModel(driver, 'normal')!;
    for (const n of [0, -1, 1.5, NaN]) expect(() => drawDeviates(m, n, 1)).toThrow(RangeError);
    expect(() => evaluate(new Float64Array(3), compileHole(testHole()), tee, 0)).toThrow(RangeError);
  });
});

describe('outcomes', () => {
  const hole = compileHole(testHole({ water: [sharp('w', rect(20, 150, 60, 300))] }));
  it.each([1000, 10_000, 50_000])('%d draws: one lie each, totals exactly 100%%', (count) => {
    const r = simulate({ shots: driver, model: 'smoothed', count, seed: 2, start: tee, target: { x: 0, y: 200 }, hole })!;
    expect(r.n).toBe(count);
    expect(r.lies).toHaveLength(count);
    expect(r.lies.every((l) => l < LIES.length)).toBe(true);
    expect(LIES.reduce((s, l) => s + r.counts[l], 0)).toBe(count);
    expect(LIES.reduce((s, l) => s + r.prob[l], 0)).toBeCloseTo(1, 12);
  });
  it('changing the aim moves the outcomes the right way', () => {
    const run = (x: number) => simulate({ shots: driver, model: 'smoothed', count: 10_000, seed: 2, start: tee, target: { x, y: 200 }, hole })!;
    const left = run(-15);
    const mid = run(0);
    const right = run(20);
    expect(left.prob.water).toBeLessThan(mid.prob.water);
    expect(right.prob.water).toBeGreaterThan(mid.prob.water + 0.2);
    expect(left.meanLanding.x).toBeLessThan(mid.meanLanding.x);
  });
  it('a target sets direction only: a 250-yard driver is still 250 when aimed at 180', () => {
    const shots = Array.from({ length: 30 }, (_, i) => ({ x: (i % 7) - 3, y: 240 + (i % 21) }));
    const run = (y: number) => simulate({ shots, model: 'smoothed', count: 10_000, seed: 4, start: tee, target: { x: 0, y }, hole })!;
    const near = run(180);
    expect(near.meanCarry).toBeGreaterThan(245);
    expect(near.meanLanding.y).toBeGreaterThan(245);
    expect(near).toEqual(run(320));
  });
  it('rotates the whole pattern with the aim', () => {
    const m = buildModel(driver, 'smoothed')!;
    const d = drawDeviates(m, 20_000, 1);
    const open = compileHole(testHole({ boundary: null }));
    const a = evaluate(d, open, { x: 10, y: 20 }, 90 * DEG);
    expect(a.meanLanding.x - 10).toBeCloseTo(a.meanCarry, 6);
    expect(20 - a.meanLanding.y).toBeCloseTo(evaluate(d, open, tee, 0).meanLanding.x, 6);
    expect(bearing({ x: 10, y: 20 }, a.meanLanding)).toBeGreaterThan(90 * DEG);
  });
  it('counts a ball out of bounds at the replay distance', () => {
    const nowhere = compileHole(testHole({ boundary: sharp('o', rect(-5, -5, 5, 5)) }));
    const r = simulate({ shots: driver, model: 'normal', count: 1000, seed: 1, start: tee, target: { x: 0, y: 1 }, hole: nowhere })!;
    expect(r.prob.ob).toBe(1);
    expect(r.meanRemaining).toBeCloseTo(400, 6);
  });
});
