import { createRng, hashSeed, normalPair } from '../rng';
import type { Club, ClubCategory, Session, Shot, ShotQuality, ShotSource } from '../types';

interface ClubSpec {
  id: string;
  name: string;
  short: string;
  category: ClubCategory;
  loft: number;
  shots: number;
  carry: number;
  carrySd: number;
  /** Mean lateral, yards, + right. */
  bias: number;
  lateralSd: number;
  /** Correlation between lateral and carry: negative = shots that leak right also come up short. */
  rho: number;
}

// A fictional right-handed mid-handicapper: long enough, fades the driver, tidy mid-irons, steers wedges a touch left.
const BAG: ClubSpec[] = [
  { id: 'demo-d', name: 'Driver', short: 'D', category: 'driver', loft: 10.5, shots: 58, carry: 241, carrySd: 12, bias: 13, lateralSd: 17, rho: -0.45 },
  { id: 'demo-3w', name: '3 Wood', short: '3W', category: 'wood', loft: 15, shots: 34, carry: 220, carrySd: 11, bias: 5, lateralSd: 13.5, rho: -0.35 },
  { id: 'demo-5w', name: '5 Wood', short: '5W', category: 'wood', loft: 18, shots: 15, carry: 207, carrySd: 10, bias: 3, lateralSd: 12, rho: -0.2 },
  { id: 'demo-4h', name: '4 Hybrid', short: '4H', category: 'hybrid', loft: 22, shots: 30, carry: 194, carrySd: 8.5, bias: -5, lateralSd: 10.5, rho: 0.2 },
  { id: 'demo-5i', name: '5 Iron', short: '5i', category: 'iron', loft: 25, shots: 24, carry: 180, carrySd: 9.5, bias: 3.5, lateralSd: 10.5, rho: -0.3 },
  { id: 'demo-6i', name: '6 Iron', short: '6i', category: 'iron', loft: 28, shots: 26, carry: 169, carrySd: 7.5, bias: 1.5, lateralSd: 8.5, rho: -0.2 },
  { id: 'demo-7i', name: '7 Iron', short: '7i', category: 'iron', loft: 32, shots: 52, carry: 157, carrySd: 6, bias: 0.4, lateralSd: 7, rho: -0.1 },
  { id: 'demo-8i', name: '8 Iron', short: '8i', category: 'iron', loft: 36, shots: 32, carry: 145, carrySd: 5.5, bias: -0.6, lateralSd: 6.2, rho: 0 },
  { id: 'demo-9i', name: '9 Iron', short: '9i', category: 'iron', loft: 41, shots: 28, carry: 132, carrySd: 5, bias: -1, lateralSd: 5.4, rho: 0.1 },
  { id: 'demo-pw', name: 'Pitching Wedge', short: 'PW', category: 'wedge', loft: 46, shots: 32, carry: 119, carrySd: 4.6, bias: -2, lateralSd: 4.8, rho: 0.15 },
  { id: 'demo-50', name: 'Gap Wedge', short: '50°', category: 'wedge', loft: 50, shots: 22, carry: 105, carrySd: 4.8, bias: -2.2, lateralSd: 4.4, rho: 0.1 },
  { id: 'demo-54', name: 'Sand Wedge', short: '54°', category: 'wedge', loft: 54, shots: 27, carry: 91, carrySd: 5.2, bias: -1.5, lateralSd: 4.2, rho: 0 },
  // Deliberately thin, so the sample-size warnings have something real to warn about.
  { id: 'demo-58', name: 'Lob Wedge', short: '58°', category: 'wedge', loft: 58, shots: 7, carry: 74, carrySd: 6.5, bias: 1, lateralSd: 4.6, rho: 0 },
];

