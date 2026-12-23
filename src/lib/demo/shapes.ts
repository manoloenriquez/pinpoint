import { boundsOf, distance, pointInPolygon, shapeOutline } from '../geometry';
import { createRng } from '../rng';
import type { CourseShape, Hole, Point, Polygon, Tree } from '../types';

const r1 = (v: number) => Math.round(v * 10) / 10;

export const shape = (id: string, points: Polygon, islands?: Polygon[]): CourseShape => ({
  id,
  points: points.map((p) => ({ x: r1(p.x), y: r1(p.y) })),
  smooth: true,
  ...(islands ? { islands: islands.map((i) => i.map((p) => ({ x: r1(p.x), y: r1(p.y) }))) } : {}),
});

/** Organic closed blob: an ellipse with seeded low-frequency wobble. `rot` in degrees, clockwise. */
export function blob(cx: number, cy: number, rx: number, ry: number, opt: { rot?: number; n?: number; wobble?: number; seed?: number } = {}): Polygon {
  const { rot = 0, n = 9, wobble = 0.14, seed = 1 } = opt;
  const rng = createRng(seed);
  const p1 = rng() * 6.28;
  const p2 = rng() * 6.28;
  const a = (rot * Math.PI) / 180;
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * 2 * Math.PI;
    const k = 1 + wobble * (0.6 * Math.sin(2 * t + p1) + 0.4 * Math.sin(3 * t + p2));
    const x = rx * k * Math.cos(t);
    const y = ry * k * Math.sin(t);
    return { x: cx + x * Math.cos(a) + y * Math.sin(a), y: cy - x * Math.sin(a) + y * Math.cos(a) };
  });
}

/** Closed ribbon around a centreline. Each entry is [x, y, half-width left, half-width right?]. */
export function ribbon(line: [number, number, number, number?][]): Polygon {
  const left: Point[] = [];
  const right: Point[] = [];
  line.forEach(([x, y, l, r = l], i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / len;
    const ny = -(b[0] - a[0]) / len;
    left.push({ x: x - nx * l, y: y - ny * l });
    right.push({ x: x + nx * r, y: y + ny * r });
  });
  return [...left, ...right.reverse()];
}

/**
 * Scatters trees over the hole (and a margin past the boundary), keeping playing surfaces and the tee clear.
 * `density` is a 0–1 acceptance probability by position.
 */
export function plantTrees(hole: Omit<Hole, 'trees'>, seed: number, opt: { spacing?: number; density: (p: Point) => number; conifers?: number; margin?: number }): Tree[] {
  const { spacing = 9, density, conifers = 0.35, margin = 80 } = opt;
  const rng = createRng(seed);
  const keepOut = [hole.green, ...hole.fairways, ...hole.bunkers, ...hole.water].map(shapeOutline);
  const all = [hole.boundary, ...hole.fairways, hole.green].flatMap((s) => (s ? s.points : []));
  const b = boundsOf(all);
  const property = hole.boundary ? shapeOutline(hole.boundary).outer : null;
  const trees: Tree[] = [];
  for (let y = b.minY - margin; y < b.maxY + margin; y += spacing)
    for (let x = b.minX - margin; x < b.maxX + margin; x += spacing) {
      const p = { x: x + (rng() - 0.5) * spacing * 1.1, y: y + (rng() - 0.5) * spacing * 1.1 };
      const size = 3 + rng() * 3.4;
      const kindRoll = rng();
      // Beyond the property line the woods simply close in.
      const outside = property !== null && !pointInPolygon(p.x, p.y, property);
      if (rng() > (outside ? 0.62 : density(p))) continue;
      if (distance(p, hole.tee) < 16) continue;
      const clear = keepOut.every((o) => {
        if (o.islands.some((i) => pointInPolygon(p.x, p.y, i))) return false;
        const near = o.outer.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < size + 2.5);
        return !near && !pointInPolygon(p.x, p.y, o.outer);
      });
      if (!clear) continue;
      trees.push({ id: `t${trees.length}`, x: r1(p.x), y: r1(p.y), r: r1(size), kind: kindRoll < conifers ? 'conifer' : 'broadleaf' });
    }
  return trees;
}

/** Yards from a point to the nearest vertex of a densified outline. */
export const nearestVertex = (p: Point, poly: Polygon): number => Math.min(...poly.map((q) => distance(p, q)));
