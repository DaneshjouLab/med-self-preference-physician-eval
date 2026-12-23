import { describe, expect, it } from "vitest";
import catalog from "@/server/differences.json";
import { differenceSchema, reviewerDifferences as mapDifferences, reviewerSummaries as mapSummaries, summarySchema, type DifferenceEntry } from "@/server/differences";

const entries: Record<string, DifferenceEntry> = catalog;
const reviewerDifferences = (id: string, order: string[]) => mapDifferences(id, order, entries);
const reviewerSummaries = (id: string, order: string[]) => mapSummaries(id, order, entries);

describe("single-turn differences", () => {
  it("maps every attribution to the assigned display order without returning IDs", () => {
    for (const [id, { responseIds, topics }] of Object.entries(entries)) {
      expect(reviewerDifferences(id, responseIds)).toEqual(topics);
      if (!topics) continue;
      const reversed = reviewerDifferences(id, [...responseIds].reverse())!;
      expect(JSON.stringify(reversed)).not.toMatch(/rsp_|gen-|pocqi_/);
      for (const [i, topic] of topics.entries()) {
        for (const [j, position] of topic.positions.entries()) {
          const expected = [...position.labels].map((l) => "HGFEDCBA"["ABCDEFGH".indexOf(l)]).sort();
          expect(reversed[i].positions[j]).toEqual({ labels: expected.join(""), text: position.text });
        }
      }
    }
  });

  it("returns summaries in display order, not source order", () => {
    for (const [id, { responseIds, summaries }] of Object.entries(entries)) {
      expect(reviewerSummaries(id, responseIds)).toEqual(summaries);
      if (!summaries) continue;
      const rotated = reviewerSummaries(id, [...responseIds.slice(1), responseIds[0]])!;
      expect(Object.keys(rotated)).toEqual([..."ABCDEFGH"]);
      expect(Object.values(rotated)).toEqual([..."BCDEFGHA"].map((label) => summaries[label]));
      expect(JSON.stringify(rotated)).not.toMatch(/rsp_|gen-|pocqi_/);
      expect(reviewerSummaries(id, ["other", ...responseIds.slice(1)])).toBeUndefined();
    }
  });

  it("requires eight blinded summaries, each at most 50 words", () => {
    const valid = Object.fromEntries([..."ABCDEFGH"].map((label) => [label, "word ".repeat(50)]));
    expect(summarySchema.safeParse(valid).success).toBe(true);
    for (const invalid of [{ I: "Extra" }, { A: undefined }, { A: "" }, { B: "Response D" },
      { C: "word ".repeat(51) }, { D: "rsp_123" }]) {
      expect(summarySchema.safeParse({ ...valid, ...invalid }).success).toBe(false);
    }
  });

  it("omits missing or mismatched comparisons", () => {
    const [id, { responseIds }] = Object.entries(catalog)[0];
    expect(reviewerDifferences("missing", responseIds)).toBeUndefined();
    expect(reviewerDifferences(id, ["other", ...responseIds.slice(1)])).toBeUndefined();
    expect(reviewerDifferences(id, Array(8).fill(responseIds[0]))).toBeUndefined();
  });

  it("accepts zero or one topic but rejects ambiguous, unblinded or oversized output", () => {
    const topic = { topic: "Timing", positions: [{ labels: "AC", text: "Now" }, { labels: "B", text: "Later" }] };
    expect(differenceSchema.parse([])).toEqual([]);
    expect(differenceSchema.parse([topic])).toEqual([topic]);
    expect(differenceSchema.safeParse(Array(6).fill(topic)).success).toBe(false);
    for (const invalid of [{ labels: "CB" }, { labels: "I" }, { text: "Response A" },
      { text: "rsp_123" }, { text: "GPT" }, { text: "word ".repeat(150) }]) {
      const positions = [topic.positions[0], { ...topic.positions[1], ...invalid }];
      expect(differenceSchema.safeParse([{ ...topic, positions }]).success).toBe(false);
    }
  });
});
