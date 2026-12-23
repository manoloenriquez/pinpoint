import { bearing, DEG, distance, pointAt, wrapAngle } from '../geometry';
import type { Point } from '../types';
import { classifyIndex, LIE_INDEX, type CompiledHole } from './classify';

/**
 * A sensible opening target: the middle of the widest stretch of fairway at the club's carry, or the flag when
 * the green is within reach or there is no fairway at that distance.
 */
export function defaultTarget(hole: CompiledHole, start: Point, carry: number): Point {
  const toFlag = distance(start, hole.flag);
  if (carry >= toFlag - 12) return hole.flag;
  const direct = bearing(start, hole.flag);
  let run: number[] = [];
  let best: number[] = [];
  for (let a = -60; a <= 60; a++) {
    const p = pointAt(start, direct + a * DEG, carry);
    if (classifyIndex(hole, p.x, p.y) === LIE_INDEX.fairway) run.push(a);
    else run = [];
    if (run.length > best.length) best = [...run];
  }
  if (!best.length) return pointAt(start, direct, carry);
  return pointAt(start, wrapAngle(direct + ((best[0] + best[best.length - 1]) / 2) * DEG), carry);
}
