// Descarga y extraccion de articulos (sin dependencias, regex + JSON-LD).
import { safeFetch } from "./security.ts";

export type Extracted = {
  url: string;
  dominio: string;
  titulo: string;
  autor: string | null;
  publicado_en: string | null;
  sitio: string | null;
  texto: string;
};

const TRACKING = /^(utm_|fbclid|gclid|mc_|ref$|ref_|amp$|outputType|cx_|__twitter)/i;

export function normalizeUrl(raw: string): string {
  const u = new URL(raw.trim());
  u.protocol = "https:";
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.replace(/\/+$/, "");
  let s = u.toString();
  if (s.endsWith("?")) s = s.slice(0, -1);
  return s;
}

export function domainOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", aacute: "á", eacute: "é",
  iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", Aacute: "Á", Eacute: "É", Iacute: "Í",
  Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", uuml: "ü", laquo: "«", raquo: "»", ldquo: "“",
  rdquo: "”", lsquo: "‘", rsquo: "’", hellip: "…", mdash: "—", ndash: "–", iexcl: "¡", iquest: "¿",
  ordm: "º", ordf: "ª", deg: "°",
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => ENTITIES[n] ?? m);
}

function clean(s: string): string {
  return decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function meta(html: string, names: string[]): string | null {
  for (const n of names) {
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name|itemprop)=["']${n}["'][^>]*content=["']([^"']*)["']`,
      "i",
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${n}["']`,
      "i",
    );
    const m = html.match(re1) ?? html.match(re2);
    if (m?.[1]?.trim()) return clean(m[1]);
  }
  return null;
}

type LdNode = Record<string, unknown>;

function ldNodes(html: string): LdNode[] {
  const out: LdNode[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    try {
      const data = JSON.parse(m[1].trim());
      const stack = Array.isArray(data) ? [...data] : [data];
      while (stack.length) {
        const n = stack.pop();
        if (!n || typeof n !== "object") continue;
        if (Array.isArray(n)) { stack.push(...n); continue; }
        out.push(n as LdNode);
        if ((n as LdNode)["@graph"]) stack.push((n as LdNode)["@graph"]);
      }
    } catch { /* JSON-LD invalido: ignorar */ }
  }
  return out;
}

function isArticle(n: LdNode): boolean {
  const t = n["@type"];
  const types = Array.isArray(t) ? t : [t];
  return types.some((x) => typeof x === "string" && /Article|NewsArticle|Report|BlogPosting/i.test(x));
}

function authorName(a: unknown): string | null {
  if (!a) return null;
  if (typeof a === "string") return a;
  if (Array.isArray(a)) {
    const names = a.map(authorName).filter(Boolean);
    return names.length ? names.join(", ") : null;
  }
  if (typeof a === "object" && typeof (a as LdNode).name === "string") return (a as LdNode).name as string;
  return null;
}

/**
 * URL canonica declarada por la pagina (<link rel=canonical> u og:url), solo si es del mismo dominio.
 * Evita que variantes como ?x=1 de la misma nota se analicen y guarden como articulos distintos.
 */
export function canonicalUrl(html: string, url: string): string {
  const href = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1] ??
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i)?.[1] ??
    meta(html, ["og:url"]);
  if (!href) return url;
  try {
    const c = normalizeUrl(new URL(decodeEntities(href), url).toString());
    return domainOf(c) === domainOf(url) && new URL(c).pathname.length > 1 ? c : url;
  } catch {
    return url;
  }
}

export function extractFromHtml(html: string, url: string): Extracted {
  url = canonicalUrl(html, url);
  const ld = ldNodes(html).find(isArticle);
  const titulo =
    (ld?.headline as string | undefined) ??
    meta(html, ["og:title", "twitter:title"]) ??
    clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");

  let autor = authorName(ld?.author) ?? meta(html, ["author", "article:author", "cXenseParse:author"]);
  if (autor && (/^https?:/.test(autor) || autor.length > 80)) autor = null;

  const fecha =
    (ld?.datePublished as string | undefined) ??
    meta(html, ["article:published_time", "datePublished", "pubdate", "date", "publish-date"]);
  let publicado_en: string | null = null;
  if (fecha) {
    const d = new Date(fecha);
    if (!isNaN(d.getTime())) publicado_en = d.toISOString();
  }

  let texto = typeof ld?.articleBody === "string" ? clean(ld.articleBody as string) : "";
  if (texto.length < 400) {
    const body = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<(nav|footer|header|aside|form)[\s\S]*?<\/\1>/gi, " ");
    const paras = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => clean(m[1]))
      .filter((p) => p.length > 60 && !/cookies|suscr[ií]bete|newsletter|todos los derechos/i.test(p));
    const joined = paras.join("\n");
    if (joined.length > texto.length) texto = joined;
  }
  if (texto.length < 200) {
    const desc = meta(html, ["og:description", "description", "twitter:description"]);
    if (desc && desc.length > texto.length) texto = desc;
  }

  return {
    url,
    dominio: domainOf(url),
    titulo: clean(titulo || ""),
    autor: autor ? clean(autor).replace(/^por\s+/i, "") : null,
    publicado_en,
    sitio: meta(html, ["og:site_name"]),
    texto: texto.slice(0, 9000),
  };
}

export async function fetchArticle(url: string, timeoutMs = 15000): Promise<Extracted> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await safeFetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "es-CL,es;q=0.9",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const finalUrl = (res as Response & { finalUrl?: string }).finalUrl || res.url || url;
    return extractFromHtml(html, normalizeUrl(finalUrl));
  } finally {
    clearTimeout(t);
  }
}

export function extracto(e: Extracted): string {
  const base = e.texto || e.titulo;
  if (base.length <= 300) return base;
  const cut = base.slice(0, 297);
  return cut.slice(0, cut.lastIndexOf(" ") > 200 ? cut.lastIndexOf(" ") : 297) + "…";
}
