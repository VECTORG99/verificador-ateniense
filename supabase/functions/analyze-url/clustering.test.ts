// Tests de agrupacion de stories con un cliente Supabase falso (sin red).
import { test } from "node:test";
import assert from "node:assert/strict";
import { findExistingStory } from "./pipeline.ts";

type Row = { story_id: string };

function fakeDb(opts: { overlap?: Row[]; rpc?: { story_id: string; similarity: number }[]; rpcError?: string }) {
  const calls: { rpc?: { name: string; args: Record<string, unknown> }; inIds?: string[] } = {};
  const db = {
    from(table: string) {
      assert.equal(table, "story_articles");
      const q = {
        select: () => q,
        in: (_col: string, ids: string[]) => {
          calls.inIds = ids;
          return q;
        },
        gte: () => Promise.resolve({ data: opts.overlap ?? [] }),
      };
      return q;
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

test("reutiliza la story que mas articulos comparte", async () => {
  const { db, calls } = fakeDb({ overlap: [{ story_id: "A" }, { story_id: "B" }, { story_id: "B" }] });
  assert.equal(await findExistingStory(db, ["a1", "a2", "a3"], [0.1], noLog), "B");
  assert.deepEqual(calls.inIds, ["a1", "a2", "a3"]);
  assert.equal(calls.rpc, undefined, "no consulta embeddings si ya hubo match por URL");
});

test("sin solapamiento usa similitud de embedding", async () => {
  const { db, calls } = fakeDb({ rpc: [{ story_id: "S", similarity: 0.93 }] });
  assert.equal(await findExistingStory(db, ["a1"], [0.1, 0.2], noLog), "S");
  assert.equal(calls.rpc?.name, "match_story");
  assert.equal(calls.rpc?.args.query_embedding, "[0.1,0.2]");
});

test("sin match devuelve null (se crea story nueva)", async () => {
  const { db } = fakeDb({});
  assert.equal(await findExistingStory(db, ["a1"], [0.1], noLog), null);
});

test("sin embedding no llama a la RPC", async () => {
  const { db, calls } = fakeDb({});
  assert.equal(await findExistingStory(db, ["a1"], null, noLog), null);
  assert.equal(calls.rpc, undefined);
});

test("error de la RPC se registra y no rompe el analisis", async () => {
  const logs: string[] = [];
  const { db } = fakeDb({ rpcError: "boom" });
  assert.equal(await findExistingStory(db, [], [0.1], (s) => logs.push(s)), null);
  assert.deepEqual(logs, ["match_story_error"]);
});
