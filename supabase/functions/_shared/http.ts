import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2.120.0";

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function errorResponse(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

function requireEnv(name: string, fallback?: string): string {
  const value = Deno.env.get(name) ?? (fallback ? Deno.env.get(fallback) : undefined);
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function serviceClient(): SupabaseClient {
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Client that acts with the caller's own rights, so Row Level Security applies. */
export function userClient(authHeader: string): SupabaseClient {
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authHeader } },
  });
}

export type AuthResult =
  | { ok: true; user: User; authHeader: string; role: "admin" | "customer"; organizationId: string | null }
  | { ok: false; response: Response };

/**
 * Validates the caller's session against Supabase Auth (not just the JWT signature)
 * and loads the role from the trusted profiles table.
 */
export async function authenticate(req: Request, admin: SupabaseClient): Promise<AuthResult> {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return { ok: false, response: errorResponse(401, "unauthenticated", "Inloggning krävs.") };
  }
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false, response: errorResponse(401, "unauthenticated", "Sessionen är ogiltig eller har gått ut.") };
  }
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role, organization_id")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError || !profile) {
    return { ok: false, response: errorResponse(403, "no_profile", "Kontot saknar behörighet.") };
  }
  return {
    ok: true,
    user: data.user,
    authHeader,
    role: profile.role as "admin" | "customer",
    organizationId: profile.organization_id as string | null,
  };
}
