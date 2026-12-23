'use client';
import { useEffect, useRef } from 'react';
import type { Hole } from '@/lib/types';
import { renderCourse } from './render';
import { fitView, holeBounds, NO_INSETS } from './view';

/** Static painted preview of a hole. Size it with className. */
export function HoleThumb({ hole, className, pad = 8 }: { hole: Hole; className?: string; pad?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const paint = () => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      const ctx = c.getContext('2d', { alpha: false });
      if (ctx) renderCourse(ctx, hole, fitView(holeBounds(hole), w, h, NO_INSETS, pad), dpr, { markers: false, detail: 'low' });
    };
    const ro = new ResizeObserver(paint);
    ro.observe(c);
    return () => ro.disconnect();
  }, [hole, pad]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
