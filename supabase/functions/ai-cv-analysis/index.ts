// AI-assisted CV review against a job's requirements.
//
// The result is decision SUPPORT for a human recruiter: no score, no ranking,
// no automatic rejection and no stage change. Missing evidence is reported as
// "not found in the provided text", never as a proven lack of skill.
import { z } from "npm:zod@4.6.7";
import { authenticate, corsHeaders, errorResponse, json, serviceClient, userClient } from "../_shared/http.ts";
import { buildPrompt, redactContactDetails, verifyEvidence } from "./prompt.ts";
import { callModel, getAiConfig, ProviderError, TimeoutError } from "./providers.ts";

const RATE_LIMIT_PER_HOUR = 20;
const MIN_SECONDS_BETWEEN_REQUESTS = 10;

const BodySchema = z
  .object({
    action: z.enum(["status", "analyze"]),
    application_id: z.string().uuid().optional(),
  })
  .strict();

const AnalysisSchema = z.object({
  summary: z.string().min(1).max(1500),
  matched_requirements: z
    .array(
      z.object({
        requirement: z.string().min(1).max(300),
        evidence: z.array(z.string().min(1).max(400)).min(1).max(3),
      }),
    )
    .max(15),
  not_found_requirements: z.array(z.string().min(1).max(300)).max(15),
  interview_questions: z.array(z.string().min(1).max(400)).length(3),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", "Endast POST stöds.");

  let admin;
  try {
    admin = serviceClient();
  } catch {
    return errorResponse(500, "server_misconfigured", "Servern är inte korrekt konfigurerad.");
  }

  const auth = await authenticate(req, admin);
  if (!auth.ok) return auth.response;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return errorResponse(400, "invalid_json", "Ogiltig förfrågan.");
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) return errorResponse(400, "validation_error", "Ogiltig förfrågan.");

  const config = getAiConfig();

  if (parsed.data.action === "status") {
    return json({ configured: config !== null, provider: config?.provider ?? null, model: config?.model ?? null });
  }

  if (!parsed.data.application_id) return errorResponse(400, "validation_error", "application_id saknas.");
  if (!config) {
    return errorResponse(503, "ai_not_configured", "AI-funktionen är inte konfigurerad på servern.");
  }

  // Load data WITH THE CALLER'S RIGHTS: RLS decides whether they may see it.
  const db = userClient(auth.authHeader);
  const { data: app, error: appError } = await db
    .from("applications")
    .select("id, organization_id, candidate:candidates(full_name, cv_text), job:jobs(title, description, requirements)")
    .eq("id", parsed.data.application_id)
    .maybeSingle();
  if (appError) return errorResponse(500, "server_error", "Kunde inte läsa ansökan.");
  if (!app) return errorResponse(404, "not_found", "Ansökan hittades inte.");

  const candidate = app.candidate as unknown as { full_name: string; cv_text: string } | null;
  const job = app.job as unknown as { title: string; description: string; requirements: string } | null;
  if (!candidate || !job) return errorResponse(404, "not_found", "Ansökan hittades inte.");
  if (candidate.cv_text.trim().length < 50) {
    return errorResponse(400, "cv_missing", "Kandidaten saknar CV-text (minst 50 tecken).");
  }
  if (job.requirements.trim().length === 0 && job.description.trim().length === 0) {
    return errorResponse(400, "job_incomplete", "Tjänsten saknar beskrivning och krav.");
  }

  // Rate limiting (counts every attempt, also failed ones).
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { data: recent, error: rateError } = await admin
    .from("ai_request_log")
    .select("created_at")
    .eq("user_id", auth.user.id)
    .gte("created_at", hourAgo)
    .order("created_at", { ascending: false });
  if (rateError) return errorResponse(500, "server_error", "Kunde inte kontrollera begränsningar.");
  if ((recent?.length ?? 0) >= RATE_LIMIT_PER_HOUR) {
    return errorResponse(429, "rate_limited", "För många AI-förfrågningar. Försök igen senare.");
  }
  const last = recent?.[0]?.created_at;
  if (last && Date.now() - new Date(last).getTime() < MIN_SECONDS_BETWEEN_REQUESTS * 1000) {
    return errorResponse(429, "rate_limited", "Vänta några sekunder innan du försöker igen.");
  }
  await admin.from("ai_request_log").insert({ user_id: auth.user.id });

  // Only the necessary text is sent: no name, e-mail, phone or links.
  const cvText = redactContactDetails(candidate.cv_text, candidate.full_name);
  const prompt = buildPrompt({
    jobTitle: job.title,
    jobDescription: job.description,
    jobRequirements: job.requirements,
    cvText,
  });

  let rawOutput: string;
  try {
    rawOutput = await callModel(config, prompt);
  } catch (e) {
    if (e instanceof TimeoutError) {
      return errorResponse(504, "ai_timeout", "AI-tjänsten svarade inte i tid. Försök igen.");
    }
    if (e instanceof ProviderError) {
      console.error("AI provider error", { status: e.status });
      return errorResponse(502, "ai_provider_error", "AI-tjänsten returnerade ett fel. Försök igen senare.");
    }
    console.error("AI call failed", { message: (e as Error).message });
    return errorResponse(502, "ai_provider_error", "AI-tjänsten kunde inte nås.");
  }

  let candidateJson: unknown;
  try {
    candidateJson = JSON.parse(stripCodeFences(rawOutput));
  } catch {
    return errorResponse(502, "ai_invalid_output", "AI-svaret hade fel format. Försök igen.");
  }
  const analysis = AnalysisSchema.safeParse(candidateJson);
  if (!analysis.success) {
    return errorResponse(502, "ai_invalid_output", "AI-svaret hade fel format. Försök igen.");
  }

  const result = {
    ...analysis.data,
    matched_requirements: analysis.data.matched_requirements.map((m) => ({
      requirement: m.requirement,
      evidence: m.evidence.map((quote) => ({ quote, verified: verifyEvidence(quote, cvText) })),
    })),
  };

  const { data: saved, error: saveError } = await admin
    .from("cv_analyses")
    .insert({
      organization_id: app.organization_id,
      application_id: app.id,
      result,
      model: `${config.provider}:${config.model}`,
      created_by: auth.user.id,
    })
    .select("id, application_id, result, model, created_at")
    .single();
  if (saveError) return errorResponse(500, "server_error", "Analysen kunde inte sparas.");

  return json({ analysis: saved });
});

function stripCodeFences(text: string): string {
  const t = text.trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return m ? m[1] : t;
}
