import test from "node:test";
import assert from "node:assert/strict";
import { mergeSnapshots } from "../src/syncMerge.js";
import { createRecord } from "../src/records.js";
import { defaultState } from "../src/quotes.js";
import { bookFrom } from "../src/studyBook.js";
const task = (id) =>
  createRecord({ type: "task", title: id, date: "2026-12-31" }, id);
const snap = (records, extra = {}) =>
  JSON.stringify({
    version: 1,
    records: JSON.stringify({ version: 1, records }),
    quotes: null,
    problems: [],
    ...extra,
  });
const a = task("a"),
  b = task("b"),
  c = task("c");
const combine = (base, local, remote) =>
  JSON.parse(mergeSnapshots(base, local, remote));
test("independent additions survive and unchanged deleted items stay deleted", () => {
  const s = combine(snap([a]), snap([a, b]), snap([c]));
  assert.deepEqual(
    JSON.parse(s.records)
      .records.map((r) => r.id)
      .sort(),
    ["b", "c"],
  );
});
test("cloud wins same item conflicts without losing other local work", () => {
  const s = combine(
    snap([a]),
    snap([{ ...a, title: "device" }, b]),
    snap([{ ...a, title: "cloud" }]),
  );
  assert.deepEqual(
    JSON.parse(s.records)
      .records.map((r) => r.title)
      .sort(),
    ["b", "cloud"],
  );
});
test("without a known common version do not publish an unbound browser copy", () => {
  assert.equal(mergeSnapshots(null, snap([a]), snap([b])), snap([b]));
});
test("preserve quote completion and independent timetable slots", () => {
  const day = "2026-12-31",
    quote = (completed) =>
      JSON.stringify({
        ...defaultState(),
        days: { [day]: { ...defaultState().quotes[0], completed } },
      });
  const catalog = (changes) => JSON.stringify({ ...bookFrom(null), changes });
  const s = combine(
    snap([]),
    snap([], { quotes: quote(true), catalog: catalog({ a: "국어" }) }),
    snap([], { quotes: quote(false), catalog: catalog({ b: "수학" }) }),
  );
  assert.equal(JSON.parse(s.quotes).days[day].completed, true);
  assert.deepEqual(JSON.parse(s.catalog).changes, { a: "국어", b: "수학" });
});

test("invalid cloud copy never replaces a device snapshot", () => {
  assert.throws(() => mergeSnapshots(null, snap([a]), "broken"));
});
test("a delete on the server beats a concurrent edit to the same item", () => {
  const s = combine(snap([a]), snap([{ ...a, title: "later" }, c]), snap([]));
  assert.deepEqual(JSON.parse(s.records).records, [c]);
});
