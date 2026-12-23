import { expect, it, vi } from "vitest";
import { runPool, summaryConcurrency, withBackoff } from "../scripts/summary-pool";

it("runs at most ten cases concurrently and processes each exactly once", async () => {
  const cases = Array.from({ length: 37 }, (_, n) => n);
  const saved: number[] = [];
  let active = 0, peak = 0;
  await runPool(cases, summaryConcurrency(), async (id) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    saved.push(id);
    active--;
  });
  expect(peak).toBe(10);
  expect(saved.sort((a, b) => a - b)).toEqual(cases);
  expect(summaryConcurrency("3")).toBe(3);
  for (const value of ["0", "11", "2.5", "bad"]) expect(() => summaryConcurrency(value)).toThrow();
});

it("stops dispatching on billing failure without losing in-flight results", async () => {
  const started: number[] = [], saved: number[] = [];
  const request = vi.fn(async () => { throw new Error("HTTP 402"); });
  await expect(runPool([1, 2, 3, 4], 2, async (id, signal) => {
    started.push(id);
    if (id === 1) await withBackoff(request, signal);
    await new Promise(resolve => setImmediate(resolve));
    saved.push(id);
  })).rejects.toThrow("HTTP 402");
  expect(request).toHaveBeenCalledTimes(1);
  expect(started).toEqual([1, 2]);
  expect(saved).toEqual([2]);
});
