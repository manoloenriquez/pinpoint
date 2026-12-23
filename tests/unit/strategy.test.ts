import { describe, expect, it } from 'vitest';
import { bearing } from '@/lib/geometry';
import { demoGolfer } from '@/lib/demo/golfer';
import { demoHoles } from '@/lib/demo/holes';
import { compileHole } from '@/lib/sim/classify';
import { describeAim, explain, optimize, planCost, planScore, PROFILES, weightsFor, type OptimizeInput } from '@/lib/sim/strategy';
import type { Lie } from '@/lib/types';
import { rect, sharp, testHole } from './fixtures';

const golfer = demoGolfer(1_800_000_000_000);
const clubs = golfer.clubs.map((c) => ({
  id: c.id, name: c.name, shots: golfer.shots.filter((s) => s.clubId === c.id).map((s) => ({ x: s.lateral, y: s.carry })),
}));
const risks = PROFILES.map((p) => p.risk);
const input = (over: Partial<OptimizeInput> = {}): OptimizeInput => ({
  hole: compileHole(testHole()), start: { x: 0, y: 0 }, clubs, current: { clubId: 'demo-d', theta: 0 }, model: 'smoothed', risks, seed: 1, ...over,
});
const prob = (p: Partial<Record<Lie, number>>) => ({ green: 0, fairway: 0, rough: 0, bunker: 0, water: 0, ob: 0, ...p });

describe('scoring', () => {
  it('anchors 0 at out of bounds every time and 100 at the flag', () => {
    const w = weightsFor(0.5);
    expect(planScore({ prob: prob({ ob: 1 }), meanRemaining: 400 }, w, 400)).toBeCloseTo(0, 10);
    expect(planScore({ prob: prob({ green: 1 }), meanRemaining: 0 }, w, 400)).toBeCloseTo(100, 10);
  });
  it('penalises hazards more when conservative and rewards distance more when aggressive', () => {
    const wet = { prob: prob({ fairway: 0.8, water: 0.2 }), meanRemaining: 150 };
    const dry = { prob: prob({ fairway: 1 }), meanRemaining: 180 };
    expect(planCost(wet, weightsFor(0))).toBeGreaterThan(planCost(dry, weightsFor(0)));
    expect(planCost(wet, weightsFor(1))).toBeLessThan(planCost(dry, weightsFor(1)));
  });
});

describe('optimizer', () => {
  it('is deterministic and skips clubs without enough shots', () => {
    const a = optimize(input());
    expect(optimize(input())).toEqual(a);
    expect(a.skipped.map((s) => s.id)).toEqual(['demo-58']);
    expect(a.recommendations).toHaveLength(3);
  });
  it('never does worse than the current plan', () => {
    for (const h of demoHoles(0))
      for (const r of optimize(input({ hole: compileHole(h), start: h.tee, current: { clubId: 'demo-d', theta: bearing(h.tee, h.flag) } })).recommendations)
        expect(r.plan.score).toBeGreaterThanOrEqual(r.current!.score);
  });
  it('aims away from new water on the right', () => {
    const wet = compileHole(testHole({ water: [sharp('w', rect(12, 150, 60, 330))] }));
    const before = optimize(input()).recommendations[1].plan;
    const after = optimize(input({ hole: wet })).recommendations[1].plan;
    const shift = (p: typeof after) => Math.sin(p.theta) * p.meanCarry;
    expect(shift(after)).toBeLessThan(shift(before));
  });
  it('risk preference trades trouble for distance on the risk-reward holes', () => {
    const h = demoHoles(0).find((x) => x.id === 'demo-gamblers-reach')!;
    const [safe, , bold] = optimize(input({ hole: compileHole(h), start: h.tee })).recommendations;
    const trouble = (p: typeof safe.plan) => p.outcome.prob.water + p.outcome.prob.ob;
    expect(trouble(safe.plan)).toBeLessThanOrEqual(trouble(bold.plan));
    expect(safe.plan.outcome.meanRemaining).toBeGreaterThanOrEqual(bold.plan.outcome.meanRemaining);
  });
  it('uses the same draws for the plan and the comparison', () => {
    const r = optimize(input()).recommendations[1];
    const again = optimize(input({ current: { clubId: r.plan.clubId, theta: r.plan.theta } })).recommendations[1];
    expect(again.keepCurrent).toBe(true);
    expect(again.current!.outcome).toEqual(r.plan.outcome);
  });
  it('recommends nothing without data, and never recommends a thin sample', () => {
    expect(optimize(input({ clubs: [] })).recommendations).toEqual([]);
    const thin = [{ ...clubs[0], shots: clubs[0].shots.slice(0, 6) }];
    expect(optimize(input({ clubs: thin })).recommendations).toEqual([]);
    const mixed = [...thin, clubs[6]];
    for (const r of optimize(input({ clubs: mixed })).recommendations) {
      expect(r.plan.clubId).toBe('demo-7i');
      expect(r.current!.sampleSize).toBe(6);
    }
  });
  it('explains itself with the simulated numbers and no strokes-gained claim', () => {
    const text = optimize(input({ current: { clubId: 'demo-d', theta: 0.15 } })).recommendations.map((r) => explain(r, { x: 0, y: 0 }, { x: 0, y: 400 }, 'yards'));
    for (const t of text) {
      expect(t).toMatch(/\d+%/);
      expect(t.toLowerCase()).not.toContain('strokes');
      expect(t).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it('describes the aim at the target distance', () => {
    expect(describeAim(Math.PI / 6, { x: 0, y: 0 }, { x: 0, y: 400 }, 200, 'yards')).toBe('100 yd right of the flag line at 200 yd');
    expect(describeAim(0, { x: 0, y: 0 }, { x: 0, y: 400 }, 200, 'yards')).toBe('straight at the flag');
  });
});

describe('demo data', () => {
  it('meets the brief', () => {
    expect(golfer.clubs.length).toBeGreaterThanOrEqual(10);
    expect(golfer.shots.length).toBeGreaterThanOrEqual(300);
    expect(golfer.sessions.length).toBeGreaterThan(3);
    expect(demoHoles(0)).toHaveLength(6);
    expect(new Set(golfer.shots.map((s) => s.id)).size).toBe(golfer.shots.length);
  });
  it('gives different answers on different holes', () => {
    const picks = demoHoles(0).map((h) => {
      const [c, b, a] = optimize(input({ hole: compileHole(h), start: h.tee, current: { clubId: 'demo-d', theta: bearing(h.tee, h.flag) } })).recommendations;
      const f = (r: typeof b) => `${r.plan.clubName} ${describeAim(r.plan.theta, h.tee, h.flag, r.plan.meanCarry, 'yards')} fw+g ${((r.plan.outcome.prob.fairway + r.plan.outcome.prob.green) * 100).toFixed(0)} trouble ${((r.plan.outcome.prob.water + r.plan.outcome.prob.ob) * 100).toFixed(0)} left ${r.plan.outcome.meanRemaining.toFixed(0)} score ${r.plan.score.toFixed(1)}`;
      if (process.env.SHOW) console.log(`${h.name}\n  C ${f(c)}\n  B ${f(b)}\n  A ${f(a)}\n  now trouble ${((b.current!.outcome.prob.water + b.current!.outcome.prob.ob) * 100).toFixed(0)} fw ${(b.current!.outcome.prob.fairway * 100).toFixed(0)} score ${b.current!.score.toFixed(1)}`);
      return [c, b, a].map((r) => r.plan.clubId).join();
    });
    expect(new Set(picks).size).toBeGreaterThan(2);
  });
});
