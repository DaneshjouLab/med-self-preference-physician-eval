import { describe, expect, it } from "vitest";
import {
  competitionRanks, completionProblems, emptyEvaluationState, evaluationStateSchema, hasAnyInput, rankingProblems,
  placeEntry, reorderRanking, scoreSum, sortLabelsByScore, strictRanking,
} from "@/lib/evaluation";
import { presentationLabels } from "@/lib/ordering";
import { DEFAULT_INSTRUMENT_CONFIG as config } from "@/lib/rubric";
import { completeState } from "./helpers";

const labels = presentationLabels(8);

describe("ranking validation", () => {
  it("normalizes a legacy strict permutation to singleton groups", () => {
    const state = evaluationStateSchema.parse({ ...completeState(), ranking: labels });
    expect(state.ranking).toEqual(strictRanking(labels));
    expect(rankingProblems(labels, state.ranking, "strict")).toEqual([]);
  });
  it("rejects missing, duplicate, unknown, empty and mixed groups", () => {
    expect(rankingProblems(labels, null, "ties_allowed")).not.toEqual([]);
    expect(rankingProblems(labels, [labels.slice(1)], "ties_allowed").join()).toMatch(/Missing/);
    expect(rankingProblems(labels, [labels, ["A"]], "ties_allowed").join()).toMatch(/more than once/);
    expect(rankingProblems(labels, [labels, ["Z"]], "ties_allowed").join()).toMatch(/Unknown/);
    for (const ranking of [[], [labels, []], [["A"], ...labels.slice(1)]]) {
      expect(evaluationStateSchema.safeParse({ ...completeState(), ranking }).success).toBe(false);
    }
  });
  it("places entries on either side, then separates them without changing unrelated ties", () => {
    const groups = [["A", "B"], ["C", "D"], ["E"], ["F", "G", "H"]];
    const merged = placeEntry(groups, "E", 1, "left");
    expect(merged).toEqual([["A", "B"], ["E", "C", "D"], ["F", "G", "H"]]);
    expect(placeEntry(merged, "E", 1, "after")).toEqual(groups);
    expect(placeEntry(groups, "B", 2, "right")).toEqual([["A"], ["C", "D"], ["E", "B"], ["F", "G", "H"]]);
    expect(placeEntry(groups, "C", 0, "before")).toEqual([["C"], ["A", "B"], ["D"], ["E"], ["F", "G", "H"]]);
    expect(placeEntry(groups, "E", 1, "after")).toBe(groups);
    expect([...competitionRanks(merged).values()]).toEqual([1, 1, 3, 3, 3, 6, 6, 6]);
    expect(rankingProblems(labels, merged, "strict").join()).toMatch(/Ties/);
    expect(rankingProblems(labels, [labels], "ties_allowed")).toEqual([]);
  });
});

describe("ranking confidence", () => {
  it("leaves new and legacy rankings unrated without blocking completion", () => {
    expect(emptyEvaluationState(labels).rankingConfidence).toBeNull();
    const { rankingConfidence, ...legacy } = completeState();
    expect(rankingConfidence).toBeNull();
    const restored = evaluationStateSchema.parse(legacy);
    expect(restored.rankingConfidence).toBeNull();
    expect(completionProblems(labels, restored, { ...config, errorMode: "off" })).toEqual([]);
  });

  it("accepts only integers from 1 to 5 or an empty rating", () => {
    const state = completeState();
    for (const rankingConfidence of [null, 1, 2, 3, 4, 5]) {
      expect(evaluationStateSchema.safeParse({ ...state, rankingConfidence }).success).toBe(true);
    }
    for (const rankingConfidence of [0, 6, 2.5, "3"]) {
      expect(evaluationStateSchema.safeParse({ ...state, rankingConfidence }).success).toBe(false);
    }
  });

  it("counts a rating as work and resets it along with confirmation when reordering", () => {
    expect(hasAnyInput({ ...emptyEvaluationState(labels), rankingConfidence: 1 })).toBe(true);
    const state = { ...completeState(), rankingConfidence: 5 };
    const next = reorderRanking(state, [labels]);
    expect(next).toMatchObject({ ranking: [labels], rankingConfirmed: false, rankingConfidence: null });
    expect(next.responses).toEqual(state.responses);
  });
});

describe("completion", () => {
  it("requires an explicit confirmation of the ranking", () => {
    const s = completeState();
    s.rankingConfirmed = false;
    expect(completionProblems(labels, s, config)).toContain(
      "Ranking has not been confirmed.",
    );
  });

  it("requires all 40 rubric scores only when rubric mode is required", () => {
    const s = completeState();
    delete s.responses.C.scores.verifiability;
    expect(completionProblems(labels, s, { ...config, errorMode: "off" }).join()).toMatch(/Response C/);
    expect(completionProblems(labels, s, { ...config, rubricMode: "optional", errorMode: "off" })).toEqual([]);
    expect(completionProblems(labels, s, { ...config, rubricMode: "off", errorMode: "off" })).toEqual([]);
  });

  it("does not derive the ranking from rubric scores", () => {
    const s = completeState();
    // Response A has the lowest accuracy but the ranking puts H first; both are accepted as-is.
    expect(scoreSum(s.responses.A)).toBe(12);
    expect(completionProblems(labels, s, config)).toEqual([]);
    expect(s.ranking![0]).toEqual(["H"]);
  });

  it("starts empty", () => {
    expect(emptyEvaluationState(labels).ranking).toBeNull();
  });
});

describe("sortLabelsByScore", () => {
  it("orders responses by descending total score, keeping ties in current order and unscored at the bottom", () => {
    const order = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const scores: Record<string, number | null> = {
      A: 15,
      B: null,
      C: 22,
      D: 15,
      E: 25,
      F: null,
      G: 22,
      H: 10,
    };
    expect(sortLabelsByScore(order, scores)).toEqual(["E", "C", "G", "A", "D", "H", "B", "F"]);
  });

  it("preserves order when no responses are scored", () => {
    const order = ["D", "B", "A", "C"];
    expect(sortLabelsByScore(order, { A: null, B: null, C: null, D: null })).toEqual(order);
  });
});
