import { z } from "zod";
import catalog from "./differences.json";
import { presentationLabels } from "@/lib/ordering";

// Free text must be reviewed before publication. Response references belong
// only in the structured label field, never in the generated prose.
const prose = z.string().trim().min(1).refine(
  (s) => !/rsp_|gen-|judgment-|gpt|claude|gemini|qwen|openai|anthropic|\b(?:response|answer|candidate)\s+[a-h]\b/i.test(s),
  "Remove model names, identifiers and inline references",
);
export const differenceSchema = z.array(z.object({
  topic: prose,
  positions: z.array(z.object({
    labels: z.string().regex(/^[A-H]+$/),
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
export type DifferenceEntry = { responseIds: string[]; topics: Differences };

export function reviewerDifferences(itemId: string, order: string[]): Differences | undefined {
  const entry = (catalog as Record<string, DifferenceEntry>)[itemId];
  if (!entry || order.length !== 8 || new Set(order).size !== 8 ||
      new Set(entry.responseIds).size !== 8 || entry.responseIds.length !== 8 ||
      order.some((id) => !entry.responseIds.includes(id))) return;

  const parsed = differenceSchema.safeParse(entry.topics);
  if (!parsed.success) return;
  const labels = presentationLabels(order.length);
  const display = new Map(entry.responseIds.map((id, i) => [labels[i], labels[order.indexOf(id)]]));
  return parsed.data.map(({ topic, positions }) => ({
    topic,
    positions: positions.map(({ labels, text }) => ({
      labels: [...labels].map((label) => display.get(label)!).sort().join(""),
      text,
    })),
  }));
}
