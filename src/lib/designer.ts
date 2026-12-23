/**
 * Pure edit operations for the hole designer. Every function returns a new Hole (or the very same object when
 * nothing changes, so history can ignore no-ops) and never mutates its input. Yards, hole space.
 */
import { blob, ribbon, shape as sampleShape } from './demo/shapes';
import { centroid, distance, featurePath, pointInPolygon, shapeOutline, signedArea } from './geometry';
import { LIMITS, type CourseShape, type Hole, type Point, type Polygon, type Tree, type TreeKind } from './types';

export type ShapeKind = 'green' | 'fairway' | 'bunker' | 'water' | 'boundary';
export interface ShapeSelection {
  type: 'shape';
  kind: ShapeKind;
  id: string;
  /** Set when an island of a water shape is selected rather than the water itself. */
  island?: number;
  /** Selected control point of the ring. */
  vertex?: number;
}
export type Selection = ShapeSelection | { type: 'tee' } | { type: 'flag' } | { type: 'tree'; id: string };

export const MIN_VERTICES = 3;
export const MIN_DISTANCE = 50;
export const MAX_DISTANCE = 700;
export const TREE_RADIUS = { min: 2, max: 10 } as const;

const round = (v: number) => Math.round(v * 10) / 10 || 0;
export const roundPoint = (p: Point): Point => ({ x: round(p.x), y: round(p.y) });
const shift = (p: Point, dx: number, dy: number): Point => ({ x: round(p.x + dx), y: round(p.y + dy) });
const shiftAll = (ps: Polygon, dx: number, dy: number): Polygon => ps.map((p) => shift(p, dx, dy));

/* ---------- reading ---------- */

export function findShape(h: Hole, kind: ShapeKind, id: string): CourseShape | null {
  if (kind === 'green') return h.green.id === id ? h.green : null;
  if (kind === 'boundary') return h.boundary?.id === id ? h.boundary : null;
  const list = kind === 'fairway' ? h.fairways : kind === 'bunker' ? h.bunkers : h.water;
  return list.find((s) => s.id === id) ?? null;
}

/** The control points a selection edits: the shape's outline, or one of its islands. */
export function ringOf(h: Hole, sel: ShapeSelection): Polygon | null {
  const s = findShape(h, sel.kind, sel.id);
  if (!s) return null;
  return sel.island === undefined ? s.points : (s.islands?.[sel.island] ?? null);
}

export function selectionExists(h: Hole, sel: Selection): boolean {
  if (sel.type === 'tree') return h.trees.some((t) => t.id === sel.id);
  if (sel.type !== 'shape') return true;
  const ring = ringOf(h, sel);
  return ring !== null && (sel.vertex === undefined || sel.vertex < ring.length);
}

/* ---------- flag ---------- */

function nearestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

export function nearestOnOutline(p: Point, poly: Polygon): { point: Point; distance: number } {
  let best = { point: p, distance: Infinity };
  for (let i = 0; i < poly.length; i++) {
    const q = nearestOnSegment(p, poly[i], poly[(i + 1) % poly.length]);
    const d = distance(p, q);
    if (d < best.distance) best = { point: q, distance: d };
  }
  return best;
}

const inside = (p: Point, poly: Polygon) => pointInPolygon(p.x, p.y, poly);

/** A point that is certainly inside a simple polygon: the middle of the widest run across its centre line. */
export function interiorPoint(poly: Polygon): Point {
  const c = centroid(poly);
  if (inside(c, poly)) return c;
  const runs = crossSection(poly, { x: 0, y: c.y }, { x: 1, y: 0 });
  return runs.length ? { x: widest(runs), y: c.y } : (poly[0] ?? c);
}

/** Keeps the flag on the painted green: unchanged if already there, else just inside the nearest edge. */
export function clampFlag(green: CourseShape, flag: Point): Point {
  const outline = featurePath(green.points, green.smooth);
  if (outline.length < 3 || inside(flag, outline)) return flag;
  const edge = nearestOnOutline(flag, outline).point;
  const centre = interiorPoint(outline);
  const d = distance(edge, centre);
  for (const step of [1.5, 0.6, 0.2]) {
    const k = d ? Math.min(1, step / d) : 0;
    const q = roundPoint({ x: edge.x + (centre.x - edge.x) * k, y: edge.y + (centre.y - edge.y) * k });
    if (inside(q, outline)) return q;
  }
  return roundPoint(centre);
}

const withFlagOnGreen = (h: Hole): Hole => {
  const flag = clampFlag(h.green, h.flag);
  return flag === h.flag ? h : { ...h, flag };
};

