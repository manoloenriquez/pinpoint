'use client';
import {
  createContext, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref,
} from 'react';
import { cx } from '@/components/ui';
import type { Bounds } from '@/lib/geometry';
import type { Hole, Point } from '@/lib/types';
import { renderCourse } from './render';
import { fitView, holeBounds, NO_INSETS, SCALE_LIMITS, toScreen, toWorld, type Insets, type View } from './view';

interface StageContext {
  view: View;
  /** Hole space (yards) to stage CSS pixels. */
  screen: (p: Point) => Point;
  /** Pointer event client coordinates to hole space. Safe to call from event handlers during a drag. */
  world: (clientX: number, clientY: number) => Point;
}
const Ctx = createContext<StageContext | null>(null);
export function useStage(): StageContext {
  const c = useContext(Ctx);
  if (!c) throw new Error('useStage must be used inside CourseStage');
  return c;
}

export interface StageHandle {
  /** Animate to fit the given bounds, or the whole hole. */
  fit: (b?: Bounds) => void;
  zoomBy: (factor: number) => void;
  world: (clientX: number, clientY: number) => Point;
}

interface Props {
  hole: Hole;
  ref?: Ref<StageHandle>;
  /** Area covered by floating panels, kept clear when fitting. */
  insets?: Insets;
  /** What a fit shows. Defaults to the whole hole. */
  frame?: Bounds;
  /** Changing this re-fits the view (use the hole id). */
  fitKey: string;
  markers?: boolean;
  trees?: boolean;
  /** A press that did not become a pan. */
  onTap?: (p: Point) => void;
  /** Overlay layers. Use useStage() to place things. Elements that handle their own drag must stopPropagation on pointerdown. */
  children?: ReactNode;
  className?: string;
  /** Accessible description of the picture. */
  label: string;
}

const clampScale = (s: number) => Math.min(SCALE_LIMITS.max, Math.max(SCALE_LIMITS.min, s));

/** Course canvas with pan (drag), zoom (wheel, pinch, handle) and tap. Overlays render above it in the same coordinates. */
export function CourseStage({ hole, ref, insets = NO_INSETS, frame, fitKey, markers, trees, onTap, children, className, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View | null>(null);
  const live = useRef<View | null>(null);
  const anim = useRef(0);
  const latest = useRef({ hole, insets, frame });
  useLayoutEffect(() => {
    latest.current = { hole, insets, frame };
  });

  const apply = useCallback((v: View) => {
    live.current = v;
    setView(v);
  }, []);
  const target = useCallback((b?: Bounds) => {
    const r = box.current!.getBoundingClientRect();
    return fitView(b ?? latest.current.frame ?? holeBounds(latest.current.hole), r.width, r.height, latest.current.insets);
  }, []);

  const fit = useCallback((b?: Bounds) => {
    const from = live.current;
    const to = target(b);
    cancelAnimationFrame(anim.current);
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply(to);
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 420);
      const e = 1 - (1 - t) ** 4;
      const scale = from.scale * (to.scale / from.scale) ** e;
      apply({ ...to, scale, cx: from.cx + (to.cx - from.cx) * e, cy: from.cy + (to.cy - from.cy) * e });
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [apply, target]);

  const zoomAt = useCallback((factor: number, at?: Point) => {
    const v = live.current;
    if (!v) return;
    cancelAnimationFrame(anim.current);
    const ins = latest.current.insets;
    const p = at ?? { x: (ins.left + v.width - ins.right) / 2, y: (ins.top + v.height - ins.bottom) / 2 };
    const w = toWorld(v, p);
    const scale = clampScale(v.scale * factor);
    apply({ ...v, scale, cx: w.x - (p.x - v.width / 2) / scale, cy: w.y + (p.y - v.height / 2) / scale });
  }, [apply]);

  const world = useCallback((clientX: number, clientY: number): Point => {
    const r = box.current!.getBoundingClientRect();
    return toWorld(live.current!, { x: clientX - r.left, y: clientY - r.top });
  }, []);

  useImperativeHandle(ref, () => ({ fit, zoomBy: (f) => zoomAt(f), world }), [fit, zoomAt, world]);

  // Size tracking. The first measurement and every new fitKey jump straight to the fitted view.
  useLayoutEffect(() => {
    const el = box.current!;
    cancelAnimationFrame(anim.current);
    let first = true;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const v = live.current;
      if (first || !v) apply(target());
      else if (Math.abs(v.width - r.width) > 0.5 || Math.abs(v.height - r.height) > 0.5) apply(target());
      first = false;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitKey, apply, target]);
  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  // Paint, at most once per frame.
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c || !view) return;
    const id = requestAnimationFrame(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(view.width * dpr);
      const h = Math.round(view.height * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext('2d', { alpha: false });
      if (ctx) renderCourse(ctx, hole, view, dpr, { markers, trees });
    });
    return () => cancelAnimationFrame(id);
  }, [view, hole, markers, trees]);

  // Wheel must be non-passive to keep the page still.
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0032)), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef({ moved: false, multi: false, sx: 0, sy: 0 });

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button > 1) return;
    cancelAnimationFrame(anim.current);
    if (pointers.current.size === 0) gesture.current = { moved: false, multi: false, sx: e.clientX, sy: e.clientY };
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size > 1) gesture.current.multi = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    const v = live.current;
    if (!prev || !v) return;
    const g = gesture.current;
    const now = { x: e.clientX, y: e.clientY };
    if (pointers.current.size === 1) {
      if (!g.moved && !g.multi && Math.hypot(now.x - g.sx, now.y - g.sy) < 5) return;
      g.moved = true;
      apply({ ...v, cx: v.cx - (now.x - prev.x) / v.scale, cy: v.cy + (now.y - prev.y) / v.scale });
    } else if (pointers.current.size === 2) {
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)![1];
      const r = box.current!.getBoundingClientRect();
      const mid = (a: Point) => ({ x: (a.x + other.x) / 2 - r.left, y: (a.y + other.y) / 2 - r.top });
      const m0 = mid(prev);
      const m1 = mid(now);
      const w = toWorld(v, m0);
      const f = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(8, Math.hypot(prev.x - other.x, prev.y - other.y));
      const scale = clampScale(v.scale * f);
      apply({ ...v, scale, cx: w.x - (m1.x - v.width / 2) / scale, cy: w.y + (m1.y - v.height / 2) / scale });
    }
    pointers.current.set(e.pointerId, now);
  };
  const up = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (e.type === 'pointerup' && pointers.current.size === 0 && !g.moved && !g.multi) onTap?.(world(e.clientX, e.clientY));
  };

  const ctx = useMemo(() => (view ? { view, screen: (p: Point) => toScreen(view, p), world } : null), [view, world]);
  return (
    <div
      ref={box}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      className={cx('relative touch-none overflow-hidden bg-[#1d3b2a] select-none', className)}
    >
      <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full" />
      {/* `world` reads refs, but only when an event handler calls it. */}
      {/* eslint-disable-next-line react-hooks/refs */}
      {ctx && <Ctx.Provider value={ctx}>{children}</Ctx.Provider>}
    </div>
  );
}

/** SVG layer covering the stage. Empty areas let presses through to the course; interactive children need pointer-events set. */
export function StageSvg({ children }: { children: ReactNode }) {
  return <svg className="pointer-events-none absolute inset-0 size-full overflow-visible">{children}</svg>;
}
