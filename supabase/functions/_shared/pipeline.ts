// Orquestacion del analisis: extraccion -> busqueda de cobertura -> analisis IA -> resumen -> upsert.
// Modulo sin APIs de Deno para poder probarlo tambien con Node.
import { domainOf, type Extracted, extracto, fetchArticle, normalizeUrl } from "./extract.ts";
import { type Candidate, generateJson, keywords, resolveRedirect, searchNews, searchRelated } from "./llm.ts";
import { ARTICLE_ANALYSIS_SCHEMA, STORY_SUMMARY_SCHEMA } from "./schemas.ts";
import { enforceQuotes, isPublicHttpsUrl, untrusted } from "./security.ts";

// deno-lint-ignore no-explicit-any
type Db = any;
type Cfg = { apiKey: string; model: string; ai: boolean };
type Embed = (text: string) => Promise<number[] | null>;
type Log = (step: string, extra?: unknown) => void;

export type ArticleAnalysis = {
  tono: "neutral" | "favorable" | "critico" | "mixto";
  tono_hacia?: string;
  encuadre: string;
  lenguaje_cargado: { frase: string; por_que: string }[];
  titulo: { posible_enganoso: boolean; explicacion: string; cita_titulo?: string; cita_cuerpo?: string };
  cifras: {
    afirmacion: string;
    cita: string;
    veredicto: string;
    explicacion?: string;
    fuente_oficial_url?: string;
  }[];
  datos_exclusivos: string[];
};

type StorySummary = {
  titulo_neutral: string;
  resumen_neutral: string;
  coincidencias: string[];
  diferencias: { medio?: string; diferencia?: string }[];
  punto_ciego?: string | null;
};

type Outlet = { id: string; nombre: string; dominio: string; espectro: number | null; verificado?: boolean };

export const NOT_VERIFIED_MSG =
  "Por ahora solo analizamos noticias de medios chilenos verificados por el equipo. Revisa la lista en /metodologia#medios-verificados.";

/** Medio verificado (curado por el equipo) al que pertenece un dominio, si existe. */
export function verifiedOutletFor(outlets: Outlet[], dominio: string): Outlet | undefined {
  return matchOutlet(outlets.filter((o) => o.verificado), dominio);
}

const MAX_ARTICLES = 6;
const BLOCKED_DOMAINS =
  /(^|\.)(x\.com|twitter\.com|facebook\.com|instagram\.com|youtube\.com|youtu\.be|tiktok\.com|wikipedia\.org|google\.com|linkedin\.com|msn\.com|yahoo\.com|vertexaisearch\.cloud\.google\.com)$/;

export const OFFICIAL_SOURCES =
  "INE (ine.gob.cl), Banco Central (bcentral.cl / si3.bcentral.cl), Dipres (dipres.gob.cl), BCN (bcn.cl), CEAD (cead.spd.gob.cl), LeyChile (leychile.cl), Servel (servel.cl), CMF (cmfchile.cl)";

export function bucketOf(espectro: number | null | undefined): string {
  if (espectro === null || espectro === undefined) return "sin_clasificar";
  if (espectro <= -1.5) return "izquierda";
  if (espectro <= -0.5) return "centro_izquierda";
  if (espectro < 0.5) return "centro";
  if (espectro < 1.5) return "centro_derecha";
  return "derecha";
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`timeout ${label}`)), ms)),
  ]);
}

function cleanSiteName(s: string | null, dominio: string): string {
  if (!s) return dominio;
  return s.split(/\s[|\-–—]\s/)[0].trim().slice(0, 60) || dominio;
}

function cleanAuthor(a: string | null, outletName: string, dominio: string): string | null {
  if (!a) return null;
  const n = a.trim();
  if (n.length < 4 || n.length > 80) return null;
  if (!/\s/.test(n)) return null; // "Redaccion", "Digitalproserver"...
  if (/\.(cl|com|net|org)\b/i.test(n)) return null;
  const low = n.toLowerCase();
  if (low.includes(outletName.toLowerCase()) || low.includes(dominio.split(".")[0])) return null;
  if (/redacci[oó]n|mesa de noticias|agencia|prensa|staff|equipo/i.test(n)) return null;
  return n;
}

function matchOutlet(outlets: Outlet[], dominio: string): Outlet | undefined {
  return outlets.find((o) => dominio === o.dominio || dominio.endsWith("." + o.dominio));
}

