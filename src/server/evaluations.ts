// Physician-facing data access. BLINDING RULE: nothing in this module may read
// `response_provenance` or `llm_judgments`, and payloads identify responses
// only by display label ("A".."H"), never by internal response ID.
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, notInArray, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { assignments, items, responseEvaluations, responses, saveEvents, users } from "@/db/schema";
import {
  competitionRanks,
  completionProblems,
  emptyEvaluationState,
  evaluationStateSchema,
  hasAnyInput,
  rankingProblems,
  type EvaluationState,
} from "@/lib/evaluation";
import { presentationLabels, presentationOrder } from "@/lib/ordering";
import { CRITERION_KEYS, type CriterionKey, type InstrumentConfig, type RankingMode } from "@/lib/rubric";
import { STUDY_IDS, type StudyId } from "@/lib/studies";
import type { Differences } from "./differences";
import { loadSummaries } from "./summary-store";
import { getInstrumentConfig, getStudySeed, savedRankingMode } from "./settings";

export type AssignmentStatus = "not_started" | "in_progress" | "complete";

export interface QueueEntry {
  position: number; // 1-based
  status: AssignmentStatus;
}

export interface PhysicianResponse {
  label: string;
  contentFormat: "markdown" | "transcript";
  text: string;
  transcript: { role: "clinician" | "patient"; content: string }[] | null;
}

export interface PhysicianItemPayload {
  study: StudyId;
  position: number;
  total: number;
  item: {
    itemType: "single_turn" | "multi_turn";
    questionText: string;
    context: unknown;
    turnCount: number | null;
  };
  responses: PhysicianResponse[];
  differences?: Differences;
  summaries?: Record<string, string>;
  state: EvaluationState;
  status: AssignmentStatus;
  revision: number;
  submitted: boolean;
  config: InstrumentConfig;
}

export class EvaluationError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** A reviewer's current assignments in a study (cases handed to a replacement are excluded). */
function liveAssignments(reviewerId: string, study: StudyId) {
  return and(eq(assignments.reviewerId, reviewerId), eq(assignments.study, study), isNull(assignments.transferredAt));
}

const COLUMN: Record<CriterionKey, keyof typeof responseEvaluations.$inferSelect> = {
  accuracy: "accuracy",
  clinical_utility: "clinicalUtility",
  source_quality: "sourceQuality",
  verifiability: "verifiability",
  completeness: "completeness",
};

export async function listQueue(db: DB, reviewerId: string, study: StudyId): Promise<QueueEntry[]> {
  const rows = await db
    .select({ queuePosition: assignments.queuePosition, status: assignments.status })
    .from(assignments)
    .where(and(liveAssignments(reviewerId, study)))
    .orderBy(asc(assignments.queuePosition));
  return rows.map((r, i) => ({ position: i + 1, status: r.status }));
}

/** First position that is not complete, else the last one. */
export function resumePosition(queue: QueueEntry[]): number | null {
  if (!queue.length) return null;
  return (queue.find((q) => q.status !== "complete") ?? queue[queue.length - 1]).position;
}

async function assignmentAt(db: DB, reviewerId: string, study: StudyId, position: number) {
  const rows = await db
    .select()
    .from(assignments)
    .where(and(liveAssignments(reviewerId, study)))
    .orderBy(asc(assignments.queuePosition))
    .limit(1)
    .offset(position - 1);
  if (!Number.isInteger(position) || position < 1 || !rows[0]) throw new EvaluationError("Question not found", 404);
  return rows[0];
}

