import { shapeOutline } from '../geometry';
import type { Hole, Point } from '../types';
import { blob, nearestVertex, plantTrees, ribbon, shape } from './shapes';

type Draft = Omit<Hole, 'trees' | 'isSample' | 'createdAt' | 'updatedAt'>;

/** Woods thicken with distance from the fairway; `edge` is where they begin, `full` where they close in. */
function woods(d: Draft, edge: number, full: number, max: number): (p: Point) => number {
  const lines = [...d.fairways, d.green].map((s) => shapeOutline(s).outer);
  return (p) => {
    const gap = Math.min(...lines.map((l) => nearestVertex(p, l)));
    // Keep the corridor from the tee to the first fairway open.
    if (p.y < 120 && p.y > -4 && Math.abs(p.x - d.tee.x) < 14 + p.y * 0.12) return 0;
    return max * Math.min(1, Math.max(0, (gap - edge) / (full - edge)));
  };
}

function finish(d: Draft, now: number, seed: number, opt: { edge: number; full: number; max: number; conifers?: number; spacing?: number }): Hole {
  const base = { ...d, isSample: true, createdAt: now, updatedAt: now };
  return { ...base, trees: plantTrees(base, seed, { density: woods(d, opt.edge, opt.full, opt.max), conifers: opt.conifers, spacing: opt.spacing }) };
}

