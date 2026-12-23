import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { differenceSchema, summarySchema } from "../src/server/differences";
import { sha256Hex } from "../src/lib/hash";
import { presentationLabels } from "../src/lib/ordering";

import type { StructuredLLM } from "./structured-llm";

const string = { type: "string" };
function object(properties: Record<string, unknown>) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}
const schemas = {
  summaries: object(Object.fromEntries(presentationLabels(8).map((label) => [label, string]))),
  topics: object({
    topics: {
      type: "array",
      items: object({
        topic: string,
        positions: { type: "array", items: object({ labels: string, text: string }) },
      }),
    },
  }),
};

export const combinedSchema = z.object({ topics: differenceSchema, summaries: summarySchema }).strict();
export const combinedFormat = {
  name: "clinical_comparison",
  schema: object({ ...schemas.topics.properties, summaries: schemas.summaries }),
};

export async function generateComparison(llm: StructuredLLM, system: string, input: string) {
  const { value, returnedModel } = await llm.generate({ system, input, ...combinedFormat });
  return { data: combinedSchema.parse(value), returnedModel };
}

type Job = {
  id: string;
  kind: keyof typeof schemas;
  system: string;
  user: { question: string; responses: Record<string, string> };
};

export async function generateDraft(job: Job, llm: StructuredLLM, root = ".data/summary-drafts") {
  const { id, kind, user } = job;
  const input = JSON.stringify(user);
  const instructions = job.system;
  const format = { name: kind, schema: schemas[kind] };
  const inputHash = sha256Hex(input);
  const promptHash = sha256Hex(JSON.stringify({ instructions, format, settings: llm.settings }));
  const dir = join(root, llm.settings.provider, id, sha256Hex(inputHash + promptHash));
  const path = join(dir, `${kind}.json`);
  const validate = kind === "topics" ? differenceSchema : summarySchema;
  if (existsSync(path)) {
    validate.parse(JSON.parse(readFileSync(path, "utf8")));
    return path;
  }

  const { value: parsed, returnedModel } = await llm.generate({ system: instructions, input, ...format });
  const draft = validate.parse(kind === "topics" ? parsed.topics : parsed);
  const metadata = {
    id,
    kind,
    provider: llm.settings.provider,
    requestedModel: llm.settings.model,
    returnedModel,
    effort: llm.settings.effort,
    inputHash,
    promptHash,
    generatedAt: new Date().toISOString(),
    outputHash: sha256Hex(JSON.stringify(draft)),
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "metadata.json"), JSON.stringify(metadata, null, 2) + "\n");
  writeFileSync(path, JSON.stringify(draft, null, 2) + "\n", { flag: "wx" });
  return path;
}
