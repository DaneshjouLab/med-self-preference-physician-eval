import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "../src/lib/hash";
import type { DifferenceEntry } from "../src/server/differences";

type Catalog = Record<string, DifferenceEntry>;
const groups = ["assigned", "examples"] as const;

// The approval digest binds the reviewed text to its exact response order and
// practice/graded scope. Never promote a different snapshot after assignments change.
export function stageReviewedCatalogs(
  root: string,
  batch: Record<typeof groups[number], Catalog>,
  approval?: string,
) {
  const parts = groups.map((group) => {
    const entries = Object.fromEntries(Object.entries(batch[group]).sort(([a], [b]) => a.localeCompare(b)));
    return { group, entries, text: JSON.stringify(entries, null, 2) + "\n" };
  });
  const digest = sha256Hex(parts.map(({ text }) => text).join(""));
  const dir = join(root, "review", digest);
  if (approval === undefined) {
    mkdirSync(dir, { recursive: true });
    for (const { group, text } of parts) writeFileSync(join(dir, `${group}.json`), text);
  } else {
    if (digest !== approval) throw new Error("Review digest mismatch; recheck the selected batch");
    for (const { group, text } of parts) {
      if (readFileSync(join(dir, `${group}.json`), "utf8") !== text) throw new Error("Review file changed");
    }
  }
  return { digest, dir };
}