function stateFromRows(
  labels: string[],
  order: string[],
  rows: (typeof responseEvaluations.$inferSelect)[],
  assignment: typeof assignments.$inferSelect,
): EvaluationState {
  const state = emptyEvaluationState(labels);
  const byId = new Map(rows.map((r) => [r.responseId, r]));
  const groups = new Map<number, string[]>();
  order.forEach((responseId, i) => {
    const label = labels[i];
    const r = byId.get(responseId);
    if (!r) return;
    state.responses[label] = {
      scores: Object.fromEntries(CRITERION_KEYS.map((k) => [k, r[COLUMN[k]] as number | null])),
      errorFlag: r.errorFlag,
      errorCategories: r.errorCategories as EvaluationState["responses"][string]["errorCategories"],
      errorNote: r.errorNote,
    };
    if (r.finalRank !== null) groups.set(r.finalRank, [...(groups.get(r.finalRank) ?? []), label]);
  });
  const ranking = [...groups].sort(([a], [b]) => a - b).map(([, group]) => group);
  state.ranking = ranking.flat().length === labels.length ? ranking : null;
  state.rankingConfirmed = assignment.rankingConfirmedAt !== null && state.ranking !== null;
  state.rankingConfidence = assignment.rankingConfidence;
  state.rankingModified = assignment.rankingModified;
  return state;
}

export async function loadEvaluation(
  db: DB,
  reviewerId: string,
  study: StudyId,
  position: number,
): Promise<PhysicianItemPayload> {
  const a = await assignmentAt(db, reviewerId, study, position);
  const [[item], resp, evals, [{ total }], config] = await Promise.all([
    db
      .select({
        itemType: items.itemType,
        questionText: items.questionText,
        context: items.context,
        turnCount: items.turnCount,
      })
      .from(items)
      .where(eq(items.itemId, a.itemId)),
    db
      .select({
        responseId: responses.responseId,
        contentFormat: responses.contentFormat,
        responseText: responses.responseText,
        transcript: responses.transcript,
      })
      .from(responses)
      .where(eq(responses.itemId, a.itemId)),
    db.select().from(responseEvaluations).where(eq(responseEvaluations.assignmentId, a.assignmentId)),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(assignments)
      .where(and(liveAssignments(reviewerId, study))),
    getInstrumentConfig(db),
  ]);
  const order = a.presentationOrder;
  const labels = presentationLabels(order.length);
  const byId = new Map(resp.map((r) => [r.responseId, r]));
  if (order.length !== resp.length || order.some((id) => !byId.has(id))) {
    throw new EvaluationError("Assignment order does not match the item's responses", 500);
  }
  const state = stateFromRows(labels, order, evals, a);
  if (state.ranking?.some((group) => group.length > 1)) {
    // Ranks come only from evaluation rows. Use the matching save solely for left/right layout.
    const [event] = await db.select({ ranking: sql<unknown>`${saveEvents.state}->'ranking'` })
      .from(saveEvents)
      .where(and(eq(saveEvents.assignmentId, a.assignmentId), eq(saveEvents.revision, a.revision)));
    if (Array.isArray(event?.ranking)) {
      const layout = event.ranking.flat();
      for (const group of state.ranking) group.sort((x, y) => layout.indexOf(x) - layout.indexOf(y));
    }
  }
  return {
    study,
    position,
    total,
    item,
    ...await loadSummaries(db, a.itemId, order),
    responses: order.map((id, i) => {
      const r = byId.get(id)!;
      const transcript = Array.isArray(r.transcript)
        ? (r.transcript as { role: "clinician" | "patient"; content: string }[]).map((t) => ({ role: t.role, content: t.content }))
        : null;
      return { label: labels[i], contentFormat: r.contentFormat, text: r.responseText, transcript };
    }),
    state,
    status: a.status,
    revision: a.revision,
    submitted: a.submittedAt !== null,
    config: { ...config, rankingMode: savedRankingMode(a) ?? config.rankingMode },
  };
}

export interface SaveInput {
  state?: unknown;
  baseRevision: number;
  activeMsDelta?: number;
  rankingMode?: RankingMode;
  /** Explicit actions may be batched with a reorder in the same autosave. */
  rankingReview?: { confirmed: boolean; rated: boolean };
}

export interface SaveResult {
  revision: number;
  status: AssignmentStatus;
  problems: string[];
}

