/** CSV export and import of shots. Pure: ids come from the caller, distances are stored in yards. */
import { LIMITS, SHOT_QUALITIES, type Club, type Session, type Shot, type ShotQuality, type ShotSource, type Units } from './types';
import { fromDisplay } from './units';

export const CSV_COLUMNS = ['session', 'date', 'club', 'carry', 'lateral', 'unit', 'quality', 'source', 'notes'] as const;
type Column = (typeof CSV_COLUMNS)[number];

export const CSV_MAX_BYTES = 5 * 1024 * 1024;
export const CSV_MAX_ROWS = 20_000;

const ALIASES: Record<Column, string[]> = {
  session: ['session', 'session name'],
  date: ['date', 'datetime', 'date time', 'time', 'timestamp', 'shot date'],
  club: ['club', 'club name'],
  carry: ['carry', 'carry distance', 'carry dist', 'carry yards'],
  lateral: ['lateral', 'offline', 'side', 'lateral distance', 'side distance', 'deviation'],
  unit: ['unit', 'units'],
  quality: ['quality', 'strike'],
  source: ['source'],
  notes: ['notes', 'note', 'comment', 'comments'],
};
const REQUIRED: Column[] = ['date', 'club', 'carry', 'lateral'];
const SESSION_GAP = 12 * 3_600_000;
const DAY = 24 * 3_600_000;

