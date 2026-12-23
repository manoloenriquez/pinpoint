'use client';
import { Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button, cx, EmptyState, Field, Input, Page, Panel, Segmented, SourceBadge } from '@/components/ui';
import { CsvImportButton } from '@/components/history/csv-import';
import { mean } from '@/lib/stats';
import { LIMITS, type ClubCategory, type Session, type Shot, type ShotSource } from '@/lib/types';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';
import { defaultSessionName, distance, side } from './format';
import { NumbersEntry, type NumberShot } from './numbers-entry';
import { RangeGrid } from './range-grid';
import { SessionReview } from './session-review';
import { ShotTable } from './shot-table';

export { ShotEditor } from './shot-editor';

const TYPICAL: Record<ClubCategory, number> = { driver: 230, wood: 210, hybrid: 190, iron: 150, wedge: 90, custom: 150 };
const SOURCE_HELP: Record<ShotSource, string> = {
  estimated: 'You judge where each ball lands. Expect rounding of several yards.',
  measured: 'You copy the numbers from a launch monitor or another device.',
};

function StartSession() {
  const startSession = useApp((s) => s.startSession);
  const [name, setName] = useState(() => defaultSessionName(new Date()));
  const [source, setSource] = useState<ShotSource>('estimated');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Page title="Practice" intro="Start a session, then log each ball as you hit it.">
      <Panel className="max-w-xl p-5 sm:p-7">
        <form
          method="post"
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setError('Give the session a name.');
            setBusy(true);
            startSession({ name: name.trim(), source }).catch(() => setBusy(false));
          }}
        >
          <Field label="Session name" error={error}>
            {(p) => <Input {...p} maxLength={LIMITS.maxName} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} />}
          </Field>
          <div>
            <div className="mb-1.5 text-[13.5px] font-medium">Where the numbers come from</div>
            <Segmented label="Shot source" value={source} onChange={setSource} options={[{ value: 'estimated', label: 'Estimated by eye' }, { value: 'measured', label: 'Launch monitor' }]} className="[&_label]:min-h-12" />
            <p className="mt-2 text-[13.5px] text-ink-2">{SOURCE_HELP[source]}</p>
          </div>
          <Button type="submit" variant="primary" size="lg" disabled={busy}>Start session</Button>
        </form>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5">
          <p className="text-[14px] text-ink-2">Already have shots in a file?</p>
          <CsvImportButton />
        </div>
      </Panel>
    </Page>
  );
}

