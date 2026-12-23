import { describe, expect, it } from 'vitest';
import {
  addIsland, addShape, addTree, clampFlag, createHistory, deleteVertex, duplicateSelection, endGesture, hitTest, HISTORY_CAP, insertVertex,
  measuredDistance, moveSelection, moveShape, moveVertex, newHole, placeGreen, pushHistory, redo, removeSelection, sameContent, selfIntersects,
  setFlag, shapeWarnings, toggleSmooth, undo, validateHole, type ShapeSelection,
} from '@/lib/designer';
import { demoHoles } from '@/lib/demo/holes';
import { distance, pointInPolygon, shapeOutline } from '@/lib/geometry';
import type { Hole, Point, Polygon } from '@/lib/types';

const base = (par: Hole['par'] = 4) => newHole({ par, id: 'h', name: 'Test', now: 1, seed: 7 });
const square = (cx: number, cy: number, r: number): Polygon => [
  { x: cx - r, y: cy - r }, { x: cx + r, y: cy - r }, { x: cx + r, y: cy + r }, { x: cx - r, y: cy + r },
];
const sel = (kind: ShapeSelection['kind'], id: string): ShapeSelection => ({ type: 'shape', kind, id });
const onGreen = (h: Hole, p: Point = h.flag) => pointInPolygon(p.x, p.y, shapeOutline(h.green).outer);

describe('new holes', () => {
  it.each([3, 4, 5] as const)('par %i starts valid and playable', (par) => {
    const h = base(par);
    expect(validateHole(h)).toEqual([]);
    expect(shapeWarnings(h)).toEqual([]);
    expect(h.fairways).toHaveLength(1);
    expect(h.boundary).not.toBeNull();
    expect(h.isSample).toBe(false);
  });
});

describe('vertices', () => {
  const h = addShape(base(), 'bunker', 'b', square(30, 200, 5), false);
  const s = sel('bunker', 'b');

  it('inserts, moves and deletes without mutating', () => {
    const inserted = insertVertex(h, s, 0, { x: 30, y: 193 });
    expect(inserted.bunkers[0].points).toHaveLength(5);
    expect(inserted.bunkers[0].points[1]).toEqual({ x: 30, y: 193 });
    const moved = moveVertex(inserted, s, 1, { x: 31.04, y: 190 });
    expect(moved.bunkers[0].points[1]).toEqual({ x: 31, y: 190 });
    expect(deleteVertex(moved, s, 1).bunkers[0].points).toEqual(h.bunkers[0].points);
    expect(h.bunkers[0].points).toHaveLength(4);
  });

  it('never goes below three points', () => {
    const three = deleteVertex(h, s, 0);
    expect(three.bunkers[0].points).toHaveLength(3);
    expect(deleteVertex(three, s, 0)).toBe(three);
  });

  it('refuses shapes with fewer than three points', () => {
    expect(addShape(h, 'water', 'w', [{ x: 0, y: 0 }, { x: 1, y: 1 }], true)).toBe(h);
  });
});

describe('moving, duplicating, deleting', () => {
  const water = addShape(base(), 'water', 'w', square(-30, 200, 20), false);
  const { hole: h, index } = addIsland(water, 'w');

  it('moves a shape together with its islands', () => {
    const moved = moveShape(h, sel('water', 'w'), 10, -5);
    expect(moved.water[0].points[0]).toEqual({ x: -40, y: 175 });
    expect(moved.water[0].islands![0][0].x).toBeCloseTo(h.water[0].islands![0][0].x + 10);
    expect(moved.water[0].islands![0][0].y).toBeCloseTo(h.water[0].islands![0][0].y - 5);
  });

  it('can move or remove just the island', () => {
    const island = { ...sel('water', 'w'), island: index };
    const moved = moveShape(h, island, 3, 0);
    expect(moved.water[0].points).toBe(h.water[0].points);
    expect(removeSelection(moved, island).water[0]).not.toHaveProperty('islands');
  });

  it('duplicates with islands and deletes', () => {
    const copy = duplicateSelection(h, sel('water', 'w'), 'w2')!;
    expect(copy.hole.water).toHaveLength(2);
    expect(copy.hole.water[1].islands).toHaveLength(1);
    expect(removeSelection(copy.hole, copy.sel).water).toHaveLength(1);
  });

  it('keeps the green, tee and flag', () => {
    expect(removeSelection(h, sel('green', h.green.id))).toBe(h);
    expect(removeSelection(h, { type: 'tee' })).toBe(h);
    expect(duplicateSelection(h, sel('green', h.green.id), 'x')).toBeNull();
  });

  it('carries the flag with the green', () => {
    const moved = moveShape(h, sel('green', h.green.id), 12, 8);
    expect(moved.flag).toEqual({ x: h.flag.x + 12, y: h.flag.y + 8 });
    expect(onGreen(moved)).toBe(true);
  });

  it('nudges a selected point only', () => {
    const next = moveSelection(h, { ...sel('water', 'w'), vertex: 0 }, 1, 0);
    expect(next.water[0].points[0].x).toBe(h.water[0].points[0].x + 1);
    expect(next.water[0].points[1]).toEqual(h.water[0].points[1]);
  });
});

