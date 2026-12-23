'use client';
import { ChevronLeft, Copy, Maximize, Minus, Play, Plus, Redo2, SlidersHorizontal, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CourseStage, type StageHandle } from '@/components/course/course-stage';
import { Button, ConfirmDialog, cx, Dialog, IconButton, Segmented } from '@/components/ui';
import {
  addShape, addTree, canDelete, deleteVertex, duplicateSelection, endGesture, hitTest, MIN_VERTICES, moveSelection,
  placeGreen, presetShape, pushHistory, redo, removeSelection, sameContent, selectionExists, setTee, shapeWarnings, toggleSmooth,
  TREE_RADIUS, undo, validateHole, type History, type Selection,
} from '@/lib/designer';
import { distance } from '@/lib/geometry';
import { newId } from '@/lib/id';
import type { Hole, Point, TreeKind } from '@/lib/types';
import { formatDistance, unitLabel } from '@/lib/units';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';
import { describeSelection, Inspector, SelectionActions, type EditActions } from './inspector';
import { EditorOverlay, type DragPlan } from './overlay';
import { isDrawTool, ToolBar, TOOLS, type Tool } from './tools';
import { useMedia } from './use-media';

export interface EditSession {
  history: History<Hole>;
  /** The hole as last written to storage; null before the first save. */
  saved: Hole | null;
  /** A shape being drawn, not yet finished. */
  draft?: { tool: Tool; points: Point[] };
}

/** Unsaved work survives the browser's back button: the designer picks it up again on return. */
let stash: EditSession | null = null;
export const stashedSession = () => stash;

const toolName = (t: Tool) => TOOLS.find((x) => x.id === t)!.name.toLowerCase();

function instruction(tool: Tool, points: number, sel: Selection | null, coarse: boolean): string {
  const press = coarse ? 'Tap' : 'Click';
  if (isDrawTool(tool)) {
    if (points === 0) return `${press} on the course to start the ${toolName(tool)}.${tool === 'boundary' ? ' It replaces the current one.' : ''}`;
    if (points < MIN_VERTICES) return `${press} to add points. ${MIN_VERTICES - points} more before you can finish.`;
    return `${press} the first point${coarse ? '' : ', press Enter'} or use Finish shape.`;
  }
  if (tool === 'tee') return `${press} to place the tee, or drag it.`;
  if (tool === 'green') return `${press} on the green to move the flag, elsewhere to move the green.`;
  if (tool === 'tree') return `${press} to plant a tree. Trees are scenery and never affect simulations.`;
  if (!sel) return `${press} anything to select it. Drag the ground to pan.`;
  if (sel.type === 'shape') {
    if (sel.vertex !== undefined) return `Drag the point${coarse ? '' : ', nudge with arrows or press Delete'}.`;
    return 'Drag a point to reshape, a midpoint to add one, or the inside to move.';
  }
  return `Drag to move${coarse ? '' : ', or nudge with the arrow keys (Shift for 5)'}.`;
}

