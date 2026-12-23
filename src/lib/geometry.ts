import type { CourseShape, Point, Polygon } from './types';

export const DEG = Math.PI / 180;

export const distance = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

/** Bearing from a to b in radians, clockwise from +y, in (-π, π]. Coincident points give 0. */
export function bearing(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx === 0 && dy === 0 ? 0 : Math.atan2(dx, dy);
}

/** Wraps an angle to (-π, π]. */
export function wrapAngle(a: number): number {
  const t = a % (2 * Math.PI);
  if (t > Math.PI) return t - 2 * Math.PI;
  if (t <= -Math.PI) return t + 2 * Math.PI;
  return t;
}

/** Shot space (lateral, carry) to hole space for a shot from `start` aimed along `theta`. */
export function shotToHole(start: Point, theta: number, lateral: number, carry: number): Point {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  return { x: start.x + carry * s + lateral * c, y: start.y + carry * c - lateral * s };
}

/** Inverse of shotToHole: x = lateral, y = carry. */
export function holeToShot(start: Point, theta: number, p: Point): Point {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const dx = p.x - start.x;
  const dy = p.y - start.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export const pointAt = (start: Point, theta: number, dist: number): Point => shotToHole(start, theta, 0, dist);

const EDGE_EPS = 1e-9;

/** Even-odd containment. Points on an edge or vertex count as inside. Fewer than 3 vertices contain nothing. */
export function pointInPolygon(x: number, y: number, poly: Polygon): boolean {
  const n = poly.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const cross = (x - xi) * (yj - yi) - (y - yi) * (xj - xi);
    if (
      Math.abs(cross) <= EDGE_EPS * (Math.abs(xj - xi) + Math.abs(yj - yi) + 1) &&
      x >= Math.min(xi, xj) - EDGE_EPS &&
      x <= Math.max(xi, xj) + EDGE_EPS &&
      y >= Math.min(yi, yj) - EDGE_EPS &&
      y <= Math.max(yi, yj) + EDGE_EPS
    )
      return true;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Closed centripetal Catmull-Rom through the control points, sampled to a dense polygon.
 * The renderer and the classifier both consume this output, so what is painted is what is scored.
 */
export function smoothClosed(points: Polygon, segments = 10): Polygon {
  // Repeated control points would give zero-length knot intervals.
  const pts = points.filter((p, i) => distance(p, points[(i + 1) % points.length]) > 1e-6);
  const n = pts.length;
  if (n < 3) return points.slice();
  const out: Polygon = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const t1 = Math.sqrt(distance(p0, p1));
    const t2 = t1 + Math.sqrt(distance(p1, p2));
    const t3 = t2 + Math.sqrt(distance(p2, p3));
    for (let k = 0; k < segments; k++) {
      const t = t1 + ((t2 - t1) * k) / segments;
      const mix = (a: Point, b: Point, ta: number, tb: number): Point => {
        const u = (t - ta) / (tb - ta);
        return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      };
      const a1 = mix(p0, p1, 0, t1);
      const a2 = mix(p1, p2, t1, t2);
      const a3 = mix(p2, p3, t2, t3);
      const b1 = mix(a1, a2, 0, t2);
      const b2 = mix(a2, a3, t1, t3);
      out.push(mix(b1, b2, t1, t2));
    }
  }
  return out;
}

export function featurePath(points: Polygon, smooth: boolean): Polygon {
  return smooth ? smoothClosed(points) : points;
}

export interface ShapeOutline {
  outer: Polygon;
  islands: Polygon[];
}
export function shapeOutline(shape: CourseShape): ShapeOutline {
  return {
    outer: featurePath(shape.points, shape.smooth),
    islands: (shape.islands ?? []).map((i) => featurePath(i, shape.smooth)),
  };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
export function boundsOf(points: Iterable<Point>): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    if (p.x < b.minX) b.minX = p.x;
    if (p.y < b.minY) b.minY = p.y;
    if (p.x > b.maxX) b.maxX = p.x;
    if (p.y > b.maxY) b.maxY = p.y;
  }
  return b;
}

export function signedArea(poly: Polygon): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  return a / 2;
}

export function centroid(poly: Polygon): Point {
  const a = signedArea(poly);
  if (Math.abs(a) < 1e-9) {
    const n = Math.max(1, poly.length);
    return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
  }
  let x = 0;
  let y = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j].x * poly[i].y - poly[i].x * poly[j].y;
    x += (poly[j].x + poly[i].x) * f;
    y += (poly[j].y + poly[i].y) * f;
  }
  return { x: x / (6 * a), y: y / (6 * a) };
}
