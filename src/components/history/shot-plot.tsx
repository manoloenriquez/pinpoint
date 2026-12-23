import type { Shot, Units } from '@/lib/types';
import { fromDisplay, toDisplay, unitLabel } from '@/lib/units';

/** Lateral across, carry up, the same scale on both axes. Filled = measured, hollow = estimated. */
export function ShotPlot({ shots, units }: { shots: Shot[]; units: Units }) {
  const carries = shots.map((s) => s.carry);
  const lat = Math.max(20, ...shots.map((s) => Math.abs(s.lateral)));
  const lo = Math.min(...carries);
  const hi = Math.max(...carries);
  const size = Math.max(60, (hi - lo) * 1.2, lat * 2.3);
  const mid = (lo + hi) / 2;
  const top = mid + size / 2;
  const bottom = mid - size / 2;
  const y = (c: number) => top - c;
  const span = toDisplay(size, units);
  const step = span > 160 ? 50 : span > 80 ? 20 : 10;
  const marks = (a: number, b: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(toDisplay(a, units) / step) * step; v <= toDisplay(b, units); v += step) out.push(v);
    return out;
  };
  const u = size / 100;

  return (
    <figure className="min-w-0">
      <svg viewBox={`${-size / 2} 0 ${size} ${size}`} role="img" aria-label={`Plot of ${shots.length} shots by side and carry distance in ${unitLabel(units)}`} className="block aspect-square w-full max-w-[440px] rounded-xl bg-forest-100">
        {marks(bottom + u * 4, top - u * 4).map((v) => (
          <g key={v}>
            <line x1={-size / 2} x2={size / 2} y1={y(fromDisplay(v, units))} y2={y(fromDisplay(v, units))} className="stroke-forest-800/18" strokeWidth={u * 0.25} />
            <text x={-size / 2 + u * 1.5} y={y(fromDisplay(v, units)) - u} fontSize={u * 3.6} className="tnum fill-ink-2">{v}</text>
          </g>
        ))}
        {marks(-size / 2 + u * 10, size / 2 - u * 6).filter((v) => v !== 0).map((v) => (
          <g key={v}>
            <line x1={fromDisplay(v, units)} x2={fromDisplay(v, units)} y1={0} y2={size} className="stroke-forest-800/12" strokeWidth={u * 0.25} />
            <text x={fromDisplay(v, units)} y={size - u * 2} textAnchor="middle" fontSize={u * 3.6} className="tnum fill-ink-2">{`${Math.abs(v)}${v < 0 ? 'L' : 'R'}`}</text>
          </g>
        ))}
        <line x1={0} x2={0} y1={0} y2={size} className="stroke-forest-800/60" strokeWidth={u * 0.35} strokeDasharray={`${u * 2} ${u * 1.4}`} />
        {shots.map((s) => (
          <circle key={s.id} cx={s.lateral} cy={y(s.carry)} r={u * 1.15} strokeWidth={u * 0.45} className={s.source === 'measured' ? 'fill-forest-800 stroke-forest-800' : 'fill-paper stroke-forest-800'} />
        ))}
      </svg>
      <figcaption className="mt-2 text-[13px] text-ink-2">Carry up, side across, at the same scale. Filled dots are measured, hollow are estimated.</figcaption>
    </figure>
  );
}
