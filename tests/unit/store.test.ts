import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planImport } from '@/lib/csv';
import { newId } from '@/lib/id';
import type { Hole, Shot } from '@/lib/types';
import { useApp } from '@/store/app';
import { db } from '@/store/db';

/**
 * "Another tab" is played by writing to the database directly: this store is not told, exactly as when a broadcast
 * has not arrived yet.
 */
const app = () => useApp.getState();
const shot = (over: Partial<Shot> = {}): Omit<Shot, 'id' | 'createdAt'> => ({
  sessionId: app().sessions[0].id, clubId: app().clubs[0].id, carry: 200, lateral: 3, quality: 'ok', source: 'measured', input: 'keypad', notes: '', ...over,
});
const matchesDisk = async () => {
  const byId = <T extends { id: string }>(v: T[]) => [...v].sort((a, b) => a.id.localeCompare(b.id));
  expect(byId(app().clubs)).toEqual(byId(await db.clubs.toArray()));
  expect(byId(app().sessions)).toEqual(byId(await db.sessions.toArray()));
  expect(byId(app().shots)).toEqual(byId(await db.shots.toArray()));
  expect(byId(app().holes)).toEqual(byId(await db.holes.toArray()));
};

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await app().hydrate();
  await app().loadSample();
  vi.restoreAllMocks();
});

describe('sample data', () => {
  it('has at least 10 clubs, 300 shots, several sessions and six holes', () => {
    expect(app().clubs.length).toBeGreaterThanOrEqual(10);
    expect(app().shots.length).toBeGreaterThanOrEqual(300);
    expect(app().sessions.length).toBeGreaterThan(3);
    expect(app().holes.length).toBeGreaterThanOrEqual(6);
  });
  it('resetting keeps every hole the golfer drew, even one this tab has not seen', async () => {
    const mine = (await app().duplicateHole(app().holes[0].id))!;
    const theirs: Hole = { ...mine, id: 'other-tab', name: 'Drawn elsewhere' };
    await db.holes.put(theirs);
    await db.holes.update(app().holes[0].id, { name: 'Vandalised' });
    await app().loadSample();
    expect(app().holes.map((h) => h.id)).toEqual(expect.arrayContaining([mine.id, 'other-tab']));
    expect(app().holes.some((h) => h.name === 'Vandalised')).toBe(false);
    await app().startFresh({ golferName: 'Robin', hand: 'left', units: 'meters' }, []);
    expect(await db.holes.get('other-tab')).toBeTruthy();
    expect(app().shots).toHaveLength(0);
    await matchesDisk();
  });
});

describe('changes that collide with another tab', () => {
  it('refuses a shot for a deleted club or session', async () => {
    await app().startSession({ name: 'Now', source: 'measured' });
    await db.clubs.delete(app().clubs[0].id);
    await expect(app().addShot(shot())).rejects.toThrow(/club was deleted/);
    await matchesDisk();
    await db.sessions.delete(app().sessions[0].id);
    await expect(app().addShot(shot())).rejects.toThrow(/session was deleted/);
    await matchesDisk();
  });
  it('refuses to move a shot to a deleted club', async () => {
    const target = app().clubs[1].id;
    await db.clubs.delete(target);
    await expect(app().updateShot(app().shots[0].id, { clubId: target })).rejects.toThrow(/deleted/);
    await matchesDisk();
  });
  it('reordering neither revives a deleted club nor undoes a rename', async () => {
    const [a, b, c] = app().clubs;
    await db.clubs.delete(a.id);
    await db.clubs.update(b.id, { name: 'Renamed' });
    await app().reorderClubs([c.id, a.id, b.id, ...app().clubs.slice(3).map((x) => x.id)]);
    expect(app().clubs[0].id).toBe(c.id);
    expect(app().clubs[1].name).toBe('Renamed');
    expect(app().clubs.some((x) => x.id === a.id)).toBe(false);
    await matchesDisk();
  });
  it('never leaves two sessions open', async () => {
    await db.sessions.put({ id: 'theirs', name: 'Theirs', startedAt: Date.now() - 1000, endedAt: null, source: 'measured', notes: '' });
    const mine = await app().startSession({ name: 'Mine', source: 'estimated' });
    expect(app().sessions.filter((s) => s.endedAt === null).map((s) => s.id)).toEqual([mine.id]);
    await matchesDisk();
  });
  it('merges settings instead of overwriting them', async () => {
    const stored = (await db.kv.get('settings'))!.value as object;
    await db.kv.put({ key: 'settings', value: { ...stored, units: 'meters' } });
    await app().updateSettings({ risk: 0.9 });
    expect((await db.kv.get('settings'))!.value).toMatchObject({ units: 'meters', risk: 0.9 });
  });
  it('importing the same file twice from stale tabs adds it once', async () => {
    const csv = 'date,club,carry,lateral,unit,source\n2026-03-01,Driver,240,5,yd,measured\n';
    const run = () => app().importBatch((stored) => planImport(csv, {}, stored, newId));
    const before = app().shots.length;
    await Promise.all([run(), run()]);
    expect(app().shots.length).toBe(before + 1);
    await matchesDisk();
  });
});

describe('overlapping reads and writes', () => {
  it('a snapshot read before a write does not erase it', async () => {
    await app().startSession({ name: 'Now', source: 'measured' });
    const reading = app().hydrate();
    const s = await app().addShot(shot());
    await reading;
    expect(app().shots.some((x) => x.id === s.id)).toBe(true);
    await matchesDisk();
  });
  it('a failed write puts the screen back to what is stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(db.holes, 'put').mockRejectedValueOnce(new Error('disk full'));
    const n = app().holes.length;
    await expect(app().duplicateHole(app().holes[0].id)).rejects.toThrow('disk full');
    expect(app().holes).toHaveLength(n);
    await matchesDisk();
  });
  it('keeps rapid shots in order and unaffected by later dates in the log', async () => {
    const s = await app().startSession({ name: 'Now', source: 'measured' });
    await db.shots.update(app().shots.at(-1)!.id, { createdAt: Date.now() + 9e9 });
    await app().hydrate();
    const made: Shot[] = [];
    for (let i = 0; i < 5; i++) made.push(await app().addShot(shot({ sessionId: s.id, carry: 200 + i })));
    expect(made.every((m, i) => i === 0 || m.createdAt > made[i - 1].createdAt)).toBe(true);
    expect(made[4].createdAt).toBeLessThan(Date.now() + 1000);
  });
});
