import { boundsOf, centroid, distance, shapeOutline, signedArea, type Bounds } from '@/lib/geometry';
import { createRng } from '@/lib/rng';
import type { CourseShape, Hole, Point, Polygon, Tree } from '@/lib/types';
import { sprites } from './sprites';
import { terrainFor, type Terrain } from './terrain';
import { toScreen, type View } from './view';

/** Everything about a hole that does not depend on the view. Paths are in yards and come from shapeOutline: the classified edge. */
interface Art {
  bounds: Bounds;
  terrain: Terrain;
  boundary: Path2D | null;
  stakes: Point[];
  /** Decorative trees that soften the edge of the woods outside the property line. */
  edge: Tree[];
  fairways: Path2D[];
  water: { path: Path2D; islands: Path2D[]; ripples: Path2D }[];
  bunkers: { path: Path2D; box: Bounds; tilt: number }[];
  green: { path: Path2D; box: Bounds; c: Point };
  /** Direction the tee box faces, radians clockwise from +y. */
  teeAngle: number;
}

function trace(path: Path2D, poly: Polygon): Path2D {
  poly.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();
  return path;
}
const shapePath = (s: CourseShape): Path2D => {
  const o = shapeOutline(s);
  const p = new Path2D();
  if (o.outer.length < 3) return p;
  trace(p, o.outer);
  o.islands.forEach((i) => i.length >= 3 && trace(p, i));
  return p;
};

function alongOutline(poly: Polygon, every: number): Point[] {
  const out: Point[] = [];
  let carry = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = distance(a, b);
    for (let d = every - carry; d <= len; d += every) out.push({ x: a.x + ((b.x - a.x) * d) / len, y: a.y + ((b.y - a.y) * d) / len });
    carry = (carry + len) % every;
  }
  return out;
}

function ripples(box: Bounds, seed: number): Path2D {
  const rng = createRng(seed);
  const p = new Path2D();
  const n = Math.min(420, Math.round(((box.maxX - box.minX) * (box.maxY - box.minY)) / 46));
  for (let i = 0; i < n; i++) {
    const x = box.minX + rng() * (box.maxX - box.minX);
    const y = box.minY + rng() * (box.maxY - box.minY);
    const w = 1.6 + rng() * 3.6;
    p.moveTo(x - w, y);
    p.quadraticCurveTo(x - w / 2, y + 0.7, x, y);
    p.quadraticCurveTo(x + w / 2, y - 0.7, x + w, y);
  }
  return p;
}

/** One tree every few yards, standing just outside the outline so it never covers a stake. */
function edgeTrees(outline: Polygon, seed: number): Tree[] {
  const rng = createRng(seed ^ 0x5eed);
  const pts = alongOutline(outline, 6.5);
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const len = distance(p, q) || 1;
    const r = 3.6 + rng() * 2.6;
    const d = r + 1.6 + rng() * 5;
    return { id: `e${i}`, x: p.x + ((q.y - p.y) / len) * d, y: p.y - ((q.x - p.x) / len) * d, r, kind: rng() < 0.42 ? 'conifer' : 'broadleaf' };
  });
}

