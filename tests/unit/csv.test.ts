import { describe, expect, it } from 'vitest';
import { CSV_MAX_BYTES, CSV_MAX_ROWS, exportCsv, parseCsv, planImport, templateCsv, type ImportExisting } from '@/lib/csv';
import type { Club, Session, Shot } from '@/lib/types';

const empty: ImportExisting = { clubs: [], sessions: [], shots: [] };
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const plan = (text: string, existing: ImportExisting = empty, options = {}) => planImport(text, options, existing, ids());

const club: Club = { id: 'c1', name: '7 Iron', shortName: '7i', category: 'iron', loft: 32, order: 0, createdAt: 0 };
const session: Session = { id: 's1', name: 'Range, "evening"', startedAt: Date.UTC(2026, 0, 5, 18), endedAt: Date.UTC(2026, 0, 5, 19), source: 'estimated', notes: '' };
const shot = (patch: Partial<Shot> = {}): Shot => ({
  id: 'x1', sessionId: 's1', clubId: 'c1', carry: 156.5, lateral: -7.25, quality: 'flush', source: 'measured', input: 'keypad', notes: '', createdAt: Date.UTC(2026, 0, 5, 18, 1, 2, 3), ...patch,
});
const HEAD = 'session,date,club,carry,lateral,unit,quality,source,notes';
const line = (over: Partial<Record<string, string>> = {}) => {
  const v = { session: 'A', date: '2026-01-05', club: '7i', carry: '150', lateral: '3', unit: 'yd', quality: 'ok', source: 'estimated', notes: '', ...over };
  return Object.values(v).join(',');
};

describe('parseCsv', () => {
  it('handles BOM, CRLF, LF, quotes and quoted newlines', () => {
    expect(parseCsv('\ufeffa,b\r\n"x,y","he said ""hi""\r\nbye"\nc,\n')).toEqual([['a', 'b'], ['x,y', 'he said "hi"\r\nbye'], ['c', '']]);
  });
  it('rejects an unclosed quote', () => {
    expect(plan('a,b\n"oops').fatal).toMatch(/never closed/);
  });
});

describe('round trip', () => {
  const notes = ['=1+1', "'=quoted already", '+5', '-5', '@SUM(A1)', '\tindented', 'two\r\nlines', 'a "quote", and comma', '  padded  ', "'plain"];
  const shots = notes.map((n, i) => shot({ id: `x${i}`, notes: n, createdAt: shot().createdAt + i * 1000 }));
  const csv = exportCsv(shots, [club], [session]);

  it('restores every field exactly into an empty log', () => {
    const p = plan(csv);
    expect(p.rejected).toEqual([]);
    expect(p.clubs).toHaveLength(1);
    expect(p.sessions).toHaveLength(1);
    expect(p.sessions[0].name).toBe(session.name);
    const pick = (s: Shot) => [s.carry, s.lateral, s.quality, s.source, s.notes, s.createdAt];
    expect(p.shots.map(pick)).toEqual(shots.map(pick));
  });
  it('defuses formulas in text cells but keeps signed numbers numeric', () => {
    const cells = parseCsv(csv).slice(1);
    for (const r of cells) expect(r[8]).not.toMatch(/^[=+\-@\t\r]/);
    expect(cells[0][4]).toBe('-7.25');
    const nasty = exportCsv([shot()], [{ ...club, name: '=HYPERLINK("x")' }], [{ ...session, name: '@name' }]);
    const [row] = parseCsv(nasty).slice(1);
    expect(row[0]).toBe("'@name");
    expect(row[2]).toBe(`'=HYPERLINK("x")`);
    expect(plan(nasty).clubs[0].name).toBe('=HYPERLINK("x")');
  });
  it('skips everything as duplicates against the same data', () => {
    const p = plan(csv, { clubs: [club], sessions: [session], shots });
    expect(p.duplicates).toBe(shots.length);
    expect(p.shots).toHaveLength(0);
    expect(p.sessions).toHaveLength(0);
  });
  it('rejects impossible time zones and dates in the future', () => {
    const now = Date.UTC(2026, 5, 1);
    const at = (date: string) => planImport(`${HEAD}\n${line({ date })}`, {}, empty, ids(), now);
    expect(at('2026-01-01T12:00+99:99').rejected).toHaveLength(1);
    expect(at('2026-01-01T12:00+05:75').rejected).toHaveLength(1);
    expect(at('2026-01-01T12:00+05:30').shots[0].createdAt).toBe(Date.UTC(2026, 0, 1, 6, 30));
    expect(at('2099-01-01').rejected[0].reason).toMatch(/future/);
  });
  it('stretches an existing session to cover shots added to it', () => {
    const later = Date.UTC(2026, 0, 5, 21);
    const p = planImport(`${HEAD}\n"${session.name.replaceAll('"', '""')}",${new Date(later).toISOString()},7i,150,3,yd,ok,measured,`, {}, { clubs: [club], sessions: [session], shots: [] }, ids());
    expect(p.sessions).toHaveLength(0);
    expect(p.extended).toEqual([{ ...session, endedAt: later }]);
    expect(p.shots[0].sessionId).toBe('s1');
  });
  it('puts a missing shot back into its existing session', () => {
    const p = plan(csv, { clubs: [club], sessions: [session], shots: shots.slice(1) });
    expect(p.shots).toHaveLength(1);
    expect(p.shots[0].sessionId).toBe('s1');
    expect(p.sessions).toHaveLength(0);
    expect(p.sessionCount).toBe(1);
  });
  it('treats a re-imported bare-date file as duplicates, keeping identical rows apart', () => {
    const text = [HEAD, line(), line()].join('\n');
    const first = plan(text, { ...empty, clubs: [club] });
    expect(first.shots).toHaveLength(2);
    const again = plan(text, { clubs: [club], sessions: first.sessions, shots: first.shots });
    expect(again.duplicates).toBe(2);
  });
});

