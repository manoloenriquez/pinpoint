'use client';
import { Download, Upload } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, Field, Segmented } from '@/components/ui';
import { CSV_MAX_BYTES, planImport, templateCsv, type ImportOptions, type ImportPlan } from '@/lib/csv';
import { newId } from '@/lib/id';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';

export function downloadCsv(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const analyse = (text: string, options: ImportOptions) => planImport(text, options, useApp.getState(), newId);
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function ImportBody({ onDone }: { onDone: () => void }) {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [options, setOptions] = useState<ImportOptions>({});
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async (f: File | undefined) => {
    setPlan(null);
    setFile(null);
    setProblem(null);
    setOptions({});
    if (!f) return;
    if (f.size > CSV_MAX_BYTES) return setProblem('The file is larger than 5 MB.');
    try {
      const text = await f.text();
      setFile({ name: f.name, text });
      setPlan(analyse(text, {}));
    } catch {
      setProblem('The file could not be read.');
    }
  };

  const choose = (patch: ImportOptions) => {
    const next = { ...options, ...patch };
    setOptions(next);
    if (file) setPlan(analyse(file.text, next));
  };

  const run = () => {
    if (!file) return;
    let added = 0;
    setBusy(true);
    useApp
      .getState()
      .importBatch((stored) => {
        // Planned again against what is stored right now, so importing the same file in two tabs adds it once.
        const p = planImport(file.text, options, stored, newId);
        added = p.shots.length;
        return p;
      })
      .then(() => {
        toast(added ? `Imported ${count(added, 'shot')}` : 'Every shot in that file is already in your log.');
        onDone();
      })
      .catch(() => setBusy(false));
  };

  const waiting = plan && !plan.fatal && ((plan.missing.unit && !options.defaultUnit) || (plan.missing.source && !options.defaultSource));
  const error = problem ?? plan?.fatal;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14.5px] text-ink-2">Needs date, club, carry and lateral columns. Positive lateral is right. Dates use the form 2026-01-31.</p>
      <Button variant="ghost" className="self-start" onClick={() => downloadCsv('pinpoint-template.csv', templateCsv())}>
        <Download size={17} aria-hidden />Download template
      </Button>
      <Field label="CSV file" error={error}>
        {(p) => (
          <input {...p} type="file" accept=".csv,text/csv" onChange={(e) => void read(e.target.files?.[0])} className="w-full min-w-0 text-[14px] file:mr-3 file:h-11 file:cursor-pointer file:rounded-lg file:border-0 file:bg-forest-100 file:px-4 file:font-medium file:text-forest-900" />
        )}
      </Field>
      {plan && !plan.fatal && plan.missing.unit && (
        <div>
          <p className="mb-1.5 text-[13.5px] font-medium">The file has no unit column. Distances are in</p>
          <Segmented label="Unit of distances in the file" value={options.defaultUnit ?? ''} onChange={(v) => choose({ defaultUnit: v || undefined })} options={[{ value: 'yards', label: 'Yards' }, { value: 'meters', label: 'Meters' }]} />
        </div>
      )}
      {plan && !plan.fatal && plan.missing.source && (
        <div>
          <p className="mb-1.5 text-[13.5px] font-medium">The file has no source column. These shots were</p>
          <Segmented label="Source of shots in the file" value={options.defaultSource ?? ''} onChange={(v) => choose({ defaultSource: v || undefined })} options={[{ value: 'measured', label: 'Measured' }, { value: 'estimated', label: 'Estimated' }]} />
        </div>
      )}
      {plan && !plan.fatal && !waiting && (
        <section aria-label="Import preview" className="flex flex-col gap-3">
          <dl className="tnum grid grid-cols-2 gap-x-6 gap-y-1 rounded-xl bg-ivory p-4 text-[14.5px]">
            {([['Shots to import', plan.shots.length], ['Rows rejected', plan.rejected.length], ['New clubs', plan.clubs.length], ['Sessions', plan.sessionCount], ['Duplicates skipped', plan.duplicates]] as const).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-ink-2">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {plan.clubs.length > 0 && <p className="text-[14px]">New custom clubs: {plan.clubs.map((c) => c.name).join(', ')}</p>}
          {plan.rejected.length > 0 && (
            <div>
              <p className="text-[14px] font-medium">Rows that will be skipped</p>
              <ul className="tnum mt-1 max-h-40 overflow-y-auto text-[13.5px] text-ink-2">
                {plan.rejected.slice(0, 100).map((r) => <li key={r.row}>Row {r.row}: {r.reason}</li>)}
                {plan.rejected.length > 100 && <li>And {plan.rejected.length - 100} more.</li>}
              </ul>
            </div>
          )}
        </section>
      )}
      <div className="flex justify-end gap-2 border-t border-rule pt-4">
        <Button onClick={onDone}>Cancel</Button>
        <Button variant="primary" disabled={!plan || !!plan.fatal || !!waiting || plan.shots.length === 0 || busy} onClick={run}>
          {plan && plan.shots.length > 0 ? `Import ${count(plan.shots.length, 'shot')}` : 'Import shots'}
        </Button>
      </div>
    </div>
  );
}

export function CsvImportButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><Upload size={17} aria-hidden />Import CSV</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Import CSV">
        <ImportBody onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
