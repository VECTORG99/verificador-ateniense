// Tests de funciones puras del pipeline. Ejecutar con: pnpm test (node --test, TS nativo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeEntities, extractFromHtml, extracto, normalizeUrl } from "./extract.ts";
import { ARTICLE_ANALYSIS_SCHEMA, STORY_SUMMARY_SCHEMA, toGeminiSchema, validate } from "./schemas.ts";
import { keywords, parseJsonLoose } from "./llm.ts";
import { bucketOf, computeBlindSpot } from "./pipeline.ts";

test("normalizeUrl quita tracking, www, hash y slash final", () => {
  assert.equal(
    normalizeUrl("http://www.Emol.com/noticias/a/?utm_source=x&b=2&fbclid=1#top"),
    "https://emol.com/noticias/a?b=2",
  );
  assert.equal(normalizeUrl("https://m.biobiochile.cl/x/"), "https://biobiochile.cl/x");
  assert.equal(normalizeUrl("https://emol.com/"), "https://emol.com/");
});

test("normalizeUrl rechaza URLs invalidas", () => {
  assert.throws(() => normalizeUrl("no es una url"));
});

test("decodeEntities decodifica nombradas y numericas", () => {
  assert.equal(decodeEntities("Ca&ntilde;&oacute;n &#8220;x&#x201D; &amp;"), "Cañón “x” &");
});

test("extractFromHtml prefiere JSON-LD y limpia el autor", () => {
  const html = `<html><head><title>T</title>
    <script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","headline":"Titular &amp; mas",
    "author":{"name":"Por Ana Perez"},"datePublished":"2026-12-07T10:00:00-03:00","articleBody":"${"palabra ".repeat(80)}"}]}</script>
    <meta property="og:site_name" content="Diario X"></head><body></body></html>`;
  const e = extractFromHtml(html, "https://diariox.cl/a");
  assert.equal(e.titulo, "Titular & mas");
  assert.equal(e.autor, "Ana Perez");
  assert.equal(e.publicado_en, "2026-12-07T13:00:00.000Z");
  assert.equal(e.sitio, "Diario X");
  assert.equal(e.dominio, "diariox.cl");
});

test("extractFromHtml usa parrafos si no hay JSON-LD y descarta cookies", () => {
  const p = "Este es un parrafo largo del cuerpo de la noticia con suficiente texto para contar. ";
  const html = `<title>Hola</title><p>${p}</p><p>Aceptas las cookies de este sitio web para seguir navegando bien.</p>`;
  const e = extractFromHtml(html, "https://x.cl/n");
  assert.equal(e.titulo, "Hola");
  assert.ok(e.texto.includes("cuerpo de la noticia"));
  assert.ok(!e.texto.includes("cookies"));
  assert.equal(e.autor, null);
  assert.equal(e.publicado_en, null);
});

test("extracto nunca supera 300 caracteres", () => {
  const base = { url: "", dominio: "", titulo: "t", autor: null, publicado_en: null, sitio: null };
  assert.ok(extracto({ ...base, texto: "palabra ".repeat(200) }).length <= 300);
  assert.equal(extracto({ ...base, texto: "corto" }), "corto");
  assert.equal(extracto({ ...base, texto: "" }), "t");
});

test("validate detecta requeridos, tipos y enums", () => {
  const ok = {
    tono: "neutral", encuadre: "economico", lenguaje_cargado: [],
    titulo: { posible_enganoso: false, explicacion: "ok" }, cifras: [], datos_exclusivos: [],
  };
  assert.deepEqual(validate(ok, ARTICLE_ANALYSIS_SCHEMA), []);
  const bad = { ...ok, tono: "enojado", cifras: [{ afirmacion: "a", cita: "c", veredicto: "quizas" }] };
  const errs = validate(bad, ARTICLE_ANALYSIS_SCHEMA);
  assert.equal(errs.length, 2);
  assert.ok(validate({ titulo_neutral: "x" }, STORY_SUMMARY_SCHEMA).some((e) => e.includes("resumen_neutral")));
  assert.deepEqual(
    validate({ titulo_neutral: "x", resumen_neutral: "y", coincidencias: [], diferencias: [], punto_ciego: null }, STORY_SUMMARY_SCHEMA),
    [],
  );
});

test("toGeminiSchema traduce tipos nullables", () => {
  const g = toGeminiSchema(STORY_SUMMARY_SCHEMA) as { properties: Record<string, { type: string; nullable?: boolean }> };
  assert.equal(g.properties.punto_ciego.type, "STRING");
  assert.equal(g.properties.punto_ciego.nullable, true);
});

test("parseJsonLoose tolera fences y texto alrededor", () => {
  assert.deepEqual(parseJsonLoose("```json\n{\"a\":1}\n```"), { a: 1 });
  assert.deepEqual(parseJsonLoose("Aqui va: {\"b\":[1]} fin"), { b: [1] });
  assert.throws(() => parseJsonLoose("nada"));
});

test("keywords quita stopwords y puntuacion", () => {
  assert.equal(keywords("\"Dato mata relato\": Poduje vuelve a la carga", 4), "Dato mata relato Poduje");
});

test("bucketOf ubica los limites del espectro", () => {
  assert.equal(bucketOf(null), "sin_clasificar");
  assert.equal(bucketOf(-2), "izquierda");
  assert.equal(bucketOf(-1), "centro_izquierda");
  assert.equal(bucketOf(-0.5), "centro_izquierda");
  assert.equal(bucketOf(0), "centro");
  assert.equal(bucketOf(0.5), "centro_derecha");
  assert.equal(bucketOf(1.5), "derecha");
});

test("computeBlindSpot detecta lado ausente", () => {
  assert.match(computeBlindSpot([1, 1.5, 0])!, /izquierda/);
  assert.match(computeBlindSpot([-1, -2])!, /derecha/);
  assert.equal(computeBlindSpot([-1, 1]), null);
  assert.equal(computeBlindSpot([1]), null);
  assert.equal(computeBlindSpot([null, null]), null);
});
