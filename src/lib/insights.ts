import { clubStats, type ClubStats } from './stats';
import type { Club, Shot } from './types';

export interface ClubSummary {
  club: Club;
  stats: ClubStats;
}
export const summarise = (clubs: readonly Club[], byClub: ReadonlyMap<string, Shot[]>): ClubSummary[] =>
  clubs.map((club) => ({ club, stats: clubStats(byClub.get(club.id) ?? []) }));

/** The club whose bias costs most: the largest side bias that is distinguishable from noise. */
export function biggestBias(s: readonly ClubSummary[]): ClubSummary | null {
  return s.filter((x) => x.stats.tendency === 'left' || x.stats.tendency === 'right').sort((a, b) => Math.abs(b.stats.meanLateral!) - Math.abs(a.stats.meanLateral!))[0] ?? null;
}

/** Largest distance gap between neighbouring clubs, using clubs with at least 10 shots. */
export function widestGap(s: readonly ClubSummary[]): { long: ClubSummary; short: ClubSummary; gap: number } | null {
  const known = s.filter((x) => x.stats.n >= 10).sort((a, b) => b.stats.meanCarry! - a.stats.meanCarry!);
  let best: { long: ClubSummary; short: ClubSummary; gap: number } | null = null;
  for (let i = 0; i + 1 < known.length; i++) {
    const gap = known[i].stats.meanCarry! - known[i + 1].stats.meanCarry!;
    if (!best || gap > best.gap) best = { long: known[i], short: known[i + 1], gap };
  }
  return best;
}

/** Smallest spread relative to distance, among clubs with at least 20 shots. */
export function steadiest(s: readonly ClubSummary[]): ClubSummary | null {
  const cv = (x: ClubSummary) => x.stats.carrySd! / x.stats.meanCarry!;
  return s.filter((x) => x.stats.n >= 20 && x.stats.carrySd !== null && x.stats.meanCarry! > 0).sort((a, b) => cv(a) - cv(b))[0] ?? null;
}
