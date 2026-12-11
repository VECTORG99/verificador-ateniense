// Tests del lector de feeds para la ingesta automatica.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed, safeEqual, selectItems } from "./feeds.ts";

const RSS = `<?xml version="1.0"?><rss><channel><title>Diario</title>
<item><title><![CDATA[Gobierno anuncia reforma &amp; cambios]]></title>
<link>https://www.diario.cl/politica/noticia/reforma/?utm_source=rss</link>
<pubDate>Fri, 11 Dec 2026 19:31:54 +0000</pubDate></item>
<item><title>Resultado del clasico</title><link>https://www.diario.cl/deportes/futbol/clasico/</link>
<pubDate>Fri, 11 Dec 2026 18:00:00 +0000</pubDate></item>
<item><title>Nota vieja</title><link>https://www.diario.cl/nacional/vieja/</link>
<pubDate>Mon, 30 Nov 2026 10:00:00 +0000</pubDate></item>
<item><title>Externa</title><link>https://otro.cl/nacional/x/</link><pubDate>Fri, 11 Dec 2026 18:00:00 +0000</pubDate></item>
</channel></rss>`;

const ATOM = `<feed><entry><title>Atom nota</title><link rel="alternate" href="https://medio.cl/pais/a"/>
<published>2026-12-11T10:00:00Z</published></entry></feed>`;

const SITEMAP = `<urlset xmlns:n="http://www.google.com/schemas/sitemap-news/0.9"><url>
<loc>https://www.radio.cl/noticias/nacional/2026/12/11/nota.shtml</loc>
<n:news><n:publication_date>2026-12-11T19:32:26Z</n:publication_date><n:title>Titular del sitemap</n:title></n:news>
</url></urlset>`;

test("parseFeed lee RSS con CDATA, entidades y limpia tracking", () => {
  const items = parseFeed(RSS);
  assert.equal(items.length, 4);
  assert.equal(items[0].titulo, "Gobierno anuncia reforma & cambios");
  assert.equal(items[0].url, "https://diario.cl/politica/noticia/reforma");
  assert.equal(items[0].publicado_en, "2026-12-11T19:31:54.000Z");
});

test("parseFeed lee Atom y sitemap de Google News", () => {
  assert.deepEqual(parseFeed(ATOM), [
    { url: "https://medio.cl/pais/a", titulo: "Atom nota", publicado_en: "2026-12-11T10:00:00.000Z" },
  ]);
  const s = parseFeed(SITEMAP);
  assert.equal(s[0].titulo, "Titular del sitemap");
  assert.equal(s[0].url, "https://radio.cl/noticias/nacional/2026/12/11/nota.shtml");
});

test("parseFeed ignora basura sin romper", () => {
  assert.deepEqual(parseFeed("<html>no es feed</html>"), []);
  assert.deepEqual(parseFeed("<item><title>Sin link</title></item>"), []);
});

test("selectItems filtra por dominio, seccion, antiguedad y limite", () => {
  const sel = selectItems(parseFeed(RSS), {
    dominio: "diario.cl",
    ahora: new Date("2026-12-11T20:00:00Z"),
    horas: 12,
    porMedio: 5,
  });
  assert.deepEqual(sel.map((i) => i.titulo), ["Gobierno anuncia reforma & cambios"]);
});

test("selectItems respeta porMedio y ordena por fecha", () => {
  const items = [1, 2, 3].map((h) => ({
    url: `https://m.cl/pais/n${h}`,
    titulo: `n${h}`,
    publicado_en: `2026-12-11T1${h}:00:00.000Z`,
  }));
  const sel = selectItems(items, { dominio: "m.cl", ahora: new Date("2026-12-11T20:00:00Z"), horas: 24, porMedio: 2 });
  assert.deepEqual(sel.map((i) => i.titulo), ["n3", "n2"]);
});

test("safeEqual compara secretos sin cortocircuito y rechaza vacios", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "ab"), false);
  assert.equal(safeEqual("", ""), false);
});
