'use client';
import { create } from 'zustand';
import { newId } from '@/lib/id';
import type { Point } from '@/lib/types';
import { db } from './db';
import { toast } from './toast';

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
  /** Puts a whole plan into play as one change. `start` null means the tee; leave it out to keep the ball where it is. */
  play: (holeId: string, p: { clubId: string; target: Point; start?: Point | null }) => void;
  setTarget: (holeId: string, p: Point) => void;
  /** null returns to the tee. Clears the target so a fresh one is chosen. */
  setStart: (holeId: string, p: Point | null) => void;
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
  play: (id, p) =>
    set((s) => {
      const starts = { ...s.starts };
      if (p.start) starts[id] = p.start;
      else if (p.start === null) delete starts[id];
      return { clubId: p.clubId, starts: p.start === undefined ? s.starts : starts, targets: { ...s.targets, [id]: p.target } };
    }),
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
  pin: (p) => set((s) => ({ pinned: [...s.pinned.filter((x) => x.holeId !== p.holeId), ...s.pinned.filter((x) => x.holeId === p.holeId).slice(-(MAX_PINS - 1)), { ...p, id: newId() }] })),
  unpin: (id) => set((s) => ({ pinned: s.pinned.filter((x) => x.id !== id) })),
}));

// Remember the plan between visits. The first change is written at once, so a reload right after a tap loses nothing;
// the rest of a drag is written at most every 350 ms.
let timer: ReturnType<typeof setTimeout> | undefined;
let dirty = false;
let warned = false;
function save() {
  dirty = false;
  const now = useSim.getState();
  db.kv.put({ key: 'simulator', value: Object.fromEntries(KEYS.map((k) => [k, now[k]])) }).then(
    () => (warned = false),
    (e) => {
      console.error('Pinpoint: could not save the simulator plan', e);
      if (!warned) toast('Your plan could not be saved. It will last until you close this tab.', 'error');
      warned = true;
    },
  );
}
useSim.subscribe((s, prev) => {
  if (!s.ready || !prev.ready || KEYS.every((k) => s[k] === prev[k])) return;
  const moving = KEYS.every((k) => k === 'targets' || k === 'starts' || s[k] === prev[k]);
  if (moving && timer) {
    dirty = true;
    return;
  }
  save();
  if (!moving) return;
  timer = setTimeout(() => {
    timer = undefined;
    if (dirty) save();
  }, 350);
});
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => dirty && save());
