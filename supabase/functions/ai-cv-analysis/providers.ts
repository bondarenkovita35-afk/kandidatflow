import type { Prompt } from "./prompt.ts";
import { requestJson } from "./request.ts";

export { ProviderError, TimeoutError } from "./request.ts";

export type AiProvider = "gemini" | "anthropic";

export interface AiConfig {
  provider: AiProvider;
  model: string;
  apiKey: string;
}

const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: "gemini-flash-latest",
  anthropic: "claude-haiku-5-5",
};

/** Returns null when AI is not configured. The feature then reports that honestly. */
export function getAiConfig(): AiConfig | null {
  const apiKey = Deno.env.get("AI_API_KEY")?.trim();
  if (!apiKey) return null;
  const provider = (Deno.env.get("AI_PROVIDER")?.trim().toLowerCase() || "gemini") as AiProvider;
  if (provider !== "gemini" && provider !== "anthropic") return null;
  const model = Deno.env.get("AI_MODEL")?.trim() || DEFAULT_MODELS[provider];
  return { provider, model, apiKey };
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    matched_requirements: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          requirement: { type: "STRING" },
          evidence: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["requirement", "evidence"],
      },
    },
    not_found_requirements: { type: "ARRAY", items: { type: "STRING" } },
    interview_questions: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["summary", "matched_requirements", "not_found_requirements", "interview_questions"],
};

export async function callModel(config: AiConfig, prompt: Prompt): Promise<string> {
  if (config.provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
    // deno-lint-ignore no-explicit-any
    const data: any = await requestJson(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: "user", parts: [{ text: prompt.user }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 4096,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    });
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? "")
      .join("");
    if (typeof text !== "string" || text.length === 0) throw new ProviderError(502);
    return text;
  }

  // deno-lint-ignore no-explicit-any
  const data: any = await requestJson("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 4096,
      temperature: 0.2,
      system: prompt.system,
      messages: [{ role: "user", content: prompt.user }],
    }),
  });
  const text = (data?.content ?? [])
    .filter((b: { type: string }) => b.type === "text")
    .map((b: { text: string }) => b.text)
    .join("");
  if (!text) throw new ProviderError(502);
  return text;
}
