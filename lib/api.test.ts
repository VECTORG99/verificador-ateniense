import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLimit, toApiStory, type StoryRow } from "./api.ts";

const row: StoryRow = {
  id: "s1",
  titulo_neutral: "Titulo neutral",
  resumen_neutral: "Resumen",
  punto_ciego: null,
  created_at: "2026-12-11T20:00:00Z",
  story_articles: [
    { es_origen: false, article: { titulo: "B", url: "https://b.cl/x", publicado_en: null, outlet: { nombre: "B", dominio: "b.cl", espectro: 1 } } },
    { es_origen: true, article: { titulo: "A", url: "https://a.cl/x", publicado_en: "2026-12-11T10:00:00Z", outlet: { nombre: "A", dominio: "a.cl", espectro: -1 } } },
    { es_origen: false, article: { titulo: "C", url: "https://c.cl/x", publicado_en: null, outlet: null } },
    { es_origen: false, article: null },
  ],
};

test("toApiStory pone el origen primero, cuenta tramos y arma la URL publica", () => {
  const s = toApiStory(row, "https://verificador-ateniense.vercel.app/");
  assert.deepEqual(s.articulos.map((a) => a.titulo), ["A", "B", "C"]);
  assert.equal(s.url, "https://verificador-ateniense.vercel.app/story/s1");
  assert.equal(s.espectro.centro_izquierda, 1);
  assert.equal(s.espectro.centro_derecha, 1);
  assert.equal(s.espectro.sin_clasificar, 1);
  assert.equal(s.articulos[2].medio, null);
});

test("parseLimit acota entre 1 y 50", () => {
  assert.equal(parseLimit(null), 20);
  assert.equal(parseLimit("abc"), 20);
  assert.equal(parseLimit("0"), 20);
  assert.equal(parseLimit("5"), 5);
  assert.equal(parseLimit("999"), 50);
});
