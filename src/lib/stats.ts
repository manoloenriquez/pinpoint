import type { Point } from './types';

/** Shot-space observation: x = lateral, y = carry. */
export type Deviate = Point;

export function mean(v: readonly number[]): number | null {
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

/** Linear-interpolated quantile (R type 7). q in [0, 1]. */
export function quantile(v: readonly number[], q: number): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const h = (s.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(h);
  return s[lo] + (h - lo) * (s[Math.min(lo + 1, s.length - 1)] - s[lo]);
}
export const median = (v: readonly number[]): number | null => quantile(v, 0.5);

/** Sample standard deviation (n − 1). null below two observations. */
export function stdDev(v: readonly number[]): number | null {
  if (v.length < 2) return null;
  const m = mean(v)!;
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
}

/** Symmetric 2×2 covariance. x = lateral, y = carry. */
export interface Cov2 {
  xx: number;
  xy: number;
  yy: number;
}

/** `ddof` 1 gives the unbiased sample covariance, 0 the covariance of the observations as a complete set. */
export function covariance(pts: readonly Deviate[], ddof: 0 | 1 = 1): Cov2 | null {
  const n = pts.length;
  if (n <= ddof) return null;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const p of pts) {
    xx += (p.x - mx) ** 2;
    xy += (p.x - mx) * (p.y - my);
    yy += (p.y - my) ** 2;
  }
  const d = n - ddof;
  return { xx: xx / d, xy: xy / d, yy: yy / d };
}

export function correlation(c: Cov2): number | null {
  const d = Math.sqrt(c.xx * c.yy);
  return d > 1e-12 ? Math.max(-1, Math.min(1, c.xy / d)) : null;
}

/** Lower-triangular L with L·Lᵀ = Σ. Accepts singular (semidefinite) matrices: identical or collinear shots. */
export function choleskyPSD(c: Cov2): { l11: number; l21: number; l22: number } {
  const xx = Math.max(0, c.xx);
  const yy = Math.max(0, c.yy);
  if (xx <= 1e-12) return { l11: 0, l21: 0, l22: Math.sqrt(yy) };
  const l11 = Math.sqrt(xx);
  const l21 = c.xy / l11;
  return { l11, l21, l22: Math.sqrt(Math.max(0, yy - l21 * l21)) };
}

export interface Ellipse {
  cx: number;
  cy: number;
  /** Semi-axes, major first. Either may be 0 for degenerate data. */
  major: number;
  minor: number;
  /** Major-axis angle, radians, counter-clockwise from +x in shot space. */
  angle: number;
}

/** Squared Mahalanobis radius containing `coverage` of a bivariate normal: χ²₂ quantile = −2 ln(1 − p). */
export const chiSquare2 = (coverage: number): number => -2 * Math.log(1 - Math.min(0.9999, Math.max(0, coverage)));

export function densityEllipse(center: Point, c: Cov2, coverage: number): Ellipse {
  const half = (c.xx + c.yy) / 2;
  const disc = Math.sqrt(((c.xx - c.yy) / 2) ** 2 + c.xy ** 2);
  const k = chiSquare2(coverage);
  return {
    cx: center.x,
    cy: center.y,
    major: Math.sqrt(Math.max(0, half + disc) * k),
    minor: Math.sqrt(Math.max(0, half - disc) * k),
    angle: disc < 1e-12 ? 0 : 0.5 * Math.atan2(2 * c.xy, c.xx - c.yy),
  };
}

/** Outline of an ellipse in shot space. */
export function ellipsePoints(e: Ellipse, steps = 72): Point[] {
  const ca = Math.cos(e.angle);
  const sa = Math.sin(e.angle);
  return Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * 2 * Math.PI;
    const u = e.major * Math.cos(t);
    const v = e.minor * Math.sin(t);
    return { x: e.cx + u * ca - v * sa, y: e.cy + u * sa + v * ca };
  });
}

/** Share of the actual observations that fall inside the ellipse. The honest check on the normal assumption. */
export function shareInsideEllipse(pts: readonly Deviate[], e: Ellipse): number | null {
  if (!pts.length || e.major <= 0 || e.minor <= 0) return null;
  const ca = Math.cos(e.angle);
  const sa = Math.sin(e.angle);
  const inside = pts.filter((p) => {
    const dx = p.x - e.cx;
    const dy = p.y - e.cy;
    return ((dx * ca + dy * sa) / e.major) ** 2 + ((-dx * sa + dy * ca) / e.minor) ** 2 <= 1;
  });
  return inside.length / pts.length;
}

/**
 * Per-axis modified z-score |0.6745 (x − median) / MAD| (Iglewicz & Hoaglin). When MAD is 0 the mean absolute
 * deviation is used instead (|x − median| / (1.253314 · meanAD)). Median-based, so a few wild
 * shots do not drag the yardstick with them. The fallback is weaker: with more than half the shots identical, two or more
 * equally wild ones can stay under the threshold.
 */