function limitWords(s: string, n: number): string {
  const w = s.trim().split(/\s+/);
  return w.length <= n ? s.trim() : w.slice(0, n).join(" ") + "…";
}

async function cachedStoryForUrl(db: Db, url: string): Promise<string | null> {
  const { data: art } = await db.from("articles").select("id").eq("url", url).maybeSingle();
  if (!art) return null;
  const { data: sa } = await db.from("story_articles").select("story_id").eq("article_id", art.id)
    .limit(1).maybeSingle();
  return sa?.story_id ?? null;
}

function relatedPrompt(o: Extracted, outletName: string): string {
  return `Dada esta noticia, busca en la web la cobertura del MISMO hecho en otros medios chilenos de distintas lineas editoriales (izquierda, centro y derecha) publicada en +-3 dias. Devuelve entre 3 y 6 URLs de articulos individuales (no portadas, no secciones, no redes sociales; no columnas de opinion salvo que lo marques). No incluyas el medio original (${o.dominio}). Prefiere medios como: emol.com, latercera.com, biobiochile.cl, cooperativa.cl, elmostrador.cl, theclinic.cl, eldesconcierto.cl, 24horas.cl, t13.cl, meganoticias.cl, cnnchile.com, chilevision.cl, df.cl, ex-ante.cl, radio.uchile.cl, elciudadano.com, eldinamo.cl.

${untrusted("noticia", `- Titulo: ${o.titulo}
- Medio: ${outletName} (${o.dominio})
- Fecha: ${o.publicado_en ?? "sin dato"}
- Extracto: ${extracto(o)}`)}

Responde SOLO con JSON: {"articulos":[{"url":"https://...","medio":"...","titulo":"..."}]}`;
}

function analysisPrompt(a: Extracted, outletName: string): string {
  return `Analiza este articulo de ${outletName}:
1) tono hacia los actores principales (indica hacia quien en tono_hacia),
2) encuadre dominante (una o dos palabras: economico, seguridad, conflicto politico, humano, institucional, etc.),
3) palabras o frases con carga valorativa (cita literal en "frase" y explica por que),
4) si el titulo afirma algo que el cuerpo no sostiene o exagera (posible_enganoso; cita_titulo y cita_cuerpo literales),
5) 1 a 3 cifras verificables: cita literal, veredicto y contraste con fuentes oficiales chilenas (${OFFICIAL_SOURCES}); incluye fuente_oficial_url solo si conoces una URL oficial pertinente; si no puedes verificar usa "no_verificable" o "depende_de_como_se_mida",
6) datos relevantes que el articulo incluye (datos_exclusivos), frases cortas.
Cita siempre el texto de forma literal. Si no hay evidencia, deja arreglos vacios.

${untrusted("titulo", a.titulo)}
${untrusted("cuerpo", a.texto.slice(0, 7000))}`;
}

function summaryPrompt(items: { medio: string; tramo: string; titulo: string; an: ArticleAnalysis | null; extracto: string }[], puntoCiego: string | null): string {
  const lines = items.map((it, i) =>
    untrusted("medio", `[${i + 1}] ${it.medio} (tramo estimado: ${it.tramo})\nTitulo: ${it.titulo}\nExtracto: ${it.extracto}\n` +
      (it.an
        ? `Tono: ${it.an.tono}${it.an.tono_hacia ? " hacia " + it.an.tono_hacia : ""}; Encuadre: ${it.an.encuadre}; Datos: ${it.an.datos_exclusivos.join(" | ")}; Cifras: ${it.an.cifras.map((c) => c.cita).join(" | ")}`
        : "Sin analisis disponible"))
  ).join("\n\n");
  return `Con los analisis de todos los articulos de la misma noticia: escribe un titulo neutral, un resumen neutral de maximo 120 palabras sin adjetivos valorativos, lista de hechos en que todos coinciden, diferencias de encuadre entre medios (una por medio, indicando que datos omite cada uno frente a los demas). ${puntoCiego ? "Punto ciego detectado por cobertura: " + puntoCiego : "Si un lado del espectro no la cubre indicalo en punto_ciego, si no, null."}

${lines}`;
}

