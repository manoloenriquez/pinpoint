'use client';
import { useMemo } from 'react';
import { outlierFlags, type Deviate } from '@/lib/stats';
import type { Shot } from '@/lib/types';
import { useApp } from './app';

/** Shots grouped by club, each group oldest first. Stable until shots change. */
export function useShotsByClub(): Map<string, Shot[]> {
  const shots = useApp((s) => s.shots);
  return useMemo(() => {
    const m = new Map<string, Shot[]>();
    for (const s of shots) {
      const list = m.get(s.clubId);
      if (list) list.push(s);
      else m.set(s.clubId, [s]);
    }
    return m;
  }, [shots]);
}

export const toDeviates = (shots: readonly Shot[]): Deviate[] => shots.map((s) => ({ x: s.lateral, y: s.carry }));

/** Shots a simulation should use. Filtering returns a copy; stored observations are untouched. */
export function usableDeviates(shots: readonly Shot[], excludeOutliers: boolean): Deviate[] {
  const d = toDeviates(shots);
  if (!excludeOutliers) return d;
  const flags = outlierFlags(d);
  return d.filter((_, i) => !flags[i]);
}
