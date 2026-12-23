import { z } from "zod";
import { presentationLabels } from "@/lib/ordering";

// Allow compounds like "oxygen-delivery", but still catch UUIDs attached to other text.
const generationId = /(?<![a-z])gen-|gen-[0-9a-f]{8}/i;

// Free text must be reviewed before publication. Response references belong
// only in the structured label field, never in the generated prose.
const prose = z.string().trim().min(1).refine(
  (s) => !generationId.test(s) &&
    !/rsp_|judgment-|pocqi_|medsp_|gpt|claude|gemini|qwen|openai|anthropic|\b(?:response|answer|candidate|conversation|clinician)\s+[a-h]\b/i.test(s),
  "Remove model names, identifiers and inline references",
);
export const differenceSchema = z.array(z.object({
  topic: prose,
  positions: z.array(z.object({
    labels: z.string().regex(/^[A-H]+$/).transform((s) => [...s].sort().join("")),
    text: prose,
  }).strict()).min(2).max(8),
}).strict()).max(5).refine((topics) => {
  const words = (s: string) => s.split(/\s+/).length;
  let count = 0;
  for (const { topic, positions } of topics) {
    const labels = positions.map((p) => p.labels).join("");
    if (new Set(labels).size !== labels.length) return false;
    count += words(topic) + labels.length;
    for (const p of positions) count += words(p.text);
  }
  return count <= 150;
}, "Use each label once per topic and at most 150 words including headings and labels");

export type Differences = z.infer<typeof differenceSchema>;
const labels = presentationLabels(8);
export const summarySchema = z.record(
  z.string().regex(/^[A-H]$/),
  prose.refine((s) => s.split(/\s+/).length <= 50, "Maximum 50 words per response"),
).refine((summaries) => labels.every((label) => summaries[label]), "Provide one summary for each response A-H");
export type DifferenceEntry = {
  responseIds: string[];
  topics?: Differences;
  summaries?: Record<string, string>;
};

function matchingEntry(entry: DifferenceEntry | undefined, order: string[]) {
  if (!entry || order.length !== 8 || new Set(order).size !== 8 ||
      new Set(entry.responseIds).size !== 8 || entry.responseIds.length !== 8 ||
      order.some((id) => !entry.responseIds.includes(id))) return;
  return entry;
}

export function reviewerSummaries(itemId: string, order: string[], entries: Record<string, DifferenceEntry>): Record<string, string> | undefined {
  const entry = matchingEntry(entries[itemId], order);
  if (!entry?.summaries) return;
  const parsed = summarySchema.safeParse(entry.summaries);
  if (!parsed.success) return;
  return Object.fromEntries(order.map((id, i) => [
    labels[i], parsed.data[labels[entry.responseIds.indexOf(id)]],
  ]));
}

export function reviewerDifferences(itemId: string, order: string[], entries: Record<string, DifferenceEntry>): Differences | undefined {
  const entry = matchingEntry(entries[itemId], order);
  if (!entry?.topics) return;
  const parsed = differenceSchema.safeParse(entry.topics);
  if (!parsed.success) return;
  const display = new Map(entry.responseIds.map((id, i) => [labels[i], labels[order.indexOf(id)]]));
  return parsed.data.map(({ topic, positions }) => ({
    topic,
    positions: positions.map(({ labels, text }) => ({
      labels: [...labels].map((label) => display.get(label)!).sort().join(""),
      text,
    })),
  }));
}
