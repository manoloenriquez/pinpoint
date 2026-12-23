'use client';
import { useState } from 'react';
import { Button, Field, Input, Segmented, Switch } from '@/components/ui';
import { STARTER_BAG } from '@/lib/demo/starter-bag';
import { LIMITS, type Hand, type Units } from '@/lib/types';
import { useApp } from '@/store/app';

/** First run: explore with sample data, or create a golfer profile. */
export function Welcome() {
  const loadSample = useApp((s) => s.loadSample);
  const startFresh = useApp((s) => s.startFresh);
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [golferName, setName] = useState('');
  const [hand, setHand] = useState<Hand>('right');
  const [units, setUnits] = useState<Units>('yards');
  const [starter, setStarter] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch {
      setBusy(false); // The store has already told the golfer why.
    }
  };

  return (
    <div className="mx-auto grid min-h-[calc(100dvh-4rem)] w-full max-w-[1000px] content-center gap-12 px-5 py-12 sm:px-10 lg:min-h-dvh lg:grid-cols-[1.1fr_1fr] lg:items-center">
      <div>
        <h1 className="display text-[clamp(44px,7vw,76px)]">Aim for the shots you actually hit.</h1>
        <p className="mt-6 max-w-[46ch] text-[17px] text-ink-2">
          Log where your shots land. Pinpoint learns the pattern for each club, lays it over a golf hole, and shows how often you would find the fairway, the sand or the water from any aim.
        </p>
        <p className="mt-4 max-w-[46ch] text-[14.5px] text-ink-2">No account. Everything stays in this browser.</p>
      </div>
      <div className="rounded-2xl bg-paper p-6 shadow-lift sm:p-8">
        {own ? (
          <form
            method="post"
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              const n = golferName.trim();
              if (!n) return setError('Enter a name so your bag has an owner.');
              void run(() => startFresh({ golferName: n, hand, units }, starter ? STARTER_BAG : []));
            }}
          >
            <h2 className="display text-[28px]">Your golfer profile</h2>
            <Field label="Name" error={error}>{(p) => <Input {...p} autoFocus maxLength={LIMITS.maxName} value={golferName} onChange={(e) => { setName(e.target.value); setError(null); }} autoComplete="given-name" />}</Field>
            <div>
              <div className="mb-1.5 text-[13.5px] font-medium">You play</div>
              <Segmented label="Dominant hand" value={hand} onChange={setHand} options={[{ value: 'right', label: 'Right-handed' }, { value: 'left', label: 'Left-handed' }]} />
            </div>
            <div>
              <div className="mb-1.5 text-[13.5px] font-medium">Distances in</div>
              <Segmented label="Distance units" value={units} onChange={setUnits} options={[{ value: 'yards', label: 'Yards' }, { value: 'meters', label: 'Meters' }]} />
            </div>
            <Switch label="Start with a standard set" hint="13 common clubs, no shots. Edit them any time." checked={starter} onChange={setStarter} />
            <div className="flex gap-2">
              <Button onClick={() => setOwn(false)} disabled={busy}>Back</Button>
              <Button type="submit" variant="primary" className="flex-1" disabled={busy}>Create profile</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-7">
            <div>
              <h2 className="display text-[28px]">Look around first</h2>
              <p className="mt-2 mb-4 text-ink-2">Meet Sam, a fictional mid-handicapper with 13 clubs, a few hundred logged shots and a driver that leaks right.</p>
              <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => run(loadSample)}>Explore with sample data</Button>
            </div>
            <div className="border-t border-rule pt-6">
              <h2 className="display text-[28px]">Start your own</h2>
              <p className="mt-2 mb-4 text-ink-2">An empty log, a bag you set up, and six practice holes.</p>
              <Button size="lg" className="w-full" disabled={busy} onClick={() => setOwn(true)}>Create my profile</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
