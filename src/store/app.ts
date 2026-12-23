'use client';
import { create } from 'zustand';
import { demoGolfer } from '@/lib/demo/golfer';
import { demoHoles } from '@/lib/demo/holes';
import { newId } from '@/lib/id';
import type { Club, Hole, Session, Settings, Shot, ShotSource } from '@/lib/types';
import { db, DEFAULT_SETTINGS } from './db';
import { toast } from './toast';

interface Data {
  /** Bag order. */
  clubs: Club[];
  /** Newest first. */
  sessions: Session[];
  /** Oldest first. */
  shots: Shot[];
  /** Sample holes first, then by creation time. */
  holes: Hole[];
  settings: Settings;
}
interface AppState extends Data {
  status: 'loading' | 'ready' | 'error';
  hydrate: () => Promise<void>;

  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  /** Replaces clubs, sessions and shots with the sample golfer and restores the sample holes. Your own holes are kept. */
  loadSample: () => Promise<void>;
  /** Empty bag and history, sample holes only. */
  startFresh: (profile: Pick<Settings, 'golferName' | 'hand' | 'units'>, clubs: Omit<Club, 'id' | 'order' | 'createdAt'>[]) => Promise<void>;

  addClub: (c: Omit<Club, 'id' | 'order' | 'createdAt'>) => Promise<Club>;
  updateClub: (id: string, patch: Partial<Omit<Club, 'id'>>) => Promise<void>;
  /** Also deletes the club's shots. */
  deleteClub: (id: string) => Promise<void>;
  /** Every club id, in the new order. */
  reorderClubs: (ids: string[]) => Promise<void>;

  startSession: (s: { name: string; source: ShotSource }) => Promise<Session>;
  updateSession: (id: string, patch: Partial<Omit<Session, 'id'>>) => Promise<void>;
  /** Also deletes the session's shots. */
  deleteSession: (id: string) => Promise<void>;

  addShot: (s: Omit<Shot, 'id' | 'createdAt'>) => Promise<Shot>;
  updateShot: (id: string, patch: Partial<Omit<Shot, 'id'>>) => Promise<void>;
  deleteShot: (id: string) => Promise<void>;
  /** One transaction: all of it lands or none of it does. */
  importBatch: (b: { clubs: Club[]; sessions: Session[]; shots: Shot[] }) => Promise<void>;

  /** Insert or replace. Stamps updatedAt. */
  saveHole: (h: Hole) => Promise<Hole>;
  duplicateHole: (id: string) => Promise<Hole | null>;
  deleteHole: (id: string) => Promise<void>;
}

const byOrder = (a: Club, b: Club) => a.order - b.order;
const newestFirst = (a: Session, b: Session) => b.startedAt - a.startedAt;
const oldestFirst = (a: Shot, b: Shot) => a.createdAt - b.createdAt || a.id.localeCompare(b.id);
const holeOrder = (a: Hole, b: Hole) => Number(b.isSample) - Number(a.isSample) || a.createdAt - b.createdAt;

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('pinpoint');
const announce = () => channel?.postMessage('changed');

async function readAll(): Promise<Data> {
  return db.transaction('r', [db.clubs, db.sessions, db.shots, db.holes, db.kv], async () => {
    const [clubs, sessions, shots, holes, settings] = await Promise.all([
      db.clubs.toArray(),
      db.sessions.toArray(),
      db.shots.toArray(),
      db.holes.toArray(),
      db.kv.get('settings'),
    ]);
    return {
      clubs: clubs.sort(byOrder),
      sessions: sessions.sort(newestFirst),
      shots: shots.sort(oldestFirst),
      holes: holes.sort(holeOrder),
      settings: { ...DEFAULT_SETTINGS, ...((settings?.value as Partial<Settings>) ?? {}) },
    };
  });
}

