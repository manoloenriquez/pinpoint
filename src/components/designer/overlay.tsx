'use client';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { StageSvg, useStage } from '@/components/course/course-stage';
import {
  findShape, insertVertex, interiorPoint, moveSelection, moveVertex, ringOf, type Selection, type ShapeSelection,
} from '@/lib/designer';
import { distance, featurePath, shapeOutline } from '@/lib/geometry';
import type { Hole, Point, Polygon } from '@/lib/types';
import { isDrawTool, type Tool } from './tools';

export interface DragPlan {
  /** The hole after dragging by `delta` yards. */
  make: (delta: Point) => Hole;
  /** A press that did not move. */
  tap?: (at: Point) => void;
}

interface Props {
  hole: Hole;
  tool: Tool;
  sel: Selection | null;
  draft: Point[];
  cursor: Point | null;
  smooth: boolean;
  coarse: boolean;
  startDrag: (e: ReactPointerEvent, plan: DragPlan) => void;
  onSelect: (s: Selection | null) => void;
  onTapAt: (p: Point) => void;
  onCommit: (h: Hole) => void;
  onFinish: () => void;
}

const SAND = 'var(--color-sand)';
const DARK = 'var(--color-forest-950)';
const FILL: Record<string, string> = {
  fairway: 'var(--color-lie-fairway)', bunker: 'var(--color-lie-bunker)', water: 'var(--color-lie-water)', boundary: 'var(--color-paper)',
};