function ActiveSession({ session }: { session: Session }) {
  const units = useApp((s) => s.settings.units);
  const clubs = useApp((s) => s.clubs);
  const shots = useApp((s) => s.shots);
  const addShot = useApp((s) => s.addShot);
  const mine = useMemo(() => shots.filter((s) => s.sessionId === session.id), [shots, session.id]);
  const [picked, setPicked] = useState<string | null>(null);
  const [mode, setMode] = useState<'grid' | 'numbers'>(session.source === 'measured' ? 'numbers' : 'grid');
  const [reviewing, setReviewing] = useState(false);

  // After a reload the picker returns to the club you were hitting.
  const club = clubs.find((c) => c.id === picked) ?? clubs.find((c) => c.id === mine.at(-1)?.clubId) ?? clubs[0];
  const all = shots.filter((s) => s.clubId === club.id);
  const typical = mean(all.map((s) => s.carry));
  const last = mine.at(-1);
  const nameOf = (id: string) => clubs.find((c) => c.id === id)?.name ?? 'Unknown club';

  const log = (s: NumberShot, source: ShotSource, input: Shot['input']) =>
    addShot({ ...s, sessionId: session.id, clubId: club.id, source, input }).then(() => {});

  const undo = () => {
    if (!last) return;
    useApp.getState().deleteShot(last.id).then(() => toast(`Removed ${nameOf(last.clubId)}, ${distance(last.carry, units)}`)).catch(() => {});
  };

  const summary = clubs
    .map((c) => {
      const own = mine.filter((s) => s.clubId === c.id);
      return { club: c, n: own.length, carry: mean(own.map((s) => s.carry)) };
    })
    .filter((r) => r.n);

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-5 pb-10 sm:px-8 lg:px-12 lg:pt-10">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="display text-[26px] break-words sm:text-[38px]">{session.name}</h1>
          <p className="tnum mt-1 flex flex-wrap items-center gap-2 text-[14px] text-ink-2">
            <SourceBadge source={session.source} />
            <span>{mine.length} {mine.length === 1 ? 'shot' : 'shots'} in this session</span>
          </p>
        </div>
        <Button onClick={() => setReviewing(true)}>Finish session</Button>
      </header>

      <fieldset className="-mx-4 mb-3 min-w-0 sm:mx-0">
        <legend className="sr-only">Club</legend>
        <div className="flex gap-2 overflow-x-auto px-4 py-1 sm:px-1">
          {clubs.map((c) => {
            const on = c.id === club.id;
            const n = mine.filter((s) => s.clubId === c.id).length;
            return (
              <label key={c.id} className={cx('relative flex h-14 min-w-14 shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl px-3 ring-1 ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-lake', on ? 'bg-forest-800 text-paper ring-forest-800' : 'bg-paper ring-rule')}>
                <input
                  type="radio" name="club" className="sr-only" checked={on} aria-label={c.name}
                  onChange={() => setPicked(c.id)}
                  ref={on ? (el) => { el?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } : undefined}
                />
                <span className="figure text-[21px]">{c.shortName}</span>
                <span className={cx('tnum mt-1 text-[11.5px]', on ? 'text-paper/75' : 'text-ink-2')}>{n || ' '}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)] lg:gap-12">
        <div className="min-w-0">
          <Segmented label="Entry mode" value={mode} onChange={setMode} options={[{ value: 'grid', label: 'Tap target' }, { value: 'numbers', label: 'Numbers' }]} className="mb-3 [&_label]:min-h-11" />
          {mode === 'grid' ? (
            <>
              <RangeGrid
                key={club.id}
                typical={typical ?? TYPICAL[club.category]}
                shots={mine.filter((s) => s.clubId === club.id)}
                units={units}
                clubName={club.name}
                onLog={(carry, lateral) => void log({ carry, lateral, quality: 'ok', notes: '' }, 'estimated', 'grid').catch(() => {})}
              />
              <p className="mt-2 text-[13px] text-ink-2">One tap logs one {club.name} shot, marked as estimated.</p>
            </>
          ) : (
            <NumbersEntry
              key={`${club.id}-${units}`}
              prefill={all.at(-1)?.carry ?? null}
              fallback={TYPICAL[club.category]}
              units={units}
              onLog={(s) => log(s, session.source, 'keypad')}
            />
          )}
          <div className="mt-3 flex min-h-14 items-center justify-between gap-3 rounded-xl bg-paper px-4 py-2 ring-1 ring-rule ring-inset">
            <p aria-live="polite" className="tnum min-w-0 text-[14px]">
              {last ? `Last: ${nameOf(last.clubId)}, ${distance(last.carry, units)}, ${side(last.lateral, units)}` : 'No shots yet. Your last one shows here.'}
            </p>
            <Button onClick={undo} disabled={!last}><Undo2 size={17} aria-hidden />Undo last shot</Button>
          </div>
        </div>

        <div className="min-w-0">
          {summary.length > 0 && (
            <section aria-label="Session summary" className="mb-7">
              <h2 className="display mb-2 text-[24px]">So far</h2>
              <ul className="flex flex-col divide-y divide-rule/70">
                {summary.map((r) => (
                  <li key={r.club.id} className="tnum flex items-baseline gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{r.club.name}</span>
                    <span className="text-[13.5px] text-ink-2">{r.n} {r.n === 1 ? 'shot' : 'shots'}</span>
                    <span className="w-24 text-right text-[13.5px] text-ink-2">average <span className="figure text-[19px] text-ink">{distance(r.carry, units).split(' ')[0]}</span></span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <h2 className="display mb-2 text-[24px]">Shots</h2>
          {mine.length ? <ShotTable shots={[...mine].reverse()} caption="Shots in this session, newest first" /> : <p className="text-ink-2">Nothing logged yet.</p>}
        </div>
      </div>

      <SessionReview open={reviewing} session={session} shots={mine} onClose={() => setReviewing(false)} />
    </div>
  );
}

export function PracticeView() {
  const session = useApp((s) => s.sessions.find((x) => x.endedAt === null));
  const hasClubs = useApp((s) => s.clubs.length > 0);
  if (!hasClubs)
    return (
      <Page title="Practice">
        <EmptyState
          title="Your bag is empty"
          body="Add a club before you log shots, or import a file that names your clubs."
          action={
            <>
              <Link href="/bag" className="inline-flex h-11 items-center rounded-lg bg-forest-800 px-4 font-medium text-paper">Set up my bag</Link>
              <CsvImportButton />
            </>
          }
        />
      </Page>
    );
  return session ? <ActiveSession key={session.id} session={session} /> : <StartSession />;
}