const artCache = new WeakMap<Hole, Art>();
function artFor(h: Hole): Art {
  const hit = artCache.get(h);
  if (hit) return hit;
  const pts: Point[] = [h.tee, h.flag];
  for (const s of [h.green, h.boundary, ...h.fairways, ...h.water, ...h.bunkers]) if (s) pts.push(...shapeOutline(s).outer);
  const b = boundsOf(pts);
  const bounds = { minX: b.minX - 60, minY: b.minY - 60, maxX: b.maxX + 60, maxY: b.maxY + 60 };
  const greenOutline = shapeOutline(h.green).outer;
  const first = [...h.fairways].filter((f) => f.points.length > 2).sort((a, c) => distance(h.tee, centroid(a.points)) - distance(h.tee, centroid(c.points)))[0];
  // Face the start of the fairway: the mean of its four nearest control points.
  const aim = first
    ? centroid([...first.points].sort((a, c) => distance(h.tee, a) - distance(h.tee, c)).slice(0, 4))
    : h.flag;
  const boundary = h.boundary ? shapeOutline(h.boundary).outer : null;
  // Wind counter-clockwise, so the outward normal is on the right of travel.
  const ccw = boundary && signedArea(boundary) < 0 ? [...boundary].reverse() : boundary;
  const art: Art = {
    bounds,
    terrain: terrainFor(h.terrainSeed, bounds),
    boundary: boundary && boundary.length >= 3 ? trace(new Path2D(), boundary) : null,
    stakes: boundary && boundary.length >= 3 ? alongOutline(boundary, 21) : [],
    edge: ccw && ccw.length >= 3 ? edgeTrees(ccw, h.terrainSeed) : [],
    fairways: h.fairways.map(shapePath),
    water: h.water.filter((w) => w.points.length >= 3).map((w, i) => ({
      path: shapePath(w),
      islands: (w.islands ?? []).map((isl) => shapePath({ ...w, points: isl, islands: undefined })),
      ripples: ripples(boundsOf(w.points), h.terrainSeed + i),
    })),
    bunkers: h.bunkers.filter((s) => s.points.length >= 3).map((s, i) => ({ path: shapePath(s), box: boundsOf(s.points), tilt: ((i * 47) % 90) - 45 })),
    green: { path: shapePath(h.green), box: greenOutline.length ? boundsOf(greenOutline) : { minX: 0, minY: 0, maxX: 0, maxY: 0 }, c: centroid(greenOutline.length ? greenOutline : [h.flag]) },
    teeAngle: Math.atan2(aim.x - h.tee.x, aim.y - h.tee.y),
  };
  artCache.set(h, art);
  return art;
}

/** Straight mowing bands across `b`, `size` yards wide, at `deg` from horizontal. */
function bands(ctx: CanvasRenderingContext2D, b: Bounds, size: number, deg: number, color: string) {
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const r = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2 + size;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.fillStyle = color;
  const start = -Math.ceil(r / (2 * size)) * 2 * size;
  for (let y = start; y < r; y += size * 2) ctx.fillRect(-r, y, 2 * r, size);
  ctx.restore();
}

export interface RenderOptions {
  /** 100/150/200-yard arcs to the centre of the green. */
  markers?: boolean;
  trees?: boolean;
  /** Small previews skip fine texture. */
  detail?: 'full' | 'low';
}

