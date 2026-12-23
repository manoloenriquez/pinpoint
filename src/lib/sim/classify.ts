import { boundsOf, distance, shapeOutline } from '../geometry';
import { LIES, type CourseShape, type Hole, type Lie, type Point, type Polygon } from '../types';

const EPS = 1e-9;
const SLAB = 2; // yards

/** Polygon indexed into horizontal slabs, so a containment test only visits the few edges near its y. */
interface IndexedPolygon {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  slabs: Float64Array[];
}

function indexPolygon(poly: Polygon): IndexedPolygon | null {
  if (poly.length < 3) return null;
  const b = boundsOf(poly);
  const count = Math.max(1, Math.ceil((b.maxY - b.minY) / SLAB) + 1);
  const lists: number[][] = Array.from({ length: count }, () => []);
  const at = (y: number) => Math.max(0, Math.min(count - 1, Math.floor((y - b.minY) / SLAB)));
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const p = poly[i];
    const q = poly[j];
    const hi = at(Math.max(p.y, q.y) + EPS);
    for (let s = at(Math.min(p.y, q.y) - EPS); s <= hi; s++) lists[s].push(p.x, p.y, q.x, q.y);
  }
  return { ...b, slabs: lists.map((l) => Float64Array.from(l)) };
}

/** Same rule as geometry.pointInPolygon (even-odd, edges inclusive); equivalence is unit tested. */
function contains(poly: IndexedPolygon, x: number, y: number): boolean {
  if (x < poly.minX - EPS || x > poly.maxX + EPS || y < poly.minY - EPS || y > poly.maxY + EPS) return false;
  const e = poly.slabs[Math.max(0, Math.min(poly.slabs.length - 1, Math.floor((y - poly.minY) / SLAB)))];
  let inside = false;
  for (let k = 0; k < e.length; k += 4) {
    const xi = e[k];
    const yi = e[k + 1];
    const xj = e[k + 2];
    const yj = e[k + 3];
    const cross = (x - xi) * (yj - yi) - (y - yi) * (xj - xi);
    if (
      Math.abs(cross) <= EPS * (Math.abs(xj - xi) + Math.abs(yj - yi) + 1) &&
      x >= Math.min(xi, xj) - EPS &&
      x <= Math.max(xi, xj) + EPS &&
      y >= Math.min(yi, yj) - EPS &&
      y <= Math.max(yi, yj) + EPS
    )
      return true;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

interface Region {
  outer: IndexedPolygon;
  islands: IndexedPolygon[];
}
const region = (s: CourseShape): Region[] => {
  const o = shapeOutline(s);
  const outer = indexPolygon(o.outer);
  return outer ? [{ outer, islands: o.islands.map(indexPolygon).filter((i) => i !== null) }] : [];
};
/** An island's own edge is dry land. */
const inRegion = (r: Region, x: number, y: number) =>
  contains(r.outer, x, y) && !r.islands.some((i) => contains(i, x, y));

export interface CompiledHole {
  flag: Point;
  boundary: Region | null;
  /** Checked in this order; first hit wins. Matches the paint order from the top down. */
  layers: { lie: number; regions: Region[] }[];
}

export const LIE_INDEX = Object.fromEntries(LIES.map((l, i) => [l, i])) as Record<Lie, number>;

/**
 * Precedence: OB, then the topmost painted surface: green, bunker, water, fairway; anything else in bounds is rough.
 * Every landing gets exactly one lie, whatever overlaps on the drawing.
 */
export function compileHole(hole: Hole): CompiledHole {
  return {
    flag: hole.flag,
    boundary: hole.boundary ? (region(hole.boundary)[0] ?? null) : null,
    layers: [
      { lie: LIE_INDEX.green, regions: region(hole.green) },
      { lie: LIE_INDEX.bunker, regions: hole.bunkers.flatMap(region) },
      { lie: LIE_INDEX.water, regions: hole.water.flatMap(region) },
      { lie: LIE_INDEX.fairway, regions: hole.fairways.flatMap(region) },
    ],
  };
}

export function classifyIndex(h: CompiledHole, x: number, y: number): number {
  if (h.boundary && !inRegion(h.boundary, x, y)) return LIE_INDEX.ob;
  for (const layer of h.layers) for (const r of layer.regions) if (inRegion(r, x, y)) return layer.lie;
  return LIE_INDEX.rough;
}

export const classify = (h: CompiledHole, p: Point): Lie => LIES[classifyIndex(h, p.x, p.y)];

export const distanceToFlag = (h: CompiledHole, p: Point): number => distance(p, h.flag);
