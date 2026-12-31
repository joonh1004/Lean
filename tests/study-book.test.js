import test from "node:test";
import assert from "node:assert/strict";
import {
  bookFrom,
  applyWeek,
  weekView,
  basic,
  templateAt,
  planPreviousWeekCopy as planCopy,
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

test("copy fills only open lessons in the selected week with the previous week's effective values", () => {
  const plan = { "2026-12-14.1": "과학 (한선생님)", "2026-12-21.0": "수학 (이선생님)" };
  const rule = { ...template, cells: { "r0:d0": "영어", "r2:d0": "국어" } };
  const book = applyWeek(bookFrom(null, plan), rule, start, true);
  book.changes = { "2026-12-14.0": "영어 (김선생님)", "2026-12-14.2": "", "2026-12-28.1": "역사" };

  const result = planCopy(book, plan, second, "test");
  assert.equal(result.sourceWeek, start);
  assert.equal(result.fill.count, 1);
  const copied = weekView(result.fill.book, plan, second);
  assert.equal(copied.items["r0:d0"].value, "수학 (이선생님)");
  assert.equal(copied.items["r1:d0"].value, "과학 (한선생님)");
  assert.equal(copied.items["r2:d0"].value, "국어");
  assert.deepEqual(weekView(result.fill.book, plan, start), weekView(book, plan, start));
  assert.deepEqual(weekView(result.fill.book, plan, third), weekView(book, plan, third));
  assert.deepEqual(result.fill.book.rules, book.rules);
  assert.deepEqual(result.fill.book.templates, book.templates);
});

test("full replacement copies overrides and explicit blanks without changing the source or next week", () => {
  const plan = { "2026-12-21.2": "수학" };
  const rule = { ...template, cells: { "r0:d0": "영어", "r2:d0": "국어" } };
  const book = applyWeek(bookFrom(null, plan), rule, start, true);
  book.changes = { "2026-12-14.0": "영어 (김선생님)", "2026-12-14.2": "" };

  const { replace, fill } = planCopy(book, plan, second, "test");
  assert.equal(fill, null);
  const copied = weekView(replace, plan, second);
  assert.equal(copied.items["r0:d0"].value, "영어 (김선생님)");
  assert.equal(copied.items["r2:d0"].value, "");
  assert.equal(replace.changes["2026-12-21.2"], "");
  assert.equal(weekView(replace, plan, third).items["r2:d0"].value, "국어");
  assert.equal(planCopy(replace, plan, second, "again").replace, null);
});

test("unequal layouts require full replacement and preserve the target week's starting repeat and archived slots", async () => {
  const source = {
    id: "special",
    name: "특별 시간표",
    rows: [
      { id: "first", start: "09:20", end: "10:30", name: "수업", rest: false },
      { id: "break", start: "10:30", end: "10:45", name: "간식", rest: true },
      { id: "later", start: "10:45", end: "11:20", name: "자습", rest: false },
    ],
    cols: [{ id: "thu", day: 3, name: "목" }, { id: "project", day: -1, name: "프로젝트" }],
    cells: { "first:thu": "국어", "first:project": "사회", "later:thu": "물리" },
  };
  const target = { ...alt, cols: alt.cols.slice(0, 5) };
  const plan = { "2026-12-24.0": "다른 시간의 수업", "2026-12-27.0": "보관 기록" };
  const book = applyWeek(applyWeek(bookFrom(null, plan), source, start, false), target, second, true);
  book.changes = {
    "2026-12-17.0": "화학 (김선생님)",
    "2026-12-17.1": "",
    "2026-12-14/special/first:project": "사회 (박선생님)",
  };

  const result = planCopy(book, plan, second, "test");
  assert.equal(result.layoutChanged, true);
  assert.equal(result.fill, null);
  const payload = await encodeSnapshot({ records: null, quotes: null, problems: [], catalog: JSON.stringify(result.replace) });
  const copied = bookFrom(decodeSnapshot(payload).catalog);
  const view = weekView(copied, plan, second);
  assert.deepEqual(view.t.rows, source.rows);
  assert.deepEqual(view.t.cols, source.cols);
  assert.equal(view.items["first:thu"].value, "화학 (김선생님)");
  assert.equal(view.items["first:project"].value, "사회 (박선생님)");
  assert.equal(view.items["later:thu"].value, "");
  assert.ok(view.extra.some(({ id, value }) => id === "2026-12-27.0" && value === "보관 기록"));
  assert.deepEqual(copied.changes, book.changes);
  assert.deepEqual(copied.templates, book.templates);
  assert.deepEqual(weekView(copied, plan, start), weekView(book, plan, start));
  assert.deepEqual(weekView(copied, plan, third), weekView(book, plan, third));
  assert.ok(copied.rules.some((r) => r.week === second && r.repeat && r.template.id === "B"));
  assert.equal(planCopy(copied, plan, second, "again").replace, null);
});

test("an empty previous week cannot clear current lessons even across New Year", () => {
  const target = "2027-01-04";
  const plan = { "2027-01-04.0": "물리", "2026-12-28.0": "영어" };
  const book = bookFrom(null, plan);
  book.changes["2026-12-28.0"] = "";
  const result = planCopy(book, plan, target, "test");
  assert.equal(result.sourceWeek, third);
  assert.equal(result.sourceLessons, 0);
  assert.equal(result.fill, null);
  assert.equal(result.replace, null);
});

test("a one-off schedule's original lessons stay readable when the layout is replaced", () => {
  const plan = { [second + ".1"]: "수학 (박선생님)" };
  const old = { ...template, cols: template.cols.slice(0, 4), cells:{
    "r0:d0":"한국사", "r1:d0":"물리", "r2:d0":"영어",
  }};
  const book = applyWeek(bookFrom(null, plan), old, second, false);
  book.changes[second + ".2"] = "";
  book.changes[start + ".0"] = "수학";
  const { replace } = planCopy(book, plan, second, "new");
  const view = weekView(bookFrom(JSON.stringify(replace)),plan,second);
  assert.deepEqual(view.extra.map(item=>item.value).sort(),["수학 (박선생님)","한국사"]);
  assert.equal(view.items["r0:d0"].value,"수학");
  assert.deepEqual(book.changes,{[second+".2"]:"",[start+".0"]:"수학"});
});
