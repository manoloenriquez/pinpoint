import { describe, expect, it } from 'vitest';
import { bearing, centroid, DEG, holeToShot, pointInPolygon, shotToHole, smoothClosed, wrapAngle } from '@/lib/geometry';
import { createRng, normalPair } from '@/lib/rng';
import {
  choleskyPSD, clubStats, covariance, densityEllipse, ellipsePoints, mean, median, outlierFlags, quantile, reliability, shareInsideEllipse, stdDev, wilson,
} from '@/lib/stats';
import { formatDistance, formatLateral, fromDisplay, toDisplay } from '@/lib/units';
import { rect } from './fixtures';

describe('distance conversion', () => {
  it('uses the exact yard', () => {
    expect(toDisplay(100, 'meters')).toBeCloseTo(91.44, 10);
    expect(toDisplay(100, 'yards')).toBe(100);
  });
  it('round-trips', () => {
    for (const v of [0, 1, 87.3, 251.9]) expect(fromDisplay(toDisplay(v, 'meters'), 'meters')).toBeCloseTo(v, 10);
  });
  it('formats without negative zero and labels sides', () => {
    expect(formatDistance(-0.2, 'yards')).toBe('0');
    expect(formatLateral(12.4, 'yards')).toBe('12 R');
    expect(formatLateral(-12.4, 'yards')).toBe('12 L');
    expect(formatLateral(0.1, 'yards')).toBe('0');
    expect(formatDistance(null, 'yards')).toBe('–');
  });
});

describe('mean, median, quantile', () => {
  it('computes known values', () => {
    expect(mean([1, 2, 6])).toBe(3);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(quantile([0, 10], 0.25)).toBe(2.5);
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.13809, 5);
  });
  it('returns null rather than NaN when there is nothing to summarise', () => {
    expect(mean([])).toBeNull();
    expect(median([])).toBeNull();
    expect(stdDev([4])).toBeNull();
    expect(covariance([{ x: 1, y: 1 }])).toBeNull();
    expect(clubStats([])).toMatchObject({ n: 0, meanCarry: null, tendency: 'unknown', recent: null });
  });
});

describe('covariance', () => {
  it('matches a hand calculation', () => {
    const pts = [{ x: 1, y: 2 }, { x: 3, y: 6 }, { x: 5, y: 4 }];
    expect(covariance(pts)).toEqual({ xx: 4, xy: 2, yy: 4 });
    expect(covariance(pts, 0)!.xx).toBeCloseTo(8 / 3, 12);
  });
  it('Cholesky reproduces regular and singular matrices', () => {
    for (const c of [{ xx: 9, xy: 3, yy: 5 }, { xx: 4, xy: 6, yy: 9 }, { xx: 0, xy: 0, yy: 7 }, { xx: 3, xy: 0, yy: 0 }, { xx: 0, xy: 0, yy: 0 }]) {
      const { l11, l21, l22 } = choleskyPSD(c);
      expect(l11 * l11).toBeCloseTo(c.xx, 10);
      expect(l11 * l21).toBeCloseTo(c.xy, 10);
      expect(l21 * l21 + l22 * l22).toBeCloseTo(c.yy, 10);
    }
  });
});

