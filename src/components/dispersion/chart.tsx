'use client';
import { useMemo, useRef, useState } from 'react';
import { SourceBadge } from '@/components/ui';
import { useMediaQuery } from '@/components/ui/use-media-query';
import { densityEllipse, ellipsePoints, type Cov2, type Deviate, type Ellipse } from '@/lib/stats';
import type { Club, Shot, Units } from '@/lib/types';
import { formatDistance, formatLateral, fromDisplay, toDisplay, unitLabel } from '@/lib/units';

export interface ChartSeries {
  club: Club;
  color: string;
  shots: Shot[];
  /** Parallel to shots: left out of the maths, still drawn. */
  excluded: boolean[];
  mean: Deviate | null;
  cov: Cov2 | null;
  ellipse: Ellipse | null;
  /** Too few shots for the ellipse to mean much: drawn dashed. */
  tentative: boolean;
}

const M = { top: 22, right: 18, bottom: 44, left: 48 };

const QUALITY = { flush: 'Flush', ok: 'OK', mishit: 'Mishit' } as const;

/** Lateral deviation across, forward carry up, both at the same scale so shapes are true. */
export function DispersionChart({ series, coverage, units, sessionName }: {
  series: ChartSeries[];
  coverage: number;
  units: Units;
  sessionName: (id: string) => string;
}) {
  const [active, setActive] = useState<{ s: number; i: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  // Two drawing sizes, so type and dots stay legible on a phone.
  const wide = useMediaQuery('(min-width: 640px)');
  const W = wide ? 760 : 400;
  const H = wide ? 640 : 440;

  const view = useMemo(() => {
    let x = 18;
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of series) {
      for (const p of s.shots) {
        x = Math.max(x, Math.abs(p.lateral));
        lo = Math.min(lo, p.carry);
        hi = Math.max(hi, p.carry);
      }
      if (s.ellipse) for (const p of ellipsePoints(s.ellipse, 24)) {
        x = Math.max(x, Math.abs(p.x));
        lo = Math.min(lo, p.y);
        hi = Math.max(hi, p.y);
      }
    }
    if (!Number.isFinite(lo)) [lo, hi] = [100, 200];
    lo = Math.max(0, lo - 6);
    hi += 6;
    x += 5;
    const iw = W - M.left - M.right;
    const ih = H - M.top - M.bottom;
    const k = Math.min(iw / (2 * x), ih / (hi - lo));
    const midY = (lo + hi) / 2;
    const px = (v: number) => M.left + iw / 2 + v * k;
    const py = (v: number) => M.top + ih / 2 - (v - midY) * k;
    const spanX = iw / 2 / k;
    const y0 = midY - ih / 2 / k;
    const y1 = midY + ih / 2 / k;
    // Grid steps are round numbers in the golfer's own unit.
    const nice = (target: number) => [2, 5, 10, 20, 25, 50, 100].find((n) => n >= target) ?? 100;
    const ticks = W > 500 ? 9 : 6;
    const stepY = nice(toDisplay(y1 - y0, units) / ticks);
    const stepX = nice(toDisplay(spanX * 2, units) / ticks);
    const rings: number[] = [];
    for (let v = Math.ceil(Math.max(0.1, toDisplay(y0, units)) / stepY) * stepY; fromDisplay(v, units) < y1; v += stepY) rings.push(v);
    const lines: number[] = [];
    for (let v = -Math.floor(toDisplay(spanX, units) / stepX) * stepX; fromDisplay(v, units) <= spanX; v += stepX) lines.push(v);
    return { px, py, rings, lines, spanX, y0 };
  }, [series, units, W, H]);

  const { px, py } = view;
  const toPath = (e: Ellipse) => `M${ellipsePoints(e).map((p) => `${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join('L')}Z`;
  const pick = (clientX: number, clientY: number) => {
    const r = svg.current!.getBoundingClientRect();
    const f = W / r.width;
    const mx = (clientX - r.left) * f;
    const my = (clientY - r.top) * f;
    let best: { s: number; i: number } | null = null;
    let d = 24 * Math.max(1, f);
    series.forEach((s, si) => s.shots.forEach((q, i) => {
      const e = Math.hypot(px(q.lateral) - mx, py(q.carry) - my);
      if (e < d) {
        d = e;
        best = { s: si, i };
      }
    }));
    setActive(best);
  };
  const shot = active ? series[active.s]?.shots[active.i] : undefined;
  const step = (dir: number) => {
    const flat = series.flatMap((s, si) => s.shots.map((_, i) => ({ s: si, i })));
    if (!flat.length) return;
    const at = active ? flat.findIndex((f) => f.s === active.s && f.i === active.i) : dir > 0 ? -1 : 0;
    setActive(flat[(at + dir + flat.length) % flat.length]);
  };

  return (
    <div className="relative sideways:mx-auto sideways:max-w-[calc((100dvh-8rem)*1.19)]">
      <svg
        ref={svg} viewBox={`0 0 ${W} ${H}`} className="block w-full touch-pan-y rounded-lg outline-offset-0" tabIndex={0} role="application"
        aria-label="Dispersion chart. Use the left and right arrow keys to step through shots. The same shots are listed in the table below."
        onPointerMove={(e) => e.pointerType === 'mouse' && pick(e.clientX, e.clientY)} onClick={(e) => pick(e.clientX, e.clientY)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)} onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Escape') return;
          e.preventDefault();
          if (e.key === 'Escape') setActive(null);
          else step(e.key === 'ArrowRight' ? 1 : -1);
        }}
      >
        <defs><clipPath id="plot"><rect x={M.left} y={M.top} width={W - M.left - M.right} height={H - M.top - M.bottom} rx={8} /></clipPath></defs>
        <g clipPath="url(#plot)">
          <rect x={0} y={0} width={W} height={H} fill="#184030" />
          {view.lines.map((v) => v !== 0 && <line key={v} x1={px(fromDisplay(v, units))} x2={px(fromDisplay(v, units))} y1={0} y2={H} stroke="#fbf8f0" strokeOpacity={0.09} />)}
          {/* Distance rings: every point on a ring is the same distance from the ball, so they curve down to the sides. */}
          {view.rings.map((v) => {
            const r = fromDisplay(v, units);
            const pts = Array.from({ length: 49 }, (_, i) => {
              const x = -view.spanX + (i / 48) * 2 * view.spanX;
              return Math.abs(x) >= r ? null : `${px(x).toFixed(1)} ${py(Math.sqrt(r * r - x * x)).toFixed(1)}`;
            }).filter(Boolean);
            return <path key={v} d={`M${pts.join('L')}`} fill="none" stroke="#fbf8f0" strokeOpacity={0.2} />;
          })}
          <line x1={px(0)} x2={px(0)} y1={0} y2={H} stroke="#fbf8f0" strokeOpacity={0.8} strokeWidth={1.5} strokeDasharray="7 5" />
          {series.map((s) => s.ellipse && s.cov && s.mean && (
            <g key={s.club.id}>
              <path d={toPath(s.ellipse)} fill={s.color} fillOpacity={0.14} stroke={s.color} strokeWidth={2.2} strokeDasharray={s.tentative ? '6 5' : undefined} />
              {coverage > 0.55 && <path d={toPath(densityEllipse(s.mean, s.cov, 0.5))} fill={s.color} fillOpacity={0.12} stroke={s.color} strokeOpacity={0.75} strokeWidth={1.3} strokeDasharray={s.tentative ? '6 5' : undefined} />}
            </g>
          ))}
          {series.map((s) => s.shots.map((q, i) => {
            const x = px(q.lateral);
            const y = py(q.carry);
            if (s.excluded[i]) return <path key={q.id} d={`M${x - 4} ${y - 4}l8 8m0 -8l-8 8`} stroke={s.color} strokeWidth={2} strokeOpacity={0.8} />;
            return q.source === 'measured'
              ? <circle key={q.id} cx={x} cy={y} r={4.6} fill={s.color} stroke="#184030" strokeWidth={1.5} />
              : <circle key={q.id} cx={x} cy={y} r={3.9} fill="#184030" fillOpacity={0.6} stroke={s.color} strokeWidth={1.8} />;
          }))}
          {series.map((s) => s.mean && (
            <g key={s.club.id} transform={`translate(${px(s.mean.x)} ${py(s.mean.y)})`}>
              <path d="M-9 0H9M0 -9V9" stroke="#0c2419" strokeWidth={6.5} strokeLinecap="round" />
              <path d="M-9 0H9M0 -9V9" stroke="#fbf8f0" strokeWidth={2.8} strokeLinecap="round" />
            </g>
          ))}
          {series.map((s) => s.mean && (
            <text key={s.club.id} x={px(s.mean.x) + 14} y={py(s.mean.y) - 11} fontSize={14} fontWeight={650} fill="#fbf8f0" stroke="#0c2419" strokeWidth={4} strokeOpacity={0.8} paintOrder="stroke">
              {series.length > 1 ? s.club.shortName : 'Average'}
            </text>
          ))}
          {active && shot && <circle cx={px(shot.lateral)} cy={py(shot.carry)} r={9} fill="none" stroke="#fbf8f0" strokeWidth={2} />}
        </g>
        <g className="tnum" fontSize={12.5} fill="#fbf8f0" fillOpacity={0.78}>
          {view.rings.map((v) => {
            const y = py(fromDisplay(v, units));
            return y > M.top + 6 && y < H - M.bottom - 4 && <text key={v} x={M.left - 9} y={y + 4} textAnchor="end">{v}</text>;
          })}
          {view.lines.map((v) => <text key={v} x={px(fromDisplay(v, units))} y={H - M.bottom + 18} textAnchor="middle">{v === 0 ? '0' : `${Math.abs(v)}${v > 0 ? 'R' : 'L'}`}</text>)}
          <text x={M.left + (W - M.left - M.right) / 2} y={H - 7} textAnchor="middle">Left or right of target, {unitLabel(units)}</text>
          <text transform={`translate(13 ${M.top + (H - M.top - M.bottom) / 2}) rotate(-90)`} textAnchor="middle">Carry, {unitLabel(units)}</text>
        </g>
      </svg>
      {active && shot && (
        <div
          role="status"
          className="pointer-events-none absolute z-10 w-48 rounded-lg bg-paper px-3 py-2.5 text-[13.5px] text-ink shadow-float"
          style={{
            left: `${(px(shot.lateral) / W) * 100}%`, top: `${(py(shot.carry) / H) * 100}%`,
            transform: `translate(${px(shot.lateral) > W * 0.55 ? 'calc(-100% - 14px)' : '14px'}, ${py(shot.carry) > H * 0.6 ? 'calc(-100% + 10px)' : '-10px'})`,
          }}
        >
          <div className="font-semibold">{series[active.s].club.name}</div>
          <div className="figure mt-1 text-[19px]">{formatDistance(shot.carry, units)} <span className="text-[13px] text-ink-2">{unitLabel(units)}</span> <span className="ml-1.5">{formatLateral(shot.lateral, units)}</span></div>
          <div className="mt-1.5 flex items-center gap-2"><SourceBadge source={shot.source} /><span className="text-ink-2">{QUALITY[shot.quality]}</span></div>
          <div className="mt-1.5 text-ink-2">{sessionName(shot.sessionId)}</div>
          {shot.notes && <div className="mt-1 line-clamp-3">{shot.notes}</div>}
          {series[active.s].excluded[active.i] && <div className="mt-1 text-amber-ink">Left out as an outlier</div>}
        </div>
      )}
    </div>
  );
}