export async function saveEvaluation(
  db: DB,
  reviewerId: string,
  study: StudyId,
  position: number,
  input: SaveInput,
): Promise<SaveResult> {
  const parsed = evaluationStateSchema.safeParse(input.state);
  if (!parsed.success) throw new EvaluationError(`Invalid evaluation: ${parsed.error.issues[0]?.message}`, 400);
  const state = parsed.data as EvaluationState;

  const a = await assignmentAt(db, reviewerId, study, position);
  const order = a.presentationOrder;
  const labels = presentationLabels(order.length);
  const config = await getInstrumentConfig(db);
  // An older tab may still be open at deployment. It never offered ties.
  const rawRanking = (input.state as { ranking: unknown[] | null }).ranking;
  const legacy = !input.rankingMode && (rawRanking === null || typeof rawRanking[0] === "string");
  config.rankingMode = savedRankingMode(a) ?? (legacy ? "strict" : config.rankingMode);
  if (input.rankingMode && input.rankingMode !== config.rankingMode) {
    throw new EvaluationError("The ranking instructions changed. Reload to continue.", 409);
  }
  const unknown = Object.keys(state.responses).filter((l) => !labels.includes(l));
  if (unknown.length) throw new EvaluationError(`Unknown responses: ${unknown.join(", ")}`, 400);
  if (state.ranking !== null) {
    const rp = rankingProblems(labels, state.ranking, config.rankingMode);
    if (rp.length) throw new EvaluationError(rp.join(" "), 400);
    if (state.ranking.some((group) => group.length > 1)) state.rankingModified = true;
  }
  if (state.rankingConfirmed && state.ranking === null) throw new EvaluationError("Cannot confirm an empty ranking", 400);

  const ranks = competitionRanks(state.ranking);
  let confirmedAt = a.rankingConfirmedAt;
  if ((confirmedAt && state.rankingConfirmed) || (a.rankingConfidence !== null && state.rankingConfidence !== null)) {
    const previous = await db.select({ label: responseEvaluations.displayLabel, rank: responseEvaluations.finalRank })
      .from(responseEvaluations).where(eq(responseEvaluations.assignmentId, a.assignmentId));
    const changed = previous.some(({ label, rank }) => rank !== (ranks.get(label) ?? null));
    if (changed && (previous.some(({ rank }) => rank !== null) || state.rankingModified)) {
      if (confirmedAt && !input.rankingReview?.confirmed) state.rankingConfirmed = false;
      if (a.rankingConfidence !== null && !input.rankingReview?.rated) state.rankingConfidence = null;
      confirmedAt = null;
    }
  }
  const problems = completionProblems(labels, state, config);
  const status: AssignmentStatus = problems.length === 0 ? "complete" : hasAnyInput(state) ? "in_progress" : "not_started";
  const now = new Date();
  const activeMsDelta = Math.max(0, Math.min(Math.round(input.activeMsDelta ?? 0), 10 * 60 * 1000));

  return db.transaction(async (tx) => {
    // Reading a submission never reopens it. A rejected edit rolls this back too.
    if (a.submittedAt) await reopenSubmission(tx, reviewerId, study);
    const updated = await tx
      .update(assignments)
      .set({
        revision: sql`${assignments.revision} + 1`,
        status,
        rankingConfirmedAt: state.rankingConfirmed ? (confirmedAt ?? now) : null,
        rankingConfidence: state.rankingConfidence,
        rankingModified: state.rankingModified,
        instrumentConfig: config,
        activeMs: sql`${assignments.activeMs} + ${activeMsDelta}`,
        startedAt: a.startedAt ?? (status !== "not_started" ? now : null),
        completedAt: status === "complete" ? (a.completedAt ?? now) : null,
        lastSavedAt: now,
      })
      .where(
        and(
          eq(assignments.assignmentId, a.assignmentId),
          eq(assignments.revision, input.baseRevision),
          isNull(assignments.transferredAt),
          isNull(assignments.submittedAt),
        ),
      )
      .returning({ revision: assignments.revision });
    if (!updated.length) {
      throw new EvaluationError("This question was changed in another window. Reload to continue.", 409);
    }

    const rows = order.map((responseId, i) => {
      const label = labels[i];
      const r = state.responses[label] ?? { scores: {}, errorFlag: null, errorCategories: [], errorNote: "" };
      return {
        assignmentId: a.assignmentId,
        responseId,
        displayLabel: label,
        finalRank: ranks.get(label) ?? null,
        accuracy: r.scores.accuracy ?? null,
        clinicalUtility: r.scores.clinical_utility ?? null,
        sourceQuality: r.scores.source_quality ?? null,
        verifiability: r.scores.verifiability ?? null,
        completeness: r.scores.completeness ?? null,
        errorFlag: r.errorFlag,
        errorCategories: r.errorFlag === "yes" ? r.errorCategories : [],
        errorNote: r.errorNote,
        updatedAt: now,
      };
    });
    await tx
      .insert(responseEvaluations)
      .values(rows)
      .onConflictDoUpdate({
        target: [responseEvaluations.assignmentId, responseEvaluations.responseId],
        set: {
          finalRank: sql`excluded.final_rank`,
          accuracy: sql`excluded.accuracy`,
          clinicalUtility: sql`excluded.clinical_utility`,
          sourceQuality: sql`excluded.source_quality`,
          verifiability: sql`excluded.verifiability`,
          completeness: sql`excluded.completeness`,
          errorFlag: sql`excluded.error_flag`,
          errorCategories: sql`excluded.error_categories`,
          errorNote: sql`excluded.error_note`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    await tx.insert(saveEvents).values({
      eventId: randomUUID(),
      assignmentId: a.assignmentId,
      revision: updated[0].revision,
      state: { ...state, rankingMode: config.rankingMode },
      savedAt: now,
    });
    return { revision: updated[0].revision, status, problems };
  });
}

export async function acknowledgeInstructions(db: DB, reviewerId: string, study: StudyId) {
  await db
    .update(users)
    .set({ instructionsAck: sql`${users.instructionsAck} || jsonb_build_object(${study}::text, ${new Date().toISOString()}::text)` })
    .where(and(eq(users.userId, reviewerId), sql`not (${users.instructionsAck} ? ${study})`));
}

export interface SubmissionSummary {
  study: StudyId;
  total: number;
  complete: number;
  incomplete: number[]; // 1-based positions
  submittedAt: Date | null;
}

export async function submissionSummary(db: DB, reviewerId: string, study: StudyId, forUpdate = false): Promise<SubmissionSummary> {
  const query = db
    .select({ status: assignments.status, submittedAt: assignments.submittedAt })
    .from(assignments)
    .where(and(liveAssignments(reviewerId, study)))
    .orderBy(asc(assignments.queuePosition));
  const rows = await (forUpdate ? query.for("update") : query);
  const submitted = rows.length > 0 && rows.every((r) => r.submittedAt !== null);
  return {
    study,
    total: rows.length,
    complete: rows.filter((r) => r.status === "complete").length,
    incomplete: rows.flatMap((r, i) => (r.status === "complete" ? [] : [i + 1])),
    submittedAt: submitted ? new Date(Math.max(...rows.map((r) => r.submittedAt!.getTime()))) : null,
  };
}

/** Studies this reviewer has questions in, with progress. */
export async function reviewerStudies(db: DB, reviewerId: string): Promise<SubmissionSummary[]> {
  const all = await Promise.all(STUDY_IDS.map((study) => submissionSummary(db, reviewerId, study)));
  return all.filter((s) => s.total > 0);
}

/** Check completion and mark the whole study submitted without an intervening autosave. */
export async function submitAll(db: DB, reviewerId: string, study: StudyId): Promise<SubmissionSummary> {
  return db.transaction(async (tx) => {
    const summary = await submissionSummary(tx, reviewerId, study, true);
    if (summary.submittedAt) return summary;
    if (summary.total === 0) throw new EvaluationError("No questions are assigned.", 400);
    if (summary.incomplete.length) {
      throw new EvaluationError(`Questions still incomplete: ${summary.incomplete.join(", ")}`, 400);
    }
    const now = new Date();
    await tx
      .update(assignments)
      .set({ submittedAt: now })
      .where(liveAssignments(reviewerId, study));
    return { ...summary, submittedAt: now };
  });
}

/** Clear the current submission on a reviewer edit or an explicit admin reopen. */
export async function reopenSubmission(db: DB, reviewerId: string, study: StudyId) {
  await db
    .update(assignments)
    .set({ submittedAt: null })
    .where(and(liveAssignments(reviewerId, study)));
}

const PREFERRED_EXAMPLE_ITEM: Record<StudyId, string> = {
  real_pocqi: "pocqi_3fe16f4c-8f11-4b86-a4fd-5d1bc4abda92",
  medsp1000: "medsp_mep_2374-8265.11104-s001_1__scenario5__t8",
};

/**
 * Public read-only examples for studies with an unassigned case.
 * Strictly obeys the blinding rule: never reads provenance or LLM judgments,
 * and exposes responses only by display label ("A".."H").
 */
export async function loadExampleEvaluations(db: DB): Promise<PhysicianItemPayload[]> {
  const config = await getInstrumentConfig(db);
  const payloads: PhysicianItemPayload[] = [];
  const itemCols = {
    itemId: items.itemId,
    itemType: items.itemType,
    questionText: items.questionText,
    context: items.context,
    turnCount: items.turnCount,
  };
  // Different case IDs can share a prompt. Exclude the text of every assignment,
  // including unstarted and transferred cases, before choosing any example.
  const assignedPrompts = db
    .select({ questionText: items.questionText })
    .from(items)
    .innerJoin(assignments, eq(assignments.itemId, items.itemId));
  for (const study of STUDY_IDS) {
    const [item] = await db
      .select(itemCols)
      .from(items)
      .where(and(eq(items.study, study), notInArray(items.questionText, assignedPrompts)))
      .orderBy(
        sql`case when ${items.itemId} = ${PREFERRED_EXAMPLE_ITEM[study]} then 0
                 when ${items.specialty} = 'Internal Medicine' then 1 else 2 end`,
        asc(items.sampleIndex),
      )
      .limit(1);
    if (!item) continue;
    const [resp, seed] = await Promise.all([
      db
        .select({
          responseId: responses.responseId,
          contentFormat: responses.contentFormat,
          responseText: responses.responseText,
          transcript: responses.transcript,
        })
        .from(responses)
        .where(eq(responses.itemId, item.itemId)),
      getStudySeed(db, study),
    ]);
    if (!resp.length) continue;
    const order = presentationOrder({
      studySeed: seed ?? `example-${study}`,
      itemId: item.itemId,
      responseIds: resp.map((r) => r.responseId),
      queuePosition: 0,
      reviewerSlot: 0,
    });
    const labels = presentationLabels(order.length);
    const byId = new Map(resp.map((r) => [r.responseId, r]));
    payloads.push({
      study,
      position: 1,
      total: 1,
      ...await loadSummaries(db, item.itemId, order, true),
      item: {
        itemType: item.itemType,
        questionText: item.questionText,
        context: item.context,
        turnCount: item.turnCount,
      },
      responses: order.map((id, i) => {
        const r = byId.get(id)!;
        const transcript = Array.isArray(r.transcript)
          ? (r.transcript as { role: "clinician" | "patient"; content: string }[]).map((t) => ({ role: t.role, content: t.content }))
          : null;
        return { label: labels[i], contentFormat: r.contentFormat, text: r.responseText, transcript };
      }),
      state: emptyEvaluationState(labels),
      status: "not_started",
      revision: 0,
      submitted: false,
      config,
    });
  }
  return payloads;
}
