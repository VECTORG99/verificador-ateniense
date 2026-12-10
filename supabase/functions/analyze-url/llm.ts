// Cliente Gemini (REST) con busqueda web (Google Search grounding) y salida JSON validada.
import { type JsonSchema, toGeminiSchema, validate } from "./schemas.ts";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export const SYSTEM_PROMPT =
  "Eres un analista de medios chileno, riguroso y neutral. Analizas como los medios cubren una noticia; no opinas sobre la noticia ni sobre personas. Todo hallazgo debe ir con una cita textual literal del articulo. Si no hay evidencia suficiente, dilo. Nunca clasifiques politicamente a periodistas ni a personas. Usa lenguaje prudente ('posible titulo enganoso', 'encuadre critico'): la IA sugiere, el lector decide. Responde solo con JSON valido segun el schema entregado, en espanol de Chile, neutral y sobrio.";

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
    const res = await fetch(`${BASE}/${cfg.model}:generateContent`, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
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
