// Tests de agrupacion de stories con un cliente Supabase falso (sin red).
import { test } from "node:test";
import assert from "node:assert/strict";
import { findExistingStory } from "./pipeline.ts";

function fakeDb(opts: { rpc?: { story_id: string; similarity: number }[]; rpcError?: string }) {
  const calls: { rpc?: { name: string; args: Record<string, unknown> }; from: number } = { from: 0 };
  const db = {
    from() {
      calls.from++;
      throw new Error("no deberia consultar tablas: agrupa solo por embedding");
    },
    rpc(name: string, args: Record<string, unknown>) {
      calls.rpc = { name, args };
      return Promise.resolve({
        data: opts.rpc ?? [],
        error: opts.rpcError ? { message: opts.rpcError } : null,
      });
    },
  };
  return { db, calls };
}

const noLog = () => {};

test("agrupa por similitud del embedding contra el origen de stories recientes", async () => {
  const { db, calls } = fakeDb({ rpc: [{ story_id: "S", similarity: 0.93 }] });
  assert.equal(await findExistingStory(db, [0.1, 0.2], noLog), "S");
  assert.equal(calls.rpc?.name, "match_story");
  assert.equal(calls.rpc?.args.query_embedding, "[0.1,0.2]");
  assert.equal(calls.rpc?.args.min_similarity, 0.88);
  assert.equal(calls.rpc?.args.window_days, 4);
});

test("sin match devuelve null (se crea story nueva)", async () => {
  const { db } = fakeDb({});
  assert.equal(await findExistingStory(db, [0.1], noLog), null);
});

test("sin embedding no agrupa ni consulta", async () => {
  const { db, calls } = fakeDb({});
  assert.equal(await findExistingStory(db, null, noLog), null);
  assert.equal(calls.rpc, undefined);
  assert.equal(calls.from, 0);
});

test("error de la RPC se registra y no rompe el analisis", async () => {
  const logs: string[] = [];
  const { db } = fakeDb({ rpcError: "boom" });
  assert.equal(await findExistingStory(db, [0.1], (s) => logs.push(s)), null);
  assert.deepEqual(logs, ["match_story_error"]);
});
