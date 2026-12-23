import type { Units } from './types';

export const METERS_PER_YARD = 0.9144;

export const toDisplay = (yards: number, units: Units): number => (units === 'meters' ? yards * METERS_PER_YARD : yards);
export const fromDisplay = (value: number, units: Units): number => (units === 'meters' ? value / METERS_PER_YARD : value);
export const unitLabel = (units: Units): string => (units === 'meters' ? 'm' : 'yd');

/** Number only, in display units. Never prints "-0". */
export function formatDistance(yards: number | null | undefined, units: Units, digits = 0): string {
  if (yards == null || !Number.isFinite(yards)) return '–';
  const s = toDisplay(yards, units).toFixed(digits);
  return Number(s) === 0 ? (0).toFixed(digits) : s;
}

/** "12 R", "4 L" or "0". */
export function formatLateral(yards: number | null | undefined, units: Units, digits = 0): string {
  if (yards == null || !Number.isFinite(yards)) return '–';
  const s = formatDistance(Math.abs(yards), units, digits);
  return Number(s) === 0 ? s : `${s} ${yards > 0 ? 'R' : 'L'}`;
}

export const formatPercent = (p: number, digits = 0): string =>
  p > 0 && p < 0.005 && digits === 0 ? '<1%' : `${(p * 100).toFixed(digits)}%`;
