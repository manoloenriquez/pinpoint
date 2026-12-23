'use client';
import { useMemo } from 'react';
import { bearing, boundsOf, pointAt, type Bounds } from '@/lib/geometry';
import { compileHole } from '@/lib/sim/classify';
import { buildModel, drawDeviates, evaluate } from '@/lib/sim/engine';
import { defaultTarget } from '@/lib/sim/aim';
import type { Deviate } from '@/lib/stats';
import type { Hole } from '@/lib/types';
import { EllipseLayer, ShotsLayer } from '@/components/simulator/layers';
import { CourseStage } from './course-stage';
import type { Insets } from './view';

/** Framing for a shot pattern that lands `carry` yards up the hole. */
export function patternFrame(hole: Hole, carry: number): Bounds {
  const c = pointAt(hole.tee, 0, carry);
  return boundsOf([{ x: hole.tee.x - 48, y: c.y - 52 }, { x: hole.tee.x + 60, y: c.y + 48 }]);
}

/** Non-interactive picture of a real simulation: these shots, on this hole, from the tee. */
export function LiveHole({ hole, shots, frame, insets, className }: { hole: Hole; shots: Deviate[]; frame?: Bounds; insets?: Insets; className?: string }) {
  const sim = useMemo(() => {
    const model = buildModel(shots, 'smoothed');
    if (!model) return null;
    const compiled = compileHole(hole);
    const theta = bearing(hole.tee, defaultTarget(compiled, hole.tee, model.mean.y));
    return { model, theta, result: evaluate(drawDeviates(model, 1500, 7), compiled, hole.tee, theta, true) };
  }, [hole, shots]);
  return (
    <CourseStage hole={hole} fitKey={hole.id} frame={frame} insets={insets} markers={false} label={`${hole.name} with a simulated shot pattern`} className={`pointer-events-none ${className ?? ''}`}>
      {sim && <ShotsLayer shots={sim.result} start={hole.tee} flight={0} />}
      {sim && <EllipseLayer model={sim.model} start={hole.tee} theta={sim.theta} labels={false} />}
    </CourseStage>
  );
}
