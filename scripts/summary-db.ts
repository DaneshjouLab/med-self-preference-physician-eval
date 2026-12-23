import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { DB } from "../src/db";
import { responseSummaries as versions } from "../src/db/schema";
import type { DifferenceEntry } from "../src/server/differences";
import { combinedSchema } from "./summary-generator";
import { stageReviewedCatalogs } from "./summary-review";

export type Job = Pick<typeof versions.$inferInsert,
  "version" | "itemId" | "example" | "model" | "provider" | "responseIds" | "inputHash" | "settingsHash" | "promptVersion">;
type Output = Required<Pick<DifferenceEntry, "topics" | "summaries">>;

export async function importDraft(db: DB, job: Job, data: Output, generatedAt: Date) {
  await db.insert(versions).values({ ...job, ...data, status: "draft", generatedAt })
    .onConflictDoNothing();
}

// Each attempt is a lease. Never keep a database transaction open during inference.
export async function generateMissing(db: DB, job: Job, generate: () => Promise<Output>) {
  await db.insert(versions).values(job).onConflictDoNothing();
  const [claim] = await db.update(versions).set({
    status: "generating", claimedAt: sql`now()`, attempts: sql`${versions.attempts} + 1`,
  }).where(and(eq(versions.version, job.version), or(
    eq(versions.status, "pending"),
    and(eq(versions.status, "failed"), lt(versions.attempts, 3)),
    and(eq(versions.status, "generating"), lt(versions.claimedAt, sql`now() - interval '30 minutes'`)),
  ))).returning({ attempt: versions.attempts });
  if (!claim) return false;
  const owned = and(eq(versions.version, job.version), eq(versions.status, "generating"),
    eq(versions.attempts, claim.attempt));
  try {
    const data = combinedSchema.parse(await generate());
    await db.update(versions).set({ ...data, generatedAt: sql`now()`, status: "draft" }).where(owned);
    return true;
  } catch (error) {
    await db.update(versions).set({ status: "failed" }).where(owned);
    throw error;
  }
}

export async function reviewVersions(db: DB, root: string, jobs: Job[], approval?: string) {
  return db.transaction(async (tx) => {
    const ids = jobs.map((j) => j.version);
    const rows = await tx.select().from(versions).where(and(inArray(versions.version, ids),
      inArray(versions.status, ["draft", "approved"]))).orderBy(versions.version).for("update");
    if (rows.length !== ids.length) throw new Error(`${ids.length - rows.length} missing drafts`);
    const assigned: Record<string, DifferenceEntry> = {};
    const examples: Record<string, DifferenceEntry> = {};
    for (const row of rows) {
      const data = combinedSchema.parse({ topics: row.topics, summaries: row.summaries });
      (row.example ? examples : assigned)[row.itemId] = { responseIds: row.responseIds, ...data };
    }
    const result = stageReviewedCatalogs(root, { assigned, examples }, approval);
    if (approval) {
      await tx.update(versions).set({ status: "approved", approvedAt: sql`now()` })
        .where(and(inArray(versions.version, ids), eq(versions.status, "draft")));
    }
    return result;
  });
}