export function demoHoles(now: number): Hole[] {
  const longAcre: Draft = {
    id: 'demo-long-acre',
    name: 'Long Acre',
    par: 4,
    distance: 402,
    description: 'Dead straight, with sand waiting where a drive that leaks right comes down.',
    tee: { x: 0, y: 0 },
    flag: { x: 3, y: 402 },
    green: shape('green', blob(0, 400, 14, 16, { seed: 11, wobble: 0.18 })),
    fairways: [
      shape('fw', ribbon([[1, 112, 9, 12], [-1, 140, 15, 13], [-3, 180, 21, 16], [-4, 215, 23, 19], [-2, 248, 17, 14], [1, 282, 14, 19], [4, 320, 19, 21], [3, 350, 15, 13], [1, 374, 9, 10]])),
    ],
    bunkers: [
      shape('b1', blob(24, 236, 6.5, 11, { rot: 8, seed: 3, n: 8 })),
      shape('b2', blob(27, 262, 6, 8, { rot: -14, seed: 5, n: 8 })),
      shape('b3', blob(-29, 288, 6, 9, { rot: 10, seed: 8, n: 8 })),
      shape('b4', blob(-20, 392, 5, 9, { rot: -8, seed: 9, n: 8 })),
      shape('b5', blob(20, 386, 6, 7, { rot: 24, seed: 12, n: 8 })),
    ],
    water: [],
    boundary: shape('ob', ribbon([[0, -24, 40], [0, 90, 52], [0, 220, 60, 58], [0, 330, 58], [0, 436, 46]])),
    terrainSeed: 101,
  };

  const heronsElbow: Draft = {
    id: 'demo-herons-elbow',
    name: "Heron's Elbow",
    par: 4,
    distance: 388,
    description: 'Turns right around a marsh pond. Cut the corner for a wedge in, or play wide and hit a mid-iron.',
    tee: { x: 0, y: 0 },
    flag: { x: 124, y: 334 },
    green: shape('green', blob(122, 332, 15, 13, { rot: 35, seed: 21 })),
    fairways: [
      shape('fw', ribbon([[1, 106, 9, 11], [-3, 138, 14, 17], [-5, 176, 21, 14], [-1, 212, 25, 17], [13, 244, 25, 15], [42, 272, 17, 18], [74, 293, 13, 17], [100, 314, 10, 11]])),
    ],
    bunkers: [
      shape('b1', blob(-22, 254, 7, 12, { rot: 22, seed: 23, n: 8 })),
      shape('b2', blob(4, 282, 10, 6, { rot: -28, seed: 24, n: 8 })),
      shape('b3', blob(114, 354, 9, 5, { rot: 20, seed: 25, n: 8 })),
      shape('b4', blob(142, 324, 5, 8, { rot: -12, seed: 26, n: 8 })),
    ],
    water: [shape('w1', [{ x: 32, y: 148 }, { x: 50, y: 140 }, { x: 72, y: 152 }, { x: 88, y: 180 }, { x: 94, y: 214 }, { x: 84, y: 242 }, { x: 64, y: 250 }, { x: 47, y: 236 }, { x: 40, y: 212 }, { x: 31, y: 180 }])],
    boundary: shape('ob', [{ x: -48, y: -26 }, { x: 44, y: -26 }, { x: 70, y: 70 }, { x: 126, y: 170 }, { x: 170, y: 268 }, { x: 176, y: 352 }, { x: 128, y: 384 }, { x: 58, y: 362 }, { x: -20, y: 320 }, { x: -60, y: 236 }, { x: -58, y: 90 }]),
    terrainSeed: 202,
  };

  const quarryTurn: Draft = {
    id: 'demo-quarry-turn',
    name: 'Quarry Turn',
    par: 4,
    distance: 416,
    description: 'Bends left around an old quarry. The pits line the inside, the quarry itself is out of bounds, and so is the road on the right.',
    tee: { x: 0, y: 0 },
    flag: { x: -138, y: 350 },
    green: shape('green', blob(-137, 351, 17, 12, { rot: -40, seed: 31 })),
    fairways: [
      shape('fw', ribbon([[0, 112, 10, 9], [4, 146, 17, 14], [4, 186, 16, 20], [-1, 222, 14, 21], [-17, 256, 15, 22], [-46, 285, 19, 16], [-82, 310, 13, 17], [-114, 335, 10, 9]])),
    ],
    bunkers: [
      shape('b1', blob(-26, 196, 8, 13, { rot: -12, seed: 33, n: 9, wobble: 0.24 })),
      shape('b2', blob(-38, 222, 9, 8, { rot: -35, seed: 34, n: 9, wobble: 0.24 })),
      shape('b3', blob(-62, 254, 11, 6.5, { rot: 42, seed: 35, n: 9, wobble: 0.24 })),
      shape('b4', blob(-130, 330, 8, 5, { rot: 38, seed: 36, n: 8 })),
      shape('b5', blob(-160, 346, 5, 9, { rot: 20, seed: 37, n: 8 })),
    ],
    water: [],
    boundary: shape('ob', [{ x: -44, y: -26 }, { x: 34, y: -26 }, { x: 34, y: 100 }, { x: 37, y: 200 }, { x: 34, y: 270 }, { x: 4, y: 320 }, { x: -60, y: 360 }, { x: -120, y: 396 }, { x: -176, y: 390 }, { x: -194, y: 344 }, { x: -150, y: 292 }, { x: -92, y: 246 }, { x: -62, y: 200 }, { x: -52, y: 120 }]),
    terrainSeed: 303,
  };

  const raftIsland = blob(1, 146, 21, 19, { seed: 41, n: 10, wobble: 0.1 });
  const theRaft: Draft = {
    id: 'demo-the-raft',
    name: 'The Raft',
    par: 3,
    distance: 147,
    description: 'A green moored in the middle of a lake. There is nowhere to miss, only degrees of wet.',
    tee: { x: 0, y: 0 },
    flag: { x: 5, y: 147 },
    green: shape('green', blob(1, 147, 15, 13, { seed: 42, wobble: 0.12 })),
    fairways: [],
    bunkers: [shape('b1', blob(-9, 131.5, 5.5, 2.6, { rot: 18, seed: 43, n: 8 }))],
    water: [
      shape(
        'w1',
        [{ x: -40, y: 66 }, { x: -8, y: 52 }, { x: 30, y: 58 }, { x: 62, y: 84 }, { x: 74, y: 126 }, { x: 68, y: 172 }, { x: 40, y: 202 }, { x: 2, y: 208 }, { x: -38, y: 198 }, { x: -66, y: 166 }, { x: -70, y: 118 }, { x: -60, y: 86 }],
        [raftIsland],
      ),
    ],
    boundary: shape('ob', blob(0, 112, 108, 142, { seed: 44, n: 12, wobble: 0.06 })),
    terrainSeed: 404,
  };

  const needlesEye: Draft = {
    id: 'demo-needles-eye',
    name: "Needle's Eye",
    par: 4,
    distance: 362,
    description: 'Short on the card, a tunnel from the tee. Out of bounds sits just inside the pines on both sides.',
    tee: { x: 0, y: 0 },
    flag: { x: -4, y: 362 },
    green: shape('green', blob(-3, 360, 12, 14, { seed: 51 })),
    fairways: [
      shape('fw', ribbon([[0, 104, 9], [2, 146, 12], [4, 186, 14], [3, 222, 11], [-1, 256, 10], [-4, 292, 13], [-4, 332, 10]])),
    ],
    bunkers: [
      shape('b1', blob(-17, 350, 5, 9, { rot: -6, seed: 53, n: 8 })),
      shape('b2', blob(12, 344, 5, 6, { rot: 22, seed: 54, n: 8 })),
    ],
    water: [],
    boundary: shape('ob', ribbon([[0, -24, 30], [0, 80, 30], [3, 180, 34, 32], [0, 260, 31, 29], [-3, 340, 36], [-3, 398, 32]])),
    terrainSeed: 505,
  };

  const gamblersReach: Draft = {
    id: 'demo-gamblers-reach',
    name: "Gambler's Reach",
    par: 5,
    distance: 528,
    description: 'The lake guards the whole right side, then cuts in front of the green. Go for it in two, or lay up and wedge.',
    tee: { x: 0, y: 0 },
    flag: { x: 40, y: 522 },
    green: shape('green', blob(38, 520, 17, 13, { rot: -20, seed: 61 })),
    fairways: [
      shape('fw1', ribbon([[2, 110, 10, 12], [-3, 142, 16, 20], [-8, 188, 25, 18], [-11, 232, 27, 22], [-13, 274, 19, 21], [-15, 316, 15, 22], [-13, 358, 18, 19], [-3, 404, 24, 18], [11, 438, 14, 12]])),
      shape('fw2', ribbon([[28, 494, 11], [36, 503, 13]])),
    ],
    bunkers: [
      shape('b1', blob(-42, 250, 7, 13, { rot: -4, seed: 63, n: 8 })),
      shape('b2', blob(-40, 344, 7, 10, { rot: 8, seed: 64, n: 8 })),
      shape('b3', blob(16, 526, 5, 9, { rot: -18, seed: 65, n: 8 })),
      shape('b4', blob(46, 541, 10, 5, { rot: 14, seed: 66, n: 8 })),
    ],
    water: [
      shape('w1', [{ x: 34, y: 158 }, { x: 58, y: 146 }, { x: 88, y: 176 }, { x: 100, y: 250 }, { x: 102, y: 340 }, { x: 98, y: 420 }, { x: 90, y: 470 }, { x: 62, y: 484 }, { x: 34, y: 482 }, { x: 8, y: 482 }, { x: -18, y: 474 }, { x: -20, y: 462 }, { x: 8, y: 460 }, { x: 34, y: 446 }, { x: 38, y: 410 }, { x: 28, y: 360 }, { x: 24, y: 300 }, { x: 25, y: 238 }, { x: 28, y: 190 }]),
    ],
    boundary: shape('ob', [{ x: -46, y: -26 }, { x: 46, y: -26 }, { x: 96, y: 90 }, { x: 128, y: 220 }, { x: 132, y: 400 }, { x: 112, y: 530 }, { x: 66, y: 566 }, { x: -10, y: 558 }, { x: -56, y: 480 }, { x: -74, y: 340 }, { x: -72, y: 160 }]),
    terrainSeed: 606,
  };

  return [
    finish(longAcre, now, 1001, { edge: 13, full: 46, max: 0.5, conifers: 0.15 }),
    finish(heronsElbow, now, 1002, { edge: 12, full: 40, max: 0.62, conifers: 0.3 }),
    finish(quarryTurn, now, 1003, { edge: 12, full: 40, max: 0.55, conifers: 0.55 }),
    finish(theRaft, now, 1004, { edge: 22, full: 78, max: 0.7, conifers: 0.4 }),
    finish(needlesEye, now, 1005, { edge: 6, full: 16, max: 0.95, conifers: 0.85, spacing: 8 }),
    finish(gamblersReach, now, 1006, { edge: 14, full: 50, max: 0.5, conifers: 0.25 }),
  ];
}
