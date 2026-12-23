import { setTimeout as delay } from "node:timers/promises";
import { RetryableProviderError } from "./structured-llm";

export function summaryConcurrency(value = "10") {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 10) {
    throw new Error("SUMMARY_CONCURRENCY must be an integer from 1 to 10");
  }
  return count;
}

// Stop dispatching on a fatal error, but drain outstanding writes before closing Postgres.
export async function runPool<T>(
  items: T[], concurrency: number, processItem: (item: T, signal: AbortSignal) => Promise<void>,
) {
  const stop = new AbortController();
  let next = 0;
  async function worker() {
    while (!stop.signal.aborted && next < items.length) {
      try {
        await processItem(items[next++], stop.signal);
      } catch (error) {
        stop.abort(error);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, worker));
  stop.signal.throwIfAborted();
}

export function backoff(attempt: number, signal: AbortSignal) {
  return delay(2000 * 2 ** attempt + Math.random() * 500, undefined, { signal });
}

export async function withBackoff<T>(request: () => Promise<T>, signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      return await request();
    } catch (error) {
      if (!(error instanceof RetryableProviderError) || attempt >= 2) throw error;
      await backoff(attempt, signal);
    }
  }
}
