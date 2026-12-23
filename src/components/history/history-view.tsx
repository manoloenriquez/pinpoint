'use client';
import { ChevronLeft, Download, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button, ConfirmDialog, cx, Dialog, EmptyState, Field, Input, Page, Select, Textarea } from '@/components/ui';
import { exportCsv } from '@/lib/csv';
import { LIMITS, type Session, type Shot } from '@/lib/types';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';
import { dayLabel } from '@/components/practice/format';
import { ShotTable } from '@/components/practice/shot-table';
import { CsvImportButton, downloadCsv } from './csv-import';
import { ShotPlot } from './shot-plot';

const shotCount = (n: number) => `${n} ${n === 1 ? 'shot' : 'shots'}`;
const fileSafe = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'session';

function split(shots: Shot[]): string {
  const measured = shots.filter((s) => s.source === 'measured').length;
  if (!shots.length) return 'No shots';
  if (measured === shots.length) return 'All measured';
  if (!measured) return 'All estimated';
  return `${measured} measured, ${shots.length - measured} estimated`;
}

function SessionForm({ session, onDone }: { session: Session; onDone: () => void }) {
  const updateSession = useApp((s) => s.updateSession);
  const [name, setName] = useState(session.name);
  const [notes, setNotes] = useState(session.notes);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      id="session-edit"
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setError('Give the session a name.');
        updateSession(session.id, { name: name.trim(), notes: notes.trim() }).then(onDone).catch(() => {});
      }}
    >
      <Field label="Session name" error={error}>
        {(p) => <Input {...p} maxLength={LIMITS.maxName} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} />}
      </Field>
      <Field label="Session notes">{(p) => <Textarea {...p} maxLength={LIMITS.maxNotes} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
    </form>
  );
}

function Detail({ session, shots, onBack }: { session: Session; shots: Shot[]; onBack: () => void }) {
  const units = useApp((s) => s.settings.units);
  const clubs = useApp((s) => s.clubs);
  const deleteSession = useApp((s) => s.deleteSession);
  const [clubId, setClubId] = useState('');
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const used = clubs.filter((c) => shots.some((s) => s.clubId === c.id));
  const active = used.some((c) => c.id === clubId) ? clubId : '';
  const shown = active ? shots.filter((s) => s.clubId === active) : shots;
  const open = session.endedAt === null;

  return (
    <section aria-label={`Session ${session.name}`} className="min-w-0">
      <Button variant="ghost" className="-ml-3 mb-2 lg:hidden" onClick={onBack}><ChevronLeft size={18} aria-hidden />All sessions</Button>
      <h2 className="display text-[30px] break-words">{session.name}</h2>
      <p className="mt-1 text-[14.5px] text-ink-2">{dayLabel(session.startedAt)}. {shotCount(shots.length)}. {split(shots)}.</p>
      {session.notes && <p className="mt-3 max-w-[60ch] whitespace-pre-wrap">{session.notes}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {open && <Link href="/practice" className="inline-flex h-11 items-center rounded-lg bg-forest-800 px-4 font-medium text-paper">Continue in Practice</Link>}
        <Button onClick={() => setEditing(true)}><Pencil size={16} aria-hidden />Rename or add notes</Button>
        <Button disabled={!shots.length} onClick={() => downloadCsv(`pinpoint-${fileSafe(session.name)}.csv`, exportCsv(shots, clubs, [session]))}><Download size={16} aria-hidden />Export session</Button>
        <Button variant="ghost" className="text-clay" onClick={() => setDeleting(true)}><Trash2 size={16} aria-hidden />Delete session</Button>
      </div>

      {shots.length === 0 ? (
        <p className="mt-8 text-ink-2">No shots in this session.</p>
      ) : (
        <>
          {used.length > 1 && (
            <Field label="Show club" className="mt-6 max-w-[260px]">
              {(p) => (
                <Select {...p} value={active} onChange={(e) => setClubId(e.target.value)}>
                  <option value="">All clubs</option>
                  {used.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              )}
            </Field>
          )}
          <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
            <ShotPlot shots={shown} units={units} />
            <div className="min-w-0"><ShotTable shots={shown} caption={`Shots in ${session.name}`} /></div>
          </div>
        </>
      )}

      <Dialog
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit session"
        footer={
          <>
            <Button onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="submit" form="session-edit" variant="primary">Save changes</Button>
          </>
        }
      >
        <SessionForm session={session} onDone={() => setEditing(false)} />
      </Dialog>
      <ConfirmDialog
        open={deleting}
        title="Delete this session?"
        body={`${session.name} and its ${shotCount(shots.length)} will be deleted. This cannot be undone.`}
        confirmLabel="Delete session"
        onClose={() => setDeleting(false)}
        onConfirm={() => void deleteSession(session.id).then(() => { toast('Session deleted'); onBack(); }).catch(() => {})}
      />
    </section>
  );
}

export function HistoryView() {
  const sessions = useApp((s) => s.sessions);
  const shots = useApp((s) => s.shots);
  const clubs = useApp((s) => s.clubs);
  const [selected, setSelected] = useState<string | null>(null);
  const bySession = useMemo(() => {
    const m = new Map<string, Shot[]>();
    for (const s of shots) {
      const list = m.get(s.sessionId);
      if (list) list.push(s);
      else m.set(s.sessionId, [s]);
    }
    return m;
  }, [shots]);
  const picked = sessions.find((s) => s.id === selected);
  const current = picked ?? sessions[0];

  return (
    <Page
      title="Session History"
      intro="Every range visit, newest first."
      actions={
        <>
          <CsvImportButton />
          <Button disabled={!shots.length} onClick={() => downloadCsv('pinpoint-all-shots.csv', exportCsv(shots, clubs, sessions))}>
            <Download size={17} aria-hidden />Export all to CSV
          </Button>
        </>
      }
    >
      {!current ? (
        <EmptyState
          title="No sessions yet"
          body="Sessions appear here once you log shots or import a file."
          action={<Link href="/practice" className="inline-flex h-11 items-center rounded-lg bg-forest-800 px-4 font-medium text-paper">Start practising</Link>}
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-10">
          <ul aria-label="Sessions" className={cx('flex flex-col divide-y divide-rule border-y border-rule', picked && 'max-lg:hidden')}>
            {sessions.map((s) => {
              const own = bySession.get(s.id) ?? [];
              const names = clubs.filter((c) => own.some((x) => x.clubId === c.id)).map((c) => c.shortName);
              const on = s.id === current.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-current={on ? 'true' : undefined}
                    onClick={() => setSelected(s.id)}
                    className={cx('block w-full px-3 py-3 text-left transition-colors hover:bg-paper', on && 'lg:bg-paper lg:shadow-[inset_3px_0_0_var(--color-forest-700)]')}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="display min-w-0 truncate text-[20px]">{s.name}</span>
                      <span className="tnum shrink-0 text-[13.5px]">{shotCount(own.length)}</span>
                    </span>
                    <span className="block text-[13.5px] text-ink-2">{dayLabel(s.startedAt)}{s.endedAt === null && ', in progress'}</span>
                    <span className="block truncate text-[13px] text-ink-2">{names.join(', ') || 'No clubs'}</span>
                    <span className="block text-[13px] text-ink-2">{split(own)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={cx('min-w-0', !picked && 'max-lg:hidden')}>
            <Detail key={current.id} session={current} shots={bySession.get(current.id) ?? []} onBack={() => setSelected(null)} />
          </div>
        </div>
      )}
    </Page>
  );
}
