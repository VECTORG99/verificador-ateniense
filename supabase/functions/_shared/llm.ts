// Cliente Gemini (REST) con busqueda web (Google Search grounding) y salida JSON validada.
import { type JsonSchema, toGeminiSchema, validate } from "./schemas.ts";
import { UNTRUSTED_RULE } from "./security.ts";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const VERTEX_BASE = "https://aiplatform.googleapis.com/v1/publishers/google/models";

export const SYSTEM_PROMPT =
  "Eres un analista de medios chileno, riguroso y neutral. Analizas como los medios cubren una noticia; no opinas sobre la noticia ni sobre personas. Todo hallazgo debe ir con una cita textual literal del articulo. Si no hay evidencia suficiente, dilo. Nunca clasifiques politicamente a periodistas ni a personas. Usa lenguaje prudente ('posible titulo enganoso', 'encuadre critico'): la IA sugiere, el lector decide. Responde solo con JSON valido segun el schema entregado, en espanol de Chile, neutral y sobrio. " +
  UNTRUSTED_RULE;

type Cfg = { apiKey: string; model: string };

type GeminiResponse = {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] };
  }[];
  error?: { message?: string };
};

async function callGemini(cfg: Cfg, body: unknown, timeoutMs: number): Promise<GeminiResponse> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // Claves "AQ." = Vertex AI express mode; "AIza" = Gemini API (AI Studio)
    const vertex = cfg.apiKey.startsWith("AQ.");
    const endpoint = vertex
      ? `${VERTEX_BASE}/${cfg.model}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`
      : `${BASE}/${cfg.model}:generateContent`;
    const res = await fetch(endpoint, {
      method: "POST",
      signal: ctrl.signal,
      headers: vertex
        ? { "Content-Type": "application/json" }
        : { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as GeminiResponse;
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${json.error?.message ?? "error"}`);
    return json;
  } finally {
    clearTimeout(t);
  }
}

function textOf(r: GeminiResponse): string {
  return (r.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
}

export function parseJsonLoose(s: string): unknown {
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = (fenced ? fenced[1] : s).trim();
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.search(/[[{]/);
    const end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(raw.slice(start, end + 1));
    throw new Error("JSON invalido");
  }
}

export function isAnthropic(key: string): boolean {
  return key.startsWith("sk-ant-");
}

export function isOpenAICompat(key: string): boolean {
  return !isAnthropic(key) && /^(gsk_|sk-|csk-)/.test(key);
}

/** Claude: salida estructurada forzando una herramienta cuyo input_schema es el schema. */
async function callAnthropic(cfg: Cfg, prompt: string, schema: JsonSchema, timeoutMs: number): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 4000,
        temperature: 0.2,
        system: SYSTEM_PROMPT,
        tools: [{ name: "responder", description: "Entrega el resultado estructurado", input_schema: schema }],
        tool_choice: { type: "tool", name: "responder" },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(`Claude ${res.status}: ${json?.error?.message ?? "error"}`);
    // deno-lint-ignore no-explicit-any
    const block = (json.content ?? []).find((b: any) => b.type === "tool_use");
    if (!block) throw new Error("Claude no devolvio tool_use");
    return block.input;
  } finally {
    clearTimeout(t);
  }
}

function openaiBase(key: string): string {
  if (key.startsWith("gsk_")) return "https://api.groq.com/openai/v1";
  if (key.startsWith("sk-or-")) return "https://openrouter.ai/api/v1";
  if (key.startsWith("csk-")) return "https://api.cerebras.ai/v1";
  return "https://api.openai.com/v1";
}

// Modelo gratuito de respaldo en OpenRouter si el principal falla por creditos/limite.
const OPENROUTER_FALLBACK = "meta-llama/llama-3.3-70b-instruct:free";

async function callOpenAI(cfg: Cfg, prompt: string, schema: JsonSchema, timeoutMs: number): Promise<string> {
  try {
    return await callOpenAIOnce(cfg, prompt, schema, timeoutMs);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (cfg.apiKey.startsWith("sk-or-") && cfg.model !== OPENROUTER_FALLBACK && /LLM (402|429|404|400)/.test(msg)) {
      return await callOpenAIOnce({ ...cfg, model: OPENROUTER_FALLBACK }, prompt, schema, timeoutMs);
    }
    throw e;
  }
}

async function callOpenAIOnce(cfg: Cfg, prompt: string, schema: JsonSchema, timeoutMs: number): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${openaiBase(cfg.apiKey)}/chat/completions`, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
        // Identificacion de la app en OpenRouter
        "HTTP-Referer": "https://verificador-ateniense.vercel.app",
        "X-Title": "Verificador Ateniense",
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `${prompt}\n\nResponde SOLO un objeto JSON que cumpla este JSON Schema:\n${JSON.stringify(schema)}`,
          },
        ],
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(`LLM ${res.status}: ${json?.error?.message ?? "error"}`);
    return json.choices?.[0]?.message?.content ?? "";
  } finally {
    clearTimeout(t);
  }
}