/* ---------- shape edits ---------- */

/** Replaces one shape; `fn` returning null removes it (not possible for the green). */
export function updateShape(h: Hole, kind: ShapeKind, id: string, fn: (s: CourseShape) => CourseShape | null): Hole {
  const current = findShape(h, kind, id);
  if (!current) return h;
  const next = fn(current);
  if (next === current) return h;
  if (kind === 'green') return next ? withFlagOnGreen({ ...h, green: next }) : h;
  if (kind === 'boundary') return { ...h, boundary: next };
  const key = kind === 'fairway' ? 'fairways' : kind === 'bunker' ? 'bunkers' : 'water';
  return { ...h, [key]: next ? h[key].map((s) => (s.id === id ? next : s)) : h[key].filter((s) => s.id !== id) };
}

function updateRing(h: Hole, sel: ShapeSelection, fn: (ring: Polygon) => Polygon): Hole {
  return updateShape(h, sel.kind, sel.id, (s) => {
    if (sel.island === undefined) {
      const points = fn(s.points);
      return points === s.points ? s : { ...s, points };
    }
    const ring = s.islands?.[sel.island];
    if (!ring) return s;
    const next = fn(ring);
    return next === ring ? s : { ...s, islands: s.islands!.map((r, i) => (i === sel.island ? next : r)) };
  });
}

/** Inserts a control point after index `after`. */
export const insertVertex = (h: Hole, sel: ShapeSelection, after: number, p: Point): Hole =>
  updateRing(h, sel, (r) => [...r.slice(0, after + 1), roundPoint(p), ...r.slice(after + 1)]);

export const moveVertex = (h: Hole, sel: ShapeSelection, index: number, p: Point): Hole =>
  updateRing(h, sel, (r) => (r[index] ? r.map((q, i) => (i === index ? roundPoint(p) : q)) : r));

/** Never drops below three points. */
export const deleteVertex = (h: Hole, sel: ShapeSelection, index: number): Hole =>
  updateRing(h, sel, (r) => (r.length <= MIN_VERTICES || !r[index] ? r : r.filter((_, i) => i !== index)));

/** Moves a whole shape with its islands, or a single island. Moving the green carries the flag. */
export function moveShape(h: Hole, sel: ShapeSelection, dx: number, dy: number): Hole {
  if (!dx && !dy) return h;
  if (sel.island !== undefined) return updateRing(h, sel, (r) => shiftAll(r, dx, dy));
  const flagged = sel.kind === 'green' ? { ...h, flag: shift(h.flag, dx, dy) } : h;
  return updateShape(flagged, sel.kind, sel.id, (s) => ({
    ...s,
    points: shiftAll(s.points, dx, dy),
    ...(s.islands ? { islands: s.islands.map((r) => shiftAll(r, dx, dy)) } : {}),
  }));
}

/** Moves whatever is selected: a control point, a shape, the tee, the flag (kept on the green) or a tree. */
export function moveSelection(h: Hole, sel: Selection, dx: number, dy: number): Hole {
  if (!dx && !dy) return h;
  switch (sel.type) {
    case 'tee':
      return { ...h, tee: shift(h.tee, dx, dy) };
    case 'flag':
      return setFlag(h, shift(h.flag, dx, dy));
    case 'tree':
      return { ...h, trees: h.trees.map((t) => (t.id === sel.id ? { ...t, ...shift(t, dx, dy) } : t)) };
    case 'shape': {
      if (sel.vertex === undefined) return moveShape(h, sel, dx, dy);
      const p = ringOf(h, sel)?.[sel.vertex];
      return p ? moveVertex(h, sel, sel.vertex, shift(p, dx, dy)) : h;
    }
  }
}

export function addShape(h: Hole, kind: ShapeKind, id: string, points: Polygon, smooth: boolean): Hole {
  if (points.length < MIN_VERTICES) return h;
  const s: CourseShape = { id, points: points.map(roundPoint), smooth };
  if (kind === 'green') return withFlagOnGreen({ ...h, green: s });
  if (kind === 'boundary') return { ...h, boundary: s };
  const key = kind === 'fairway' ? 'fairways' : kind === 'bunker' ? 'bunkers' : 'water';
  return { ...h, [key]: [...h[key], s] };
}

/** A ready-made organic outline centred on `at`. */
export function presetShape(kind: 'bunker' | 'water', at: Point, seed: number): Polygon {
  return (kind === 'bunker' ? blob(at.x, at.y, 6.5, 10, { n: 8, seed }) : blob(at.x, at.y, 18, 24, { n: 10, seed })).map(roundPoint);
}

