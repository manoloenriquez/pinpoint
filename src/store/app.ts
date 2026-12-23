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
export interface Batch {
  clubs: Club[];
  sessions: Session[];
  shots: Shot[];
  /** Existing sessions whose dates grew to cover new shots. */
  extended?: Session[];
}
/** The change no longer applies, usually because another tab deleted what it refers to. The message is for the golfer. */
export class Conflict extends Error {}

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
  /**
   * Adds records in one transaction. `build` receives what is stored at that moment, not what this tab last saw, so
   * duplicate and club matching cannot be fooled by another tab.
   */
  importBatch: (build: (stored: Pick<Data, 'clubs' | 'sessions' | 'shots'>) => Batch) => Promise<void>;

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
  // Reads and writes overlap, both here and with other tabs. A snapshot is applied only if no local write began or was
  // running while it was read; otherwise it would erase a change that is already on screen.
  let writes = 0;
  let running = 0;
  let owed = false;

  async function refresh(): Promise<void> {
    for (;;) {
      if (running) {
        owed = true; // The last write to finish will do it.
        return;
      }
      owed = false;
      const before = writes;
      const data = await readAll();
      if (writes === before) return set({ ...data, status: 'ready' });
    }
  }
  const settle = async () => {
    running--;
    if (!owed || running) return;
    try {
      await refresh();
    } catch {
      set({ status: 'error' });
    }
  };

  /**
   * Shows the change at once, then writes it. A failed write reloads from disk, so the screen never claims an unsaved
   * change. A write that finds the stored data differs from this tab's copy returns 'reload'.
   */
  async function commit(optimistic: Partial<Data>, write: () => Promise<unknown>) {
    writes++;
    running++;
    set(optimistic);
    try {
      if ((await write()) === 'reload') owed = true;
      announce();
    } catch (e) {
      if (!(e instanceof Conflict)) console.error('Pinpoint: write failed', e);
      toast(e instanceof Conflict ? e.message : 'That change could not be saved. This browser may be out of storage or in private mode.', 'error');
      owed = true;
      throw e;
    } finally {
      await settle();
    }
  }
  const mergeSettings = async (patch: Partial<Settings>) => {
    const stored = (await db.kv.get('settings'))?.value as Partial<Settings> | undefined;
    await db.kv.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, ...stored, ...patch } });
  };
  /** Swaps in fresh sample holes. Holes the golfer drew are never touched, even ones this tab has not heard of. */
  const restoreSampleHoles = async (samples: Hole[]) => {
    await db.holes.filter((h) => h.isSample).delete();
    await db.holes.bulkPut(samples);
  };
  const needParents = async (s: Pick<Shot, 'clubId' | 'sessionId'>) => {
    if (!(await db.clubs.get(s.clubId))) throw new Conflict('That club was deleted in another tab, so the shot was not saved.');
    if (!(await db.sessions.get(s.sessionId))) throw new Conflict('That session was deleted in another tab, so the shot was not saved.');
  };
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
        await refresh();
      } catch (e) {
        console.error('Pinpoint: could not open storage', e);
        set({ status: 'error' });
      }
    },

    updateSettings: async (patch) => {
      const settings = { ...get().settings, ...patch };
      await commit({ settings }, () => db.transaction('rw', db.kv, () => mergeSettings(patch)));
    },

    loadSample: async () => {
      const now = Date.now();
      const g = demoGolfer(now);
      const samples = demoHoles(now);
      const holes = [...samples, ...get().holes.filter((h) => !h.isSample)].sort(holeOrder);
      const patch: Partial<Settings> = { golferName: 'Sam Calloway', hand: 'right', onboarded: true };
      const settings: Settings = { ...get().settings, ...patch };
      await commit({ ...g, sessions: [...g.sessions].sort(newestFirst), shots: [...g.shots].sort(oldestFirst), holes, settings }, () =>
        db.transaction('rw', all, async () => {
          await Promise.all([db.clubs.clear(), db.sessions.clear(), db.shots.clear()]);
          await Promise.all([db.clubs.bulkPut(g.clubs), db.sessions.bulkPut(g.sessions), db.shots.bulkPut(g.shots)]);
          await restoreSampleHoles(samples);
          await mergeSettings(patch);
          return 'reload';
        }),
      );
    },

    startFresh: async (profile, specs) => {
      const now = Date.now();
      const clubs = specs.map((c, order) => ({ ...c, id: newId(), order, createdAt: now }));
      const samples = demoHoles(now);
      const holes = [...samples, ...get().holes.filter((h) => !h.isSample)].sort(holeOrder);
      const patch: Partial<Settings> = { ...profile, onboarded: true };
      const settings = { ...get().settings, ...patch };
      await commit({ clubs, sessions: [], shots: [], holes, settings }, () =>
        db.transaction('rw', all, async () => {
          await Promise.all([db.clubs.clear(), db.sessions.clear(), db.shots.clear()]);
          await db.clubs.bulkPut(clubs);
          await restoreSampleHoles(samples);
          await mergeSettings(patch);
          return 'reload';
        }),
      );
    },

    addClub: async (c) => {
      const club: Club = { ...c, id: newId(), order: Math.max(-1, ...get().clubs.map((x) => x.order)) + 1, createdAt: Date.now() };
      await commit({ clubs: [...get().clubs, club] }, () => db.clubs.put(club));
      return club;
    },
    updateClub: async (id, patch) => {
      await commit({ clubs: get().clubs.map((c) => (c.id === id ? { ...c, ...patch } : c)).sort(byOrder) }, () =>
        db.transaction('rw', db.clubs, async () => {
          if (!(await db.clubs.get(id))) throw new Conflict('That club was deleted in another tab.');
          await db.clubs.update(id, patch);
        }),
      );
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
      await commit({ clubs }, () =>
        db.transaction('rw', db.clubs, async () => {
          // Only the order is written: whole records from this tab could undo a rename or bring back a deleted club.
          const stored = (await db.clubs.toArray()).sort(byOrder);
          const sorted = [...stored].sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity) || byOrder(a, b));
          for (const [order, c] of sorted.entries()) if (c.order !== order) await db.clubs.update(c.id, { order });
          return 'reload';
        }),
      );
    },

    startSession: async ({ name, source }) => {
      const now = Date.now();
      const session: Session = { id: newId(), name, startedAt: now, endedAt: null, source, notes: '' };
      // Only one session can be open; close any that was left running.
      const closed = get().sessions.filter((s) => s.endedAt === null).map((s) => ({ ...s, endedAt: now }));
      const rest = get().sessions.map((s) => closed.find((c) => c.id === s.id) ?? s);
      await commit({ sessions: [session, ...rest].sort(newestFirst) }, () =>
        db.transaction('rw', db.sessions, async () => {
          // Asked of the database, because another tab may have opened one since.
          const open = await db.sessions.filter((s) => s.endedAt === null).primaryKeys();
          for (const id of open) await db.sessions.update(id, { endedAt: now });
          await db.sessions.add(session);
          return open.length === closed.length ? undefined : 'reload';
        }),
      );
      return session;
    },
    updateSession: async (id, patch) => {
      await commit({ sessions: get().sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)).sort(newestFirst) }, () =>
        db.transaction('rw', db.sessions, async () => {
          if (!(await db.sessions.get(id))) throw new Conflict('That session was deleted in another tab.');
          await db.sessions.update(id, patch);
        }),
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
      // Strictly increasing within a session, so "undo last" is unambiguous for rapid entry.
      const last = get().shots.reduce((t, x) => (x.sessionId === s.sessionId ? Math.max(t, x.createdAt) : t), 0);
      const shot: Shot = { ...s, id: newId(), createdAt: Math.max(Date.now(), last + 1) };
      await commit({ shots: [...get().shots, shot].sort(oldestFirst) }, () =>
        db.transaction('rw', db.clubs, db.sessions, db.shots, async () => {
          await needParents(shot);
          await db.shots.add(shot);
        }),
      );
      return shot;
    },
    updateShot: async (id, patch) => {
      await commit({ shots: get().shots.map((s) => (s.id === id ? { ...s, ...patch } : s)).sort(oldestFirst) }, () =>
        db.transaction('rw', db.clubs, db.sessions, db.shots, async () => {
          const stored = await db.shots.get(id);
          if (!stored) throw new Conflict('That shot was deleted in another tab.');
          await needParents({ ...stored, ...patch });
          await db.shots.update(id, patch);
        }),
      );
    },
    deleteShot: async (id) => {
      await commit({ shots: get().shots.filter((s) => s.id !== id) }, () => db.shots.delete(id));
    },
    importBatch: async (build) => {
      await commit({}, () =>
        db.transaction('rw', db.clubs, db.sessions, db.shots, async () => {
          const [clubs, sessions, shots] = await Promise.all([db.clubs.toArray(), db.sessions.toArray(), db.shots.toArray()]);
          const b = build({ clubs: clubs.sort(byOrder), sessions: sessions.sort(newestFirst), shots: shots.sort(oldestFirst) });
          const knownClubs = new Set([...clubs, ...b.clubs].map((c) => c.id));
          const knownSessions = new Set([...sessions, ...b.sessions].map((x) => x.id));
          if (!b.shots.every((x) => knownClubs.has(x.clubId) && knownSessions.has(x.sessionId))) throw new Conflict('The club or session for that shot no longer exists.');
          await db.clubs.bulkAdd(b.clubs);
          await db.sessions.bulkAdd(b.sessions);
          if (b.extended?.length) await db.sessions.bulkPut(b.extended);
          await db.shots.bulkAdd(b.shots);
          return 'reload';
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