export function EditorOverlay({ hole, tool, sel, draft, cursor, smooth, coarse, startDrag, onSelect, onTapAt, onCommit, onFinish }: Props) {
  const { screen } = useStage();
  const hit = coarse ? 22 : 14;
  const path = (ps: Polygon, closed = true) => ps.map((p, i) => `${i ? 'L' : 'M'}${screen(p).x.toFixed(1)} ${screen(p).y.toFixed(1)}`).join('') + (closed ? 'Z' : '');
  const drawing = isDrawTool(tool);

  const shapeSel = !drawing && sel?.type === 'shape' ? sel : null;
  const shape = shapeSel ? findShape(hole, shapeSel.kind, shapeSel.id) : null;
  const ring = shapeSel && shape ? ringOf(hole, shapeSel) : null;
  const outline = shapeSel && shape ? shapeOutline(shape) : null;
  const active = outline && shapeSel ? (shapeSel.island === undefined ? outline.outer : outline.islands[shapeSel.island]) : null;
  const base: ShapeSelection | null = shapeSel ? { type: 'shape', kind: shapeSel.kind, id: shapeSel.id, island: shapeSel.island } : null;

  /** Handles overlap when zoomed out, so a press goes to whichever point is nearest, not whichever is drawn last. */
  const nearestIndex = (e: ReactPointerEvent, points: Point[]) => {
    const r = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    let best = 0;
    points.forEach((p, i) => {
      if (distance(screen(p), at) < distance(screen(points[best]), at)) best = i;
    });
    return best;
  };

  const drag = (e: ReactPointerEvent, target: Selection) =>
    startDrag(e, { make: (d) => moveSelection(hole, target, d.x, d.y), tap: onTapAt });

  /**
   * On a small shape the finger-sized handles cover the whole inside. A press nearer the middle than the handle
   * still moves the shape, so it never becomes impossible to drag.
   */
  const grabsBody = (e: ReactPointerEvent, handle: Point) => {
    if (!active || !base || base.kind === 'boundary') return false;
    const r = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (distance(at, screen(interiorPoint(active))) >= distance(at, screen(handle))) return false;
    onSelect(base);
    drag(e, base);
    return true;
  };

  const vertexDown = (e: ReactPointerEvent) => {
    if (!base || !ring) return;
    const i = nearestIndex(e, ring);
    const from = ring[i];
    if (grabsBody(e, from)) return;
    onSelect({ ...base, vertex: i });
    startDrag(e, { make: (d) => moveVertex(hole, base, i, { x: from.x + d.x, y: from.y + d.y }) });
  };

  const smoothed = shape?.smooth && ring && active && active.length === ring.length * 10;
  const mids = ring
    ? ring.map((p, i) => {
        const q = ring[(i + 1) % ring.length];
        return smoothed ? active![i * 10 + 5] : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      })
    : [];

  // Dots shrink with the shape so a small bunker is not hidden under its own handles.
  const spacing = ring ? ring.reduce((sum, p, i) => sum + distance(screen(p), screen(ring[(i + 1) % ring.length])), 0) / ring.length : 0;
  const dot = Math.max(2.5, Math.min(5.5, spacing * 0.22));

  const midDown = (e: ReactPointerEvent, i: number) => {
    if (!base) return;
    const from = mids[i];
    if (grabsBody(e, from)) return;
    const inserted = insertVertex(hole, base, i, from);
    onSelect({ ...base, vertex: i + 1 });
    startDrag(e, {
      make: (d) => moveVertex(inserted, base, i + 1, { x: from.x + d.x, y: from.y + d.y }),
      tap: () => onCommit(inserted),
    });
  };

  const tee = screen(hole.tee);
  const flag = screen(hole.flag);
  const tree = !drawing && sel?.type === 'tree' ? hole.trees.find((t) => t.id === sel.id) : null;
  const movable = tool === 'select' || tool === 'tee' || tool === 'green';

  const preview = cursor && draft.length ? [...draft, cursor] : draft;

  return (
    <StageSvg>
      {outline && active && base && (
        <g>
          <path d={path(active)} fill="none" stroke={DARK} strokeOpacity={0.55} strokeWidth={4.5} />
          <path d={path(active)} fill={SAND} fillOpacity={0.14} stroke={SAND} strokeWidth={2} />
          {/* Grab the body to move it; the boundary covers the whole hole, so only its edge grabs. */}
          <path
            data-testid="shape-body"
            d={path(active)}
            fill="none"
            stroke="transparent"
            strokeWidth={hit * 2}
            className="cursor-move"
            style={{ pointerEvents: base.kind === 'boundary' ? 'stroke' : 'all' }}
            onPointerDown={(e) => { onSelect(base); drag(e, base); }}
          />
        </g>
      )}

      {movable && !(sel?.type === 'shape' && sel.vertex !== undefined) && (
        <g>
          {(tool === 'select' || tool === 'tee') && (
            <circle
              data-testid="tee-handle" cx={tee.x} cy={tee.y} r={hit} fill="transparent" className="cursor-move" style={{ pointerEvents: 'all' }}
              onPointerDown={(e) => { onSelect({ type: 'tee' }); drag(e, { type: 'tee' }); }}
            />
          )}
          {(tool === 'select' || tool === 'green') && (
            <circle
              data-testid="flag-handle" cx={flag.x} cy={flag.y - 8} r={hit} fill="transparent" className="cursor-move" style={{ pointerEvents: 'all' }}
              onPointerDown={(e) => { onSelect({ type: 'flag' }); drag(e, { type: 'flag' }); }}
            />
          )}
        </g>
      )}
      {!drawing && (sel?.type === 'tee' || sel?.type === 'flag') && (
        <circle cx={sel.type === 'tee' ? tee.x : flag.x} cy={sel.type === 'tee' ? tee.y : flag.y} r={13} fill="none" stroke={SAND} strokeWidth={2.5} />
      )}

      {tree && (
        <g>
          <circle cx={screen(tree).x} cy={screen(tree).y} r={Math.max(10, tree.r * (screen({ x: tree.x + 1, y: tree.y }).x - screen(tree).x) + 3)} fill="none" stroke={SAND} strokeWidth={2.5} />
          <circle
            data-testid="tree-handle" cx={screen(tree).x} cy={screen(tree).y} r={hit + 2} fill="transparent" className="cursor-move" style={{ pointerEvents: 'all' }}
            onPointerDown={(e) => drag(e, { type: 'tree', id: tree.id })}
          />
        </g>
      )}

      {ring &&
        mids.map((m, i) => {
          if (distance(screen(ring[i]), screen(ring[(i + 1) % ring.length])) < hit * 2.4) return null;
          const p = screen(m);
          return (
            <g key={`m${i}`}>
              <circle cx={p.x} cy={p.y} r={4} fill={DARK} fillOpacity={0.75} stroke={SAND} strokeWidth={1.5} />
              <circle data-testid="midpoint" cx={p.x} cy={p.y} r={hit} fill="transparent" className="cursor-copy" style={{ pointerEvents: 'all' }} onPointerDown={(e) => midDown(e, i)} />
            </g>
          );
        })}
      {ring &&
        ring.map((v, i) => {
          const p = screen(v);
          const on = shapeSel?.vertex === i;
          return (
            <g key={`v${i}`}>
              <circle cx={p.x} cy={p.y} r={on ? dot + 2 : dot} fill={on ? 'var(--color-paper)' : SAND} stroke={DARK} strokeWidth={on ? 2.5 : 1.25} />
              <circle data-testid="vertex" cx={p.x} cy={p.y} r={hit} fill="transparent" className="cursor-move" style={{ pointerEvents: 'all' }} onPointerDown={vertexDown} />
            </g>
          );
        })}

      {drawing && draft.length > 0 && (
        <g>
          {preview.length >= 3 && <path d={path(featurePath(preview, smooth))} fill={FILL[tool]} fillOpacity={tool === 'boundary' ? 0.1 : 0.5} />}
          <path d={preview.length >= 3 ? path(featurePath(preview, smooth)) : path(preview, false)} fill="none" stroke={DARK} strokeOpacity={0.55} strokeWidth={4.5} />
          <path d={preview.length >= 3 ? path(featurePath(preview, smooth)) : path(preview, false)} fill="none" stroke={SAND} strokeWidth={2} />
          {draft.map((v, i) => (
            <circle key={i} data-testid="draft-point" cx={screen(v).x} cy={screen(v).y} r={5} fill={SAND} stroke={DARK} strokeWidth={1.5} />
          ))}
          {draft.length >= 3 && (
            <g>
              <circle cx={screen(draft[0]).x} cy={screen(draft[0]).y} r={10} fill="none" stroke={SAND} strokeWidth={2} />
              <circle
                data-testid="close-shape" cx={screen(draft[0]).x} cy={screen(draft[0]).y} r={hit} fill="transparent" style={{ pointerEvents: 'all' }}
                onPointerDown={(e) => { e.stopPropagation(); onFinish(); }}
              />
            </g>
          )}
        </g>
      )}
    </StageSvg>
  );
}
