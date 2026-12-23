import type { Hole } from '../types';
import { compileHole } from './classify';
import { simulate, type SimulatedShots, type SimulationInput } from './engine';
import { optimize, type OptimizeInput, type OptimizeResult } from './strategy';

/** Jobs carry the plain hole; compiling it is cheap and avoids shipping index structures between threads. */
export type SimJob = { kind: 'simulate'; hole: Hole } & Omit<SimulationInput, 'hole'>;
export type OptimizeJob = { kind: 'optimize'; hole: Hole } & Omit<OptimizeInput, 'hole'>;
export type Job = SimJob | OptimizeJob;
export type ResultOf<J extends Job> = J extends SimJob ? SimulatedShots | null : OptimizeResult;

export interface WorkerRequest {
  id: number;
  job: Job;
}
export interface WorkerResponse {
  id: number;
  result?: SimulatedShots | OptimizeResult | null;
  error?: string;
}

export function handle(job: Job): SimulatedShots | OptimizeResult | null {
  const hole = compileHole(job.hole);
  return job.kind === 'simulate' ? simulate({ ...job, hole }) : optimize({ ...job, hole });
}
