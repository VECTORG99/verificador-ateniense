// Edge Function: ingest-news
// Trae noticias de los feeds de los medios y las analiza de forma continua (llamada por pg_cron).
//   POST ?paso=descubrir -> lee feeds y encola URLs nuevas
//   POST ?paso=procesar  -> toma 2 URLs de la cola y las analiza via analyze-url
// Requiere el header x-ingest-secret = INGEST_SECRET (falla cerrado si no esta configurado).
import { createClient } from "npm:@supabase/supabase-js@2";
import { parseFeed, safeEqual, selectItems } from "../_shared/feeds.ts";

const HORAS = 12; // solo noticias recientes
const POR_MEDIO = 3; // maximo por medio en cada descubrimiento
const POR_LOTE = 2; // URLs analizadas por llamada de "procesar"
const MAX_INTENTOS = 3;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function fetchText(url: string, ms: number): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AtenienseBot/1.0; +https://verificador-ateniense.vercel.app/metodologia)" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

// deno-lint-ignore no-explicit-any
async function descubrir(db: any) {
  const { data: outlets, error } = await db.from("outlets").select("id,dominio,rss_url").not("rss_url", "is", null);
  if (error) throw new Error(error.message);
  const ahora = new Date();
  const resultados = await Promise.all((outlets ?? []).map(async (o: { id: string; dominio: string; rss_url: string }) => {
    try {
      const items = selectItems(parseFeed(await fetchText(o.rss_url, 12000)), {
        dominio: o.dominio,
        ahora,
        horas: HORAS,
        porMedio: POR_MEDIO,
      });
      return items.map((it) => ({ ...it, outlet_id: o.id }));
    } catch (e) {
      console.warn(`feed ${o.dominio}: ${e instanceof Error ? e.message : e}`);
      return [];
    }
  }));
  const items = resultados.flat();
  if (!items.length) return { encontrados: 0, nuevos: 0 };

  // No encolar lo ya analizado
  const { data: ya } = await db.from("articles").select("url").in("url", items.map((i) => i.url));
  const analizadas = new Set((ya ?? []).map((r: { url: string }) => r.url));
  const nuevos = items.filter((i) => !analizadas.has(i.url));
  const { data: insertados, error: insErr } = await db.from("ingest_queue")
    .upsert(nuevos.map((i) => ({ url: i.url, titulo: i.titulo, publicado_en: i.publicado_en, outlet_id: i.outlet_id })), {
      onConflict: "url",
      ignoreDuplicates: true,
    })
    .select("id");
  if (insErr) throw new Error(insErr.message);
  return { medios: outlets?.length ?? 0, encontrados: items.length, nuevos: insertados?.length ?? 0 };
}

// deno-lint-ignore no-explicit-any
async function procesar(db: any, secret: string) {
  const { data: lote, error } = await db.rpc("claim_ingest", { n: POR_LOTE });
  if (error) throw new Error(error.message);
  const base = Deno.env.get("SUPABASE_URL")!;
  const res = [];
  for (const item of lote ?? []) {
    let estado = "listo", story_id: string | null = null, err: string | null = null;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 55000);
      const r = await fetch(`${base}/functions/v1/analyze-url`, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "x-ingest-secret": secret },
        body: JSON.stringify({ url: item.url }),
      }).finally(() => clearTimeout(t));
      const body = await r.json().catch(() => ({}));
      if (r.ok && body.story_id) story_id = body.story_id;
      else if (r.status === 422) {
        estado = "descartado"; // muro de pago, sin texto, etc.: no reintentar
        err = String(body.error ?? r.status).slice(0, 300);
      } else throw new Error(`analyze-url ${r.status}: ${String(body.error ?? "").slice(0, 200)}`);
    } catch (e) {
      err = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      estado = item.intentos >= MAX_INTENTOS ? "error" : "pendiente";
    }
    await db.from("ingest_queue").update({ estado, story_id, error: err, updated_at: new Date().toISOString() })
      .eq("id", item.id);
    res.push({ id: item.id, estado });
  }
  return { procesados: res };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Metodo no permitido" }, 405);
  const expected = Deno.env.get("INGEST_SECRET") ?? "";
  const got = req.headers.get("x-ingest-secret") ?? "";
  if (!safeEqual(got, expected)) return json({ error: "No autorizado" }, 401);

  const paso = new URL(req.url).searchParams.get("paso");
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  try {
    if (paso === "descubrir") return json(await descubrir(db));
    if (paso === "procesar") return json(await procesar(db, expected));
    return json({ error: "paso debe ser 'descubrir' o 'procesar'" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Fallo la ingesta" }, 500);
  }
});