export const toggleSmooth = (h: Hole, kind: ShapeKind, id: string): Hole => updateShape(h, kind, id, (s) => ({ ...s, smooth: !s.smooth }));

/** Cuts a round island out of a water shape. Returns the hole and the new island's index. */
export function addIsland(h: Hole, id: string, seed = 1): { hole: Hole; index: number } {
  const s = findShape(h, 'water', id);
  if (!s) return { hole: h, index: -1 };
  const at = interiorPoint(shapeOutline(s).outer);
  const r = Math.max(3, Math.min(10, Math.sqrt(Math.abs(signedArea(s.points))) / 6));
  const ring = blob(at.x, at.y, r, r, { n: 7, seed, wobble: 0.1 }).map(roundPoint);
  const index = s.islands?.length ?? 0;
  return { hole: updateShape(h, 'water', id, (w) => ({ ...w, islands: [...(w.islands ?? []), ring] })), index };
}

/** Deletes the selected object. The tee, flag and green always stay. */
export function removeSelection(h: Hole, sel: Selection): Hole {
  if (sel.type === 'tree') return h.trees.some((t) => t.id === sel.id) ? { ...h, trees: h.trees.filter((t) => t.id !== sel.id) } : h;
  if (sel.type !== 'shape') return h;
  if (sel.island !== undefined) {
    return updateShape(h, sel.kind, sel.id, (s) => {
      if (!s.islands?.[sel.island!]) return s;
      const islands = s.islands.filter((_, i) => i !== sel.island);
      const { islands: _old, ...rest } = s;
      return islands.length ? { ...rest, islands } : rest;
    });
  }
  return updateShape(h, sel.kind, sel.id, () => null);
}

export const canDelete = (sel: Selection): boolean => sel.type === 'tree' || (sel.type === 'shape' && (sel.kind !== 'green' || sel.island !== undefined));
export const canDuplicate = (sel: Selection): boolean =>
  sel.type === 'tree' || (sel.type === 'shape' && sel.island === undefined && sel.kind !== 'green' && sel.kind !== 'boundary');

export function duplicateSelection(h: Hole, sel: Selection, id: string): { hole: Hole; sel: Selection } | null {
  if (!canDuplicate(sel)) return null;
  if (sel.type === 'tree') {
    const t = h.trees.find((q) => q.id === sel.id);
    return t ? { hole: { ...h, trees: [...h.trees, { ...t, ...shift(t, 8, -6), id }] }, sel: { type: 'tree', id } } : null;
  }
  if (sel.type !== 'shape') return null;
  const s = findShape(h, sel.kind, sel.id);
  if (!s) return null;
  const added = addShape(h, sel.kind, id, shiftAll(s.points, 10, -10), s.smooth);
  const hole = s.islands
    ? updateShape(added, sel.kind, id, (c) => ({ ...c, islands: s.islands!.map((r) => shiftAll(r, 10, -10)) }))
    : added;
  return { hole, sel: { type: 'shape', kind: sel.kind, id } };
}

/* ---------- tee, flag, green, trees ---------- */

export const setTee = (h: Hole, p: Point): Hole => ({ ...h, tee: roundPoint(p) });
export function setFlag(h: Hole, p: Point): Hole {
  const flag = clampFlag(h.green, roundPoint(p));
  return flag.x === h.flag.x && flag.y === h.flag.y ? h : { ...h, flag };
}
/** Tapping on the green moves the flag; tapping elsewhere carries the green (and flag) there. */
export function placeGreen(h: Hole, p: Point): Hole {
  const outline = shapeOutline(h.green).outer;
  if (inside(p, outline)) return setFlag(h, p);
  return moveShape(h, { type: 'shape', kind: 'green', id: h.green.id }, p.x - h.flag.x, p.y - h.flag.y);
}

export const addTree = (h: Hole, id: string, p: Point, r: number, kind: TreeKind): Hole => ({
  ...h,
  trees: [...h.trees, { id, ...roundPoint(p), r: round(r), kind }],
});
export const updateTree = (h: Hole, id: string, patch: Partial<Pick<Tree, 'r' | 'kind'>>): Hole => ({
  ...h,
  trees: h.trees.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});

/* ---------- hit testing ---------- */

/**
 * What is under `p`, topmost first: flag, tee, trees, then the painted precedence green > bunker > water >
 * fairway. A water island that shows only rough selects the island. The boundary is picked by its edge only.
 * `tol` is the finger or cursor slack in yards.
 */