describe('flag', () => {
  it('is snapped back onto the green', () => {
    const h = base();
    const off = setFlag(h, { x: 80, y: h.flag.y });
    expect(off.flag.x).toBeGreaterThan(5);
    expect(onGreen(off)).toBe(true);
  });

  it('stays put when already on the green', () => {
    const h = base();
    const p = { x: 2, y: 391 };
    expect(clampFlag(h.green, p)).toBe(p);
  });

  it('follows a green that is reshaped away from it', () => {
    let h = addShape(base(), 'green', 'g', square(0, 390, 12), false);
    h = moveVertex(h, sel('green', 'g'), 2, { x: -10, y: 380 });
    expect(onGreen(h)).toBe(true);
  });

  it('copes with a concave green', () => {
    const horseshoe = [
      { x: -20, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 40 }, { x: 14, y: 40 }, { x: 14, y: 6 },
      { x: -14, y: 6 }, { x: -14, y: 40 }, { x: -20, y: 40 },
    ];
    const green = { id: 'g', points: horseshoe, smooth: false };
    const p = clampFlag(green, { x: 0, y: 30 });
    expect(pointInPolygon(p.x, p.y, horseshoe)).toBe(true);
  });

  it('moves with a tap on the green and takes the green with it elsewhere', () => {
    const h = base();
    expect(placeGreen(h, { x: 3, y: 388 }).green).toBe(h.green);
    const moved = placeGreen(h, { x: 40, y: 340 });
    expect(moved.flag).toEqual({ x: 40, y: 340 });
    expect(onGreen(moved)).toBe(true);
  });
});

describe('hit testing', () => {
  let h = base();
  h = addShape(h, 'water', 'w', square(0, 390, 30), false);
  h = addShape(h, 'bunker', 'b', square(10, 390, 8), false);

  it('follows the painted precedence', () => {
    expect(hitTest(h, { x: 7, y: 390 }, 1)).toEqual(sel('green', h.green.id));
    expect(hitTest(h, { x: 16.5, y: 390 }, 1)).toEqual(sel('bunker', 'b'));
    expect(hitTest(h, { x: -22, y: 390 }, 1)).toEqual(sel('water', 'w'));
    expect(hitTest(h, { x: 0, y: 200 }, 1)).toEqual(sel('fairway', 'h-fairway'));
  });

  it('prefers flag, tee and trees to the ground', () => {
    expect(hitTest(h, h.flag, 2)).toEqual({ type: 'flag' });
    expect(hitTest(h, h.tee, 2)).toEqual({ type: 'tee' });
    const planted = addTree(h, 't', { x: 0, y: 200 }, 4, 'conifer');
    expect(hitTest(planted, { x: 1, y: 201 }, 1)).toEqual({ type: 'tree', id: 't' });
  });

  it('takes the boundary by its edge only', () => {
    expect(hitTest(h, { x: 48, y: 200 }, 2)).toBeNull();
    const edge = shapeOutline(h.boundary!).outer[40];
    expect(hitTest(h, edge, 2)).toEqual(sel('boundary', 'h-boundary'));
  });

  it('selects a dry island as the island', () => {
    const lake = addShape(base(), 'water', 'w', square(-30, 180, 20), false);
    const { hole } = addIsland({ ...lake, fairways: [] }, 'w');
    expect(hitTest(hole, { x: -30, y: 180 }, 1)).toEqual({ ...sel('water', 'w'), island: 0 });
  });
});