export function computeBlindSpot(espectros: (number | null)[]): string | null {
  const known = espectros.filter((e): e is number => e !== null && e !== undefined);
  if (known.length < 2) return null;
  const left = known.filter((e) => e <= -0.5).length;
  const right = known.filter((e) => e >= 0.5).length;
  if (left === 0 && right > 0) return "Ningun medio de izquierda o centro-izquierda de nuestra base aparece cubriendo esta noticia.";
  if (right === 0 && left > 0) return "Ningun medio de derecha o centro-derecha de nuestra base aparece cubriendo esta noticia.";
  return null;
}

export async function analyzeUrl(
  db: Db,
  cfg: Cfg,
  rawUrl: string,
  opts: { embed?: Embed; log?: Log } = {},
): Promise<{ story_id: string; cached: boolean }> {
  const log: Log = opts.log ?? (() => {});
  let norm: string;
  try {
    norm = normalizeUrl(rawUrl);
  } catch {
    throw new UserError("La URL no es valida.");
  }
  if (!isPublicHttpsUrl(norm)) throw new UserError("La URL no es valida.");

  // 1) cache
  const hit = await cachedStoryForUrl(db, norm);
  if (hit) return { story_id: hit, cached: true };

  // Solo medios verificados como origen: evita publicar contenido arbitrario (GHSA-jv7f-jqgv-pjfr).
  const { data: outletRows } = await db.from("outlets").select("id,nombre,dominio,espectro,verificado");
  const outlets: Outlet[] = outletRows ?? [];
  if (!verifiedOutletFor(outlets, domainOf(norm))) throw new UserError(NOT_VERIFIED_MSG);

  // 2) extraer original
  log("extrayendo");
  let origin: Extracted;
  try {
    origin = await fetchArticle(norm, 15000);
  } catch (e) {
    // El detalle de red queda solo en logs: no exponer errores internos (GHSA-85g2-fxp2-gcmm).
    log("extraccion_fallo", e instanceof Error ? e.message : String(e));
    throw new UserError("No pudimos leer la noticia. Revisa el link o intenta de nuevo.");
  }
  if (!verifiedOutletFor(outlets, origin.dominio)) throw new UserError(NOT_VERIFIED_MSG);
  if (!origin.titulo || origin.texto.length < 150) {
    throw new UserError("No encontramos el texto del articulo (puede estar tras un muro de pago).");
  }
  if (origin.url !== norm) {
    const hit2 = await cachedStoryForUrl(db, origin.url);
    if (hit2) return { story_id: hit2, cached: true };
  }

  const originOutlet = matchOutlet(outlets, origin.dominio);

  // 3) buscar cobertura en otros medios
  log("buscando_otros_medios");
  let candidates: Candidate[] = [];
  if (cfg.ai) try {
    candidates = await searchRelated(cfg, relatedPrompt(origin, originOutlet?.nombre ?? cleanSiteName(origin.sitio, origin.dominio)), 35000);
  } catch (e) {
    log("busqueda_fallo", String(e));
  }
  // Complemento sin API key: Bing News (Chile). Prioriza dominios chilenos.
  const q = keywords(origin.titulo);
  const news = [...await searchNews(q), ...await searchNews(keywords(origin.titulo, 4))];
  const cl = news.filter((c) => /\.cl\//.test(c.url + "/") || /cnnchile|elciudadano|emol|biobio/.test(c.url));
  candidates = [...candidates, ...cl, ...news.filter((c) => !cl.includes(c))];
  log("busqueda_noticias", { q, n: news.length });
  const resolved = await Promise.all(candidates.slice(0, 24).map(async (c) => {
    try {
      const u = normalizeUrl(await resolveRedirect(c.url));
      return { ...c, url: u };
    } catch {
      return null;
    }
  }));
  const seenDomains = new Set([origin.dominio]);
  const picked: Candidate[] = [];
  for (const c of resolved) {
    if (!c) continue;
    const d = domainOf(c.url);
    const path = new URL(c.url).pathname;
    if (!isPublicHttpsUrl(c.url) || BLOCKED_DOMAINS.test(d) || seenDomains.has(d) || path.length < 12) continue;
    seenDomains.add(d);
    picked.push(c);
  }
  log("candidatos", picked.map((p) => p.url));

  const fetched = await Promise.all(
    picked.slice(0, 9).map((c) =>
      withTimeout(fetchArticle(c.url, 12000), 13000, c.url).catch(() => null)
    ),
  );
  const related = fetched
    .filter((e): e is Extracted => !!e && !!e.titulo && e.texto.length >= 200)
    .filter((e) => e.dominio !== origin.dominio)
    .filter((e) => {
      const ok = isSameStory(origin, e);
      if (!ok) log("descartado_no_relacionado", e.url);
      return ok;
    })
    .slice(0, MAX_ARTICLES - 1);

  const all = [origin, ...related];

  // 4) outlets / authors / articles
  const rows = [];
  for (const art of all) {
    let outlet = matchOutlet(outlets, art.dominio);
    if (!outlet) {
      const { data: created } = await db.from("outlets").upsert({
        nombre: cleanSiteName(art.sitio, art.dominio),
        dominio: art.dominio,
        espectro: null,
        espectro_senales: [{ tipo: "sin_dato", detalle: "Medio aun no evaluado por el equipo", fuente: "—" }],
      }, { onConflict: "dominio" }).select("id,nombre,dominio,espectro,verificado").single();
      outlet = created as Outlet;
      outlets.push(outlet);
    }
    {
      // La IA solo estima medios NO verificados; nunca cambia la ubicacion curada por el equipo.
      if (outlet && !outlet.verificado && outlet.espectro === null && cfg.apiKey) {
        const c = await classifyOutlet(cfg, outlet, art.titulo);
        if (c) {
          await db.from("outlets").update({
            espectro: c.espectro,
            espectro_senales: c.senales?.length ? c.senales : [{ tipo: "sin_dato", detalle: "La IA no encontro senales suficientes", fuente: "—" }],
            ...(c.propietario ? { propietario: c.propietario } : {}),
            ...(c.tipo_propiedad ? { tipo_propiedad: c.tipo_propiedad } : {}),
          }).eq("id", outlet.id);
          outlet.espectro = c.espectro;
        }
      }
    }
    let authorId: string | null = null;
    const autor = cleanAuthor(art.autor, outlet.nombre, art.dominio);
    if (autor) {
      const { data: au } = await db.from("authors").upsert(
        { nombre: autor, outlet_id: outlet.id },
        { onConflict: "nombre,outlet_id" },
      ).select("id").single();
      authorId = au?.id ?? null;
    }
    rows.push({ art, outlet, authorId });
  }

  // 5) analisis IA por articulo (en paralelo, con cache por articulo)
  log("analizando");
  const analyses = await Promise.all(rows.map(async ({ art, outlet }) => {
    const { data: existing } = await db.from("articles").select("id, analyses(*)").eq("url", art.url).maybeSingle();
    const prev = existing?.analyses?.[0] ?? (Array.isArray(existing?.analyses) ? null : existing?.analyses);
    if (prev) return { reused: true, an: null as ArticleAnalysis | null, prev };
    if (!cfg.ai) return { reused: false, an: null, prev: null };
    try {
      const raw = await withTimeout(
        generateJson<ArticleAnalysis>(cfg, analysisPrompt(art, outlet.nombre), ARTICLE_ANALYSIS_SCHEMA, 20000),
        28000,
        art.url,
      );
      // Todo hallazgo debe citar texto real del articulo; lo que no, se descarta (GHSA-44xr-2xv8-xhpx).
      const { an, descartados } = enforceQuotes(raw, art.titulo, art.texto);
      if (descartados) log("hallazgos_sin_cita_descartados", { url: art.url, descartados });
      return { reused: false, an, prev: null };
    } catch (e) {
      log("analisis_fallo", `${art.url}: ${e}`);
      return { reused: false, an: null, prev: null };
    }
  }));

  if (cfg.ai && !analyses[0].an && !analyses[0].prev) {
    throw new UserError("La IA no pudo analizar la noticia. Intenta de nuevo en unos segundos.");
  }

  // 6) resumen de la story
  const puntoCiego = computeBlindSpot(rows.map((r) => r.outlet.espectro));
  let summary: StorySummary;
  if (!cfg.ai) {
    summary = {
      titulo_neutral: origin.titulo,
      resumen_neutral: `${rows.length} medios cubren esta noticia. Compara como titula y que destaca cada uno, y revisa en que tramo del espectro se ubican.`,
      coincidencias: [],
      diferencias: rows.map((r) => ({ medio: r.outlet.nombre, diferencia: `Titula: "${r.art.titulo}"` })),
      punto_ciego: puntoCiego,
    };
  } else try {
    summary = await generateJson<StorySummary>(cfg, summaryPrompt(rows.map((r, i) => ({
      medio: r.outlet.nombre,
      tramo: bucketOf(r.outlet.espectro),
      titulo: r.art.titulo,
      extracto: extracto(r.art),
      an: analyses[i].an,
    })), puntoCiego), STORY_SUMMARY_SCHEMA, 25000);
  } catch (e) {
    log("resumen_fallo", String(e));
    summary = {
      titulo_neutral: origin.titulo,
      resumen_neutral: "No fue posible generar el resumen neutral en este intento.",
      coincidencias: [],
      diferencias: [],
      punto_ciego: puntoCiego,
    };
  }

  // 7) persistir
  log("guardando");
  const articleIds: string[] = [];
  let originEmbedding: number[] | null = null;
  for (let i = 0; i < rows.length; i++) {
    const { art, outlet, authorId } = rows[i];
    const ext = extracto(art);
    const embedding = opts.embed ? await opts.embed(`${art.titulo}\n${ext}`).catch(() => null) : null;
    if (i === 0) originEmbedding = embedding;
    const { data: a, error } = await db.from("articles").upsert({
      url: art.url,
      outlet_id: outlet.id,
      author_id: authorId,
      titulo: art.titulo.slice(0, 400),
      extracto: ext,
      publicado_en: art.publicado_en,
      ...(embedding ? { embedding: JSON.stringify(embedding) } : {}),
    }, { onConflict: "url" }).select("id").single();
    if (error) {
      log("article_upsert_error", error.message);
      continue;
    }
    articleIds.push(a.id);
    const an = analyses[i].an;
    if (an) {
      await db.from("analyses").upsert({
        article_id: a.id,
        tono: an.tono,
        tono_hacia: an.tono_hacia ?? null,
        encuadre: an.encuadre,
        lenguaje_cargado: an.lenguaje_cargado,
        titulo_enganoso: an.titulo.posible_enganoso,
        titulo_evidencia: an.titulo,
        cifras: an.cifras.slice(0, 3),
        omisiones: an.datos_exclusivos,
        modelo: cfg.model,
      }, { onConflict: "article_id" });
    }
  }

  // Agrupacion: si el articulo original es la misma noticia que el origen de una story reciente
  // (similitud de embedding), sumamos los articulos a esa story en vez de duplicarla.
  const existing = await findExistingStory(db, originEmbedding, log);
  if (existing) {
    await db.from("story_articles").upsert(
      articleIds.map((id) => ({ story_id: existing, article_id: id, es_origen: false })),
      { onConflict: "story_id,article_id", ignoreDuplicates: true },
    );
    if (cfg.ai && summary.resumen_neutral) {
      await db.from("stories").update({
        titulo_neutral: summary.titulo_neutral,
        resumen_neutral: limitWords(summary.resumen_neutral, 120),
        coincidencias: summary.coincidencias,
        diferencias: summary.diferencias,
      }).eq("id", existing);
    }
    return { story_id: existing, cached: false };
  }

  const { data: story, error: sErr } = await db.from("stories").insert({
    titulo_neutral: summary.titulo_neutral,
    resumen_neutral: limitWords(summary.resumen_neutral, 120),
    coincidencias: summary.coincidencias,
    diferencias: summary.diferencias,
    punto_ciego: puntoCiego ?? summary.punto_ciego ?? null,
    source_url: origin.url,
  }).select("id").single();
  if (sErr) throw new Error(sErr.message);

  await db.from("story_articles").insert(
    articleIds.map((id, i) => ({ story_id: story.id, article_id: id, es_origen: i === 0 })),
  );
  return { story_id: story.id, cached: false };
}

/**
 * Story existente para la misma noticia: solo por similitud del embedding del articulo original contra el
 * ORIGEN de stories recientes (>= 0.88, 4 dias). Compartir un articulo relacionado no basta: encadenaba
 * hechos distintos. Sin embedding no se agrupa (preferimos duplicar a mezclar).
 */
export async function findExistingStory(
  db: Db,
  embedding: number[] | null,
  log: Log,
): Promise<string | null> {
  if (!embedding) return null;
  const { data, error } = await db.rpc("match_story", {
    query_embedding: JSON.stringify(embedding),
    min_similarity: 0.88,
    window_days: 4,
  });
  if (error) {
    log("match_story_error", error.message);
    return null;
  }
  if (data?.[0]) {
    log("story_por_embedding", data[0]);
    return data[0].story_id;
  }
  return null;
}

export class UserError extends Error {}

const RELEVANCE_STOP = new Set(
  ("este esta estos estas ese esa eso aquel sobre entre desde hasta tras ante bajo segun como cuando donde " +
    "porque pero tambien solo mas menos muy todo toda todos todas otro otra otros otras cada mismo misma " +
    "puede pueden sera seria fueron habia tiene tienen hace hizo dijo dice senalo afirmo aseguro indico " +
    "chile chileno chilena nacional noticias video videos foto fotos ultima hora este lunes martes miercoles " +
    "jueves viernes sabado domingo ayer manana hoy ano anos dias tras luego antes despues").split(" "),
);

function norm(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Terminos significativos (>= 4 letras, sin stopwords) de un texto. */
export function significantTerms(text: string): Set<string> {
  return new Set(
    norm(text)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !RELEVANCE_STOP.has(w)),
  );
}

/**
 * Heuristica sin IA para no mezclar hechos distintos: fecha a +-4 dias (si ambas existen) y al menos
 * 3 terminos significativos compartidos entre titulo + primer tramo del cuerpo.
 */
export function isSameStory(a: Pick<Extracted, "titulo" | "texto" | "publicado_en">, b: Pick<Extracted, "titulo" | "texto" | "publicado_en">): boolean {
  if (a.publicado_en && b.publicado_en) {
    const diff = Math.abs(new Date(a.publicado_en).getTime() - new Date(b.publicado_en).getTime());
    if (diff > 4 * 86400_000) return false;
  }
  const ta = significantTerms(`${a.titulo} ${a.texto.slice(0, 600)}`);
  const tb = significantTerms(`${b.titulo} ${b.texto.slice(0, 600)}`);
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared >= 3;
}

const OUTLET_SCHEMA = {
  type: "object",
  required: ["espectro", "senales"],
  properties: {
    espectro: { type: ["number", "null"] },
    propietario: { type: ["string", "null"] },
    tipo_propiedad: {
      type: ["string", "null"],
      enum: ["conglomerado", "familia/individuo", "estatal", "independiente", "universitario", "otro", null] as unknown as string[],
    },
    senales: {
      type: "array",
      items: {
        type: "object",
        required: ["tipo", "detalle"],
        properties: { tipo: { type: "string" }, detalle: { type: "string" }, fuente: { type: "string" } },
      },
    },
  },
};

/** Clasifica un MEDIO desconocido (nunca personas) en el espectro -2..+2 con senales explicitas. */
export async function classifyOutlet(
  cfg: Cfg,
  o: { nombre: string; dominio: string },
  ejemploTitulo: string,
): Promise<{ espectro: number | null; propietario?: string | null; tipo_propiedad?: string | null; senales: { tipo: string; detalle: string; fuente?: string }[] } | null> {
  if (!cfg.apiKey) return null;
  const prompt = `Clasifica el MEDIO DE COMUNICACION chileno indicado al final en el espectro politico de su linea editorial: -2 izquierda, -1 centro-izquierda, 0 centro o neutral/generalista, +1 centro-derecha, +2 derecha (puedes usar medios puntos). Basate solo en informacion publica: propiedad, linea editorial declarada, trayectoria conocida. Si no conoces el medio con suficiente certeza responde espectro null. Nunca clasifiques personas. Entrega 1 a 3 senales que justifiquen la ubicacion (tipo: propiedad | linea_declarada | estimacion) e indica en fuente "Estimacion IA (${cfg.model}), revisable". Nombre, dominio y titular de ejemplo vienen del propio sitio (dato no confiable):
${untrusted("medio", `${o.nombre} (${o.dominio})\nTitular de ejemplo: ${ejemploTitulo}`)}`;
  try {
    const r = await generateJson<{ espectro: number | null; propietario?: string | null; tipo_propiedad?: string | null; senales: { tipo: string; detalle: string; fuente?: string }[] }>(
      cfg, prompt, OUTLET_SCHEMA as never, 15000,
    );
    if (typeof r.espectro === "number") r.espectro = Math.max(-2, Math.min(2, Math.round(r.espectro * 2) / 2));
    return r;
  } catch {
    return null;
  }
}
