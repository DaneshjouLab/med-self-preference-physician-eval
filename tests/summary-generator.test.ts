import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { generateComparison, generateDraft } from "../scripts/summary-generator";
import { createLLM, RetryableProviderError } from "../scripts/structured-llm";
import { stageReviewedCatalogs } from "../scripts/summary-review";

const job = {
  id: "local-only-id",
  kind: "topics" as const,
  system: "Compare answers",
  user: { question: "Question", responses: Object.fromEntries([..."ABCDEFGH"].map((l) => [l, `Text ${l}`])) },
};

function reply(content: unknown, model = "gpt-6.3-astra") {
  return Response.json({
    model,
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(content) }] }],
  });
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "summary-test-"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const combined = { topics: [], summaries: job.user.responses };
const router = createLLM({ OPENROUTER_API_KEY: "dummy-key" });
const openai = createLLM({ OPENAI_API_KEY: "test" });
function routerReply(content: unknown, model = "openai/gpt-6.3-astra") {
  return Response.json({ model, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] });
}

it("requests both formats in a single blinded OpenRouter call", async () => {
  const api = vi.fn().mockResolvedValue(routerReply(combined));
  vi.stubGlobal("fetch", api);
  const input = JSON.stringify(job.user);
  expect((await generateComparison(router, job.system, input)).data).toEqual(combined);
  expect(api).toHaveBeenCalledTimes(1);
  const [url, request] = api.mock.calls[0];
  expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
  expect(JSON.parse(request.body)).toMatchObject({
    model: "openai/gpt-6.3-astra",
    provider: { require_parameters: true, data_collection: "deny" },
    messages: [
      { role: "system", content: job.system },
      { role: "user", content: input },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { strict: true, schema: { required: ["topics", "summaries"] } },
    },
  });
  expect(request.body).not.toContain("dummy-key");
});

it("rejects model substitution, invalid summaries and permanent failures; distinguishes transient errors", async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(routerReply(combined, "other"))
    .mockResolvedValueOnce(routerReply({ topics: [], summaries: {} }))
    .mockResolvedValueOnce(new Response("private details", { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", api);
  const ask = () => generateComparison(router, "system", "input");
  await expect(ask()).rejects.toThrow(/unexpected model/);
  await expect(ask()).rejects.toThrow();
  await expect(ask()).rejects.toThrow(/^openrouter returned HTTP 401$/);
  await expect(ask()).rejects.toBeInstanceOf(RetryableProviderError);
});

it("verifies only the reviewed snapshot and separates practice", () => {
  const entry = { ...combined, responseIds: Object.keys(job.user.responses) };
  const batch = { assigned: { real: entry }, examples: { demo: entry } };
  const { digest, dir: review } = stageReviewedCatalogs(dir, batch);
  expect(() => stageReviewedCatalogs(dir, { ...batch, assigned: {} }, digest)).toThrow(/mismatch/);
  stageReviewedCatalogs(dir, batch, digest);
  expect(JSON.parse(readFileSync(join(review, "examples.json"), "utf8"))).toEqual({ demo: entry });
  writeFileSync(join(review, "assigned.json"), "{}");
  expect(() => stageReviewedCatalogs(dir, batch, digest)).toThrow(/changed/);
});

it("requests Astra only, saves both validated formats and resumes without duplicate requests", async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(reply({ topics: [] }))
    .mockResolvedValueOnce(reply(job.user.responses));
  vi.stubGlobal("fetch", api);
  const path = await generateDraft(job, openai, dir);
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual([]);
  expect(await generateDraft(job, openai, dir)).toBe(path);
  const summaries = await generateDraft({ ...job, system: "Summarize", kind: "summaries" }, openai, dir);
  expect(JSON.parse(readFileSync(summaries, "utf8"))).toEqual(job.user.responses);
  expect(api).toHaveBeenCalledTimes(2);
  for (const [, request] of api.mock.calls) {
    expect(JSON.parse(request.body)).toMatchObject({
      model: "gpt-6.3-astra",
      store: false,
      input: JSON.stringify(job.user),
      text: { format: { type: "json_schema", strict: true } },
    });
    expect(request.body).not.toContain(job.id);
  }
});

it("does not cache another model or invalid output", async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(reply({ topics: [] }, "other"))
    .mockResolvedValueOnce(reply({ topics: [{}] }));
  vi.stubGlobal("fetch", api);
  await expect(generateDraft(job, openai, dir)).rejects.toThrow(/unexpected model/);
  await expect(generateDraft(job, openai, dir)).rejects.toThrow();
  expect(api).toHaveBeenCalledTimes(2);
});

it("prefers a compatible direct key and honors explicit routing without switching models", () => {
  const keys = { OPENAI_API_KEY: "direct", OPENROUTER_API_KEY: "router", ANTHROPIC_API_KEY: "native" };
  expect(createLLM(keys).settings.provider).toBe("openai");
  expect(createLLM({ ...keys, SUMMARY_PROVIDER: "openrouter" }).settings.provider).toBe("openrouter");
  expect(createLLM({ OPENROUTER_API_KEY: "router", SUMMARY_MODEL: "claude-test" }).settings.model).toBe(
    "anthropic/claude-test",
  );
  expect(() => createLLM({ ANTHROPIC_API_KEY: "native" })).toThrow(/compatible/);
  expect(() => createLLM({ ...keys, SUMMARY_PROVIDER: "anthropic" })).toThrow(/native/);
  expect(() => createLLM({ OPENROUTER_API_KEY: "router", SUMMARY_PROVIDER: "openai" })).toThrow(/OPENAI_API_KEY/);
  expect(() => createLLM({ SUMMARY_PROVIDER: "unknown" })).toThrow(/Unknown/);
});

it("uses native Anthropic Messages authentication, system and structured output", async () => {
  const llm = createLLM({ ANTHROPIC_API_KEY: "native", OPENROUTER_API_KEY: "router", SUMMARY_MODEL: "claude-test" });
  const api = vi.fn().mockResolvedValue(
    Response.json({
      model: "claude-test",
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(combined) }],
    }),
  );
  vi.stubGlobal("fetch", api);
  expect((await generateComparison(llm, "system", "input")).data).toEqual(combined);
  const [url, request] = api.mock.calls[0];
  expect(url).toBe("https://api.anthropic.com/v1/messages");
  expect(request.headers["x-api-key"]).toBe("native");
  expect(request.headers.Authorization).toBeUndefined();
  expect(JSON.parse(request.body)).toMatchObject({
    model: "claude-test",
    system: "system",
    messages: [{ role: "user", content: "input" }],
    output_config: { format: { type: "json_schema" } },
  });
});

it("uses Gemini's compatible endpoint and keeps provider caches distinct", async () => {
  const llm = createLLM({ GEMINI_API_KEY: "native", SUMMARY_MODEL: "gemini-test" });
  const api = vi
    .fn()
    .mockResolvedValueOnce(routerReply({ topics: [] }, "gemini-test"))
    .mockResolvedValueOnce(routerReply({ topics: [] }));
  vi.stubGlobal("fetch", api);
  const path = await generateDraft(job, llm, dir);
  expect(await generateDraft(job, router, dir)).not.toBe(path);
  expect(api.mock.calls[0][0]).toContain("generativelanguage.googleapis.com");
  expect(JSON.parse(api.mock.calls[0][1].body)).not.toHaveProperty("provider");
});
