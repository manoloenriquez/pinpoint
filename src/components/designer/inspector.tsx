'use client';
import { Copy, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Field, Input, Segmented, Switch, Textarea, cx } from '@/components/ui';
import {
  addIsland, areaOf, canDelete, canDuplicate, findShape, measuredDistance, MIN_VERTICES, ringOf, SHAPE_NAME, TREE_RADIUS, updateTree,
  type Issue, type Selection, type ShapeWarning,
} from '@/lib/designer';
import { distance } from '@/lib/geometry';
import { LIMITS, type Hole, type TreeKind, type Units } from '@/lib/types';
import { formatDistance, fromDisplay, toDisplay, unitLabel } from '@/lib/units';

export interface EditActions {
  commit: (h: Hole, key?: string) => void;
  endGesture: () => void;
  select: (s: Selection | null) => void;
  remove: () => void;
  removeVertex: () => void;
  duplicate: () => void;
  smooth: () => void;
}

export function describeSelection(h: Hole, sel: Selection): string {
  if (sel.type === 'tee') return 'Tee';
  if (sel.type === 'flag') return 'Flag';
  if (sel.type === 'tree') return h.trees.find((t) => t.id === sel.id)?.kind === 'conifer' ? 'Conifer' : 'Broadleaf tree';
  return sel.island === undefined ? SHAPE_NAME[sel.kind] : 'Island';
}

/** Buttons that act on the selected object. Shared by the desktop inspector and the phone's card over the course. */
export function SelectionActions({ hole, sel, actions, compact }: { hole: Hole; sel: Selection; actions: EditActions; compact?: boolean }) {
  const shape = sel.type === 'shape' ? findShape(hole, sel.kind, sel.id) : null;
  const ring = sel.type === 'shape' ? ringOf(hole, sel) : null;
  const vertex = sel.type === 'shape' && sel.vertex !== undefined;
  const size = compact ? 'md' : 'sm';
  return (
    <div className={cx('flex flex-wrap gap-2', compact && 'gap-1.5')}>
      {vertex && ring && (
        <Button size={size} onClick={actions.removeVertex} disabled={ring.length <= MIN_VERTICES} title={ring.length <= MIN_VERTICES ? 'A shape needs three points' : undefined}>
          Delete point
        </Button>
      )}
      {canDuplicate(sel) && !(compact && vertex) && (
        <Button size={size} onClick={actions.duplicate} aria-label="Duplicate object"><Copy size={16} aria-hidden />{!compact && 'Duplicate'}</Button>
      )}
      {canDelete(sel) && !(compact && vertex) && (
        <Button size={size} onClick={actions.remove} aria-label="Delete object" className="text-clay"><Trash2 size={16} aria-hidden />{!compact && 'Delete'}</Button>
      )}
      {compact && !vertex && shape && sel.type === 'shape' && sel.island === undefined && (
        <Button size={size} onClick={actions.smooth} aria-pressed={shape.smooth}>{shape.smooth ? 'Make sharp' : 'Make smooth'}</Button>
      )}
    </div>
  );
}

function SelectedSection({ hole, sel, units, actions, showActions }: { hole: Hole; sel: Selection; units: Units; actions: EditActions; showActions: boolean }) {
  const shape = sel.type === 'shape' ? findShape(hole, sel.kind, sel.id) : null;
  const ring = sel.type === 'shape' ? ringOf(hole, sel) : null;
  const tree = sel.type === 'tree' ? hole.trees.find((t) => t.id === sel.id) : null;
  const u = unitLabel(units);
  const fact = (label: string, value: string) => (
    <div>
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="figure mt-1 text-[22px]">{value}</dd>
    </div>
  );
  return (
    <section aria-label="Selected object" className="rounded-xl bg-ivory p-4">
      <h3 className="display text-[22px]">{describeSelection(hole, sel)}</h3>
      {shape && ring && (
        <dl className="mt-3 grid grid-cols-2 gap-3">
          {fact('Area', `${Math.round(areaOf(ring, shape.smooth) * (units === 'meters' ? 0.83613 : 1)).toLocaleString('en')} ${u}²`)}
          {fact('Points', String(ring.length))}
        </dl>
      )}
      {(sel.type === 'tee' || sel.type === 'flag') && (
        <>
          <dl className="mt-3">{fact('Tee to flag, straight', `${formatDistance(distance(hole.tee, hole.flag), units)} ${u}`)}</dl>
          <p className="mt-2 text-[13px] text-ink-2">{sel.type === 'flag' ? 'The flag always stays on the green.' : 'Drag it, or nudge with the arrow keys.'}</p>
        </>
      )}
      {tree && (
        <div className="mt-3 flex flex-col gap-3">
          <Segmented<TreeKind>
            label="Tree kind" value={tree.kind} onChange={(kind) => actions.commit(updateTree(hole, tree.id, { kind }))}
            options={[{ value: 'broadleaf', label: 'Broadleaf' }, { value: 'conifer', label: 'Conifer' }]}
          />
          <label className="text-[13px] text-ink-2">
            Canopy radius <span className="tnum text-ink">{formatDistance(tree.r, units)} {u}</span>
            <input
              type="range" className="app-range mt-1" min={TREE_RADIUS.min} max={TREE_RADIUS.max} step={0.5} value={tree.r} aria-label="Canopy radius"
              onChange={(e) => actions.commit(updateTree(hole, tree.id, { r: Number(e.target.value) }), `tree-r:${tree.id}`)}
              onPointerUp={actions.endGesture} onKeyUp={actions.endGesture}
            />
          </label>
          <p className="text-[13px] text-ink-2">Trees are scenery only. They never change a simulation.</p>
        </div>
      )}
      {shape && sel.type === 'shape' && sel.island === undefined && (
        <div className="mt-3">
          <Switch label="Smooth edges" checked={shape.smooth} onChange={actions.smooth} />
        </div>
      )}
      {sel.type === 'shape' && sel.kind === 'water' && sel.island === undefined && (
        <Button
          size="sm" className="mt-2 mb-1"
          onClick={() => {
            const added = addIsland(hole, sel.id, hole.terrainSeed + (shape?.islands?.length ?? 0));
            actions.commit(added.hole);
            actions.select({ ...sel, vertex: undefined, island: added.index });
          }}
        >
          Cut out an island
        </Button>
      )}
      {showActions && <div className="mt-3"><SelectionActions hole={hole} sel={sel} actions={actions} /></div>}
    </section>
  );
}