const SESSIONS: { id: string; name: string; daysAgo: number; source: ShotSource; weight: number; notes: string }[] = [
  { id: 'demo-s1', name: 'Season baseline', daysAgo: 74, source: 'measured', weight: 1.5, notes: 'Full bag on the launch monitor.' },
  { id: 'demo-s2', name: 'Evening range', daysAgo: 63, source: 'estimated', weight: 0.7, notes: '' },
  { id: 'demo-s3', name: 'Driver work', daysAgo: 52, source: 'measured', weight: 1.1, notes: 'Everything starts straight and drifts right.' },
  { id: 'demo-s4', name: 'Lunch bucket', daysAgo: 41, source: 'estimated', weight: 0.7, notes: '' },
  { id: 'demo-s5', name: 'Iron gapping', daysAgo: 30, source: 'measured', weight: 1.2, notes: 'Checked the 7 iron against the 8.' },
  { id: 'demo-s6', name: 'Windy range day', daysAgo: 19, source: 'estimated', weight: 0.7, notes: 'Into a breeze all session.' },
  { id: 'demo-s7', name: 'Indoor studio', daysAgo: 9, source: 'measured', weight: 1.2, notes: '' },
  { id: 'demo-s8', name: 'Pre-round tune-up', daysAgo: 2, source: 'measured', weight: 0.9, notes: 'Driver a little tighter this week.' },
];

const DAY = 86_400_000;

export interface DemoGolfer {
  clubs: Club[];
  sessions: Session[];
  shots: Shot[];
}

/** Deterministic apart from dates, which are laid out backwards from `now`. */
export function demoGolfer(now: number): DemoGolfer {
  const clubs: Club[] = BAG.map((c, order) => ({
    id: c.id, name: c.name, shortName: c.short, category: c.category, loft: c.loft, order, createdAt: now - 80 * DAY,
  }));
  const sessions: Session[] = [];
  const shots: Shot[] = [];
  const total = SESSIONS.reduce((s, x) => s + x.weight, 0);
  const given = new Map<string, number>();
  let weightSoFar = 0;

  SESSIONS.forEach((s, si) => {
    weightSoFar += s.weight;
    const startedAt = now - s.daysAgo * DAY - 2 * 3_600_000;
    let clock = startedAt;
    // Warm up with wedges, finish with the driver.
    for (const c of [...BAG].reverse()) {
      const target = Math.round((c.shots * weightSoFar) / total);
      const from = given.get(c.id) ?? 0;
      const rng = createRng(hashSeed('golfer', c.id, s.id));
      for (let i = from; i < target; i++) {
        const [z1, z2] = normalPair(rng);
        const mishit = rng() < (c.category === 'wedge' ? 0.04 : 0.07);
        const improving = c.category === 'driver' && si >= 6 ? 0.82 : 1;
        const wind = s.id === 'demo-s6' ? 0.965 : 1;
        let lateral = c.bias * improving + c.lateralSd * improving * z1;
        let carry = (c.carry + c.carrySd * (c.rho * z1 + Math.sqrt(1 - c.rho ** 2) * z2)) * wind;
        if (mishit) {
          carry *= 0.72 + rng() * 0.16;
          lateral *= 1.35;
        }
        const step = s.source === 'estimated' ? 5 : 0.1;
        const q = Math.abs(z1) + Math.abs(z2);
        const quality: ShotQuality = mishit ? 'mishit' : q < 1.1 ? 'flush' : 'ok';
        clock += 35_000 + rng() * 25_000;
        shots.push({
          id: `demo-${c.id.slice(5)}-${i}`,
          sessionId: s.id,
          clubId: c.id,
          carry: Math.round(Math.round(Math.max(20, carry) / step) * step * 10) / 10,
          lateral: Math.round(Math.round(lateral / step) * step * 10) / 10,
          quality,
          source: s.source,
          input: 'sample',
          notes: '',
          createdAt: Math.round(clock),
        });
      }
      given.set(c.id, Math.max(from, target));
    }
    sessions.push({ id: s.id, name: s.name, startedAt, endedAt: Math.round(clock) + 60_000, source: s.source, notes: s.notes });
  });
  return { clubs, sessions, shots };
}
