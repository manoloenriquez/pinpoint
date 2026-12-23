import { handle, type Job, type ResultOf, type WorkerRequest, type WorkerResponse } from './protocol';

interface Entry {
  id: number;
  job: Job;
  resolve: (r: unknown) => void;
  reject: (e: Error) => void;
}

/**
 * One worker that runs one job at a time and keeps only the newest request waiting. A superseded request resolves
 * to undefined, so callers never apply stale numbers. Without worker support, jobs run on the main thread.
 */
export class LatestRunner {
  private worker: Worker | null = null;
  private broken = false;
  private running: Entry | null = null;
  private waiting: Entry | null = null;
  private nextId = 1;

  run<J extends Job>(job: J): Promise<ResultOf<J> | undefined> {
    return new Promise((resolve, reject) => {
      this.waiting?.resolve(undefined);
      this.waiting = { id: this.nextId++, job, resolve: resolve as (r: unknown) => void, reject };
      this.pump();
    });
  }

  private pump(): void {
    if (this.running || !this.waiting) return;
    const e = (this.running = this.waiting);
    this.waiting = null;
    const w = this.ensure();
    if (w) w.postMessage({ id: e.id, job: e.job } satisfies WorkerRequest);
    else this.local(e);
  }

  private ensure(): Worker | null {
    if (this.worker || this.broken) return this.worker;
    try {
      const w = new Worker(new URL('../../workers/sim.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (m: MessageEvent<WorkerResponse>) => {
        const e = this.running;
        if (!e || e.id !== m.data.id) return;
        if (m.data.error) this.finish(() => e.reject(new Error(m.data.error)));
        // A newer request makes this answer stale.
        else this.finish(() => e.resolve(this.waiting ? undefined : m.data.result));
      };
      w.onerror = () => {
        // The script could not load or crashed: carry on without it.
        this.broken = true;
        w.terminate();
        this.worker = null;
        if (this.running) this.local(this.running);
      };
      this.worker = w;
    } catch {
      this.broken = true;
    }
    return this.worker;
  }

  private local(e: Entry): void {
    setTimeout(() => {
      try {
        const r = handle(e.job);
        this.finish(() => e.resolve(this.waiting ? undefined : r));
      } catch (err) {
        this.finish(() => e.reject(err as Error));
      }
    });
  }

  private finish(settle: () => void): void {
    settle();
    this.running = null;
    this.pump();
  }
}

/** Separate runners, so a strategy search never delays the outcome panel. */
export const simRunner = new LatestRunner();
export const strategyRunner = new LatestRunner();
