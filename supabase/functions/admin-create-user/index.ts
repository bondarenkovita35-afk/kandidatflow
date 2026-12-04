// Creates a platform admin or customer account. Callable only by admins.
//
// Atomicity: the auth user is created with trusted app_metadata (role, organization_id,
// full_name). A database trigger on auth.users creates the matching profile as soon as the
// metadata is written. An auth user without a profile has no access at all. As a safeguard
// against half-created accounts, the function verifies the profile and deletes the auth
// user again if it is missing.
import { z } from "npm:zod@4.6.7";
import { authenticate, corsHeaders, errorResponse, json, serviceClient } from "../_shared/http.ts";

const BodySchema = z
  .object({
    email: z.string().trim().toLowerCase().max(254).email(),
    password: z.string().min(10).max(72),
    full_name: z.string().trim().min(2).max(120),
    role: z.enum(["admin", "customer"]),
    organization_id: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((b) => (b.role === "customer" ? !!b.organization_id : !b.organization_id), {
    message: "Kundkonton kräver en organisation; adminkonton får inte ha någon.",
    path: ["organization_id"],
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
  if (auth.role !== "admin") {
    return errorResponse(403, "forbidden", "Endast administratörer kan skapa konton.");
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return errorResponse(400, "invalid_json", "Ogiltig förfrågan.");
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(
      {
        error: {
          code: "validation_error",
          message: "Kontrollera fälten.",
          fields: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      400,
    );
  }
  const body = parsed.data;
  const organizationId = body.role === "customer" ? body.organization_id! : null;

  if (organizationId) {
    const { data: org, error } = await admin.from("organizations").select("id").eq("id", organizationId).maybeSingle();
    if (error) return errorResponse(500, "server_error", "Kunde inte kontrollera organisationen.");
    if (!org) return errorResponse(400, "organization_not_found", "Organisationen finns inte.");
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
    app_metadata: { role: body.role, organization_id: organizationId, full_name: body.full_name },
  });

  if (createError || !created.user) {
    const msg = (createError?.message ?? "").toLowerCase();
    const code = (createError as { code?: string } | null)?.code ?? "";
    if (code === "email_exists" || msg.includes("already been registered") || msg.includes("already exists")) {
      return errorResponse(409, "email_taken", "Det finns redan ett konto med den e-postadressen.");
    }
    if (code === "weak_password" || msg.includes("password")) {
      return errorResponse(400, "weak_password", "Lösenordet är för svagt.");
    }
    // Never log the request body: it contains a password.
    console.error("createUser failed", { code, status: createError?.status });
    return errorResponse(500, "create_failed", "Kontot kunde inte skapas.");
  }

  const userId = created.user.id;
  const { data: profile } = await admin
    .from("profiles")
    .select("id, role, organization_id, full_name, email")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || profile.role !== body.role || profile.organization_id !== organizationId) {
    // Should be impossible thanks to the trigger, but never leave an account with wrong rights.
    await admin.auth.admin.deleteUser(userId);
    console.error("profile verification failed, user rolled back", { userId });
    return errorResponse(500, "create_failed", "Kontot kunde inte skapas.");
  }

  return json({ user: profile }, 201);
});
