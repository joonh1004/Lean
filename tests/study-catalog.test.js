import test from "node:test";
import assert from "node:assert/strict";
import { loadCatalog } from "../src/studyCatalog.js";
import { encodeSnapshot, decodeSnapshot } from "../src/syncProtocol.js";

test("only derive subjects from the active schedule before first save", () => {
  const plan = {
    "2026-12-14.0": "수학 (가)",
    "2026-12-14.1": "수학 (나)",
    "2026-12-15.1": "자습",
  };
  assert.deepEqual(loadCatalog(null, plan), [
    ["수학", ["가", "나"]],
    ["자습", []],
  ]);
  assert.deepEqual(loadCatalog(null, {}), []);
  assert.deepEqual(loadCatalog("[]", plan), []);
});

test("catalog sync preserves legacy snapshots and rejects broken lists", async () => {
  const docs = { records: null, quotes: null, problems: [] };
  assert.equal(decodeSnapshot(await encodeSnapshot(docs)).catalog, undefined);
  const catalog = JSON.stringify([["수학", ["가", "나"]]]);
  assert.equal(
    decodeSnapshot(await encodeSnapshot({ ...docs, catalog })).catalog,
    catalog,
  );
  for (const invalid of [[], "{}", '[["a",[]],["a",[]]]', '[["a",[1]]]']) {
    await assert.rejects(encodeSnapshot({ ...docs, catalog: invalid }));
    assert.throws(() =>
      decodeSnapshot(JSON.stringify({ ...docs, version: 1, catalog: invalid })),
    );
  }
});
