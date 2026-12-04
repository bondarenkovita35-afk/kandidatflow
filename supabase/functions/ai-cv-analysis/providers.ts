import type { Prompt } from "./prompt.ts";

export type AiProvider = "gemini" | "anthropic";

export interface AiConfig {
  provider: AiProvider;
  model: string;
  apiKey: string;
}

export class TimeoutError extends Error {}
export class ProviderError extends Error {
  constructor(public status: number) {
    super(`Provider returned HTTP ${status}`);
  }
}

const TIMEOUT_MS = 45_000;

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

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new TimeoutError("timeout");
    throw e;
  } finally {
    clearTimeout(timer);
  }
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
    const res = await fetchWithTimeout(url, {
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
    if (!res.ok) throw new ProviderError(res.status);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? "")
      .join("");
    if (typeof text !== "string" || text.length === 0) throw new ProviderError(502);
    return text;
  }

  const res = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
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
  if (!res.ok) throw new ProviderError(res.status);
  const data = await res.json();
  const text = (data?.content ?? [])
    .filter((b: { type: string }) => b.type === "text")
    .map((b: { text: string }) => b.text)
    .join("");
  if (!text) throw new ProviderError(502);
  return text;
}
