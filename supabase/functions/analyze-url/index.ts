// Edge Function: analyze-url
// Entrada: { url }. Salida: { story_id, cached }.
// LLM_API_KEY vive solo en Supabase secrets.
import { createClient } from "npm:@supabase/supabase-js@2";
import { analyzeUrl, UserError } from "../_shared/pipeline.ts";
import {
  aiAccess,
  checkRateLimits,
  clientIp,
  hashKey,
  parseAllowlist,
  RATE_LIMITS,
  type RateRule,
  safeEqual,
} from "../_shared/security.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// Embeddings con el modelo integrado de Edge Functions (gte-small, 384 dims).
// deno-lint-ignore no-explicit-any
const SupabaseAI = (globalThis as any).Supabase?.ai;
// deno-lint-ignore no-explicit-any
let session: any = null;
async function embed(text: string): Promise<number[] | null> {
  if (!SupabaseAI) return null;
  session ??= new SupabaseAI.Session("gte-small");
  const out = await session.run(text, { mean_pool: true, normalize: true });
  return Array.from(out as number[]);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Metodo no permitido" }, 405);

  // Llamada interna de la ingesta automatica (ingest-news): autenticada con secreto compartido.
  const internal = safeEqual(req.headers.get("x-ingest-secret") ?? "", Deno.env.get("INGEST_SECRET") ?? "");
  const apiKey = Deno.env.get("LLM_API_KEY") ?? "";
  // La ingesta solo usa IA si se habilita explicitamente (costo por noticia).
  const ai = !!apiKey && Deno.env.get("AI_ENABLED") !== "false" &&
    (!internal || Deno.env.get("INGEST_USE_AI") === "true");

  // Acceso a IA restringido a ALLOWED_EMAILS; lista vacia = nadie (fail-closed, issue #8).
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const authClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: who } = token && !internal ? await authClient.auth.getUser(token) : { data: { user: null } };
  const user = who.user;
  const access = aiAccess({ ai, internal, email: user?.email, allowed: parseAllowlist(Deno.env.get("ALLOWED_EMAILS")) });
  if (access === "misconfigured") {
    console.error("AI activa sin ALLOWED_EMAILS: acceso denegado (fail-closed)");
    return json({ error: "El analisis con IA no esta disponible por ahora." }, 503);
  }
  if (access !== "ok") {
    return json({ error: "Por ahora el analisis con IA esta restringido. Inicia sesion con una cuenta autorizada." }, 403);
  }

  let url: unknown;
  try {
    ({ url } = await req.json());
  } catch {
    return json({ error: "Cuerpo invalido" }, 400);
  }
  if (typeof url !== "string" || url.length > 2000) return json({ error: "Falta la URL" }, 400);

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  // Limite de tasa (GHSA-wphx-g7p2-x2jf). La ingesta interna tiene su propio ritmo (pg_cron).
  if (!internal) {
    const salt = Deno.env.get("RATE_LIMIT_SALT") ?? "";
    if (!salt) {
      console.error("Falta RATE_LIMIT_SALT: se rechaza la peticion (fail-closed)");
      return json({ error: "Servicio no disponible por configuracion." }, 503);
    }
    const rules: RateRule[] = [
      { bucket: "global", ...RATE_LIMITS.global },
      { bucket: "ip:" + await hashKey(salt, clientIp(req.headers)), ...RATE_LIMITS.porIp },
      ...(user ? [{ bucket: "user:" + user.id, ...RATE_LIMITS.porUsuario }] : []),
    ];
    const exceeded = await checkRateLimits(rules, async (r) => {
      const { data, error } = await db.rpc("hit_rate_limit", {
        p_bucket: r.bucket,
        p_max: r.max,
        p_window_seconds: r.windowSeconds,
      });
      if (error) throw new Error(error.message);
      return data === true;
    });
    if (exceeded) {
      console.warn("rate_limit", exceeded.bucket.split(":")[0]);
      return new Response(
        JSON.stringify({ error: "Demasiadas solicitudes. Espera unos minutos e intenta de nuevo." }),
        { status: 429, headers: { ...CORS, "Content-Type": "application/json", "Retry-After": String(exceeded.windowSeconds) } },
      );
    }
  }

  const t0 = Date.now();
  try {
    const result = await analyzeUrl(
      db,
      {
        ai,
        apiKey,
        model: Deno.env.get("LLM_MODEL") ??
          (apiKey.startsWith("sk-ant-")
            ? "claude-sonnet-4-5"
            : apiKey.startsWith("gsk_")
            ? "llama-3.3-70b-versatile"
            : apiKey.startsWith("sk-or-")
            ? "google/gemini-2.5-flash"
            : apiKey.startsWith("sk-")
            ? "gpt-4o-mini"
            : "gemini-2.5-flash"),
      },
      url,
      { embed, log: (s, x) => console.log(`[${Date.now() - t0}ms] ${s}`, x ?? "") },
    );
    console.log(`[${Date.now() - t0}ms] listo`, result);
    return json(result);
  } catch (e) {
    console.error(e);
    if (e instanceof UserError) return json({ error: e.message }, 422);
    return json({ error: "Ocurrio un problema al analizar la noticia. Intenta de nuevo." }, 500);
  }
});