describe('history', () => {
  it('pushes, undoes and redoes', () => {
    let h = pushHistory(pushHistory(createHistory(1), 2), 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = redo(h);
    expect(h.present).toBe(3);
    expect(redo(h)).toBe(h);
    expect(undo(createHistory(1)).present).toBe(1);
  });

  it('drops the redo branch after a new change and ignores no-ops', () => {
    const h = undo(pushHistory(createHistory(1), 2));
    expect(pushHistory(h, 1)).toBe(h);
    expect(pushHistory(h, 5).future).toEqual([]);
  });

  it('collapses a keyed gesture into one entry', () => {
    let h = pushHistory(createHistory('a'), 'b', 'name');
    h = pushHistory(h, 'c', 'name');
    expect(h.past).toEqual(['a']);
    h = pushHistory(endGesture(h), 'd', 'name');
    expect(h.past).toEqual(['a', 'c']);
  });

  it('is capped', () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_CAP + 20; i++) h = pushHistory(h, i);
    expect(h.past).toHaveLength(HISTORY_CAP);
    expect(h.past[0]).toBe(20);
  });
});

describe('validation', () => {
  const fields = (h: Hole) => validateHole(h).map((i) => i.field);

  it('reports each problem', () => {
    const h = base();
    expect(fields({ ...h, name: '  ' })).toEqual(['name']);
    expect(fields({ ...h, name: 'x'.repeat(41) })).toEqual(['name']);
    expect(fields({ ...h, tee: { x: 500, y: 0 } })).toEqual(['tee']);
    expect(fields({ ...h, flag: { x: 100, y: 0 } })).toEqual(['flag']);
    expect(fields({ ...h, green: { ...h.green, points: h.green.points.slice(0, 2) } })).toEqual(['green']);
    expect(fields({ ...h, distance: 49 })).toEqual(['distance']);
    // A fence around the tee alone would make every ball on the green out of bounds.
    expect(fields({ ...h, boundary: { id: 'b', smooth: false, points: [{ x: -30, y: -30 }, { x: 30, y: -30 }, { x: 30, y: 60 }, { x: -30, y: 60 }] } })).toEqual(['flag']);
    expect(fields({ ...h, distance: 701 })).toEqual(['distance']);
    expect(fields({ ...h, distance: NaN })).toEqual(['distance']);
    expect(fields({ ...h, boundary: null, tee: { x: 500, y: 0 } })).toEqual([]);
  });

  it('warns about crossing outlines without blocking', () => {
    const bow = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
    expect(selfIntersects(bow)).toBe(true);
    expect(selfIntersects(square(0, 0, 5))).toBe(false);
    const h = addShape(base(), 'bunker', 'b', bow, false);
    expect(shapeWarnings(h).map((w) => w.sel.id)).toEqual(['b']);
    expect(validateHole(h)).toEqual([]);
  });
});

describe('measuring and equality', () => {
  it('is the straight line on a straight hole', () => {
    expect(measuredDistance(base(4))).toBeCloseTo(390, -1);
    expect(measuredDistance(base(3))).toBe(165);
  });

  it('follows the fairway round a dogleg', () => {
    const dogleg = demoHoles(0).find((h) => h.id === 'demo-quarry-turn')!;
    const measured = measuredDistance(dogleg);
    expect(measured).toBeGreaterThan(distance(dogleg.tee, dogleg.flag) + 15);
    expect(Math.abs(measured - dogleg.distance)).toBeLessThan(25);
  });

  it('ignores timestamps only', () => {
    const h = base();
    expect(sameContent(h, { ...h, updatedAt: 99 })).toBe(true);
    expect(sameContent(h, toggleSmooth(h, 'green', h.green.id))).toBe(false);
  });
});
