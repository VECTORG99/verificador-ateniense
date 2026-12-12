import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { exportFilename, isDeleteConfirmed, PERSONAL_DATA, RETENTION } from "./privacy.ts";

test("exportFilename usa la fecha ISO", () => {
  assert.equal(exportFilename(new Date("2026-12-12T15:00:00Z")), "ateniense-mis-datos-2026-12-12.json");
});

test("isDeleteConfirmed exige la palabra exacta", () => {
  assert.equal(isDeleteConfirmed("ELIMINAR"), true);
  assert.equal(isDeleteConfirmed(" eliminar "), true);
  assert.equal(isDeleteConfirmed("si"), false);
  assert.equal(isDeleteConfirmed(null), false);
});

test("cada dato personal declara finalidad, conservacion y acceso", () => {
  for (const d of PERSONAL_DATA) {
    assert.ok(d.dato && d.finalidad && d.conservacion && d.quien, d.dato);
  }
});

test("los plazos publicados coinciden con las tareas programadas de las migraciones", () => {
  const sql = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
  assert.match(sql, new RegExp(`is_anonymous[\\s\\S]*interval '${RETENTION.cuentasAnonimasDias} days'`));
  assert.match(sql, /rate_limit_events where created_at < now\(\) - interval '1 day'/);
  assert.equal(RETENTION.eventosLimiteTasaHoras, 24);
  assert.match(sql, new RegExp(`interval '${RETENTION.colaIngestaDias} days'`));
});
