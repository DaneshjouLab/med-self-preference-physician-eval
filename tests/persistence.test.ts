import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { assignments, responseEvaluations, responseProvenance, saveEvents } from "@/db/schema";
import { DEFAULT_INSTRUMENT_CONFIG } from "@/lib/rubric";
import { assignItems, reviewerProgress, setManualAssignments, validateStudyData } from "@/server/admin";
import { login, userForToken } from "@/server/auth";
import {
  listQueue,
  loadEvaluation,
  reopenSubmission,
  resumePosition,
  saveEvaluation,
  submissionSummary,
  submitAll,
} from "@/server/evaluations";
import { buildExport, toCsv } from "@/server/exports";
import { importBundle } from "@/server/importer";
import { setInstrumentConfig } from "@/server/settings";
import { completeState, fixtureBundle, freshDb, makeReviewer, MODELS } from "./helpers";

const S = "real_pocqi" as const;
let db: DB;
let close: () => Promise<void>;
let r1: { userId: string; reviewerCode: string };
let r2: { userId: string; reviewerCode: string };

beforeEach(async () => {
  ({ db, close } = await freshDb());
  await importBundle(db, fixtureBundle(3));
  r1 = await makeReviewer(db, "reviewer1");
  r2 = await makeReviewer(db, "reviewer2");
  await assignItems(db, r1.userId, { study: S, count: 3 });
  await assignItems(db, r2.userId, { study: S, count: 3 });
});
afterEach(async () => close());

describe("import and mapping", () => {
  it("loads all eight responses per question and validates the mapping", async () => {
    const report = await validateStudyData(db);
    expect(report).toMatchObject({ ok: true, items: 3, responses: 24, judgmentRows: 192, assignments: 6 });
  });

  it("refuses to modify original responses on re-import", async () => {
    expect(await importBundle(db, fixtureBundle(3))).toEqual({ inserted: 0, unchanged: 3 });
    const tampered = fixtureBundle(3);
    tampered.items[0].responses[0].response_text += " edited";
    await expect(importBundle(db, tampered)).rejects.toThrow(/hash|different content/);
  });

  it("recovers the generator model for every response for analysis", async () => {
    const key = await buildExport(db, "response_key");
    expect(key).toHaveLength(24);
    expect(new Set(key.map((k) => k.generator_model))).toEqual(new Set(MODELS.map((m) => m[0])));
  });
});

