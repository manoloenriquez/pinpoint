import { boundsOf, shapeOutline, type Bounds } from '@/lib/geometry';
import type { Hole, Point } from '@/lib/types';

/** Hole-space (yards, y up) to CSS pixels (y down). `cx, cy` is the hole-space point at the centre of the canvas. */
export interface View {
  cx: number;
  cy: number;
  /** CSS pixels per yard. */
  scale: number;
  width: number;
  height: number;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export const toScreen = (v: View, p: Point): Point => ({ x: v.width / 2 + (p.x - v.cx) * v.scale, y: v.height / 2 - (p.y - v.cy) * v.scale });
export const toWorld = (v: View, p: Point): Point => ({ x: v.cx + (p.x - v.width / 2) / v.scale, y: v.cy - (p.y - v.height / 2) / v.scale });

/** View that fits `b` inside the canvas area left free by `insets`. */
export function fitView(b: Bounds, width: number, height: number, insets: Insets, pad = 26): View {
  const w = Math.max(40, width - insets.left - insets.right - pad * 2);
  const h = Math.max(40, height - insets.top - insets.bottom - pad * 2);
  const scale = Math.min(w / Math.max(1, b.maxX - b.minX), h / Math.max(1, b.maxY - b.minY), 14);
  const dx = (insets.left - insets.right) / 2 / scale;
  const dy = (insets.bottom - insets.top) / 2 / scale;
  return { cx: (b.minX + b.maxX) / 2 - dx, cy: (b.minY + b.maxY) / 2 - dy, scale, width, height };
}

/** The playable part of a hole: tee, fairways, green and hazards. */
export function holeBounds(h: Hole): Bounds {
  const pts: Point[] = [{ x: h.tee.x - 14, y: h.tee.y - 12 }, { x: h.tee.x + 14, y: h.tee.y + 12 }, h.flag];
  for (const s of [h.green, ...h.fairways, ...h.bunkers]) pts.push(...shapeOutline(s).outer);
  return boundsOf(pts);
}

export const SCALE_LIMITS = { min: 0.35, max: 16 };