describe('density ellipse', () => {
  it('holds the stated share of a correlated normal cloud', () => {
    const rng = createRng(7);
    const L = choleskyPSD({ xx: 225, xy: -80, yy: 144 });
    const pts = Array.from({ length: 40_000 }, () => {
      const [a, b] = normalPair(rng);
      return { x: L.l11 * a, y: L.l21 * a + L.l22 * b };
    });
    for (const p of [0.5, 0.8, 0.95]) {
      const e = densityEllipse({ x: 0, y: 0 }, { xx: 225, xy: -80, yy: 144 }, p);
      expect(shareInsideEllipse(pts, e)!).toBeCloseTo(p, 1.9);
    }
  });
  it('tilts with the correlation and collapses cleanly', () => {
    expect(densityEllipse({ x: 0, y: 0 }, { xx: 10, xy: 5, yy: 10 }, 0.5).angle).toBeCloseTo(Math.PI / 4, 10);
    const flat = densityEllipse({ x: 0, y: 0 }, { xx: 4, xy: 6, yy: 9 }, 0.8);
    expect(flat.minor).toBeCloseTo(0, 6);
    expect(ellipsePoints(flat).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(shareInsideEllipse([{ x: 0, y: 0 }], flat.minor === 0 ? flat : { ...flat, minor: 0 })).toBeNull();
  });
});

describe('coordinate rotation', () => {
  it('aims clockwise from straight up the hole', () => {
    expect(bearing({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(90 * DEG, 12);
    const p = shotToHole({ x: 5, y: 5 }, 90 * DEG, 10, 200);
    expect(p.x).toBeCloseTo(205, 10);
    expect(p.y).toBeCloseTo(-5, 10); // facing +x, right is −y
  });
  it('is inverted by holeToShot and preserves distance', () => {
    const start = { x: -12, y: 40 };
    for (const a of [-170, -35, 0, 20, 135]) {
      const p = shotToHole(start, a * DEG, -14, 231);
      const q = holeToShot(start, a * DEG, p);
      expect(q.x).toBeCloseTo(-14, 9);
      expect(q.y).toBeCloseTo(231, 9);
      expect(Math.hypot(p.x - start.x, p.y - start.y)).toBeCloseTo(Math.hypot(14, 231), 9);
    }
  });
  it('wraps angles', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(-1.5 * Math.PI)).toBeCloseTo(0.5 * Math.PI, 12);
  });
});

describe('point in polygon', () => {
  const sq = rect(0, 0, 10, 10);
  it('handles inside, outside, edges and vertices', () => {
    expect(pointInPolygon(5, 5, sq)).toBe(true);
    expect(pointInPolygon(10.01, 5, sq)).toBe(false);
    expect(pointInPolygon(10, 5, sq)).toBe(true);
    expect(pointInPolygon(0, 0, sq)).toBe(true);
    expect(pointInPolygon(-1, 0, sq)).toBe(false);
  });
  it('handles concave shapes and either winding', () => {
    const u = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 7, y: 10 }, { x: 7, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 10 }, { x: 0, y: 10 }];
    for (const poly of [u, [...u].reverse()]) {
      expect(pointInPolygon(5, 8, poly)).toBe(false);
      expect(pointInPolygon(1, 8, poly)).toBe(true);
      expect(pointInPolygon(5, 1, poly)).toBe(true);
    }
  });
  it('contains nothing below three vertices', () => {
    expect(pointInPolygon(0, 0, [])).toBe(false);
    expect(pointInPolygon(0.5, 0.5, [{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBe(false);
  });
  it('smoothing passes through the control points and survives duplicates', () => {
    const s = smoothClosed(sq);
    for (const p of sq) expect(s.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-9)).toBe(true);
    const dup = smoothClosed([...sq, sq[0]]);
    expect(dup.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(centroid(s).x).toBeCloseTo(5, 6);
  });
});

describe('outliers, reliability and intervals', () => {
  const tight = Array.from({ length: 12 }, (_, i) => ({ x: (i % 5) - 2, y: 150 + (i % 4) }));
  it('flags a wild shot without touching the data', () => {
    const pts = [...tight, { x: 70, y: 90 }];
    const copy = structuredClone(pts);
    const f = outlierFlags(pts);
    expect(f.at(-1)).toBe(true);
    expect(f.filter(Boolean)).toHaveLength(1);
    expect(pts).toEqual(copy);
  });
  it('stays quiet on small or identical samples', () => {
    expect(outlierFlags([{ x: 0, y: 0 }, { x: 90, y: 0 }]).some(Boolean)).toBe(false);
    expect(outlierFlags(Array.from({ length: 10 }, () => ({ x: 1, y: 1 }))).some(Boolean)).toBe(false);
  });
  it('falls back when more than half the values are identical', () => {
    const pts = [...Array.from({ length: 12 }, () => ({ x: 0, y: 150 })), { x: 60, y: 150 }];
    expect(outlierFlags(pts).at(-1)).toBe(true);
  });
  it('grades sample size', () => {
    expect([0, 5, 10, 20, 40].map(reliability)).toEqual(['none', 'insufficient', 'early', 'developing', 'solid']);
  });
  it('Wilson interval matches a reference value and stays in range at the extremes', () => {
    const [lo, hi] = wilson(0.5, 10);
    expect(lo).toBeCloseTo(0.2366, 3);
    expect(hi).toBeCloseTo(0.7634, 3);
    expect(wilson(0, 20)[0]).toBe(0);
    expect(wilson(0, 20)[1]).toBeGreaterThan(0.1);
    expect(wilson(1, 20)[1]).toBeCloseTo(1, 10);
  });
});

describe('club stats', () => {
  it('claims a side only when the bias is distinguishable from noise', () => {
    const right = Array.from({ length: 30 }, (_, i) => ({ carry: 240, lateral: 12 + (i % 7) - 3 }));
    const even = Array.from({ length: 30 }, (_, i) => ({ carry: 150, lateral: i % 2 ? 6 : -6 }));
    expect(clubStats(right).tendency).toBe('right');
    expect(clubStats(even).tendency).toBe('centered');
    expect(clubStats(right.slice(0, 9)).tendency).toBe('unknown');
  });
  it('separates average miss from bias', () => {
    const s = clubStats([{ carry: 100, lateral: -10 }, { carry: 100, lateral: 10 }]);
    expect(s.meanAbsLateral).toBe(10);
    expect(s.meanLateral).toBe(0);
    expect(s.leftShare).toBe(0.5);
  });
  it('compares recent shots with the ones before', () => {
    const shots = [...Array.from({ length: 10 }, () => ({ carry: 150, lateral: 8 })), ...Array.from({ length: 10 }, () => ({ carry: 155, lateral: 4 }))];
    expect(clubStats(shots).recent).toEqual({ n: 10, carryDelta: 5, absLateralDelta: -4 });
  });
});
