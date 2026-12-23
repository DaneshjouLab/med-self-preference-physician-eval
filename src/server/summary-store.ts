import { and, desc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { responseSummaries as versions } from "@/db/schema";
import { reviewerDifferences, reviewerSummaries, type Differences } from "./differences";

export async function loadSummaries(db: DB, itemId: string, order: string[], example = false):
  Promise<{ differences?: Differences; summaries?: Record<string, string> }> {
  const [row] = await db.select({
    responseIds: versions.responseIds,
    topics: versions.topics, summaries: versions.summaries,
  }).from(versions).where(and(
    eq(versions.itemId, itemId), eq(versions.example, example), eq(versions.status, "approved"),
  )).orderBy(desc(versions.approvedAt), desc(versions.version)).limit(1);
  if (!row?.topics || !row.summaries) return {};
  const entries = { [itemId]: { responseIds: row.responseIds, topics: row.topics, summaries: row.summaries } };
  return {
    differences: reviewerDifferences(itemId, order, entries),
    summaries: reviewerSummaries(itemId, order, entries),
  };
}
