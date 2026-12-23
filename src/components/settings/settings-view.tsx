'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Button, ConfirmDialog, Field, Input, Page, Segmented, Select, Switch } from '@/components/ui';
import { LIMITS, SIM_COUNTS, type Hand, type SamplingModel, type Settings, type SimCount, type Units } from '@/lib/types';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';

export function SettingsView() {
  const { settings, updateSettings, loadSample, startFresh, shots, clubs } = useApp();
  const [name, setName] = useState(settings.golferName);
  const [ask, setAsk] = useState<'sample' | 'erase' | null>(null);
  const set = (p: Partial<Settings>) => void updateSettings(p).catch(() => {});
  const ownShots = shots.filter((s) => s.input !== 'sample').length;
  const reset = () => void loadSample().then(() => toast('Sample data restored')).catch(() => {});
  const saveName = () => {
    const n = name.trim();
    if (!n) setName(settings.golferName);
    else if (n !== settings.golferName) set({ golferName: n });
  };

  return (
    <Page title="Settings">
      <div className="max-w-2xl divide-y divide-rule border-y border-rule">
        <Section title="Golfer">
          <Field label="Name">{(p) => <Input {...p} value={name} maxLength={LIMITS.maxName} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />}</Field>
          <Row label="You play"><Segmented<Hand> label="Dominant hand" value={settings.hand} onChange={(hand) => set({ hand })} options={[{ value: 'right', label: 'Right-handed' }, { value: 'left', label: 'Left-handed' }]} /></Row>
          <Row label="Distances in"><Segmented<Units> label="Distance units" value={settings.units} onChange={(units) => set({ units })} options={[{ value: 'yards', label: 'Yards' }, { value: 'meters', label: 'Meters' }]} /></Row>
        </Section>
        <Section title="Simulation" intro="Defaults for the Course Simulator. You can change them there too.">
          <Row label="Simulated shots"><Segmented<SimCount> label="Simulated shots" value={settings.simCount} onChange={(simCount) => set({ simCount })} options={SIM_COUNTS.map((c) => ({ value: c, label: c.toLocaleString('en-US') }))} /></Row>
          <Field label="How shots are drawn">
            {(p) => (
              <Select {...p} value={settings.model} onChange={(e) => set({ model: e.target.value as SamplingModel })}>
                <option value="smoothed">Your shots, smoothed</option><option value="empirical">Your exact shots</option><option value="normal">Bell curve fit</option>
              </Select>
            )}
          </Field>
          <Switch label="Leave out outliers" hint="Applies to simulations and the Dispersion page. Your log is never changed." checked={settings.excludeOutliers} onChange={(v) => set({ excludeOutliers: v })} />
        </Section>
        <Section title="Your data" intro={`${shots.length.toLocaleString('en-US')} shots across ${clubs.length} clubs, stored only in this browser. Clearing site data deletes them, so export a copy now and then.`}>
          <div className="flex flex-wrap gap-2">
            <Link href="/history" className="inline-flex h-11 items-center rounded-lg bg-paper px-4 text-[14.5px] font-medium ring-1 ring-rule ring-inset hover:bg-white">Export or import shots</Link>
            <Button onClick={() => (ownShots ? setAsk('sample') : reset())}>Reset sample data</Button>
            <Button variant="ghost" className="text-clay" onClick={() => setAsk('erase')}>Erase and start over</Button>
          </div>
          <p className="text-[13.5px] text-ink-2">Holes you designed are kept either way.</p>
        </Section>
        <Section title="What Pinpoint does not know">
          <p className="text-[15px] text-ink-2">
            Results describe where the ball comes down, based on carries you recorded. Wind, spin, slope, bounce, roll and trees are not part of the model, and a flat range does not swing like an uneven lie. Use the numbers to compare options, not to predict a score.
          </p>
        </Section>
      </div>
      <ConfirmDialog
        open={ask === 'sample'} onClose={() => setAsk(null)} onConfirm={reset} title="Replace your log with sample data?" confirmLabel="Reset sample data"
        body={`This deletes the ${ownShots.toLocaleString('en-US')} ${ownShots === 1 ? 'shot' : 'shots'} you logged or imported, along with your clubs and sessions. Export them from Session History first if you want them back.`}
      />
      <ConfirmDialog
        open={ask === 'erase'} onClose={() => setAsk(null)} title="Erase and start over?" confirmLabel="Erase everything"
        body="This deletes every club, session and shot in this browser, then asks you to set up a profile again. It cannot be undone."
        onConfirm={() => void startFresh({ golferName: '', hand: settings.hand, units: settings.units }, []).then(() => updateSettings({ onboarded: false })).catch(() => {})}
      />
    </Page>
  );
}

function Section({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 py-8">
      <div><h2 className="display text-[27px]">{title}</h2>{intro && <p className="mt-1.5 text-[14.5px] text-ink-2">{intro}</p>}</div>
      {children}
    </section>
  );
}
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2"><span className="text-[14.5px]">{label}</span>{children}</div>
);