export function Editor({ initial, onClose, onDuplicate }: { initial: EditSession; onClose: () => void; onDuplicate: (id: string) => void }) {
  const router = useRouter();
  const units = useApp((s) => s.settings.units);
  const saveHole = useApp((s) => s.saveHole);
  const desktop = useMedia('(min-width: 1024px)');
  const coarse = useMedia('(pointer: coarse)');

  const [history, setHistory] = useState(initial.history);
  const [saved, setSaved] = useState(initial.saved);
  const [preview, setPreview] = useState<Hole | null>(null);
  const [tool, setTool] = useState<Tool>(initial.draft?.tool ?? 'select');
  const [picked, setSel] = useState<Selection | null>(null);
  const [draft, setDraft] = useState<Point[]>(initial.draft?.points ?? []);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [smooth, setSmooth] = useState(true);
  const [treeKind, setTreeKind] = useState<TreeKind>('broadleaf');
  const [treeSize, setTreeSize] = useState(5);
  const [sheet, setSheet] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Where the golfer was heading when we asked about unsaved changes. */
  const [leaving, setLeaving] = useState<{ href: string | null } | null>(null);

  const stage = useRef<StageHandle>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const endDrag = useRef<(() => void) | null>(null);

  const present = history.present;
  const hole = preview ?? present;
  const readOnly = present.isSample;
  const sel = picked && selectionExists(hole, picked) ? picked : null;
  const dirty = useMemo(() => !readOnly && (!saved || !sameContent(present, saved)), [present, saved, readOnly]);
  const unsaved = dirty || draft.length > 0;
  const issues = useMemo(() => validateHole(present), [present]);
  const warnings = useMemo(() => shapeWarnings(present), [present]);
  const playable = !dirty && !!saved;

  useEffect(() => {
    stash = unsaved ? { history, saved, draft: draft.length ? { tool, points: draft } : undefined } : null;
  }, [unsaved, history, saved, draft, tool]);

  const commit = useCallback((h: Hole, key?: string) => setHistory((s) => pushHistory(s, h, key ?? null)), []);
  const finishGesture = useCallback(() => setHistory(endGesture), []);

  const pickTool = (t: Tool) => {
    setTool(t);
    setDraft([]);
    setCursor(null);
    if (t !== 'select') setSel(null);
  };

  const finishShape = () => {
    if (!isDrawTool(tool) || draft.length < MIN_VERTICES) return;
    const id = newId();
    commit(addShape(present, tool, id, draft, smooth));
    setDraft([]);
    setCursor(null);
    setTool('select');
    setSel({ type: 'shape', kind: tool, id });
  };

  /** Screen pixels to yards at the current zoom. */
  const yards = (px: number) => Math.abs(stage.current!.world(px, 0).x - stage.current!.world(0, 0).x);

  const tapAt = (p: Point) => {
    if (readOnly || !stage.current) return;
    if (tool === 'select') return setSel(hitTest(present, p, yards(coarse ? 22 : 14)));
    if (tool === 'tee') {
      commit(setTee(present, p));
      return setSel({ type: 'tee' });
    }
    if (tool === 'green') return commit(placeGreen(present, p));
    if (tool === 'tree') {
      const hit = present.trees.find((t) => distance(t, p) <= t.r);
      if (hit) return setSel({ type: 'tree', id: hit.id });
      const id = newId();
      commit(addTree(present, id, p, treeSize, treeKind));
      return setSel(null);
    }
    // Double taps would otherwise stack two points on top of each other.
    const last = draft.at(-1);
    if (!last || distance(last, p) > yards(8)) setDraft([...draft, p]);
  };

  const addPreset = (kind: 'bunker' | 'water') => {
    const r = wrap.current!.getBoundingClientRect();
    const at = stage.current!.world(r.left + r.width / 2, r.top + r.height / 2);
    const id = newId();
    commit(addShape(present, kind, id, presetShape(kind, at, Math.floor(Math.random() * 10000)), true));
    setDraft([]);
    setTool('select');
    setSel({ type: 'shape', kind, id });
  };

  /** One gesture, one history entry: the course follows a preview and only the release is recorded. */
  const startDrag = (e: ReactPointerEvent, plan: DragPlan) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button > 0 || endDrag.current) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const id = e.pointerId;
    try {
      wrap.current?.setPointerCapture(id);
    } catch {
      /* The pointer already lifted. */
    }
    const from = stage.current!.world(e.clientX, e.clientY);
    const start = { x: e.clientX, y: e.clientY };
    let result: Hole | null = null;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!result && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < (ev.pointerType === 'touch' ? 8 : 3)) return;
      const to = stage.current!.world(ev.clientX, ev.clientY);
      result = plan.make({ x: to.x - from.x, y: to.y - from.y });
      setPreview(result);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      endDrag.current = null;
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      if (result) commit(result);
      else plan.tap?.(from);
      setPreview(null);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      setPreview(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    endDrag.current = stop;
  };
  useEffect(() => () => endDrag.current?.(), []);

  const remove = () => {
    if (!sel || !canDelete(sel)) return;
    commit(removeSelection(present, sel));
    setSel(null);
  };
  const removeVertex = () => {
    if (sel?.type !== 'shape' || sel.vertex === undefined) return;
    const next = deleteVertex(present, sel, sel.vertex);
    if (next === present) return toast('A shape needs at least three points.');
    commit(next);
    setSel({ ...sel, vertex: undefined });
  };
  const actions: EditActions = {
    commit,
    endGesture: finishGesture,
    select: (s) => {
      pickTool('select');
      setSel(s);
      setSheet(false);
    },
    remove,
    removeVertex,
    duplicate: () => {
      if (!sel) return;
      const copy = duplicateSelection(present, sel, newId());
      if (!copy) return;
      commit(copy.hole);
      setSel(copy.sel);
    },
    smooth: () => {
      if (sel?.type === 'shape') commit(toggleSmooth(present, sel.kind, sel.id));
    },
  };
  const doUndo = () => {
    if (draft.length) return setDraft(draft.slice(0, -1));
    setHistory(undo);
  };
  const doRedo = () => {
    if (!draft.length) setHistory(redo);
  };

  const save = async () => {
    if (readOnly || saving) return false;
    setAttempted(true);
    if (issues.length) {
      toast(issues[0].message, 'error');
      if (!desktop) setSheet(true);
      return false;
    }
    setSaving(true);
    const before = present;
    try {
      const out = await saveHole({ ...before, name: before.name.trim() });
      setSaved(out);
      setHistory((h) => (h.present === before ? { ...h, present: out, key: null } : h));
      stash = null;
      toast('Hole saved.');
      return true;
    } catch {
      return false; // The store has already explained.
    } finally {
      setSaving(false);
    }
  };

  const leave = (href: string | null) => {
    stash = null;
    if (href) router.push(href);
    else onClose();
  };
  const back = () => (unsaved ? setLeaving({ href: null }) : leave(null));

  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    // Section links navigate inside the app, where beforeunload never fires. Next's Link respects preventDefault.
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      e.preventDefault();
      setLeaving({ href: url.pathname + url.search });
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('click', click, true);
    };
  }, [unsaved]);

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.defaultPrevented || t.closest('input, textarea, select, [contenteditable="true"], dialog') || document.querySelector('dialog[open]')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === 's') {
      e.preventDefault();
      void save();
      return;
    }
    if (readOnly) return;
    if (mod && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) doRedo();
      else doUndo();
      return;
    }
    if (mod || e.altKey) return;
    if (k === 'escape') {
      if (draft.length) setDraft([]);
      else if (sel) setSel(null);
      else pickTool('select');
    } else if (k === 'enter' && !t.closest('button, a') && isDrawTool(tool)) {
      e.preventDefault();
      finishShape();
    } else if (k === 'delete' || k === 'backspace') {
      e.preventDefault();
      if (draft.length) setDraft(draft.slice(0, -1));
      else if (sel?.type === 'shape' && sel.vertex !== undefined) removeVertex();
      else remove();
    } else if (k.startsWith('arrow') && sel) {
      e.preventDefault();
      const step = e.shiftKey ? 5 : 1;
      const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
      const dy = k === 'arrowdown' ? -step : k === 'arrowup' ? step : 0;
      commit(moveSelection(present, sel, dx, dy), `nudge:${JSON.stringify(sel)}`);
    }
  };
  const keyHandler = useRef(onKey);
  useEffect(() => {
    keyHandler.current = onKey;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => keyHandler.current(e);
    const up = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow')) finishGesture();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [finishGesture]);

  const playHref = `/simulator?hole=${encodeURIComponent(present.id)}`;
  const playLink = (compact: boolean) => (
    <Link
      href={playHref}
      aria-label="Play this hole"
      title="Play this hole"
      className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-sand px-3.5 text-[14.5px] font-medium text-forest-950"
    >
      <Play size={16} aria-hidden />
      {!compact && 'Play this hole'}
    </Link>
  );

  const facts = (
    <>
      <span>Par {hole.par}</span>
      <span className="tnum ml-3">{formatDistance(hole.distance, units)} {unitLabel(units)}</span>
    </>
  );

  const card = 'pointer-events-auto rounded-xl bg-forest-900/92 text-paper shadow-float backdrop-blur-sm';
  const toolOptions = !readOnly && (isDrawTool(tool) || tool === 'tree');

  return (
    <div className="flex h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] min-h-[30rem] sideways:min-h-0 w-full flex-col lg:h-dvh lg:flex-row">
      <h1 className="sr-only">Hole Designer: {present.name || 'Unnamed hole'}</h1>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-15 shrink-0 items-center gap-1 bg-paper px-2 shadow-lift lg:gap-2 lg:px-3">
          <IconButton label="Back to holes" onClick={back} className="size-11"><ChevronLeft size={22} /></IconButton>
          <div className="min-w-0 flex-1">
            <div className="display truncate text-[20px] lg:text-[24px]">{hole.name || 'Unnamed hole'}</div>
            <div className="truncate text-[12.5px] text-ink-2">
              {readOnly ? desktop ? 'Sample hole, read only' : 'Sample hole' : dirty ? 'Unsaved changes' : desktop ? facts : 'Saved'}
            </div>
          </div>
          {readOnly ? (
            <>
              {!desktop && <IconButton label="Hole details" onClick={() => setSheet(true)} className="size-11"><SlidersHorizontal size={19} /></IconButton>}
              <Button variant="primary" aria-label="Duplicate to edit" className="max-lg:px-3" onClick={() => onDuplicate(present.id)}>
                <Copy size={16} aria-hidden />{desktop ? 'Duplicate to edit' : 'Duplicate'}
              </Button>
              {playLink(!desktop)}
            </>
          ) : (
            <>
              <IconButton label="Undo" onClick={doUndo} disabled={!history.past.length && !draft.length} className="size-11"><Undo2 size={19} /></IconButton>
              <IconButton label="Redo" onClick={doRedo} disabled={!history.future.length || draft.length > 0} className="size-11"><Redo2 size={19} /></IconButton>
              {!desktop && <IconButton label="Hole details" onClick={() => setSheet(true)} className="size-11"><SlidersHorizontal size={19} /></IconButton>}
              {(desktop || !playable) && (
                <Button variant="primary" aria-label="Save hole" onClick={() => void save()} disabled={!dirty || saving} className="max-lg:px-3">
                  {desktop ? 'Save hole' : 'Save'}
                </Button>
              )}
              {playable && playLink(!desktop)}
            </>
          )}
        </header>

        <div
          ref={wrap}
          className="relative min-h-0 flex-1"
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' && draft.length && stage.current) setCursor(stage.current.world(e.clientX, e.clientY));
          }}
          onPointerLeave={() => setCursor(null)}
        >
          <CourseStage
            ref={stage}
            hole={hole}
            fitKey={present.id}
            insets={desktop && !readOnly ? { top: 8, right: 0, bottom: 56, left: 92 } : { top: 8, right: 0, bottom: desktop ? 0 : 56, left: 0 }}
            onTap={tapAt}
            label={`Plan of ${hole.name || 'the hole'}`}
            className={cx('absolute! inset-0', !readOnly && tool !== 'select' && 'cursor-crosshair')}
          >
            {!readOnly && (
              <EditorOverlay
                hole={hole} tool={tool} sel={sel} draft={draft} cursor={cursor} smooth={smooth} coarse={coarse}
                startDrag={startDrag} onSelect={setSel} onTapAt={tapAt} onCommit={commit} onFinish={finishShape}
              />
            )}
          </CourseStage>

          {desktop && !readOnly && (
            <div className="pointer-events-none absolute inset-y-3 left-3 flex items-center">
              <div className="pointer-events-auto max-h-full"><ToolBar tool={tool} onPick={pickTool} vertical /></div>
            </div>
          )}

          <div className={cx('absolute right-2 bottom-2 flex flex-col overflow-hidden lg:right-3 lg:bottom-3', card)}>
            <button type="button" aria-label="Zoom in" className="grid size-11 place-items-center hover:bg-paper/10" onClick={() => stage.current?.zoomBy(1.35)}><Plus size={18} /></button>
            <button type="button" aria-label="Zoom out" className="grid size-11 place-items-center hover:bg-paper/10" onClick={() => stage.current?.zoomBy(1 / 1.35)}><Minus size={18} /></button>
            <button type="button" aria-label="Fit hole" className="grid size-11 place-items-center hover:bg-paper/10" onClick={() => stage.current?.fit()}><Maximize size={17} /></button>
          </div>

          <div className={cx('pointer-events-none absolute right-16 bottom-2 left-2 flex flex-col items-start gap-2 lg:bottom-3', readOnly ? 'lg:left-3' : 'lg:left-24')}>
            {!desktop && sel && !readOnly && sel.type !== 'tee' && sel.type !== 'flag' && (
              <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-xl bg-paper p-1.5 pl-3 shadow-float">
                <span className="min-w-0 truncate text-[14px] font-medium">{sel.type === 'shape' && sel.vertex !== undefined ? 'Point' : describeSelection(hole, sel)}</span>
                <SelectionActions hole={hole} sel={sel} actions={actions} compact />
              </div>
            )}
            <div className={cx('max-w-md px-3 py-2', card)}>
              <p role="status" className="text-[13px] leading-snug">
                {readOnly ? 'Samples stay as they are. Duplicate this one to change it.' : instruction(tool, draft.length, sel, coarse)}
              </p>
              {toolOptions && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {isDrawTool(tool) && draft.length > 0 && (
                    <>
                      <Button variant="primary" className="bg-sand! text-forest-950!" onClick={finishShape} disabled={draft.length < MIN_VERTICES}>Finish shape</Button>
                      <Button onClick={() => setDraft([])}>Cancel</Button>
                    </>
                  )}
                  {isDrawTool(tool) && draft.length === 0 && (tool === 'bunker' || tool === 'water') && (
                    <Button onClick={() => addPreset(tool)}>Add a ready-made {tool === 'water' ? 'pond' : 'bunker'}</Button>
                  )}
                  {isDrawTool(tool) && (
                    <Segmented
                      label="Edge style" tone="dark" value={smooth ? 'smooth' : 'sharp'} onChange={(v) => setSmooth(v === 'smooth')}
                      options={[{ value: 'smooth', label: 'Smooth' }, { value: 'sharp', label: 'Sharp' }]}
                    />
                  )}
                  {tool === 'tree' && (
                    <>
                      <Segmented<TreeKind>
                        label="Tree kind" tone="dark" value={treeKind} onChange={setTreeKind}
                        options={[{ value: 'broadleaf', label: 'Broadleaf' }, { value: 'conifer', label: 'Conifer' }]}
                      />
                      <Segmented
                        label="Tree size" tone="dark" value={treeSize} onChange={setTreeSize}
                        options={[{ value: TREE_RADIUS.min + 1, label: 'Small' }, { value: 5, label: 'Medium' }, { value: 7.5, label: 'Large' }]}
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        {!desktop && !readOnly && <ToolBar tool={tool} onPick={pickTool} vertical={false} />}
      </div>

      {desktop ? (
        <aside aria-label="Hole details" className="w-80 shrink-0 overflow-y-auto overscroll-contain border-l border-rule bg-paper p-5">
          <h2 className="display mb-4 text-[26px]">Hole details</h2>
          {readOnly ? (
            <ReadOnlyDetails hole={present} facts={facts} />
          ) : (
            <Inspector hole={present} sel={sel} units={units} issues={issues} warnings={warnings} showIssues={attempted} actions={actions} showActions />
          )}
        </aside>
      ) : (
        <Dialog open={sheet} onClose={() => { finishGesture(); setSheet(false); }} title="Hole details" footer={<Button variant="primary" onClick={() => { finishGesture(); setSheet(false); }}>Done</Button>}>
          {readOnly ? (
            <ReadOnlyDetails hole={present} facts={facts} />
          ) : (
            <Inspector hole={present} sel={sel} units={units} issues={issues} warnings={warnings} showIssues={attempted} actions={actions} showActions={false} />
          )}
        </Dialog>
      )}

      <ConfirmDialog
        open={leaving !== null}
        title="Leave without saving?"
        body={saved ? 'Your changes to this hole will be lost.' : 'This hole has not been saved and will be lost.'}
        confirmLabel="Discard changes"
        onClose={() => setLeaving(null)}
        onConfirm={() => leave(leaving?.href ?? null)}
      />
    </div>
  );
}

function ReadOnlyDetails({ hole, facts }: { hole: Hole; facts: React.ReactNode }) {
  return (
    <div>
      <h3 className="display text-[22px]">{hole.name}</h3>
      <p className="mt-1 text-[14px] text-ink-2">{facts}</p>
      {hole.description && <p className="mt-4">{hole.description}</p>}
      <p className="mt-4 text-[13px] text-ink-2">Trees are scenery only. They never change a simulation.</p>
    </div>
  );
}
