'use client';
import { useState } from 'react';
import { Button, ConfirmDialog, Dialog, Field, Input, Textarea } from '@/components/ui';
import { mean } from '@/lib/stats';
import { LIMITS, type Session, type Shot } from '@/lib/types';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';
import { distance, side } from './format';

function ReviewForm({ session, shots }: { session: Session; shots: Shot[] }) {
  const units = useApp((s) => s.settings.units);
  const clubs = useApp((s) => s.clubs);
  const updateSession = useApp((s) => s.updateSession);
  const [name, setName] = useState(session.name);
  const [notes, setNotes] = useState(session.notes);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      id="session-review"
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setError('Give the session a name.');
        updateSession(session.id, { name: name.trim(), notes: notes.trim(), endedAt: Date.now() })
          .then(() => toast('Session saved'))
          .catch(() => {});
      }}
    >
      {shots.length === 0 ? (
        <p className="text-ink-2">No shots were logged, so there is nothing to save.</p>
      ) : (
        <>
          <table className="tnum w-full text-[14px]">
            <caption className="sr-only">Shots per club</caption>
            <thead>
              <tr className="border-b border-rule text-left text-[13px] text-ink-2">
                <th scope="col" className="py-2 font-medium">Club</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Shots</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Average carry</th>
                <th scope="col" className="py-2 text-right font-medium">Bias</th>
              </tr>
            </thead>
            <tbody>
              {clubs.map((c) => {
                const own = shots.filter((s) => s.clubId === c.id);
                if (!own.length) return null;
                return (
                  <tr key={c.id} className="border-b border-rule/70">
                    <th scope="row" className="py-2 text-left font-medium">{c.name}</th>
                    <td className="px-2 text-right">{own.length}</td>
                    <td className="px-2 text-right">{distance(mean(own.map((s) => s.carry)), units)}</td>
                    <td className="text-right">{side(mean(own.map((s) => s.lateral))!, units)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Field label="Session name" error={error}>
            {(p) => <Input {...p} maxLength={LIMITS.maxName} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} />}
          </Field>
          <Field label="Session notes">{(p) => <Textarea {...p} maxLength={LIMITS.maxNotes} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        </>
      )}
    </form>
  );
}

/** Review, then save or discard. An empty session can only be discarded. */
export function SessionReview({ open, session, shots, onClose }: { open: boolean; session: Session; shots: Shot[]; onClose: () => void }) {
  const deleteSession = useApp((s) => s.deleteSession);
  const [confirming, setConfirming] = useState(false);
  const empty = shots.length === 0;
  const discard = () =>
    void deleteSession(session.id)
      .then(() => toast(empty ? 'Empty session discarded' : 'Session discarded'))
      .catch(() => {});

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title="Finish session"
        footer={
          <>
            {!empty && <Button variant="ghost" className="mr-auto text-clay" onClick={() => setConfirming(true)}>Discard session</Button>}
            <Button onClick={onClose}>Keep practising</Button>
            {empty ? <Button variant="primary" onClick={discard}>Discard empty session</Button> : <Button type="submit" form="session-review" variant="primary">Save session</Button>}
          </>
        }
      >
        <ReviewForm session={session} shots={shots} />
      </Dialog>
      <ConfirmDialog
        open={confirming}
        title="Discard this session?"
        body={`The session and its ${shots.length} ${shots.length === 1 ? 'shot' : 'shots'} will be deleted.`}
        confirmLabel="Discard"
        onConfirm={discard}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
