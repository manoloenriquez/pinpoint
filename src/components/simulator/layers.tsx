'use client';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StageSvg, useStage } from '@/components/course/course-stage';
import { bearing, DEG, distance, pointAt, shotToHole, wrapAngle } from '@/lib/geometry';
import type { ShotModel, SimulatedShots } from '@/lib/sim/engine';
import { covariance, densityEllipse, ellipsePoints, type Deviate } from '@/lib/stats';
import type { Point, Units } from '@/lib/types';
import { formatDistance, unitLabel } from '@/lib/units';
import { LIE_DOT } from './lies';

const MAX_DOTS = 2500;
/** Fewer dots when zoomed out, so the pattern reads as shots and not as a blob. */
export const shownDots = (n: number, scale: number) => Math.min(MAX_DOTS, n, Math.round(200 + 240 * scale ** 1.6));
const FLIGHT_MS = 950;

/** Simulated landings. A new `flight` number replays them leaving the clubface. */
export function ShotsLayer({ shots, start, flight }: { shots: SimulatedShots; start: Point; flight: number }) {
  const { view } = useStage();
  const ref = useRef<HTMLCanvasElement>(null);
  const flown = useRef(flight);

  useLayoutEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(view.width * dpr);
    const h = Math.round(view.height * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    // Draws are independent, so the first few thousand are a fair sample of the rest.
    const n = shownDots(shots.n, view.scale);
    const r = Math.max(1.6, Math.min(3.6, 1.35 + view.scale * 0.42));
    const X = (x: number) => view.width / 2 + (x - view.cx) * view.scale;
    const Y = (y: number) => view.height / 2 - (y - view.cy) * view.scale;
    const x0 = X(start.x);
    const y0 = Y(start.y);
    const paint = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, view.width, view.height);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(11,36,24,.72)';
      for (let i = 0; i < n; i++) {
        let x = X(shots.landings[2 * i]);
        let y = Y(shots.landings[2 * i + 1]);
        let rr = r;
        if (t < 1) {
          const p = Math.max(0, Math.min(1, (t - (i / n) * 0.5) / 0.5));
          if (p === 0) continue;
          const e = 1 - (1 - p) ** 2;
          x = x0 + (x - x0) * e;
          y = y0 + (y - y0) * e;
          rr = r * (1 + 0.9 * Math.sin(Math.PI * p));
        }
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, 6.2832);
        ctx.fillStyle = LIE_DOT[shots.lies[i]];
        ctx.fill();
        ctx.stroke();
      }
    };
    let id = 0;
    if (flown.current !== flight && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / FLIGHT_MS);
        paint(t);
        if (t < 1) id = requestAnimationFrame(step);
        else flown.current = flight;
      };
      id = requestAnimationFrame(step);
    } else {
      flown.current = flight;
      id = requestAnimationFrame(() => paint(1));
    }
    return () => cancelAnimationFrame(id);
  }, [shots, start, view, flight]);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />;
}

