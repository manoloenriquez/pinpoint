import type { CourseShape, Hole, Polygon } from '@/lib/types';

export const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  { x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 },
];
export const sharp = (id: string, points: Polygon, islands?: Polygon[]): CourseShape => ({ id, points, smooth: false, islands });

/** Straight 400-yard test hole with exact rectangular shapes. */
export function testHole(over: Partial<Hole> = {}): Hole {
  return {
    id: 't', name: 'Test', par: 4, distance: 400, description: '',
    tee: { x: 0, y: 0 }, flag: { x: 0, y: 400 },
    green: sharp('g', rect(-15, 385, 15, 415)),
    fairways: [sharp('f', rect(-20, 100, 20, 380))],
    bunkers: [], water: [], boundary: sharp('ob', rect(-60, -20, 60, 440)),
    trees: [], terrainSeed: 1, isSample: false, createdAt: 0, updatedAt: 0, ...over,
  };
}
