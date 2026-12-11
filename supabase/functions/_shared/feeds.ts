// Lectura de feeds de medios (RSS 2.0, Atom y Google News sitemap). Sin APIs de Deno: testeable con Node.
import { decodeEntities, normalizeUrl } from "./extract.ts";

export type FeedItem = { url: string; titulo: string; publicado_en: string | null };

const SECCIONES_FUERA =
  /\/(espectaculos|deportes?|entretencion|tendencias|farandula|horoscopo|lifestyle|gastronomia|autos|tv|series|cine|musica|videos?|podcasts?|branded|publirreportaje|contenido-patrocinado)(\/|-)/i;

function text(s: string | undefined): string {
  if (!s) return "";
  const cdata = s.match(/<!\[CDATA\[([\s\S]*?)\]\]>/);
  return decodeEntities((cdata ? cdata[1] : s).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function tag(block: string, name: string): string | undefined {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i");
  return block.match(re)?.[1];
}

function isoOrNull(s: string): string | null {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Extrae items de RSS 2.0 (<item>), Atom (<entry>) o sitemap de Google News (<url> + news:*). */
export function parseFeed(xml: string): FeedItem[] {
  const out: FeedItem[] = [];
  const push = (rawUrl: string, titulo: string, fecha: string) => {
    try {
      const url = normalizeUrl(rawUrl.trim());
      if (titulo) out.push({ url, titulo, publicado_en: isoOrNull(fecha) });
    } catch { /* URL invalida: se ignora */ }
  };

  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const b = m[0];
    push(text(tag(b, "link")) || text(tag(b, "guid")), text(tag(b, "title")), text(tag(b, "pubDate")) || text(tag(b, "dc:date")));
  }
  for (const m of xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)) {
    const b = m[0];
    const href = b.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ?? "";
    push(href, text(tag(b, "title")), text(tag(b, "published")) || text(tag(b, "updated")));
  }
  for (const m of xml.matchAll(/<url>[\s\S]*?<\/url>/gi)) {
    const b = m[0];
    const titulo = text(b.match(/<[a-z]+:title>([\s\S]*?)<\/[a-z]+:title>/i)?.[1]);
    const fecha = text(b.match(/<[a-z]+:publication_date>([\s\S]*?)<\/[a-z]+:publication_date>/i)?.[1]) ||
      text(tag(b, "lastmod"));
    push(text(tag(b, "loc")), titulo, fecha);
  }
  return out;
}

/**
 * Items candidatos a ingesta: recientes (ventana en horas), de secciones informativas, del dominio del
 * medio, sin duplicados y como maximo `porMedio` (los mas nuevos primero).
 */
export function selectItems(
  items: FeedItem[],
  opts: { dominio: string; ahora: Date; horas: number; porMedio: number },
): FeedItem[] {
  const limite = opts.ahora.getTime() - opts.horas * 3600_000;
  const vistos = new Set<string>();
  return items
    .filter((it) => {
      const host = new URL(it.url).hostname;
      if (host !== opts.dominio && !host.endsWith("." + opts.dominio)) return false;
      if (SECCIONES_FUERA.test(new URL(it.url).pathname)) return false;
      if (it.publicado_en && new Date(it.publicado_en).getTime() < limite) return false;
      if (vistos.has(it.url)) return false;
      vistos.add(it.url);
      return true;
    })
    .sort((a, b) => (b.publicado_en ?? "").localeCompare(a.publicado_en ?? ""))
    .slice(0, opts.porMedio);
}

/** Comparacion en tiempo constante para secretos compartidos. */
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
