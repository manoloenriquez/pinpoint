import type { Bounds } from '@/lib/geometry';
import { createRng } from '@/lib/rng';

/** Decorative terrain only: seeded value noise for hill shading and contour lines. It never feeds a calculation. */
function noiseField(seed: number): (x: number, y: number) => number {
  const rng = createRng(seed);
  const SIZE = 64;
  const g = Float32Array.from({ length: SIZE * SIZE }, () => rng());
  const at = (i: number, j: number) => g[(((j % SIZE) + SIZE) % SIZE) * SIZE + (((i % SIZE) + SIZE) % SIZE)];
  const octave = (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const su = u * u * u * (u * (u * 6 - 15) + 10);
    const sv = v * v * v * (v * (v * 6 - 15) + 10);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
    return a + (b - a) * sv;
  };
  return (x, y) => 0.68 * octave(x / 74 + 9.3, y / 74 + 4.1) + 0.24 * octave(x / 31 + 31.7, y / 31 + 17.9) + 0.08 * octave(x / 12 + 3.3, y / 12 + 51.2);
}

export interface Terrain {
  bounds: Bounds;
  /** Transparent black/white relief shading; draw stretched over `bounds`. Row 0 is minY. */
  shade: HTMLCanvasElement;
  contours: Path2D;
}

const cache = new Map<string, Terrain>();
const CELL = 2;

export function terrainFor(seed: number, raw: Bounds): Terrain {
  // Snap outward so small edits in the designer reuse the same terrain.
  const snap = 60;
  const b: Bounds = {
    minX: Math.floor(raw.minX / snap) * snap,
    minY: Math.floor(raw.minY / snap) * snap,
    maxX: Math.ceil(raw.maxX / snap) * snap,
    maxY: Math.ceil(raw.maxY / snap) * snap,
  };
  const key = [seed, b.minX, b.minY, b.maxX, b.maxY].join();
  const hit = cache.get(key);
  if (hit) return hit;

  const f = noiseField(seed);
  const w = Math.min(700, Math.max(2, Math.round((b.maxX - b.minX) / CELL)));
  const h = Math.min(900, Math.max(2, Math.round((b.maxY - b.minY) / CELL)));
  const sx = (b.maxX - b.minX) / w;
  const sy = (b.maxY - b.minY) / h;
  const z = new Float32Array((w + 1) * (h + 1));
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) z[j * (w + 1) + i] = f(b.minX + i * sx, b.minY + j * sy);

  const shade = document.createElement('canvas');
  shade.width = w;
  shade.height = h;
  const ctx = shade.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * (w + 1) + i;
      // Light from the upper left of the page (−x, +y).
      const slope = ((z[k + 1] - z[k]) / sx - (z[k + w + 1] - z[k]) / sy) * 26;
      const v = Math.max(-1, Math.min(1, slope));
      const o = (j * w + i) * 4;
      const lit = v > 0;
      img.data[o] = lit ? 255 : 4;
      img.data[o + 1] = lit ? 246 : 26;
      img.data[o + 2] = lit ? 196 : 22;
      img.data[o + 3] = Math.round(Math.abs(v) * (lit ? 62 : 96));
    }
  ctx.putImageData(img, 0, 0);

  const contours = new Path2D();
  const step = 4; // marching squares on an 8-yard grid
  for (let level = 0.2; level < 0.85; level += 0.075)
    for (let j = 0; j + step <= h; j += step)
      for (let i = 0; i + step <= w; i += step) {
        const q = (a: number, c: number) => z[c * (w + 1) + a];
        const v = [q(i, j), q(i + step, j), q(i + step, j + step), q(i, j + step)];
        const c = [[i, j], [i + step, j], [i + step, j + step], [i, j + step]];
        const cross: number[][] = [];
        for (let e = 0; e < 4; e++) {
          const n = (e + 1) % 4;
          if (v[e] > level !== v[n] > level) {
            const t = (level - v[e]) / (v[n] - v[e]);
            cross.push([b.minX + (c[e][0] + (c[n][0] - c[e][0]) * t) * sx, b.minY + (c[e][1] + (c[n][1] - c[e][1]) * t) * sy]);
          }
        }
        for (let e = 0; e + 1 < cross.length; e += 2) {
          contours.moveTo(cross[e][0], cross[e][1]);
          contours.lineTo(cross[e + 1][0], cross[e + 1][1]);
        }
      }

  const t = { bounds: b, shade, contours };
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  cache.set(key, t);
  return t;
}
