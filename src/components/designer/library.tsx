'use client';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { HoleThumb } from '@/components/course/hole-thumb';
import { Button, ConfirmDialog, Dialog, EmptyState, IconButton, Page } from '@/components/ui';
import { TEMPLATE_LENGTH } from '@/lib/designer';
import type { Hole, Units } from '@/lib/types';
import { formatDistance, unitLabel } from '@/lib/units';

function Card({ hole, units, onOpen, onDuplicate, onDelete }: {
  hole: Hole;
  units: Units;
  onOpen: () => void;
  onDuplicate: () => void;
  onDelete?: () => void;
}) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl bg-paper shadow-lift">
      {/* The picture is a second way in; the labelled button below is the one in the tab order. */}
      <button type="button" onClick={onOpen} tabIndex={-1} aria-hidden="true" className="block h-56">
        <HoleThumb hole={hole} pad={28} className="block size-full" />
      </button>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="display truncate text-[24px]">{hole.name}</h3>
          <p className="mt-1 text-[14px] text-ink-2">
            <span>Par {hole.par}</span>
            <span className="figure ml-4 text-[18px] text-ink">{formatDistance(hole.distance, units)}</span> {unitLabel(units)}
          </p>
        </div>
        <div className="mt-auto flex items-center gap-2">
          <Button variant="primary" aria-label={`Open ${hole.name}`} onClick={onOpen}>Open</Button>
          {hole.isSample ? (
            <Button aria-label={`Duplicate to edit ${hole.name}`} onClick={onDuplicate}><Copy size={16} aria-hidden />Duplicate to edit</Button>
          ) : (
            <Button aria-label={`Duplicate ${hole.name}`} onClick={onDuplicate}><Copy size={16} aria-hidden />Duplicate</Button>
          )}
          {onDelete && (
            <IconButton label={`Delete ${hole.name}`} onClick={onDelete} className="ml-auto size-11"><Trash2 size={18} /></IconButton>
          )}
        </div>
      </div>
    </li>
  );
}

export function Library({ holes, units, onOpen, onDuplicate, onDelete, onNew }: {
  holes: Hole[];
  units: Units;
  onOpen: (h: Hole) => void;
  onDuplicate: (h: Hole) => void;
  onDelete: (h: Hole) => void;
  onNew: (par: Hole['par']) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [doomed, setDoomed] = useState<Hole | null>(null);
  const own = holes.filter((h) => !h.isSample);
  const samples = holes.filter((h) => h.isSample);
  const grid = 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3';
  return (
    <Page
      title="Hole Designer"
      intro="Draw the holes you play, or reshape a sample, then take your own shot pattern around it."
      actions={<Button variant="primary" onClick={() => setChoosing(true)}><Plus size={17} aria-hidden />New hole</Button>}
    >
      <section aria-labelledby="own-holes">
        <h2 id="own-holes" className="display mb-4 text-[28px]">Your holes</h2>
        {own.length ? (
          <ul className={grid}>
            {own.map((h) => (
              <Card key={h.id} hole={h} units={units} onOpen={() => onOpen(h)} onDuplicate={() => onDuplicate(h)} onDelete={() => setDoomed(h)} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No holes of your own yet" body="Start with New hole, or duplicate one of the samples below and change it." />
        )}
      </section>
      <section aria-labelledby="sample-holes" className="mt-10">
        <h2 id="sample-holes" className="display mb-4 text-[28px]">Sample holes</h2>
        <ul className={grid}>
          {samples.map((h) => (
            <Card key={h.id} hole={h} units={units} onOpen={() => onOpen(h)} onDuplicate={() => onDuplicate(h)} />
          ))}
        </ul>
      </section>

      <Dialog open={choosing} onClose={() => setChoosing(false)} title="New hole" description="Pick a par. You get a straight hole to reshape.">
        <div className="grid grid-cols-3 gap-2">
          {([3, 4, 5] as const).map((par) => (
            <button
              key={par} type="button" onClick={() => { setChoosing(false); onNew(par); }}
              className="flex h-24 flex-col items-center justify-center gap-2 rounded-xl bg-ivory ring-1 ring-rule ring-inset hover:bg-ivory-deep"
            >
              <span className="display text-[26px]">Par {par}</span>
              <span className="tnum text-[13px] text-ink-2">{formatDistance(TEMPLATE_LENGTH[par], units)} {unitLabel(units)}</span>
            </button>
          ))}
        </div>
      </Dialog>
      <ConfirmDialog
        open={doomed !== null}
        title="Delete this hole?"
        body={<>&ldquo;{doomed?.name}&rdquo; will be removed from this device. This cannot be undone.</>}
        confirmLabel="Delete hole"
        onClose={() => setDoomed(null)}
        onConfirm={() => doomed && onDelete(doomed)}
      />
    </Page>
  );
}
