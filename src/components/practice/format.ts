import type { Units } from '@/lib/types';
import { formatDistance, unitLabel } from '@/lib/units';

export const distance = (yards: number | null, units: Units, digits = 0): string => `${formatDistance(yards, units, digits)} ${unitLabel(units)}`;

/** "12 yd right", "4 yd left" or "straight". */
export function side(lateral: number, units: Units): string {
  const n = formatDistance(Math.abs(lateral), units);
  return Number(n) === 0 ? 'straight' : `${n} ${unitLabel(units)} ${lateral > 0 ? 'right' : 'left'}`;
}

export const dayLabel = (t: number): string =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(t);

/** "Tue evening range" */
export function defaultSessionName(now: Date): string {
  const h = now.getHours();
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  return `${new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(now)} ${part} range`;
}
