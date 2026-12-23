'use client';
import { create } from 'zustand';
import { newId } from '@/lib/id';
import type { Point } from '@/lib/types';
import { db } from './db';

export interface PinnedPlan {
  id: string;
  holeId: string;
  clubId: string;
  start: Point;
  target: Point;
}
export interface Overlays {
  shots: boolean;
  ellipses: boolean;
  recorded: boolean;
  markers: boolean;
}
interface Saved {
  holeId: string | null;
  clubId: string | null;
  /** Ball position per hole; absent means the tee. */
  starts: Record<string, Point>;
  targets: Record<string, Point>;
  seed: number;
  overlays: Overlays;
  pinned: PinnedPlan[];
}
interface SimState extends Saved {
  ready: boolean;
  hydrate: () => Promise<void>;
  patch: (p: Partial<Saved>) => void;
  setTarget: (holeId: string, p: Point) => void;
  /** null returns to the tee. Clears the target so a fresh one is chosen. */
  setStart: (holeId: string, p: Point | null) => void;
  clearTarget: (holeId: string) => void;
  pin: (p: Omit<PinnedPlan, 'id'>) => void;
  unpin: (id: string) => void;
}

export const MAX_PINS = 3;
const KEYS = ['holeId', 'clubId', 'starts', 'targets', 'seed', 'overlays', 'pinned'] as const;

export const useSim = create<SimState>()((set, get) => ({
  ready: false,
  holeId: null,
  clubId: null,
  starts: {},
  targets: {},
  seed: 1,
  overlays: { shots: true, ellipses: true, recorded: false, markers: true },
  pinned: [],
  hydrate: async () => {
    if (get().ready) return;
    try {
      const row = await db.kv.get('simulator');
      set({ ...((row?.value as Partial<Saved>) ?? {}), ready: true });
    } catch {
      set({ ready: true }); // Remembering the last plan is a convenience; start clean without it.
    }
  },
  patch: (p) => set(p),
  setTarget: (id, p) => set((s) => ({ targets: { ...s.targets, [id]: p } })),
  setStart: (id, p) =>
    set((s) => {
      const starts = { ...s.starts };
      const targets = { ...s.targets };
      delete targets[id];
      if (p) starts[id] = p;
      else delete starts[id];
      return { starts, targets };
    }),
  clearTarget: (id) =>
    set((s) => {
      const targets = { ...s.targets };
      delete targets[id];
      return { targets };
    }),
  pin: (p) => set((s) => ({ pinned: [...s.pinned.filter((x) => x.holeId !== p.holeId), ...s.pinned.filter((x) => x.holeId === p.holeId).slice(-(MAX_PINS - 1)), { ...p, id: newId() }] })),
  unpin: (id) => set((s) => ({ pinned: s.pinned.filter((x) => x.id !== id) })),
}));

// Remember the plan between visits, without a write per drag frame.
let timer: ReturnType<typeof setTimeout> | undefined;
useSim.subscribe((s, prev) => {
  if (!s.ready || !prev.ready || KEYS.every((k) => s[k] === prev[k])) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const now = useSim.getState();
    const value = Object.fromEntries(KEYS.map((k) => [k, now[k]]));
    db.kv.put({ key: 'simulator', value }).catch(() => {});
  }, 350);
});