function DistanceField({ hole, units, actions, error }: { hole: Hole; units: Units; actions: EditActions; error?: string }) {
  const [text, setText] = useState<string | null>(null);
  const measured = measuredDistance(hole);
  return (
    <Field label={`Card distance (${unitLabel(units)})`} error={error}>
      {(p) => (
        <>
          <Input
            {...p} type="number" inputMode="numeric" className="figure text-[22px]"
            value={text ?? (hole.distance ? String(Math.round(toDisplay(hole.distance, units))) : '')}
            onChange={(e) => {
              setText(e.target.value);
              const v = Number(e.target.value);
              actions.commit({ ...hole, distance: Number.isFinite(v) ? Math.round(fromDisplay(v, units) * 10) / 10 : 0 }, 'distance');
            }}
            onBlur={() => { setText(null); actions.endGesture(); }}
          />
          <Button size="sm" className="h-11 self-start" onClick={() => { setText(null); actions.commit({ ...hole, distance: measured }); }}>
            Use measured distance ({formatDistance(measured, units)} {unitLabel(units)})
          </Button>
        </>
      )}
    </Field>
  );
}

export function Inspector({ hole, sel, units, issues, warnings, showIssues, actions, showActions }: {
  hole: Hole;
  sel: Selection | null;
  units: Units;
  issues: Issue[];
  warnings: ShapeWarning[];
  /** Name errors stay quiet until the first save attempt. */
  showIssues: boolean;
  actions: EditActions;
  showActions: boolean;
}) {
  const error = (field: Issue['field']) => issues.find((i) => i.field === field)?.message;
  const placed = issues.filter((i) => i.field === 'tee' || i.field === 'flag' || i.field === 'green');
  const showTarget = (i: Issue): Selection =>
    i.field === 'tee' ? { type: 'tee' } : i.field === 'flag' ? { type: 'flag' } : { type: 'shape', kind: 'green', id: hole.green.id };
  return (
    <div className="flex flex-col gap-5">
      {(placed.length > 0 || warnings.length > 0) && (
        <div className="flex flex-col gap-2">
          {placed.map((i) => (
            <div key={i.field} role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-clay-soft py-1.5 pr-1.5 pl-3 text-[13.5px] text-clay">
              {i.message}
              <Button size="sm" className="h-11" onClick={() => actions.select(showTarget(i))}>Show</Button>
            </div>
          ))}
          {warnings.map((w) => (
            <div key={`${w.sel.id}:${w.sel.island ?? ''}`} className="flex items-center justify-between gap-3 rounded-lg bg-amber-soft py-1.5 pr-1.5 pl-3 text-[13.5px] text-amber-ink">
              <span>{w.message} It will still save.</span>
              <Button size="sm" className="h-11" onClick={() => actions.select(w.sel)}>Show</Button>
            </div>
          ))}
        </div>
      )}
      {sel && <SelectedSection hole={hole} sel={sel} units={units} actions={actions} showActions={showActions} />}
      <Field label="Name" error={showIssues || hole.name ? error('name') : undefined}>
        {(p) => (
          <Input
            {...p} maxLength={LIMITS.maxName} value={hole.name} autoComplete="off"
            onChange={(e) => actions.commit({ ...hole, name: e.target.value }, 'name')} onBlur={actions.endGesture}
          />
        )}
      </Field>
      <div>
        <div className="mb-1.5 text-[13.5px] font-medium">Par</div>
        <Segmented<Hole['par']>
          label="Par" value={hole.par} onChange={(par) => actions.commit({ ...hole, par })}
          options={[{ value: 3, label: '3' }, { value: 4, label: '4' }, { value: 5, label: '5' }]}
        />
      </div>
      <DistanceField hole={hole} units={units} actions={actions} error={error('distance')} />
      <Field label="Description">
        {(p) => (
          <Textarea
            {...p} maxLength={LIMITS.maxNotes} value={hole.description}
            onChange={(e) => actions.commit({ ...hole, description: e.target.value }, 'description')} onBlur={actions.endGesture}
          />
        )}
      </Field>
    </div>
  );
}