/** Llamada con JSON estructurado + validacion contra schema; 1 reintento. */
export async function generateJson<T>(
  cfg: Cfg,
  prompt: string,
  schema: JsonSchema,
  timeoutMs = 25000,
): Promise<T> {
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (isAnthropic(cfg.apiKey)) {
        const d = await callAnthropic(
          cfg,
          attempt === 0 ? prompt : `${prompt}\n\nATENCION: tu respuesta anterior no cumplio el schema (${lastErr}). Corrige.`,
          schema,
          timeoutMs,
        );
        const e = validate(d, schema);
        if (e.length === 0) return d as T;
        lastErr = e.slice(0, 5).join("; ");
        continue;
      }
      if (isOpenAICompat(cfg.apiKey)) {
        const txt = await callOpenAI(
          cfg,
          attempt === 0 ? prompt : `${prompt}\n\nATENCION: tu respuesta anterior no cumplio el schema (${lastErr}). Corrige.`,
          schema,
          timeoutMs,
        );
        const d = parseJsonLoose(txt);
        const e = validate(d, schema);
        if (e.length === 0) return d as T;
        lastErr = e.slice(0, 5).join("; ");
        continue;
      }
      const r = await callGemini(cfg, {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{
          role: "user",
          parts: [{
            text: attempt === 0
              ? prompt
              : `${prompt}\n\nATENCION: tu respuesta anterior no cumplio el schema (${lastErr}). Corrige y responde solo JSON valido.`,
          }],
        }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(schema),
        },
      }, timeoutMs);
      const data = parseJsonLoose(textOf(r));
      const errs = validate(data, schema);
      if (errs.length === 0) return data as T;
      lastErr = errs.slice(0, 5).join("; ");
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`La IA no entrego una respuesta valida: ${lastErr}`);
}

export type Candidate = { url: string; medio?: string; titulo?: string };

/** Busqueda web con grounding: devuelve URLs candidatas (texto del modelo + fuentes de grounding). */
export async function searchRelated(cfg: Cfg, prompt: string, timeoutMs = 30000): Promise<Candidate[]> {
  if (isOpenAICompat(cfg.apiKey) || isAnthropic(cfg.apiKey)) return [];
  const r = await callGemini(cfg, {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.1 },
  }, timeoutMs);

  const out: Candidate[] = [];
  try {
    const data = parseJsonLoose(textOf(r)) as { articulos?: Candidate[] } | Candidate[];
    const arr = Array.isArray(data) ? data : data.articulos ?? [];
    for (const c of arr) if (c && typeof c.url === "string") out.push(c);
  } catch { /* el texto puede no ser JSON; seguimos con grounding */ }

  const chunks = r.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const ch of chunks) {
    if (ch.web?.uri) out.push({ url: ch.web.uri, medio: ch.web.title });
  }
  return out;
}

/** Las URLs de grounding son redirecciones; obtenemos el destino real. */
export async function resolveRedirect(url: string, timeoutMs = 8000): Promise<string> {
  if (!/vertexaisearch|grounding-api-redirect/.test(url)) return url;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { redirect: "manual", signal: ctrl.signal });
    const loc = res.headers.get("location");
    await res.body?.cancel();
    return loc ?? url;
  } catch {
    return url;
  } finally {
    clearTimeout(t);
  }
}

const STOP = new Set("el la los las un una unos unas de del al a en y o u que se su sus por para con sin sobre tras ante es son fue ser lo le les como mas más ya no si sí este esta estos estas ese esa tu mi".split(" "));

/** Palabras clave del titulo para buscar la misma noticia. */
export function keywords(title: string, n = 7): string {
  const words = title
    .replace(/[“”"«»:;,.!?¡¿()\[\]|]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w.toLowerCase()));
  return words.slice(0, n).join(" ");
}

/** Busqueda de noticias via Bing News RSS (sin API key). */
export async function searchNews(query: string, timeoutMs = 10000): Promise<Candidate[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&cc=cl&setlang=es`;
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0" } });
    const xml = await res.text();
    const out: Candidate[] = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const link = m[1].match(/<link>([\s\S]*?)<\/link>/)?.[1]?.replace(/&amp;/g, "&") ?? "";
      const title = m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
      let real = link;
      try {
        const u = new URL(link);
        real = u.searchParams.get("url") ?? link;
      } catch { /* */ }
      if (/^https?:\/\//.test(real)) out.push({ url: real, titulo: title });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}
