'use client';
import { motion } from 'motion/react';
import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Button } from '@/components/ui';
import { LIMITS, type Shot, type Units } from '@/lib/types';
import { fromDisplay, toDisplay } from '@/lib/units';
import { distance, side } from './format';

/** Half the width and half the height of the window, yards. Equal scale on both axes. */
const HALF = 45;
const NUDGE = 20;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Gridlines at round numbers in the golfer's unit. */
function ticks(lo: number, hi: number, units: Units, step: number): { at: number; label: number }[] {
  const out = [];
  for (let v = Math.ceil(toDisplay(lo, units) / step) * step; v <= toDisplay(hi, units); v += step) out.push({ at: fromDisplay(v, units), label: Math.abs(v) });
  return out;
}

/** Yardage-book range in shot space. One tap logs one shot. */
export function RangeGrid({ typical, shots, units, clubName, onLog }: {
  typical: number;
  /** This session's shots with the selected club, oldest first. */
  shots: Shot[];
  units: Units;
  clubName: string;
  onLog: (carry: number, lateral: number) => void;
}) {
  const [shift, setShift] = useState(0);
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  // Fixed when the club is picked: the window must not slide under the thumb as each tap moves the average.
  const [base] = useState(() => Math.round(typical));
  const mid = clamp(base + shift, HALF, LIMITS.maxCarry - HALF);
  const lo = mid - HALF;
  const hi = mid + HALF;
  const sy = (carry: number) => hi - carry;

  const log = (x: number, carry: number) =>
    onLog(clamp(Math.round(carry), 1, LIMITS.maxCarry), clamp(Math.round(x), -LIMITS.maxLateral, LIMITS.maxLateral) || 0);

  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    setAim(null);
    log(p.x, hi - p.y);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    const from = aim ?? { x: 0, y: clamp(base, lo, hi) };
    if (d) {
      e.preventDefault();
      setAim({ x: clamp(from.x + d[0], -HALF, HALF), y: clamp(from.y + d[1], lo, hi) });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      setAim(from);
      log(from.x, from.y);
    }
  };

  const outside = shots.filter((s) => s.carry < lo || s.carry > hi || Math.abs(s.lateral) > HALF).length;

  return (
    <div className="mx-auto w-full max-w-[520px]">
      <svg
        viewBox={`${-HALF} 0 ${HALF * 2} ${HALF * 2}`}
        role="application"
        aria-label={`Range grid for ${clubName}. Tap where the ball landed, or move the aim point with the arrow keys and press Enter.`}
        tabIndex={0}
        onClick={onClick}
        onKeyDown={onKeyDown}
        className="block aspect-square w-full cursor-crosshair touch-manipulation rounded-2xl bg-forest-700 select-none"
      >
        {ticks(lo, hi, units, 10).map((t, i) => (
          <g key={t.label}>
            {i % 2 === 0 && <rect x={-HALF} y={sy(t.at + fromDisplay(10, units))} width={HALF * 2} height={fromDisplay(10, units)} className="fill-white/[0.045]" />}
          </g>
        ))}
        {ticks(-HALF + 6, HALF - 6, units, 10).map((t) => (
          <g key={t.at}>
            {t.at !== 0 && <line x1={t.at} x2={t.at} y1={0} y2={HALF * 2} className="stroke-paper/20" strokeWidth={0.25} />}
            {t.at !== 0 && <text x={t.at} y={HALF * 2 - 1.8} textAnchor="middle" fontSize={3} className="tnum fill-paper/75">{`${t.label}${t.at < 0 ? 'L' : 'R'}`}</text>}
          </g>
        ))}
        <line x1={0} x2={0} y1={0} y2={HALF * 2} className="stroke-paper/80" strokeWidth={0.4} strokeDasharray="2.2 1.6" />
        {/* Arcs of equal distance from the tee, far below the window. */}
        {ticks(lo + 6, hi - 3, units, 10).map((t) => (
          <g key={t.label}>
            <circle cx={0} cy={hi} r={t.at} fill="none" className="stroke-paper/45" strokeWidth={0.3} />
            <text x={1.6} y={sy(t.at) - 1.1} fontSize={3.8} className="figure fill-paper">{t.label}</text>
          </g>
        ))}
        {shots.slice(0, -1).map((s) => (
          <circle key={s.id} cx={s.lateral} cy={sy(s.carry)} r={1.5} strokeWidth={0.55} className={s.source === 'measured' ? 'fill-paper stroke-paper' : 'fill-none stroke-paper'} />
        ))}
        {shots.slice(-1).map((s) => (
          <motion.circle
            key={s.id} cx={s.lateral} cy={sy(s.carry)} strokeWidth={0.8}
            initial={{ r: 5, opacity: 0 }} animate={{ r: 2, opacity: 1 }} transition={{ duration: 0.25, ease: 'easeOut' }}
            className={s.source === 'measured' ? 'fill-sand stroke-sand' : 'fill-forest-700 stroke-sand'}
          />
        ))}
        {aim && (
          <g className="pointer-events-none stroke-sand" strokeWidth={0.45}>
            <circle cx={aim.x} cy={sy(aim.y)} r={2.6} fill="none" />
            <line x1={aim.x - 5} x2={aim.x + 5} y1={sy(aim.y)} y2={sy(aim.y)} />
            <line x1={aim.x} x2={aim.x} y1={sy(aim.y) - 5} y2={sy(aim.y) + 5} />
          </g>
        )}
      </svg>
      <p aria-live="polite" className="sr-only">{aim ? `Aim point ${distance(aim.y, units)}, ${side(aim.x, units)}` : ''}</p>
      <div className="mt-2 flex items-center justify-between gap-3">
        <Button onClick={() => setShift(mid - NUDGE - base)} disabled={mid <= HALF}>Show closer</Button>
        <span className="tnum min-w-0 text-center text-[13px] text-ink-2">
          {distance(lo, units)} to {distance(hi, units)}
          {outside > 0 && `. ${outside} off this view`}
        </span>
        <Button onClick={() => setShift(mid + NUDGE - base)} disabled={mid >= LIMITS.maxCarry - HALF}>Show farther</Button>
      </div>
    </div>
  );
}