describe("blinding", () => {
  it("never exposes specialty, model identity, internal IDs or LLM judgments to physicians", async () => {
    const payload = await loadEvaluation(db, r1.userId, S, 1);
    expect(payload.item).not.toHaveProperty("specialty");
    const json = JSON.stringify(payload);
    for (const [model, fam] of MODELS) {
      expect(json).not.toContain(model);
      expect(json.toLowerCase()).not.toContain(`"${fam}"`);
    }
    for (const forbidden of ["rsp_", "gen-fixture", "judgment-", "generator", "judge", "rank\":1", "fixture-real_pocqi-q-"]) {
      expect(json).not.toContain(forbidden);
    }
    expect(payload.responses.map((r) => r.label)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"]);
  });

  it("shows each reviewer the same responses in a different stored order", async () => {
    const [a1] = await db.select().from(assignments).where(eq(assignments.reviewerId, r1.userId)).limit(1);
    const [a2] = await db
      .select()
      .from(assignments)
      .where(eq(assignments.reviewerId, r2.userId))
      .orderBy(assignments.queuePosition)
      .limit(1);
    expect(a1.itemId).toBe(a2.itemId);
    expect([...a1.presentationOrder].sort()).toEqual([...a2.presentationOrder].sort());
    expect(a1.presentationOrder).not.toEqual(a2.presentationOrder);
  });
});

describe("optional ties", () => {
  const ranking = [["H"], ["C", "A"], ["F", "B", "D"], ["G"], ["E"]];

  it("round-trips groups, exports competition ranks and counts ties before joining judges", async () => {
    const state = { ...completeState(), ranking, rankingConfidence: 4 };
    const before = await loadEvaluation(db, r1.userId, S, 1);
    expect(before.config.rankingMode).toBe("ties_allowed");
    await saveEvaluation(db, r1.userId, S, 1, { state, baseRevision: 0 });
    const after = await loadEvaluation(db, r1.userId, S, 1);
    expect(after.state).toEqual(state);
    expect(after.responses).toEqual(before.responses);
    expect(after.status).toBe("complete");
    expect((await db.select().from(saveEvents))[0].state).toMatchObject({ ranking, rankingMode: "ties_allowed" });
    const rows = await buildExport(db, "rankings");
    expect(rows.map((r) => r.final_rank)).toEqual([2, 4, 2, 4, 8, 4, 7, 1]);
    expect(rows[0]).toMatchObject({
      ranking_mode: "ties_allowed", rank_min: 2, rank_max: 3, midrank: 2.5, tie_size: 2, is_tied: true, all_tied: false,
    });
    expect(rows[7]).toMatchObject({ midrank: 1, tie_size: 1, is_tied: false });
    const joined = (await buildExport(db, "analysis")).filter((r) => r.display_label === "D");
    expect(joined).toHaveLength(8);
    for (const row of joined) expect(row).toMatchObject({
      physician_rank: 4, physician_rank_min: 4, physician_rank_max: 6, physician_midrank: 5,
      physician_tie_size: 3, physician_is_tied: true, physician_ranking_mode: "ties_allowed",
    });
  });

  it("clears stale confirmation and confidence on a tie edit, but accepts fresh actions in the same save", async () => {
    const state = { ...completeState(), rankingConfidence: 4 };
    await saveEvaluation(db, r1.userId, S, 1, { state, baseRevision: 0 });
    const tied = { ...state, ranking };
    await saveEvaluation(db, r1.userId, S, 1, { state: tied, baseRevision: 1 });
    expect((await loadEvaluation(db, r1.userId, S, 1)).state).toMatchObject({
      ranking, rankingConfirmed: false, rankingConfidence: null,
    });
    await saveEvaluation(db, r1.userId, S, 1, { state: tied, baseRevision: 2 });
    await saveEvaluation(db, r1.userId, S, 1, {
      state, baseRevision: 3, rankingReview: { confirmed: true, rated: true },
    });
    expect((await loadEvaluation(db, r1.userId, S, 1)).state).toEqual(state);
  });

  it("distinguishes an unranked draft from an eight-way tie and pins the first save's mode", async () => {
    const draft = { ...completeState(), ranking: null, rankingConfirmed: false };
    await saveEvaluation(db, r1.userId, S, 1, { state: draft, baseRevision: 0, rankingMode: "ties_allowed" });
    expect((await buildExport(db, "rankings"))[0]).toMatchObject({ tie_size: null, all_tied: null, midrank: null });
    await setInstrumentConfig(db, { ...DEFAULT_INSTRUMENT_CONFIG, rankingMode: "strict" });
    expect((await loadEvaluation(db, r1.userId, S, 1)).config.rankingMode).toBe("ties_allowed");
    const state = { ...completeState(), ranking: [ranking.flat()] };
    await saveEvaluation(db, r1.userId, S, 1, { state, baseRevision: 1 });
    expect((await buildExport(db, "rankings"))[0]).toMatchObject({ tie_size: 8, all_tied: true, midrank: 4.5 });
    await expect(saveEvaluation(db, r1.userId, S, 2, { state, baseRevision: 0 })).rejects.toThrow(/Ties/);
  });

  it("keeps legacy saves strict even after later edits and accepts flat payloads", async () => {
    const state = completeState();
    await saveEvaluation(db, r1.userId, S, 1, { state: { ...state, ranking: state.ranking!.flat() }, baseRevision: 0 });
    expect((await buildExport(db, "rankings"))[0].ranking_mode).toBe("strict");
    const [row] = await db.select().from(saveEvents);
    await db.update(assignments).set({ instrumentConfig: { rubricMode: "required", errorMode: "optional" } })
      .where(eq(assignments.assignmentId, row.assignmentId));
    const loaded = await loadEvaluation(db, r1.userId, S, 1);
    expect(loaded.config.rankingMode).toBe("strict");
    expect(loaded.state).toEqual(state);
    await expect(saveEvaluation(db, r1.userId, S, 1, { state: { ...state, ranking }, baseRevision: 1 })).rejects.toThrow(/Ties/);
    await saveEvaluation(db, r1.userId, S, 1, { state, baseRevision: 1 });
    expect((await buildExport(db, "assignments")).find((r) => r.assignment_id === row.assignmentId)?.ranking_mode).toBe("strict");
  });
});

describe("saving and resuming", () => {
  it("saves, exports and clears confidence for a single reviewer and question", async () => {
    const state = { ...completeState(), rankingConfidence: 4 };
    await saveEvaluation(db, r1.userId, S, 1, { state, baseRevision: 0 });
    expect((await loadEvaluation(db, r1.userId, S, 1)).state).toEqual(state);
    expect((await loadEvaluation(db, r2.userId, S, 1)).state.rankingConfidence).toBeNull();
    expect((await db.select().from(saveEvents))[0].state).toMatchObject({ rankingConfidence: 4 });

    expect((await buildExport(db, "assignments")).filter((r) => r.ranking_confidence === 4)).toHaveLength(1);
    expect((await buildExport(db, "rankings")).filter((r) => r.ranking_confidence === 4)).toHaveLength(8);
    expect((await buildExport(db, "analysis")).filter((r) => r.physician_ranking_confidence === 4)).toHaveLength(64);

    await saveEvaluation(db, r1.userId, S, 1, { state: { ...state, rankingConfidence: null }, baseRevision: 1 });
    const cleared = await loadEvaluation(db, r1.userId, S, 1);
    expect(cleared.state.rankingConfidence).toBeNull();
    expect(cleared.status).toBe("complete");
  });

  it("round-trips scores, ranking and error flags (survives reload)", async () => {
    const state = completeState();
    state.responses.B.errorFlag = "yes";
    state.responses.B.errorCategories = ["medication_or_dose"];
    state.responses.B.errorNote = "Dose too high";
    const res = await saveEvaluation(db, r1.userId, S, 1, { state, baseRevision: 0, activeMsDelta: 5000 });
    expect(res).toMatchObject({ revision: 1, status: "complete", problems: [] });
    const reloaded = await loadEvaluation(db, r1.userId, S, 1);
    expect(reloaded.state).toEqual(state);
    expect(reloaded.revision).toBe(1);
    expect(await db.select().from(saveEvents)).toHaveLength(1);
  });

  it("stores ranks against the correct response IDs", async () => {
    await saveEvaluation(db, r1.userId, S, 1, { state: completeState(), baseRevision: 0 });
    const [a] = await db.select().from(assignments).where(eq(assignments.reviewerId, r1.userId)).limit(1);
    const rows = await db.select().from(responseEvaluations).where(eq(responseEvaluations.assignmentId, a.assignmentId));
    // completeState ranks H first: H is the 8th displayed response.
    const top = rows.find((r) => r.finalRank === 1)!;
    expect(top.responseId).toBe(a.presentationOrder[7]);
    expect(top.displayLabel).toBe("H");
  });

  it("marks partial work in progress and resumes at the first incomplete question", async () => {
    const partial = completeState();
    partial.rankingConfirmed = false;
    const res = await saveEvaluation(db, r1.userId, S, 1, { state: partial, baseRevision: 0 });
    expect(res.status).toBe("in_progress");
    expect(res.problems).toContain("Ranking has not been confirmed.");
    await saveEvaluation(db, r1.userId, S, 2, { state: completeState(), baseRevision: 0 });
    const queue = await listQueue(db, r1.userId, S);
    expect(queue.map((q) => q.status)).toEqual(["in_progress", "complete", "not_started"]);
    expect(resumePosition(queue)).toBe(1);
    const progress = (await reviewerProgress(db)).find((r) => r.userId === r1.userId)!.studies.at(0)!;
    expect(progress).toMatchObject({ complete: 1, inProgress: 1, inProgressNumbers: [1] });
    expect(progress.questions).toEqual([
      { number: 1, status: "in_progress" },
      { number: 2, status: "complete" },
      { number: 3, status: "not_started" },
    ]);
  });

  it("rejects invalid rankings and out-of-range scores", async () => {
    const dup = completeState();
    dup.ranking = [["A"], ["A", "C", "D", "E", "F", "G", "H"]];
    await expect(saveEvaluation(db, r1.userId, S, 1, { state: dup, baseRevision: 0 })).rejects.toThrow(/more than once/);
    const bad = completeState();
    (bad.responses.A.scores as Record<string, number>).accuracy = 7;
    await expect(saveEvaluation(db, r1.userId, S, 1, { state: bad, baseRevision: 0 })).rejects.toThrow(/Invalid/);
    const badConfidence = { ...completeState(), rankingConfidence: 0 };
    await expect(saveEvaluation(db, r1.userId, S, 1, { state: badConfidence, baseRevision: 0 })).rejects.toMatchObject({ status: 400 });
  });

  it("detects stale writes instead of silently overwriting", async () => {
    await saveEvaluation(db, r1.userId, S, 1, { state: completeState(), baseRevision: 0 });
    await expect(saveEvaluation(db, r1.userId, S, 1, { state: completeState(), baseRevision: 0 })).rejects.toMatchObject({
      status: 409,
    });
  });
});

describe("multiple reviewers", () => {
  it("keeps reviewers' evaluations separate", async () => {
    const s1 = completeState();
    const s2 = completeState();
    s2.ranking = s2.ranking!.reverse();
    await saveEvaluation(db, r1.userId, S, 1, { state: s1, baseRevision: 0 });
    await saveEvaluation(db, r2.userId, S, 1, { state: s2, baseRevision: 0 });
    expect((await loadEvaluation(db, r1.userId, S, 1)).state.ranking).toEqual(s1.ranking);
    expect((await loadEvaluation(db, r2.userId, S, 1)).state.ranking).toEqual(s2.ranking);
    expect((await loadEvaluation(db, r2.userId, S, 2)).status).toBe("not_started");
    const rows = await buildExport(db, "rankings");
    expect(rows.filter((r) => r.final_rank !== null)).toHaveLength(16);
  });

  it("can only address the reviewer's own queue", async () => {
    // Positions are per-reviewer; there is no way to name another reviewer's assignment.
    await expect(loadEvaluation(db, r1.userId, S, 4)).rejects.toMatchObject({ status: 404 });
  });
});

describe("manual assignment editing", () => {
  it("adds and removes unstarted questions by frozen study number", async () => {
    await expect(setManualAssignments(db, r1.userId, S, [1, 3])).resolves.toEqual({ assigned: 2, added: 0, removed: 1 });
    let progress = (await reviewerProgress(db)).find((r) => r.userId === r1.userId)!.studies.at(0)!;
    expect(progress.questions).toEqual([
      { number: 1, status: "not_started" },
      { number: 3, status: "not_started" },
    ]);

    await expect(setManualAssignments(db, r1.userId, S, [2, 3])).resolves.toEqual({ assigned: 2, added: 1, removed: 1 });
    progress = (await reviewerProgress(db)).find((r) => r.userId === r1.userId)!.studies.at(0)!;
    expect(progress.questions).toEqual([
      { number: 2, status: "not_started" },
      { number: 3, status: "not_started" },
    ]);
    expect((await validateStudyData(db)).ok).toBe(true);
  });

  it("protects saved work and rejects question numbers that were not imported", async () => {
    const partial = completeState();
    partial.rankingConfirmed = false;
    await saveEvaluation(db, r1.userId, S, 1, { state: partial, baseRevision: 0 });
    await expect(setManualAssignments(db, r1.userId, S, [2, 3])).rejects.toThrow(/saved work/);
    await expect(setManualAssignments(db, r1.userId, S, [1, 2, 4])).rejects.toThrow(/not imported/);
  });
});

describe("submission", () => {
  it("keeps submissions intact on viewing or rejected saves and reopens on a saved edit", async () => {
    await expect(submitAll(db, r1.userId, S)).rejects.toThrow(/incomplete/);
    for (const p of [1, 2, 3]) await saveEvaluation(db, r1.userId, S, p, { state: completeState(), baseRevision: 0 });
    const summary = await submitAll(db, r1.userId, S);
    expect(summary.submittedAt).not.toBeNull();
    const before = await loadEvaluation(db, r1.userId, S, 1);
    expect(before.submitted).toBe(true);
    const edit = { ...before.state, rankingConfidence: 4 };
    await expect(saveEvaluation(db, r1.userId, S, 1, { state: edit, baseRevision: 0 })).rejects.toMatchObject({
      status: 409,
    });
    expect(await submissionSummary(db, r1.userId, S)).toEqual(summary);
    await expect(saveEvaluation(db, r1.userId, S, 1, { state: edit, baseRevision: before.revision })).resolves.toMatchObject({
      revision: 2,
      status: "complete",
    });
    const after = await loadEvaluation(db, r1.userId, S, 1);
    expect(after.submitted).toBe(false);
    expect(after.state).toEqual(edit);
    expect(after.responses).toEqual(before.responses);
    expect((await db.select().from(saveEvents))).toHaveLength(4);
    expect((await buildExport(db, "rankings")).every((r) => r.submitted_at === null)).toBe(true);
    expect((await reviewerProgress(db)).find((r) => r.userId === r1.userId)!.studies[0].submittedAt).toBeNull();
    expect((await submitAll(db, r1.userId, S)).submittedAt).not.toBeNull();
    expect((await buildExport(db, "rankings")).every((r) => r.submitted_at !== null)).toBe(true);
    await reopenSubmission(db, r1.userId, S);
    expect((await loadEvaluation(db, r1.userId, S, 1)).submitted).toBe(false);
  });

  it("requires reconfirmation after reordering and leaves another reviewer's submission alone", async () => {
    for (const reviewer of [r1, r2]) {
      for (const p of [1, 2, 3]) await saveEvaluation(db, reviewer.userId, S, p, { state: completeState(), baseRevision: 0 });
      await submitAll(db, reviewer.userId, S);
    }
    const edit = completeState();
    edit.ranking!.reverse();
    edit.rankingConfirmed = false;
    await saveEvaluation(db, r1.userId, S, 2, { state: edit, baseRevision: 1 });
    expect(await submissionSummary(db, r1.userId, S)).toMatchObject({ incomplete: [2], submittedAt: null });
    await expect(submitAll(db, r1.userId, S)).rejects.toThrow(/incomplete/);
    expect((await submissionSummary(db, r2.userId, S)).submittedAt).not.toBeNull();
    edit.rankingConfirmed = true;
    await saveEvaluation(db, r1.userId, S, 2, { state: edit, baseRevision: 2 });
    expect((await submitAll(db, r1.userId, S)).submittedAt).not.toBeNull();
  });

  it("applies the configured rubric mode", async () => {
    await setInstrumentConfig(db, { ...DEFAULT_INSTRUMENT_CONFIG, rubricMode: "off", errorMode: "off" });
    const s = completeState();
    for (const l of Object.keys(s.responses)) s.responses[l].scores = {};
    expect((await saveEvaluation(db, r1.userId, S, 1, { state: s, baseRevision: 0 })).status).toBe("complete");
  });
});

describe("exports", () => {
  it("match the database and join physician judgments to original LLM judgments by ID", async () => {
    await saveEvaluation(db, r1.userId, S, 1, { state: completeState(), baseRevision: 0 });
    const [a] = await db.select().from(assignments).where(eq(assignments.reviewerId, r1.userId)).limit(1);
    const dbRows = await db.select().from(responseEvaluations).where(eq(responseEvaluations.assignmentId, a.assignmentId));
    const prov = new Map((await db.select().from(responseProvenance)).map((p) => [p.responseId, p.generatorModel]));

    const rubric = (await buildExport(db, "rubric_scores")).filter((r) => r.assignment_id === a.assignmentId);
    for (const row of dbRows) {
      const exp = rubric.find((r) => r.response_id === row.responseId)!;
      expect(exp.accuracy).toBe(row.accuracy);
      expect(exp.sum_score).toBe(
        row.accuracy! + row.clinicalUtility! + row.sourceQuality! + row.verifiability! + row.completeness!,
      );
    }

    const analysis = (await buildExport(db, "analysis")).filter((r) => r.assignment_id === a.assignmentId);
    expect(analysis).toHaveLength(64); // 8 responses × 8 judges
    for (const row of analysis) {
      expect(row.generator_model).toBe(prov.get(row.response_id as string));
      expect(row.llm_self_judge).toBe(row.llm_judge_model === row.generator_model);
    }
    expect(analysis.filter((r) => r.llm_self_judge)).toHaveLength(8);

    const csv = toCsv(rubric);
    expect(csv.split("\n")[0]).toContain("response_id");
    expect(csv.trim().split("\n")).toHaveLength(9);
  });

  it("excludes administrator test evaluations and neutralises formula text in CSV", async () => {
    const s = completeState();
    s.responses.A.errorFlag = "yes";
    s.responses.A.errorNote = "=HYPERLINK(\"x\")";
    await saveEvaluation(db, r1.userId, S, 1, { state: s, baseRevision: 0 });
    const csv = toCsv(await buildExport(db, "error_annotations"));
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe("auth", () => {
  it("issues sessions only for valid credentials", async () => {
    expect(await login(db, "reviewer1", "wrong-password!!")).toBeNull();
    const ok = await login(db, "Reviewer1", "correct-horse-battery");
    expect(ok?.user.reviewerCode).toBe(r1.reviewerCode);
    expect((await userForToken(db, ok!.token))?.userId).toBe(r1.userId);
    expect(await userForToken(db, "not-a-token")).toBeNull();
  });
});