const toPath = (pts: Point[]) => `M${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;
export const ELLIPSE_LEVELS = [0.5, 0.8, 0.95];

export function EllipseLayer({ model, start, theta, labels = true }: { model: ShotModel; start: Point; theta: number; labels?: boolean }) {
  const { screen, view } = useStage();
  const rings = useMemo(() => {
    const cov = covariance(model.observations)!;
    return ELLIPSE_LEVELS.map((p) => ({ p, pts: ellipsePoints(densityEllipse(model.mean, cov, p)) }));
  }, [model]);
  return (
    <StageSvg>
      {rings.map(({ p, pts }) => {
        const s = pts.map((q) => screen(shotToHole(start, theta, q.x, q.y)));
        const left = s.reduce((a, b) => (b.x < a.x ? b : a));
        return (
          <g key={p}>
            <path d={toPath(s)} fill="#fbf8f0" fillOpacity={0.055} stroke="#0c2419" strokeOpacity={0.45} strokeWidth={3.2} />
            <path d={toPath(s)} fill="none" stroke="#fbf8f0" strokeOpacity={p === 0.8 ? 0.95 : 0.6} strokeWidth={p === 0.8 ? 1.7 : 1.1} />
            {labels && view.scale > 2.3 && (
              <text x={left.x - 5} y={left.y + 3.5} textAnchor="end" className="tnum" fontSize={10.5} fontWeight={600} fill="#fbf8f0" stroke="#0c2419" strokeOpacity={0.7} strokeWidth={3} paintOrder="stroke">{p * 100}%</text>
            )}
          </g>
        );
      })}
    </StageSvg>
  );
}

/** The golfer's own recorded shots, laid along the current aim. */
export function RecordedLayer({ shots, start, theta }: { shots: Deviate[]; start: Point; theta: number }) {
  const { screen } = useStage();
  return (
    <StageSvg>
      {shots.map((q, i) => {
        const p = screen(shotToHole(start, theta, q.x, q.y));
        return <circle key={i} cx={p.x} cy={p.y} r={4} fill="#fbf8f0" stroke="#0c2419" strokeWidth={1.6} />;
      })}
    </StageSvg>
  );
}

export function GhostPlan({ start, target, label, near }: { start: Point; target: Point; label: string; near: Point }) {
  const { screen } = useStage();
  const a = screen(start);
  const b = screen(target);
  const n = screen(near);
  const crowded = Math.hypot(b.x - n.x, b.y - n.y) < 46;
  return (
    <StageSvg>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#dfc38a" strokeWidth={2} strokeDasharray="2 6" strokeLinecap="round" />
      <circle cx={b.x} cy={b.y} r={8} fill="#dfc38a" fillOpacity={0.25} stroke="#dfc38a" strokeWidth={2} />
      {!crowded && <text x={b.x} y={b.y - 15} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="#f4dfb0" stroke="#0c2419" strokeOpacity={0.75} strokeWidth={3.5} paintOrder="stroke">{label}</text>}
    </StageSvg>
  );
}

interface AimProps {
  start: Point;
  target: Point;
  flag: Point;
  carry: number | null;
  meanLanding: Point | null;
  units: Units;
  clubName: string;
  onTarget: (p: Point) => void;
  onStart: (p: Point) => void;
  onDragging: (v: boolean) => void;
}

/** Aim line, draggable target and draggable ball. */
export function AimLayer({ start, target, flag, carry, meanLanding, units, clubName, onTarget, onStart, onDragging }: AimProps) {
  const { screen } = useStage();
  const theta = bearing(start, target);
  const out = distance(start, target);
  const s = screen(start);
  const t = screen(target);
  const end = carry ? screen(pointAt(start, theta, carry)) : null;
  const m = meanLanding ? screen(meanLanding) : null;
  const off = wrapAngle(theta - bearing(start, flag)) / DEG;

  const keys = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 2 : 0.5;
    const move: Record<string, () => Point> = {
      ArrowLeft: () => pointAt(start, theta - step * DEG, out),
      ArrowRight: () => pointAt(start, theta + step * DEG, out),
      ArrowUp: () => pointAt(start, theta, out + (e.shiftKey ? 10 : 2)),
      ArrowDown: () => pointAt(start, theta, Math.max(10, out - (e.shiftKey ? 10 : 2))),
    };
    if (!move[e.key]) return;
    e.preventDefault();
    onTarget(move[e.key]());
  };
  const label = `${formatDistance(out, units)} ${unitLabel(units)}`;
  const side = Math.abs(off) < 0.25 ? 'on the flag line' : `${Math.abs(off).toFixed(1)}° ${off > 0 ? 'right' : 'left'} of the flag line`;

  return (
    <StageSvg>
      {end && (
        <>
          <line x1={s.x} y1={s.y} x2={end.x} y2={end.y} stroke="#0c2419" strokeOpacity={0.4} strokeWidth={4.5} strokeLinecap="round" />
          <line x1={s.x} y1={s.y} x2={end.x} y2={end.y} stroke="#fbf8f0" strokeWidth={1.8} strokeLinecap="round" />
        </>
      )}
      <line x1={s.x} y1={s.y} x2={t.x} y2={t.y} stroke="#fbf8f0" strokeOpacity={0.85} strokeWidth={1.4} strokeDasharray="5 5" />
      {m && (
        <g transform={`translate(${m.x} ${m.y})`}>
          <path d="M-7 0H7M0 -7V7" stroke="#0c2419" strokeWidth={5} strokeLinecap="round" />
          <path d="M-7 0H7M0 -7V7" stroke="#dfc38a" strokeWidth={2.4} strokeLinecap="round" />
        </g>
      )}

      <Draggable at={start} onMove={onStart} onDragging={onDragging} role="button" aria-label="Ball position. Drag to play from somewhere else.">
        {(held) => (
          <>
            <circle r={22} fill="transparent" />
            <circle r={held ? 9 : 7} fill="#0c2419" fillOpacity={0.55} />
            <circle r={held ? 7 : 5.2} fill="#fff" stroke="#0c2419" strokeWidth={1.2} />
          </>
        )}
      </Draggable>

      <Draggable
        at={target} onMove={onTarget} onDragging={onDragging} onKeyDown={keys} role="slider"
        aria-label="Aim" aria-valuemin={-180} aria-valuemax={180} aria-valuenow={Math.round(off * 10) / 10} aria-valuetext={`${side}, target ${label} away, ${clubName}`}
      >
        {(held) => (
          <>
            <circle r={30} fill="transparent" />
            <g style={{ transition: 'transform 180ms cubic-bezier(.22,1,.36,1)', transform: held ? 'scale(1.25)' : 'none' }}>
              <circle r={12} fill="none" stroke="#0c2419" strokeOpacity={0.5} strokeWidth={5} />
              <circle r={12} fill="none" stroke="#fff" strokeWidth={2.3} />
              <path d="M0 -18V-8M0 18V8M-18 0H-8M18 0H8" stroke="#0c2419" strokeOpacity={0.5} strokeWidth={5} strokeLinecap="round" />
              <path d="M0 -18V-8M0 18V8M-18 0H-8M18 0H8" stroke="#fff" strokeWidth={2.1} strokeLinecap="round" />
              <circle r={2.5} fill="#c8452f" stroke="#fff" strokeWidth={1.2} />
            </g>
            <g transform="translate(24 -27)" className="tnum">
              <rect x={0} y={-12} width={label.length * 7.4 + 14} height={23} rx={6} fill="#0c2419" fillOpacity={0.88} />
              <text x={7} y={4} fontSize={13} fontWeight={600} fill="#fbf8f0">{label}</text>
            </g>
          </>
        )}
      </Draggable>
    </StageSvg>
  );
}

type DraggableProps = Omit<React.SVGProps<SVGGElement>, 'children' | 'ref'> & {
  at: Point;
  onMove: (p: Point) => void;
  onDragging: (v: boolean) => void;
  children: (held: boolean) => React.ReactNode;
};

/** A handle placed in hole space. Moves at most once per frame, always to the newest pointer position. */
function Draggable({ at, onMove, onDragging, children, ...rest }: DraggableProps) {
  const { screen, world } = useStage();
  const [held, setHeld] = useState(false);
  const grab = useRef({ dx: 0, dy: 0, frame: 0, next: null as Point | null });
  const p = screen(at);
  const flush = () => {
    const g = grab.current;
    cancelAnimationFrame(g.frame);
    g.frame = 0;
    if (g.next) onMove(g.next);
    g.next = null;
  };
  const end = () => {
    if (!held) return;
    flush();
    setHeld(false);
    onDragging(false);
  };
  return (
    <g
      tabIndex={0}
      {...rest}
      transform={`translate(${p.x} ${p.y})`}
      className="pointer-events-auto cursor-grab touch-none outline-offset-4 active:cursor-grabbing"
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const w = world(e.clientX, e.clientY);
        grab.current = { dx: at.x - w.x, dy: at.y - w.y, frame: 0, next: null };
        setHeld(true);
        onDragging(true);
      }}
      onPointerMove={(e) => {
        if (!held) return;
        const w = world(e.clientX, e.clientY);
        const g = grab.current;
        g.next = { x: w.x + g.dx, y: w.y + g.dy };
        g.frame ||= requestAnimationFrame(flush);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      {children(held)}
    </g>
  );
}