export const useApp = create<AppState>()((set, get) => {
  /** Shows the change at once, then writes it. A failed write reloads from disk, so the screen never claims an unsaved change. */
  async function commit(optimistic: Partial<Data>, write: () => Promise<unknown>) {
    set(optimistic);
    try {
      await write();
      announce();
    } catch (e) {
      console.error('Pinpoint: write failed', e);
      toast('That change could not be saved. This browser may be out of storage or in private mode.', 'error');
      try {
        set(await readAll());
      } catch {
        set({ status: 'error' });
      }
      throw e;
    }
  }
  const all = [db.clubs, db.sessions, db.shots, db.holes, db.kv];

  return {
    status: 'loading',
    clubs: [],
    sessions: [],
    shots: [],
    holes: [],
    settings: DEFAULT_SETTINGS,

    hydrate: async () => {
      try {
        set({ ...(await readAll()), status: 'ready' });
      } catch (e) {
        console.error('Pinpoint: could not open storage', e);
        set({ status: 'error' });
      }
    },

    updateSettings: async (patch) => {
      const settings = { ...get().settings, ...patch };
      await commit({ settings }, () => db.kv.put({ key: 'settings', value: settings }));
    },

    loadSample: async () => {
      const now = Date.now();
      const g = demoGolfer(now);
      const holes = [...demoHoles(now), ...get().holes.filter((h) => !h.isSample)].sort(holeOrder);
      const settings: Settings = { ...get().settings, golferName: 'Sam Calloway', hand: 'right', onboarded: true };
      await commit({ ...g, sessions: [...g.sessions].sort(newestFirst), shots: [...g.shots].sort(oldestFirst), holes, settings }, () =>
        db.transaction('rw', all, async () => {
          await Promise.all([db.clubs.clear(), db.sessions.clear(), db.shots.clear(), db.holes.clear()]);
          await Promise.all([
            db.clubs.bulkPut(g.clubs),
            db.sessions.bulkPut(g.sessions),
            db.shots.bulkPut(g.shots),
            db.holes.bulkPut(holes),
            db.kv.put({ key: 'settings', value: settings }),
          ]);
        }),
      );
    },

    startFresh: async (profile, specs) => {
      const now = Date.now();
      const clubs = specs.map((c, order) => ({ ...c, id: newId(), order, createdAt: now }));
      const holes = [...demoHoles(now), ...get().holes.filter((h) => !h.isSample)].sort(holeOrder);
      const settings = { ...get().settings, ...profile, onboarded: true };
      await commit({ clubs, sessions: [], shots: [], holes, settings }, () =>
        db.transaction('rw', all, async () => {
          await Promise.all([db.clubs.clear(), db.sessions.clear(), db.shots.clear(), db.holes.clear()]);
          await Promise.all([db.clubs.bulkPut(clubs), db.holes.bulkPut(holes), db.kv.put({ key: 'settings', value: settings })]);
        }),
      );
    },

    addClub: async (c) => {
      const club: Club = { ...c, id: newId(), order: Math.max(-1, ...get().clubs.map((x) => x.order)) + 1, createdAt: Date.now() };
      await commit({ clubs: [...get().clubs, club] }, () => db.clubs.put(club));
      return club;
    },
    updateClub: async (id, patch) => {
      await commit({ clubs: get().clubs.map((c) => (c.id === id ? { ...c, ...patch } : c)).sort(byOrder) }, () => db.clubs.update(id, patch));
    },
    deleteClub: async (id) => {
      await commit({ clubs: get().clubs.filter((c) => c.id !== id), shots: get().shots.filter((s) => s.clubId !== id) }, () =>
        db.transaction('rw', db.clubs, db.shots, async () => {
          await db.shots.where('clubId').equals(id).delete();
          await db.clubs.delete(id);
        }),
      );
    },
    reorderClubs: async (ids) => {
      const at = new Map(ids.map((id, i) => [id, i]));
      const clubs = get().clubs.map((c) => ({ ...c, order: at.get(c.id) ?? c.order })).sort(byOrder);
      await commit({ clubs }, () => db.clubs.bulkPut(clubs));
    },

    startSession: async ({ name, source }) => {
      const now = Date.now();
      const session: Session = { id: newId(), name, startedAt: now, endedAt: null, source, notes: '' };
      // Only one session can be open; close any that was left running.
      const closed = get().sessions.filter((s) => s.endedAt === null).map((s) => ({ ...s, endedAt: now }));
      const rest = get().sessions.map((s) => closed.find((c) => c.id === s.id) ?? s);
      await commit({ sessions: [session, ...rest].sort(newestFirst) }, () => db.sessions.bulkPut([...closed, session]));
      return session;
    },
    updateSession: async (id, patch) => {
      await commit({ sessions: get().sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)).sort(newestFirst) }, () =>
        db.sessions.update(id, patch),
      );
    },
    deleteSession: async (id) => {
      await commit({ sessions: get().sessions.filter((s) => s.id !== id), shots: get().shots.filter((s) => s.sessionId !== id) }, () =>
        db.transaction('rw', db.sessions, db.shots, async () => {
          await db.shots.where('sessionId').equals(id).delete();
          await db.sessions.delete(id);
        }),
      );
    },

    addShot: async (s) => {
      // Strictly increasing timestamps keep "undo last" unambiguous for rapid entry.
      const last = get().shots.at(-1)?.createdAt ?? 0;
      const shot: Shot = { ...s, id: newId(), createdAt: Math.max(Date.now(), last + 1) };
      await commit({ shots: [...get().shots, shot] }, () => db.shots.put(shot));
      return shot;
    },
    updateShot: async (id, patch) => {
      await commit({ shots: get().shots.map((s) => (s.id === id ? { ...s, ...patch } : s)).sort(oldestFirst) }, () => db.shots.update(id, patch));
    },
    deleteShot: async (id) => {
      await commit({ shots: get().shots.filter((s) => s.id !== id) }, () => db.shots.delete(id));
    },
    importBatch: async ({ clubs, sessions, shots }) => {
      await commit(
        {
          clubs: [...get().clubs, ...clubs].sort(byOrder),
          sessions: [...get().sessions, ...sessions].sort(newestFirst),
          shots: [...get().shots, ...shots].sort(oldestFirst),
        },
        () =>
          db.transaction('rw', db.clubs, db.sessions, db.shots, async () => {
            await db.clubs.bulkAdd(clubs);
            await db.sessions.bulkAdd(sessions);
            await db.shots.bulkAdd(shots);
          }),
      );
    },

    saveHole: async (h) => {
      const hole = { ...h, updatedAt: Date.now() };
      await commit({ holes: [...get().holes.filter((x) => x.id !== h.id), hole].sort(holeOrder) }, () => db.holes.put(hole));
      return hole;
    },
    duplicateHole: async (id) => {
      const src = get().holes.find((h) => h.id === id);
      if (!src) return null;
      const now = Date.now();
      const hole: Hole = { ...structuredClone(src), id: newId(), name: `${src.name} copy`.slice(0, 40), isSample: false, createdAt: now, updatedAt: now };
      await commit({ holes: [...get().holes, hole].sort(holeOrder) }, () => db.holes.put(hole));
      return hole;
    },
    deleteHole: async (id) => {
      await commit({ holes: get().holes.filter((h) => h.id !== id) }, () => db.holes.delete(id));
    },
  };
});

if (channel) channel.onmessage = () => void useApp.getState().hydrate();
