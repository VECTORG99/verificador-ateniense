// Edge Function: analyze-url
// Entrada: { url }. Salida: { story_id, cached }.
// LLM_API_KEY vive solo en Supabase secrets.
import { createClient } from "npm:@supabase/supabase-js@2";
import { analyzeUrl, UserError } from "../_shared/pipeline.ts";
import { safeEqual } from "../_shared/feeds.ts";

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

  // Acceso restringido: solo usuarios cuyo email este en ALLOWED_EMAILS (el LLM tiene costo).
  const allowed = (Deno.env.get("ALLOWED_EMAILS") ?? "")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const authClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: who } = token && !internal ? await authClient.auth.getUser(token) : { data: { user: null } };
  const email = who.user?.email?.toLowerCase();
  if (ai && !internal && (!email || (allowed.length > 0 && !allowed.includes(email)))) {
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
