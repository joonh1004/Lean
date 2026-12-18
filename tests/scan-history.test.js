import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createScanHistory, photoHash } from "../src/scanHistory.js";

const hash = (n) => n.toString(16).padStart(64, "0");
const row = (id) => ({ id, photo_hash: hash(id) });
const failure = { message: "중복 여부를 확인하지 못했어요." };

function mock(read) {
  const requests = [];
  return {
    requests,
    from(table) {
      assert.equal(table, "lean_saved_scan_hashes");
      let owner;
      return {
        select(fields) { assert.equal(fields, "id,photo_hash"); return this; },
        eq(field, value) { assert.equal(field, "owner_id"); owner = value; return this; },
        order(field) { assert.equal(field, "id"); return this; },
        range(a, b) {
          requests.push([owner, a, b]);
          return read(a, b);
        },
      };
    },
  };
}

function storage(t, implementation) {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: implementation });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else delete globalThis.localStorage;
  });
}

test("hashes the entire data URL as UTF-8", async () => {
  const url = "data:image/jpeg;name=문제;base64,AA==";
  assert.equal(await photoHash(url), createHash("sha256").update(url).digest("hex"));
});

test("only successful hashes persist, isolated by owner", async (t) => {
  const saved = new Map();
  storage(t, { getItem: (k) => saved.get(k), setItem: (k, v) => saved.set(k, v) });
  const client = mock(() => ({ data: [row(1)] }));
  const history = createScanHistory(client, "A");
  assert.equal(await history.has(hash(1)), true);
  assert.equal(await history.has(hash(2)), false);
  assert.equal(saved.size, 0);
  assert.throws(() => history.remember("data:image/jpeg;base64,AA=="), failure);
  history.remember(hash(2));
  assert.equal(saved.size, 1);
  assert.equal(JSON.stringify([...saved]).includes("data:image"), false);
  assert.equal(await createScanHistory(client, "A").has(hash(2)), true);
  assert.equal(await createScanHistory(client, "B").has(hash(2)), false);
  assert.deepEqual(client.requests, [["A", 0, 499], ["B", 0, 499]]);
});

test("parallel checks share paged reads and refresh invalidates database results", async (t) => {
  storage(t, { getItem() { throw Error(); }, setItem() { throw Error(); } });
  const rows = Array.from({ length: 501 }, (_, i) => row(i));
  const client = mock((a, b) => ({ data: rows.slice(a, b + 1) }));
  const history = createScanHistory(client, "A");
  assert.deepEqual(await Promise.all([history.has(hash(500)), history.has(hash(501))]), [true, false]);
  assert.equal(await history.has(hash(0)), true);
  assert.deepEqual(client.requests, [["A", 0, 499], ["A", 500, 999]]);
  history.remember(hash(501));
  rows.length = 0;
  history.refresh();
  assert.equal(await history.has(hash(501)), true);
  assert.equal(await history.has(hash(500)), false);
  assert.equal(client.requests.length, 3);
});

test("failed reads do not cache missing or partial results", async () => {
  const responses = [
    { data: Array.from({ length: 500 }, (_, i) => row(i)) },
    { error: Error("denied"), data: [] },
    { data: null }, { data: [{}] }, { data: [row(1)] },
  ];
  const history = createScanHistory(mock(() => responses.shift()), "A");
  for (let i = 0; i < 3; i++) await assert.rejects(history.has(hash(1)), failure);
  assert.equal(await history.has(hash(1)), true);
});

test("refresh while loading prevents stale false negatives", async () => {
  let resolve;
  const pending = new Promise((done) => { resolve = done; });
  let first = true;
  const history = createScanHistory(mock(() => first ? pending : { data: [row(1)] }), "A");
  const result = history.has(hash(1));
  history.refresh();
  first = false;
  resolve({ data: [] });
  assert.equal(await result, true);
});