/** RFC 4180 records. Accepts CRLF, LF or CR and a leading BOM. Throws on an unclosed quote. */
export function parseCsv(text: string): string[][] {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (quoted) throw new Error('A quoted value is never closed.');
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// A leading ' defuses spreadsheet formulas. Values that already look defused get one more, so import is exact.
const escapeText = (v: string): string => (/^'*[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const unescapeText = (v: string): string => (/^'+[=+\-@\t\r]/.test(v) ? v.slice(1) : v);
const quote = (v: string): string => (/[",\r\n]|^\s|\s$/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const toCsv = (rows: string[][]): string => rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';

export function exportCsv(shots: readonly Shot[], clubs: readonly Club[], sessions: readonly Session[]): string {
  const club = new Map(clubs.map((c) => [c.id, c.name]));
  const session = new Map(sessions.map((s) => [s.id, s.name]));
  return toCsv([
    [...CSV_COLUMNS],
    ...shots.map((s) => [
      escapeText(session.get(s.sessionId) ?? ''),
      new Date(s.createdAt).toISOString(),
      escapeText(club.get(s.clubId) ?? 'Unknown club'),
      String(s.carry),
      String(s.lateral),
      'yd',
      s.quality,
      s.source,
      escapeText(s.notes),
    ]),
  ]);
}

export const templateCsv = (): string =>
  toCsv([
    [...CSV_COLUMNS],
    ['Range day', '2026-01-10T17:30:00', '7 Iron', '155', '6', 'yd', 'ok', 'estimated', 'Positive lateral is right, negative is left'],
    ['Range day', '2026-01-10T17:31:00', 'Driver', '238', '12 L', 'yd', 'flush', 'estimated', ''],
  ]);

/** ISO 8601 only. A bare date means midday local time; a time without a zone is local. */
function parseDate(v: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(v);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [1, 2, 3, 4, 5, 6].map((i) => (m[i] === undefined ? undefined : Number(m[i])));
  const check = new Date(Date.UTC(y!, mo! - 1, d!));
  if (check.getUTCMonth() !== mo! - 1 || check.getUTCDate() !== d) return null;
  if (h === undefined) return new Date(y!, mo! - 1, d, 12).getTime();
  if (h > 23 || mi! > 59 || (s ?? 0) > 59) return null;
  const ms = m[7] ? Math.floor(Number(m[7]) * 1000) : 0;
  const zone = m[8];
  if (!zone) return new Date(y!, mo! - 1, d, h, mi, s ?? 0, ms).getTime();
  let offset = 0;
  if (zone.toUpperCase() !== 'Z') {
    const digits = zone.slice(1).replace(':', '');
    const [zh, zm] = [Number(digits.slice(0, 2)), Number(digits.slice(2))];
    if (zh > 14 || zm > 59) return null;
    offset = (zone[0] === '-' ? -1 : 1) * (zh * 60 + zm) * 60_000;
  }
  return Date.UTC(y!, mo! - 1, d, h, mi, s ?? 0, ms) - offset;
}

const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;
const parseNumber = (v: string): number | null => (NUMBER.test(v) ? Number(v) : null);

/** "-12", "12 R", "12L". Positive is right. */
function parseLateral(v: string): number | null {
  const sided = /^(\d+(?:\.\d*)?|\.\d+)\s*([lr])$/i.exec(v);
  if (sided) return Number(sided[1]) * (sided[2].toLowerCase() === 'l' && Number(sided[1]) !== 0 ? -1 : 1);
  return parseNumber(v);
}

const UNIT_WORDS: Record<string, Units> = { yd: 'yards', yds: 'yards', yard: 'yards', yards: 'yards', m: 'meters', meter: 'meters', meters: 'meters', metre: 'meters', metres: 'meters' };

export interface ImportExisting {
  clubs: readonly Club[];
  sessions: readonly Session[];
  shots: readonly Shot[];
}
export interface ImportOptions {
  defaultUnit?: Units;
  defaultSource?: ShotSource;
}
export interface ImportPlan {
  /** Set when nothing in the file can be read. */
  fatal: string | null;
  /** Columns the file does not have, so the golfer has to say what they are. */
  missing: { unit: boolean; source: boolean };
  rejected: { row: number; reason: string }[];
  duplicates: number;
  /** New records only, ready for importBatch. */
  clubs: Club[];
  sessions: Session[];
  shots: Shot[];
  /** Existing sessions whose dates grew to cover the new shots. */
  extended: Session[];
  /** Sessions receiving shots, new or existing. */
  sessionCount: number;
}

interface Row {
  session: string;
  time: number;
  club: string;
  carry: number;
  lateral: number;
  quality: ShotQuality;
  source: ShotSource;
  notes: string;
}

const shotKey = (time: number, clubId: string, carry: number, lateral: number, quality: string, source: string, notes: string) =>
  JSON.stringify([time, clubId, carry.toFixed(3), lateral.toFixed(3), quality, source, notes]);

export function planImport(text: string, options: ImportOptions, existing: ImportExisting, makeId: () => string, now = Date.now()): ImportPlan {
  const plan: ImportPlan = { fatal: null, missing: { unit: false, source: false }, rejected: [], duplicates: 0, clubs: [], sessions: [], shots: [], extended: [], sessionCount: 0 };
  const fail = (fatal: string): ImportPlan => ({ ...plan, fatal });

  if (new TextEncoder().encode(text).length > CSV_MAX_BYTES) return fail('The file is larger than 5 MB.');
  let records: string[][];
  try {
    records = parseCsv(text);
  } catch (e) {
    return fail((e as Error).message);
  }
  const header = records[0]?.map((h) => h.trim().toLowerCase().replace(/[_\s]+/g, ' '));
  if (!header || header.every((h) => !h)) return fail('The file is empty.');

  const at = {} as Partial<Record<Column, number>>;
  for (const col of CSV_COLUMNS) {
    const i = header.findIndex((h) => ALIASES[col].includes(h));
    if (i >= 0) at[col] = i;
  }
  const absent = REQUIRED.filter((c) => at[c] === undefined);
  if (absent.length) return fail(`Missing column${absent.length > 1 ? 's' : ''}: ${absent.join(', ')}. Download the template to see the layout.`);

  const data = records.map((cells, i) => ({ cells, row: i + 1 })).slice(1).filter((r) => r.cells.some((c) => c.trim() !== ''));
  if (!data.length) return fail('The file has a header row but no shots.');
  if (data.length > CSV_MAX_ROWS) return fail(`The file has more than ${CSV_MAX_ROWS.toLocaleString('en-US')} rows.`);

  plan.missing = { unit: at.unit === undefined, source: at.source === undefined };
  if ((plan.missing.unit && !options.defaultUnit) || (plan.missing.source && !options.defaultSource)) return plan;

  const rows: Row[] = [];
  for (const { cells, row } of data) {
    const get = (c: Column) => (at[c] === undefined ? '' : (cells[at[c]!] ?? ''));
    const reject = (reason: string) => plan.rejected.push({ row, reason });

    const club = unescapeText(get('club').trim());
    const session = unescapeText(get('session').trim());
    const notes = unescapeText(get('notes'));
    const time = parseDate(get('date').trim());
    const rawUnit = get('unit').trim().toLowerCase();
    const unit = plan.missing.unit ? options.defaultUnit : UNIT_WORDS[rawUnit];
    const source = plan.missing.source ? options.defaultSource : get('source').trim().toLowerCase();
    const quality = get('quality').trim().toLowerCase() || 'ok';
    const carryRaw = parseNumber(get('carry').trim());
    const lateralRaw = parseLateral(get('lateral').trim());

    if (!club) reject('Club is empty.');
    else if (club.length > LIMITS.maxName) reject(`Club name is longer than ${LIMITS.maxName} characters.`);
    else if (session.length > LIMITS.maxName) reject(`Session name is longer than ${LIMITS.maxName} characters.`);
    else if (time === null) reject('Date is not an ISO 8601 date such as 2026-01-31.');
    else if (time > now + DAY) reject('Date is in the future.'); // A day of slack for time zones.
    else if (!unit) reject(`Unit "${rawUnit}" is not yd or m.`);
    else if (source !== 'measured' && source !== 'estimated') reject('Source must be measured or estimated.');
    else if (!(SHOT_QUALITIES as readonly string[]).includes(quality)) reject('Quality must be flush, ok or mishit.');
    else if (carryRaw === null) reject('Carry is not a number.');
    else if (lateralRaw === null) reject('Lateral is not a number, or a number followed by L or R.');
    else if (notes.length > LIMITS.maxNotes) reject(`Notes are longer than ${LIMITS.maxNotes} characters.`);
    else {
      const carry = fromDisplay(carryRaw, unit);
      const lateral = fromDisplay(lateralRaw, unit) || 0;
      if (!(carry > 0 && carry <= LIMITS.maxCarry + 1e-6)) reject(`Carry must be above 0 and at most ${LIMITS.maxCarry} yards.`);
      else if (!(Math.abs(lateral) <= LIMITS.maxLateral + 1e-6)) reject(`Lateral must be at most ${LIMITS.maxLateral} yards either side.`);
      else rows.push({ session, time, club, carry, lateral, quality: quality as ShotQuality, source, notes });
    }
  }

  // Rows sharing a timestamp (bare dates) are spread by a millisecond each, in file order, so re-importing matches them.
  const seenTimes = new Map<number, number>();
  for (const r of rows) {
    const k = seenTimes.get(r.time) ?? 0;
    seenTimes.set(r.time, k + 1);
    r.time += k;
  }

  const clubByWord = new Map<string, Club>();
  // Names win over short names when the two collide.
  for (const c of existing.clubs) clubByWord.set(c.shortName.trim().toLowerCase(), c);
  for (const c of existing.clubs) clubByWord.set(c.name.trim().toLowerCase(), c);
  let order = Math.max(-1, ...existing.clubs.map((c) => c.order));
  const have = new Set(existing.shots.map((s) => shotKey(s.createdAt, s.clubId, s.carry, s.lateral, s.quality, s.source, s.notes)));

  const fresh: { row: Row; clubId: string }[] = [];
  for (const r of rows) {
    const known = clubByWord.get(r.club.toLowerCase());
    if (known && have.has(shotKey(r.time, known.id, r.carry, r.lateral, r.quality, r.source, r.notes))) {
      plan.duplicates++;
      continue;
    }
    let club = known;
    if (!club) {
      club = { id: makeId(), name: r.club, shortName: r.club.slice(0, 4).trim(), category: 'custom', loft: null, order: ++order, createdAt: r.time };
      plan.clubs.push(club);
      clubByWord.set(r.club.toLowerCase(), club);
    }
    fresh.push({ row: r, clubId: club.id });
  }

  // Same name and no gap over 12 hours = one session.
  fresh.sort((a, b) => a.row.time - b.row.time);
  const open = new Map<string, Session>();
  const used = new Set<string>();
  for (const { row: r, clubId } of fresh) {
    const name = r.session || 'Imported session';
    const key = name.toLowerCase();
    let session = open.get(key);
    if (!session || r.time - (session.endedAt ?? r.time) > SESSION_GAP) {
      session = existing.sessions.find(
        (s) => s.endedAt !== null && s.name.toLowerCase() === key && r.time >= s.startedAt - SESSION_GAP && r.time <= s.endedAt + SESSION_GAP,
      );
      if (session) {
        session = { ...(plan.extended.find((s) => s.id === session!.id) ?? session) };
        plan.extended = [...plan.extended.filter((s) => s.id !== session!.id), session];
      }
      else {
        session = { id: makeId(), name, startedAt: r.time, endedAt: r.time, source: r.source, notes: '' };
        plan.sessions.push(session);
      }
      open.set(key, session);
    }
    session.startedAt = Math.min(session.startedAt, r.time);
    session.endedAt = Math.max(session.endedAt!, r.time);
    used.add(session.id);
    plan.shots.push({
      id: makeId(), sessionId: session.id, clubId, carry: r.carry, lateral: r.lateral,
      quality: r.quality, source: r.source, input: 'csv', notes: r.notes, createdAt: r.time,
    });
  }
  for (const s of plan.sessions) {
    const own = plan.shots.filter((x) => x.sessionId === s.id);
    s.source = own.filter((x) => x.source === 'measured').length * 2 > own.length ? 'measured' : 'estimated';
  }
  plan.sessionCount = used.size;
  return plan;
}