export const OUTLIER_THRESHOLD = 3.5;
export const OUTLIER_MIN_SHOTS = 8;

function modifiedZ(v: number[]): number[] {
  const m = median(v)!;
  const dev = v.map((x) => Math.abs(x - m));
  const mad = median(dev)!;
  if (mad > 1e-9) return dev.map((d) => (0.6745 * d) / mad);
  const meanAd = mean(dev)!;
  return meanAd > 1e-9 ? dev.map((d) => d / (1.253314 * meanAd)) : dev.map(() => 0);
}

/** true = outlier, by index. Flags nothing below OUTLIER_MIN_SHOTS. Never mutates or removes observations. */
export function outlierFlags(pts: readonly Deviate[]): boolean[] {
  if (pts.length < OUTLIER_MIN_SHOTS) return pts.map(() => false);
  const zx = modifiedZ(pts.map((p) => p.x));
  const zy = modifiedZ(pts.map((p) => p.y));
  return pts.map((_, i) => zx[i] > OUTLIER_THRESHOLD || zy[i] > OUTLIER_THRESHOLD);
}

export type Reliability = 'none' | 'insufficient' | 'early' | 'developing' | 'solid';
export const MIN_SHOTS_TO_SIMULATE = 5;
export const MIN_SHOTS_TO_RECOMMEND = 10;

export function reliability(n: number): Reliability {
  if (n <= 0) return 'none';
  if (n < 10) return 'insufficient';
  if (n < 20) return 'early';
  if (n < 40) return 'developing';
  return 'solid';
}
export const RELIABILITY_TEXT: Record<Reliability, { label: string; detail: string }> = {
  none: { label: 'No shots', detail: 'Log some shots with this club to see a pattern.' },
  insufficient: { label: 'Not enough shots', detail: 'Fewer than 10 shots. Treat everything here as anecdote, not a pattern.' },
  early: { label: 'Early look', detail: '10–19 shots. The centre is taking shape; the spread can still move a lot.' },
  developing: { label: 'Developing', detail: '20–39 shots. Good for broad decisions, soft at the edges.' },
  solid: { label: 'Solid sample', detail: '40 or more shots. Rare misses are still uncertain.' },
};

/** 95% Wilson score interval for a proportion observed at `p` with `n` independent observations. */
export function wilson(p: number, n: number, z = 1.96): [number, number] {
  if (n <= 0) return [0, 1];
  const z2 = z * z;
  const d = 1 + z2 / n;
  const c = (p + z2 / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

export type Tendency = 'left' | 'right' | 'centered' | 'unknown';

export interface ClubStats {
  n: number;
  meanCarry: number | null;
  medianCarry: number | null;
  /** Sample standard deviation of carry. Lower is more consistent. */
  carrySd: number | null;
  /** Mean of |lateral|: how far offline, ignoring side. */
  meanAbsLateral: number | null;
  /** Signed mean lateral (+ right): the bias. */
  meanLateral: number | null;
  leftShare: number | null;
  rightShare: number | null;
  /** Only claimed when the mean offset is at least 2 standard errors from zero and n >= 10. */
  tendency: Tendency;
  /** Width of the central 80% of lateral results (P10 to P90). */
  width80: number | null;
  recent: { n: number; carryDelta: number; absLateralDelta: number } | null;
}

const RECENT = 10;

/** `shots` in chronological order. */
export function clubStats(shots: readonly { carry: number; lateral: number }[]): ClubStats {
  const n = shots.length;
  const carry = shots.map((s) => s.carry);
  const lat = shots.map((s) => s.lateral);
  const abs = lat.map(Math.abs);
  const meanLateral = mean(lat);
  const sdLat = stdDev(lat);
  let tendency: Tendency = 'unknown';
  if (n >= 10 && meanLateral !== null && sdLat !== null) {
    const se = sdLat / Math.sqrt(n);
    tendency = Math.abs(meanLateral) > 1e-9 && Math.abs(meanLateral) >= 2 * se ? (meanLateral > 0 ? 'right' : 'left') : 'centered';
  }
  const enoughRecent = n >= RECENT * 2;
  return {
    n,
    meanCarry: mean(carry),
    medianCarry: median(carry),
    carrySd: stdDev(carry),
    meanAbsLateral: mean(abs),
    meanLateral,
    leftShare: n ? lat.filter((x) => x < 0).length / n : null,
    rightShare: n ? lat.filter((x) => x > 0).length / n : null,
    tendency,
    width80: n >= 2 ? quantile(lat, 0.9)! - quantile(lat, 0.1)! : null,
    recent: enoughRecent
      ? {
          n: RECENT,
          carryDelta: mean(carry.slice(-RECENT))! - mean(carry.slice(0, -RECENT))!,
          absLateralDelta: mean(abs.slice(-RECENT))! - mean(abs.slice(0, -RECENT))!,
        }
      : null,
  };
}
