import { handle, type WorkerRequest } from '@/lib/sim/protocol';

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, job } = e.data;
  try {
    const result = handle(job);
    const transfer = result && 'landings' in result ? [result.landings.buffer, result.lies.buffer] : [];
    self.postMessage({ id, result }, { transfer: transfer as Transferable[] });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