export function hitTest(h: Hole, p: Point, tol: number): Selection | null {
  if (distance(p, h.flag) <= tol) return { type: 'flag' };
  if (distance(p, h.tee) <= tol) return { type: 'tee' };
  for (let i = h.trees.length - 1; i >= 0; i--) {
    const t = h.trees[i];
    if (distance(p, t) <= t.r) return { type: 'tree', id: t.id };
  }
  const hit = (s: CourseShape) => inside(p, shapeOutline(s).outer);
  if (hit(h.green)) return { type: 'shape', kind: 'green', id: h.green.id };
  for (let i = h.bunkers.length - 1; i >= 0; i--) if (hit(h.bunkers[i])) return { type: 'shape', kind: 'bunker', id: h.bunkers[i].id };
  let island: ShapeSelection | null = null;
  for (let i = h.water.length - 1; i >= 0; i--) {
    const o = shapeOutline(h.water[i]);
    if (!inside(p, o.outer)) continue;
    const dry = o.islands.findIndex((r) => inside(p, r));
    if (dry < 0) return { type: 'shape', kind: 'water', id: h.water[i].id };
    island ??= { type: 'shape', kind: 'water', id: h.water[i].id, island: dry };
  }
  for (let i = h.fairways.length - 1; i >= 0; i--) if (hit(h.fairways[i])) return { type: 'shape', kind: 'fairway', id: h.fairways[i].id };
  if (island) return island;
  if (h.boundary && nearestOnOutline(p, shapeOutline(h.boundary).outer).distance <= tol)
    return { type: 'shape', kind: 'boundary', id: h.boundary.id };
  return null;
}

/* ---------- history ---------- */

export const HISTORY_CAP = 100;
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Consecutive pushes with the same key (typing, held arrow keys) collapse into one entry. */
  key: string | null;
}
export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], key: null });

export function pushHistory<T>(h: History<T>, next: T, key: string | null = null, cap = HISTORY_CAP): History<T> {
  if (next === h.present) return h;
  if (key !== null && key === h.key) return { ...h, present: next, future: [] };
  return { past: [...h.past, h.present].slice(-cap), present: next, future: [], key };
}
export const endGesture = <T>(h: History<T>): History<T> => (h.key === null ? h : { ...h, key: null });

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], key: null };
}
export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), key: null };
}

/** Equality of everything the golfer can change; timestamps are ignored. */
export const sameContent = (a: Hole, b: Hole): boolean =>
  a === b || JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 });

/* ---------- validation ---------- */

export interface Issue {
  field: 'name' | 'tee' | 'green' | 'flag' | 'distance';
  message: string;
}

/** Problems that block saving. */
export function validateHole(h: Hole): Issue[] {
  const out: Issue[] = [];
  const name = h.name.trim();
  if (!name) out.push({ field: 'name', message: 'Give the hole a name.' });
  else if (name.length > LIMITS.maxName) out.push({ field: 'name', message: `Keep the name to ${LIMITS.maxName} characters.` });
  if (h.boundary && !inside(h.tee, shapeOutline(h.boundary).outer))
    out.push({ field: 'tee', message: 'The tee is out of bounds. Move it inside the boundary.' });
  if (h.green.points.length < MIN_VERTICES) out.push({ field: 'green', message: 'The green needs at least three points.' });
  else if (!inside(h.flag, shapeOutline(h.green).outer)) out.push({ field: 'flag', message: 'The flag is off the green. Move it back on.' });
  else if (h.boundary && !inside(h.flag, shapeOutline(h.boundary).outer))
    out.push({ field: 'flag', message: 'The flag is out of bounds. Move the green inside the boundary.' });
  if (!(h.distance >= MIN_DISTANCE && h.distance <= MAX_DISTANCE))
    out.push({ field: 'distance', message: `Card distance must be between ${MIN_DISTANCE} and ${MAX_DISTANCE} yards.` });
  return out;
}

function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export function selfIntersects(poly: Polygon): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (crosses(poly[i], poly[i + 1], poly[j], poly[(j + 1) % n])) return true;
    }
  return false;
}

export const SHAPE_NAME: Record<ShapeKind, string> = { green: 'Green', fairway: 'Fairway', bunker: 'Bunker', water: 'Water', boundary: 'Boundary' };

