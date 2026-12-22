import { describe, expect, it } from "vitest";
import catalog from "@/server/differences.json";
import { differenceSchema, reviewerDifferences } from "@/server/differences";

describe("single-turn differences", () => {
  it("maps every attribution to the assigned display order without returning IDs", () => {
    for (const [id, { responseIds, topics }] of Object.entries(catalog)) {
      expect(reviewerDifferences(id, responseIds)).toEqual(topics);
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
