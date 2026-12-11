// Tests de la heuristica de relevancia (sin IA) que evita mezclar hechos distintos en una story.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isSameStory, significantTerms } from "./pipeline.ts";

const origen = {
  titulo: "Entre abrazos y globos, exministro de Vivienda se despide del ministerio tras su salida",
  texto: "El exministro de Vivienda llego al ministerio para despedirse de los funcionarios, luego de que el Presidente le pidiera la renuncia por sus criticas a la Direccion de Presupuestos.",
  publicado_en: "2026-12-07T12:00:00Z",
};

test("acepta otra cobertura del mismo hecho", () => {
  const otro = {
    titulo: "Exministro de Vivienda se despide de funcionarios tras renuncia pedida por el Presidente",
    texto: "La despedida en el ministerio ocurrio tras las criticas del exministro a la Direccion de Presupuestos.",
    publicado_en: "2026-12-07T18:00:00Z",
  };
  assert.equal(isSameStory(origen, otro), true);
});

test("rechaza notas que solo comparten palabras sueltas", () => {
  const futbol = {
    titulo: "Lienzos, globos, bailes y abrazos en el banderazo de un club de futbol",
    texto: "Los hinchas despidieron al equipo antes de la final con un banderazo en el estadio.",
    publicado_en: "2026-12-07T10:00:00Z",
  };
  assert.equal(isSameStory(origen, futbol), false);
});

test("rechaza articulos fuera de la ventana de +-4 dias", () => {
  const viejo = { ...origen, publicado_en: "2026-10-16T10:00:00Z" };
  assert.equal(isSameStory(origen, viejo), false);
});

test("sin fecha en alguno decide solo por contenido", () => {
  assert.equal(isSameStory(origen, { ...origen, publicado_en: null }), true);
});

test("significantTerms normaliza acentos y quita stopwords y palabras cortas", () => {
  const t = significantTerms("Dirección de Presupuestos: el Ministro dijo que está todo bien");
  assert.ok(t.has("direccion"));
  assert.ok(t.has("presupuestos"));
  assert.ok(!t.has("dijo"));
  assert.ok(!t.has("de"));
  assert.ok(!t.has("todo"));
});