describe('units, sides and columns', () => {
  it('converts metres per row and reads sided lateral', () => {
    const p = plan([HEAD, line({ unit: 'm', carry: '91.44', lateral: '9.144 L' }), line({ unit: 'yards', lateral: '12R' })].join('\r\n'));
    expect(p.shots[0].carry).toBeCloseTo(100, 8);
    expect(p.shots[0].lateral).toBeCloseTo(-10, 8);
    expect(p.shots[1].lateral).toBe(12);
  });
  it('accepts header aliases in any case', () => {
    const p = plan('Date,CLUB,Carry Distance,Offline,Units,Source\n2026-01-05,7i,150,-4,yd,Measured');
    expect(p.fatal).toBeNull();
    expect(p.shots[0]).toMatchObject({ carry: 150, lateral: -4, source: 'measured', quality: 'ok' });
  });
  it('asks for unit and source when the columns are missing, then applies them', () => {
    const text = 'date,club,carry,lateral\n2026-01-05,7i,100,0';
    const ask = plan(text);
    expect(ask.missing).toEqual({ unit: true, source: true });
    expect(ask.shots).toHaveLength(0);
    const p = plan(text, empty, { defaultUnit: 'meters', defaultSource: 'measured' });
    expect(p.shots[0].carry).toBeCloseTo(109.361, 3);
    expect(p.shots[0].source).toBe('measured');
  });
  it('reports missing required columns', () => {
    expect(plan('club,carry\n7i,150').fatal).toBe('Missing columns: date, lateral. Download the template to see the layout.');
  });
});

describe('clubs and sessions', () => {
  it('matches clubs by name or short name without case, and creates custom ones once', () => {
    const p = plan([HEAD, line({ club: '7 IRON' }), line({ club: '7I' }), line({ club: 'Chipper' }), line({ club: 'chipper' })].join('\n'), { ...empty, clubs: [club] });
    expect(p.clubs).toEqual([expect.objectContaining({ name: 'Chipper', shortName: 'Chip', category: 'custom', order: 1 })]);
    expect(p.shots.filter((s) => s.clubId === 'c1')).toHaveLength(2);
  });
  it('splits one session name across days', () => {
    const p = plan([HEAD, line(), line({ date: '2026-01-09' })].join('\n'));
    expect(p.sessions).toHaveLength(2);
    expect(p.sessions.every((s) => s.endedAt !== null)).toBe(true);
  });
});

describe('bad input', () => {
  it('reports the row and reason, and keeps the valid rows', () => {
    const bad = [
      line({ date: '05/01/2026' }), line({ date: '2026-02-30' }), line({ carry: '0' }), line({ carry: '900' }), line({ carry: 'far' }),
      line({ lateral: '250' }), line({ lateral: '-3 R' }), line({ unit: 'ft' }), line({ source: 'guess' }), line({ quality: 'great' }), line({ club: '' }),
    ];
    const p = plan([HEAD, ...bad, line()].join('\n'));
    expect(p.rejected.map((r) => r.row)).toEqual(bad.map((_, i) => i + 2));
    expect(p.rejected.every((r) => r.reason.length > 0)).toBe(true);
    expect(p.shots).toHaveLength(1);
  });
  it('creates no club or session for rejected rows', () => {
    const p = plan([HEAD, line({ club: 'Ghost', carry: 'x' })].join('\n'));
    expect([p.clubs, p.sessions, p.shots]).toEqual([[], [], []]);
  });
  it('rejects empty, header-only and oversized files', () => {
    expect(plan('').fatal).toBe('The file is empty.');
    expect(plan(HEAD + '\n\n').fatal).toMatch(/no shots/);
    expect(plan('x'.repeat(CSV_MAX_BYTES + 1)).fatal).toMatch(/5 MB/);
    expect(plan([HEAD, ...Array(CSV_MAX_ROWS + 1).fill(line())].join('\n')).fatal).toMatch(/20,000/);
  });
  it('offers a template that imports cleanly', () => {
    const p = plan(templateCsv());
    expect(p.rejected).toEqual([]);
    expect(p.shots).toHaveLength(2);
  });
});
