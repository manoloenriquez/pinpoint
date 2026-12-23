'use client';
import { useMemo, useState } from 'react';
import { LiveHole, patternFrame } from '@/components/course/live-hole';
import { Button, Field, Input, Segmented, Switch } from '@/components/ui';
import { useMediaQuery } from '@/components/ui/use-media-query';
import { demoGolfer } from '@/lib/demo/golfer';
import { demoHoles } from '@/lib/demo/holes';
import { STARTER_BAG } from '@/lib/demo/starter-bag';
import { LIMITS, type Hand, type Units } from '@/lib/types';
import { useApp } from '@/store/app';
import { toDeviates } from '@/store/selectors';

const HERO_WIDE = { top: 0, right: 0, bottom: 300, left: 0 };
const HERO_NARROW = { top: 0, right: 0, bottom: 300, left: 0 };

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

  const wide = useMediaQuery('(min-width: 1024px)');
  // The sample golfer's driver on a sample hole, simulated here and now.
  const sample = useMemo(() => {
    const hole = demoHoles(0).find((h) => h.id === 'demo-gamblers-reach')!;
    const golfer = demoGolfer(0);
    const driver = golfer.clubs.find((c) => c.category === 'driver')!;
    const shots = toDeviates(golfer.shots.filter((s) => s.clubId === driver.id));
    return { hole, shots, frame: patternFrame(hole, shots.reduce((a, s) => a + s.y, 0) / shots.length) };
  }, []);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch {
      setBusy(false); // The store has already told the golfer why.
    }
  };

  return (
    <div className="grid min-h-dvh w-full content-start lg:grid-cols-[1.35fr_1fr] lg:content-stretch">
      <div className="relative isolate flex min-h-[580px] flex-col justify-end overflow-hidden bg-forest-900 px-5 pb-9 text-paper sm:px-10 lg:min-h-dvh lg:px-14 lg:pb-14">
        <LiveHole {...sample} insets={wide ? HERO_WIDE : HERO_NARROW} className="absolute! inset-0 -z-20" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-forest-950 from-35% via-forest-950/85 via-50% to-transparent to-68% lg:from-15% lg:via-38% lg:to-60%" />
        <h1 className="display max-w-[11em] text-[clamp(40px,5vw,72px)]">Aim for the shots you actually hit.</h1>
        <p className="mt-5 max-w-[52ch] text-[17px] text-paper/85">
          Log where your shots land. Pinpoint learns the pattern for each club, lays it over a golf hole, and shows how often you would find the fairway, the sand or the water from any aim.
        </p>
        <p className="mt-3 text-[14.5px] text-paper/70">No account. Everything stays in this browser.</p>
      </div>
      <div className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-14">
        <div className="w-full max-w-[420px]">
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
    </div>
  );
}
