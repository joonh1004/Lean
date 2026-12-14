import test from "node:test";
import assert from "node:assert/strict";
import {
  bookFrom,
  applyWeek,
  weekView,
  basic,
  templateAt,
  rangeError,
  tone,
} from "../src/studyBook.js";
import { decodeSnapshot, encodeSnapshot } from "../src/syncProtocol.js";
const start = "2026-12-14",
  second = "2026-12-21",
  third = "2026-12-28";
const template = {
  ...basic,
  id: "A",
  name: "주간",
  cells: { "r0:d0": "수학" },
};
const alt = { ...template, id: "B", name: "방학" };
test("one week exception and later repeat keep past layouts and saved library", () => {
  let b = applyWeek(bookFrom(null), template, start, true);
  b = applyWeek(b, alt, second, false);
  assert.equal(templateAt(b, "2026-12-07"), basic);
  assert.equal(templateAt(b, second), alt);
  assert.equal(templateAt(b, third), template);
  b = applyWeek(b, alt, start, true);
  assert.equal(b.templates.length, 2);
  assert.equal(templateAt(b, third), alt);
});
test("explicit entries and blanks take priority and omitted days remain readable", () => {
  const plan = { "2026-12-14.0": "영어 (선생님)", "2026-12-20.1": "한국사" };
  const b = applyWeek(
    bookFrom(null, plan),
    { ...template, cols: template.cols.slice(0, 5) },
    start,
    true,
  );
  const v = weekView(b, plan, start);
  assert.equal(v.items["r0:d0"].value, "영어 (선생님)");
  assert.equal(v.extra[0].value, "한국사");
  b.changes[start + ".0"] = "";
  assert.equal(weekView(b, plan, start).items["r0:d0"].value, "");
  assert.equal(weekView(b, plan, second).items["r0:d0"].value, "수학");
});
test("template, multiple teachers and color sync, malformed restore rejected", async () => {
  const b = applyWeek(bookFrom(null), template, start, true);
  b.subjects = [["국어", ["가", "나"], 0]];
  const payload = await encodeSnapshot({
    records: null,
    quotes: null,
    problems: [],
    catalog: JSON.stringify(b),
  });
  assert.deepEqual(bookFrom(decodeSnapshot(payload).catalog), b);
  assert.throws(() => bookFrom(JSON.stringify({ ...b, rules: [{}] })));
  assert.deepEqual(
    ["국어", "미적분", "영어", "한국사", "사회", "물리학", "자습"].map(tone),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.ok(rangeError([basic.rows[0], { ...basic.rows[0] }]));
});