export interface ShapeWarning {
  sel: ShapeSelection;
  message: string;
}
/** Outlines that cross themselves. They still save: even-odd filling decides what counts. */
export function shapeWarnings(h: Hole): ShapeWarning[] {
  const all: [ShapeKind, CourseShape][] = [
    ['green', h.green],
    ...h.fairways.map((s): [ShapeKind, CourseShape] => ['fairway', s]),
    ...h.bunkers.map((s): [ShapeKind, CourseShape] => ['bunker', s]),
    ...h.water.map((s): [ShapeKind, CourseShape] => ['water', s]),
    ...(h.boundary ? [['boundary', h.boundary] as [ShapeKind, CourseShape]] : []),
  ];
  const out: ShapeWarning[] = [];
  for (const [kind, s] of all) {
    const o = shapeOutline(s);
    if (selfIntersects(o.outer)) out.push({ sel: { type: 'shape', kind, id: s.id }, message: `${SHAPE_NAME[kind]} outline crosses itself.` });
    o.islands.forEach((r, island) => {
      if (selfIntersects(r)) out.push({ sel: { type: 'shape', kind, id: s.id, island }, message: 'Island outline crosses itself.' });
    });
  }
  return out;
}

/* ---------- measuring ---------- */

/** Positions along `dir` (unit) where the line through `origin` is inside `poly`, as [from, to] pairs. */
function crossSection(poly: Polygon, origin: Point, dir: Point): [number, number][] {
  const hits: number[] = [];
  const nx = -dir.y;
  const ny = dir.x;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    const da = (a.x - origin.x) * nx + (a.y - origin.y) * ny;
    const db = (b.x - origin.x) * nx + (b.y - origin.y) * ny;
    if (da > 0 === db > 0) continue;
    const t = da / (da - db);
    hits.push((a.x + (b.x - a.x) * t - origin.x) * dir.x + (a.y + (b.y - a.y) * t - origin.y) * dir.y);
  }
  hits.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i], hits[i + 1]]);
  return out;
}
const widest = (runs: [number, number][]) => {
  const [a, b] = runs.reduce((best, r) => (r[1] - r[0] > best[1] - best[0] ? r : best));
  return (a + b) / 2;
};

/** Tee to flag along the middle of the fairway, sampled every 30 yards from 100 out; straight where there is none. */
export function measuredDistance(h: Hole): number {
  const straight = distance(h.tee, h.flag);
  if (h.par === 3 || straight < 160) return Math.round(straight);
  const u = { x: (h.flag.x - h.tee.x) / straight, y: (h.flag.y - h.tee.y) / straight };
  const across = { x: u.y, y: -u.x };
  const fairways = h.fairways.map((f) => shapeOutline(f).outer);
  const path: Point[] = [h.tee];
  for (let d = 100; d < straight - 40; d += 30) {
    const origin = { x: h.tee.x + u.x * d, y: h.tee.y + u.y * d };
    const runs = fairways.flatMap((f) => crossSection(f, origin, across));
    if (!runs.length) continue;
    const t = widest(runs);
    path.push({ x: origin.x + across.x * t, y: origin.y + across.y * t });
  }
  path.push(h.flag);
  return Math.round(path.slice(1).reduce((sum, p, i) => sum + distance(path[i], p), 0));
}

export const areaOf = (ring: Polygon, smooth: boolean): number => Math.abs(signedArea(featurePath(ring, smooth)));

/* ---------- new holes ---------- */

export const TEMPLATE_LENGTH: Record<Hole['par'], number> = { 3: 165, 4: 390, 5: 520 };

/** A straight, playable starting point: tee, green with flag, one fairway and a boundary. */
export function newHole(o: { par: Hole['par']; id: string; name: string; now: number; seed: number }): Hole {
  const L = TEMPLATE_LENGTH[o.par];
  const from = o.par === 3 ? 92 : 110;
  const to = L - 26;
  const at = (f: number) => Math.round(from + (to - from) * f);
  return {
    id: o.id,
    name: o.name,
    par: o.par,
    distance: L,
    description: '',
    tee: { x: 0, y: 0 },
    flag: { x: 0, y: L },
    green: sampleShape(`${o.id}-green`, blob(0, L - 1, 14, 15, { seed: 7, wobble: 0.1 })),
    fairways: [
      sampleShape(
        `${o.id}-fairway`,
        o.par === 3
          ? ribbon([[0, at(0), 7], [0, at(0.5), 13], [0, at(1), 9]])
          : ribbon([[0, at(0), 10], [0, at(0.2), 17], [0, at(0.5), 20], [0, at(0.8), 16], [0, at(1), 10]]),
      ),
    ],
    bunkers: [],
    water: [],
    boundary: sampleShape(`${o.id}-boundary`, ribbon([[0, -26, 40], [0, Math.round(L * 0.3), 56], [0, Math.round(L * 0.7), 58], [0, L + 36, 46]])),
    trees: [],
    terrainSeed: o.seed,
    isSample: false,
    createdAt: o.now,
    updatedAt: o.now,
  };
}