/** Paints a hole for the given view. The context must already be sized to view × dpr. */
export function renderCourse(ctx: CanvasRenderingContext2D, hole: Hole, view: View, dpr: number, opt: RenderOptions = {}): void {
  const { markers = true, trees = true, detail = 'full' } = opt;
  const full = detail === 'full';
  const art = artFor(hole);
  const sp = sprites();
  const k = view.scale * dpr;
  const ox = (view.width / 2) * dpr - view.cx * k;
  const oy = (view.height / 2) * dpr + view.cy * k;
  const world = () => ctx.setTransform(k, 0, 0, -k, ox, oy);
  const visible = {
    minX: view.cx - view.width / 2 / view.scale, maxX: view.cx + view.width / 2 / view.scale,
    minY: view.cy - view.height / 2 / view.scale, maxY: view.cy + view.height / 2 / view.scale,
  };
  /** Repeating texture locked to the ground: `yards` is the width one tile covers. */
  const tile = (img: HTMLCanvasElement, yards: number) => {
    const p = ctx.createPattern(img, 'repeat')!;
    p.setTransform(new DOMMatrix([yards / img.width, 0, 0, yards / img.width, 0, 0]));
    return p;
  };
  const fillVisible = (style: string | CanvasPattern) => {
    ctx.fillStyle = style;
    ctx.fillRect(visible.minX, visible.minY, visible.maxX - visible.minX, visible.maxY - visible.minY);
  };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  world();

  // Ground beyond the property
  fillVisible(art.boundary ? tile(sp.woods, 150) : '#1d3b2a');

  // Rough
  const ground = () => {
    ctx.save();
    if (art.boundary) ctx.clip(art.boundary);
  };
  ground();
  fillVisible('#466f38');
  if (full) fillVisible(tile(sp.grass, 30));
  ctx.restore();

  // Fairway with a first cut and crossed mowing bands
  for (const f of art.fairways) {
    ctx.save();
    if (art.boundary) ctx.clip(art.boundary);
    ctx.strokeStyle = 'rgba(118,158,76,.5)';
    ctx.lineWidth = 8;
    ctx.stroke(f);
    ctx.clip(f);
    fillVisible('#80ad56');
    bands(ctx, art.bounds, 7.5, 38, 'rgba(196,222,128,.24)');
    bands(ctx, art.bounds, 7.5, -38, 'rgba(44,98,44,.17)');
    if (full) {
      ctx.globalAlpha = 0.45;
      fillVisible(tile(sp.grass, 15));
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = 'rgba(38,82,38,.32)';
    ctx.lineWidth = 2.2;
    ctx.stroke(f);
    ctx.restore();
  }

  // Relief over the ground
  const t = art.terrain;
  ground();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(t.shade, t.bounds.minX, t.bounds.minY, t.bounds.maxX - t.bounds.minX, t.bounds.maxY - t.bounds.minY);
  ctx.restore();
  if (full) {
    ground();
    ctx.strokeStyle = 'rgba(240,238,205,.1)';
    ctx.lineWidth = 0.9 / view.scale;
    ctx.stroke(t.contours);
    ctx.restore();
  }

  // Property line and stakes
  if (art.boundary) {
    ctx.strokeStyle = 'rgba(6,26,17,.34)';
    ctx.lineWidth = 3;
    ctx.stroke(art.boundary);
    ctx.strokeStyle = 'rgba(251,248,240,.5)';
    ctx.lineWidth = 1.1 / view.scale;
    ctx.setLineDash([5 / view.scale, 5 / view.scale]);
    ctx.stroke(art.boundary);
    ctx.setLineDash([]);
    const s = Math.max(0.55, 1.7 / view.scale);
    for (const p of art.stakes) {
      ctx.fillStyle = 'rgba(6,26,17,.45)';
      ctx.beginPath();
      ctx.ellipse(p.x + s * 0.8, p.y - s * 0.8, s, s, 0, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = '#fbf8f0';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, s, s, 0, 0, 6.283);
      ctx.fill();
    }
  }

  // Water: dark bank, deep centre, shallows built up from inside strokes
  for (const w of art.water) {
    ctx.strokeStyle = 'rgba(28,58,34,.75)';
    ctx.lineWidth = 4.4;
    ctx.stroke(w.path);
    ctx.strokeStyle = 'rgba(190,186,128,.6)';
    ctx.lineWidth = 2;
    ctx.stroke(w.path);
    ctx.save();
    ctx.clip(w.path, 'evenodd');
    fillVisible('#1e5f7e');
    ctx.drawImage(t.shade, t.bounds.minX, t.bounds.minY, t.bounds.maxX - t.bounds.minX, t.bounds.maxY - t.bounds.minY);
    // Many faint strokes read as a smooth shelf instead of rings.
    const steps = full ? 16 : 6;
    for (let i = 0; i < steps; i++) {
      const q = i / (steps - 1);
      ctx.strokeStyle = `rgba(${70 + 62 * q},${158 + 40 * q},${176 + 14 * q},${(full ? 0.085 : 0.2) + 0.05 * q})`;
      ctx.lineWidth = 38 * (1 - q) ** 1.5 + 2.4;
      ctx.stroke(w.path);
    }
    if (full) {
      ctx.strokeStyle = 'rgba(228,246,246,.22)';
      ctx.lineWidth = 0.32;
      ctx.stroke(w.ripples);
    }
    // Bank shadow falling onto the water from the upper left
    ctx.translate(0.9, -0.9);
    ctx.strokeStyle = 'rgba(8,38,46,.38)';
    ctx.lineWidth = 1.5;
    ctx.stroke(w.path);
    ctx.restore();
    for (const isl of w.islands) {
      ctx.save();
      ctx.clip(isl);
      fillVisible('#5a8744');
      if (full) fillVisible(tile(sp.grass, 18));
      ctx.strokeStyle = 'rgba(120,96,58,.8)';
      ctx.lineWidth = 1.8;
      ctx.stroke(isl);
      ctx.restore();
    }
  }

  // Bunkers: grass lip, raked sand, inner shadow
  for (const b of art.bunkers) {
    ctx.save();
    ctx.translate(0.5, -0.6);
    ctx.strokeStyle = 'rgba(14,42,22,.4)';
    ctx.lineWidth = 2.6;
    ctx.stroke(b.path);
    ctx.restore();
    ctx.strokeStyle = '#7fa455';
    ctx.lineWidth = 1.7;
    ctx.stroke(b.path);
    ctx.save();
    ctx.clip(b.path);
    ctx.fillStyle = '#e9d5a4';
    ctx.fill(b.path);
    if (full) {
      fillVisible(tile(sp.sand, 11));
      ctx.save();
      ctx.translate((b.box.minX + b.box.maxX) / 2, (b.box.minY + b.box.maxY) / 2);
      ctx.rotate((b.tilt * Math.PI) / 180);
      ctx.strokeStyle = 'rgba(146,108,52,.2)';
      ctx.lineWidth = 0.22;
      ctx.beginPath();
      const r = Math.hypot(b.box.maxX - b.box.minX, b.box.maxY - b.box.minY) / 2;
      for (let q = 0.9; q < r * 2; q += 0.95) {
        ctx.moveTo(q - r, -r);
        ctx.arc(-r, -r, q, 0, 1.571);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(1, -1.1);
    for (const [width, alpha] of [[3.4, 0.13], [2.3, 0.17], [1.3, 0.24]] as const) {
      ctx.strokeStyle = `rgba(98,66,22,${alpha})`;
      ctx.lineWidth = width;
      ctx.stroke(b.path);
    }
    ctx.restore();
    ctx.translate(-0.5, 0.5);
    ctx.strokeStyle = 'rgba(255,251,234,.4)';
    ctx.lineWidth = 0.7;
    ctx.stroke(b.path);
    ctx.restore();
  }

  // Green: collar, fine double-cut stripes, soft crown
  ctx.strokeStyle = 'rgba(28,72,34,.35)';
  ctx.lineWidth = 7;
  ctx.stroke(art.green.path);
  ctx.strokeStyle = '#74a951';
  ctx.lineWidth = 4.6;
  ctx.stroke(art.green.path);
  ctx.save();
  ctx.clip(art.green.path);
  const g = art.green;
  const crown = ctx.createRadialGradient(g.c.x - 5, g.c.y + 6, 1, g.c.x, g.c.y, 24);
  crown.addColorStop(0, '#b9df8d');
  crown.addColorStop(1, '#8cc26c');
  ctx.fillStyle = crown;
  ctx.fill(g.path);
  bands(ctx, g.box, 1.7, 24, 'rgba(240,252,196,.22)');
  bands(ctx, g.box, 1.7, -66, 'rgba(48,116,62,.12)');
  ctx.strokeStyle = 'rgba(38,92,44,.4)';
  ctx.lineWidth = 0.9;
  ctx.stroke(g.path);
  ctx.restore();

  // Tee box
  ctx.save();
  ctx.translate(hole.tee.x, hole.tee.y);
  ctx.rotate(-art.teeAngle);
  const box = (x: number, y: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 1.6);
  };
  box(-5.6, -8.6, 12, 14);
  ctx.fillStyle = 'rgba(10,34,20,.35)';
  ctx.fill();
  box(-6.4, -7.6, 12.8, 14);
  ctx.fillStyle = '#76a552';
  ctx.fill();
  box(-5.4, -6.6, 10.8, 12);
  ctx.fillStyle = '#97c56c';
  ctx.fill();
  ctx.save();
  ctx.clip();
  bands(ctx, { minX: -5.4, minY: -6.6, maxX: 5.4, maxY: 5.4 }, 1.6, 90, 'rgba(236,250,190,.22)');
  ctx.restore();
  ctx.fillStyle = '#fbf8f0';
  for (const x of [-3.6, 3.6]) {
    ctx.beginPath();
    ctx.arc(x, 1.6, 0.62, 0, 6.283);
    ctx.fill();
  }
  ctx.restore();

  if (trees) {
    const pad = 10;
    const inView = [...art.edge, ...hole.trees].filter((q) => q.x > visible.minX - pad && q.x < visible.maxX + pad && q.y > visible.minY - pad && q.y < visible.maxY + pad);
    for (const q of inView) {
      const s = q.r * (q.kind === 'conifer' ? 1.3 : 1.24);
      ctx.drawImage(sp.shadow, q.x + q.r * 0.52 - s, q.y - q.r * 0.6 - s, s * 2, s * 2);
    }
    for (const q of inView) {
      const h = Math.abs(Math.round(q.x * 13.7 + q.y * 7.3));
      const img = q.kind === 'conifer' ? sp.conifer[h % sp.conifer.length] : sp.broadleaf[h % sp.broadleaf.length];
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.scale(1, -1); // sprites are lit from the upper left on screen
      ctx.drawImage(img, -q.r * 1.12, -q.r * 1.12, q.r * 2.24, q.r * 2.24);
      ctx.restore();
    }
  }

  // Annotations use screen pixels so they stay legible at any zoom.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (markers) {
    const c = toScreen(view, g.c);
    const home = Math.atan2(hole.tee.y - g.c.y, hole.tee.x - g.c.x);
    const toTee = distance(g.c, hole.tee);
    ctx.font = "600 11px 'Archivo Variable', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const yd of [100, 150, 200, 250]) {
      if (yd > toTee - 45) continue;
      // Centre each arc on the fairway where that distance crosses it, or on the tee line if it never does.
      const probe = arcCentre(ctx, art, g.c, yd, home);
      const r = yd * view.scale;
      const half = Math.min(0.5, 25 / yd);
      ctx.strokeStyle = 'rgba(251,248,240,.62)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, -probe - half, -probe + half);
      ctx.stroke();
      ctx.setLineDash([]);
      if (view.scale < 0.62) continue;
      const lx = c.x + Math.cos(-probe) * r;
      const ly = c.y + Math.sin(-probe) * r;
      ctx.fillStyle = 'rgba(18,51,36,.82)';
      ctx.beginPath();
      ctx.roundRect(lx - 15, ly - 9, 30, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#fbf8f0';
      ctx.fillText(String(yd), lx, ly + 0.5);
    }
  }
  drawFlag(ctx, toScreen(view, hole.flag), Math.max(0.62, Math.min(1.35, view.scale / 2.1)));
}

/** Middle of the fairway at a given distance from the green, found by sampling the arc. */
function arcCentre(ctx: CanvasRenderingContext2D, art: Art, c: Point, yd: number, home: number): number {
  let run: number[] = [];
  let best: number[] = [];
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let a = -1.2; a <= 1.2; a += 0.03) {
    const x = c.x + Math.cos(home + a) * yd;
    const y = c.y + Math.sin(home + a) * yd;
    if (art.fairways.some((f) => ctx.isPointInPath(f, x, y))) run.push(home + a);
    else run = [];
    if (run.length > best.length) best = run;
  }
  ctx.restore();
  return best.length ? (best[0] + best[best.length - 1]) / 2 : home;
}

function drawFlag(ctx: CanvasRenderingContext2D, p: Point, s: number) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(s, s);
  ctx.strokeStyle = 'rgba(8,30,18,.4)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(15, 9);
  ctx.stroke();
  ctx.fillStyle = '#12281c';
  ctx.beginPath();
  ctx.ellipse(0, 0, 3, 2.1, 0, 0, 6.283);
  ctx.fill();
  ctx.strokeStyle = '#fdfbf4';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -28);
  ctx.stroke();
  ctx.fillStyle = '#c8452f';
  ctx.beginPath();
  ctx.moveTo(0.9, -28.5);
  ctx.bezierCurveTo(7, -31, 11, -25.5, 18, -27.5);
  ctx.lineTo(15.5, -22.5);
  ctx.lineTo(17.8, -18);
  ctx.bezierCurveTo(11, -16.4, 7, -21, 0.9, -18.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
