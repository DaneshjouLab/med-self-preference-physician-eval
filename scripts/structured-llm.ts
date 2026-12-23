// A provider is resolved once per job. Keep credentials out of serializable settings.
const providers = {
  openai: { key: "OPENAI_API_KEY", url: "https://api.openai.com/v1/responses" },
  anthropic: { key: "ANTHROPIC_API_KEY", url: "https://api.anthropic.com/v1/messages" },
  gemini: { key: "GEMINI_API_KEY", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions" },
  openrouter: { key: "OPENROUTER_API_KEY", url: "https://openrouter.ai/api/v1/chat/completions" },
};
type Provider = keyof typeof providers;
type Env = Record<string, string | undefined>;
export type StructuredRequest = { system: string; input: string; name: string; schema: object };
export class RetryableProviderError extends Error {}

export function createLLM(env: Env, requireKey = true) {
  const selected = env.SUMMARY_PROVIDER?.trim().toLowerCase() || "auto";
  const requested = env.SUMMARY_MODEL?.trim() || "gpt-6.3-astra";
  const native: Provider = requested.startsWith("claude-")
    ? "anthropic"
    : requested.startsWith("gemini-")
      ? "gemini"
      : requested.includes("/")
        ? "openrouter"
        : "openai";
  const choice = selected === "auto" ? (env[providers[native].key]?.trim() ? native : "openrouter") : selected;
  if (!Object.hasOwn(providers, choice)) throw new Error("Unknown SUMMARY_PROVIDER");
  const provider = choice as Provider;
  const { key, url } = providers[provider];
  const apiKey = env[key]?.trim();
  if (provider !== "openrouter" && provider !== native) {
    throw new Error(`Set SUMMARY_MODEL to a native ${provider} model ID for this provider`);
  }
  if (requireKey && !apiKey) {
    throw new Error(
      selected === "auto" && native !== "openrouter"
        ? `Set ${providers[native].key} or OPENROUTER_API_KEY for ${requested}, or select a compatible SUMMARY_MODEL`
        : `Set ${key} for ${provider}`,
    );
  }
  const vendor = native === "gemini" ? "google" : native;
  const model = provider === "openrouter" && native !== "openrouter" ? `${vendor}/${requested}` : requested;
  const effort = /^(openai\/)?gpt-6\.3-astra/.test(model) ? "high" : undefined;
  const settings = { provider, model, effort, version: 1 };

  async function generate({ system, input, name, schema }: StructuredRequest) {
    if (!apiKey) throw new Error(`Set ${key} for ${provider}`);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const messages = [{ role: "user", content: input }];
    const format = { name, strict: true, schema };
    let body: object;
    if (provider === "anthropic") {
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
      body = { model, system, messages, max_tokens: 8192, output_config: { format: { type: "json_schema", schema } } };
    } else {
      headers.Authorization = `Bearer ${apiKey}`;
      if (provider === "openai") {
        body = {
          model,
          store: false,
          instructions: system,
          input,
          text: { format: { type: "json_schema", ...format } },
          ...(effort && { reasoning: { effort } }),
        };
      } else {
        body = {
          model,
          messages: [{ role: "system", content: system }, ...messages],
          response_format: { type: "json_schema", json_schema: format },
          ...(provider === "openrouter" && { provider: { require_parameters: true, data_collection: "deny" } }),
          ...(effort && { reasoning: { effort, exclude: true } }),
        };
      }
    }
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(300_000),
    });
    if (!response.ok) {
      const message = `${provider} returned HTTP ${response.status}`;
      if (response.status === 429 || response.status >= 500) throw new RetryableProviderError(message);
      throw new Error(message);
    }
    const result = await response.json();
    const returned: string = result.model;
    const dated =
      typeof returned === "string" &&
      returned.startsWith(`${model}-`) &&
      /^\d{4}-?\d{2}-?\d{2}$/.test(returned.slice(model.length + 1));
    if (result.error || (returned !== model && !dated))
      throw new Error(`${provider}: unexpected model or provider error`);
    let text: unknown;
    if (provider === "openai" && result.status === "completed") {
      const message = result.output?.find((p: { type: string }) => p.type === "message");
      text = message?.content?.find((p: { type: string }) => p.type === "output_text")?.text;
    } else if (provider === "anthropic" && result.stop_reason === "end_turn") {
      text = result.content?.find((p: { type: string }) => p.type === "text")?.text;
    } else if (provider === "openrouter" || provider === "gemini") {
      const choice = result.choices?.[0];
      if (choice?.finish_reason === "stop" && !choice.message?.refusal) text = choice.message?.content;
    }
    if (typeof text !== "string" || !text.trim()) throw new Error(`${provider}: incomplete structured response`);
    return { value: JSON.parse(text), returnedModel: returned };
  }
  return { settings, generate };
}

export type StructuredLLM = ReturnType<typeof createLLM>;
