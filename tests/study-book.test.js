import test from "node:test";
import assert from "node:assert/strict";
import {
  bookFrom,
  applyWeek,
  weekView,
  basic,
  templateAt,
  planWeekCopy as planCopy,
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

  const result = planCopy(book, plan, second, "test", start, null);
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

  const { replace, fill, overwriteCount, clearCount } = planCopy(book, plan, second, "test", start, null);
  assert.equal(fill, null);
  assert.equal(overwriteCount, 2);
  assert.equal(clearCount, 1);
  const copied = weekView(replace, plan, second);
  assert.equal(copied.items["r0:d0"].value, "영어 (김선생님)");
  assert.equal(copied.items["r2:d0"].value, "");
  assert.equal(replace.changes["2026-12-21.2"], "");
  assert.equal(weekView(replace, plan, third).items["r2:d0"].value, "국어");
  assert.equal(planCopy(replace, plan, second, "again", start, null).replace, null);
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

  const result = planCopy(book, plan, second, "test", start, null);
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
  assert.equal(planCopy(copied, plan, second, "again", start, null).replace, null);
});

test("an empty previous week cannot clear current lessons even across New Year", () => {
  const target = "2027-01-04";
  const plan = { "2027-01-04.0": "물리", "2026-12-28.0": "영어" };
  const book = bookFrom(null, plan);
  book.changes["2026-12-28.0"] = "";
  const result = planCopy(book, plan, target, "test", third, null);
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
  const { replace } = planCopy(book, plan, second, "new", start, null);
  const view = weekView(bookFrom(JSON.stringify(replace)),plan,second);
  assert.deepEqual(view.extra.map(item=>item.value).sort(),["수학 (박선생님)","한국사"]);
  assert.equal(view.items["r0:d0"].value,"수학");
  assert.deepEqual(book.changes,{[second+".2"]:"",[start+".0"]:"수학"});
});

test("the selected source can be a nonadjacent week across New Year", () => {
  const plan = {
    "2026-12-14.0": "국어",
    "2026-12-16.1": "과학",
    "2026-12-20.0": "역사",
    "2026-12-28.0": "다른 주 수업",
  };
  const book = bookFrom(null, plan);
  const week = "2027-01-04";
  const result = planCopy(book, plan, week, "test", start, [2, 0, 2]);

  assert.equal(result.sourceWeek, start);
  assert.deepEqual(result.dayCounts, [1, 0, 1, 0, 0, 0, 1]);
  assert.equal(result.sourceLessons, 2);
  assert.equal(result.unmatched, 0);
  assert.equal(result.fill.count, 2);
  assert.deepEqual(result.fill.book.changes, {
    "2027-01-04.0": "국어",
    "2027-01-06.1": "과학",
  });

  const wholeWeek = planCopy(book, plan, week, "whole", start, null);
  assert.equal(wholeWeek.fill.count, 3);
  assert.equal(wholeWeek.fill.book.changes["2027-01-10.0"], "역사");
});

test("selection replaces only populated source weekdays and preserves repeat rules and archives on reopen", () => {
  const rule = {
    ...template,
    cols: [...basic.cols, { id: "extra", day: -1, name: "자습" }],
    cells: { "r2:d0": "국어", "r0:extra": "프로젝트" },
  };
  const plan = {
    "2026-12-14.0": "영어 (김선생님)",
    "2026-12-16.0": "과학",
    "2026-12-21.0": "수학",
    "2026-12-22.0": "역사",
    "2026-12-23.1": "국어",
    "2026-12-24.0": "영어",
  };
  const book = applyWeek(bookFrom(null, plan), rule, start, true);
  book.changes = { "2026-12-14.2": "", "2026-12-21/A/r0:extra": "별도 자습" };

  const result = planCopy(book, plan, second, "test", start, [0, 1, 2]);
  assert.deepEqual(result.dayCounts, [1, 0, 1, 0, 0, 0, 0]);
  assert.equal(result.targetLessons, 4);
  assert.equal(result.fill.count, 1);
  assert.equal(result.overwriteCount, 3);
  assert.equal(result.clearCount, 2);
  const filled = weekView(result.fill.book, plan, second);
  assert.equal(filled.items["r0:d0"].value, "수학");
  assert.equal(filled.items["r2:d0"].value, "국어");
  assert.equal(filled.items["r0:d2"].value, "과학");
  assert.equal(filled.items["r1:d2"].value, "국어");

  const reopened = bookFrom(JSON.stringify(result.replace));
  const copied = weekView(reopened, plan, second);
  assert.equal(copied.items["r0:d0"].value, "영어 (김선생님)");
  assert.equal(copied.items["r2:d0"].value, "");
  assert.equal(copied.items["r0:d1"].value, "역사");
  assert.equal(copied.items["r0:d2"].value, "과학");
  assert.equal(copied.items["r1:d2"].value, "");
  assert.equal(copied.items["r0:d3"].value, "영어");
  assert.equal(copied.items["r0:extra"].value, "별도 자습");
  assert.deepEqual(reopened.rules, book.rules);
  assert.deepEqual(reopened.templates, book.templates);
  assert.deepEqual(weekView(reopened, plan, start), weekView(book, plan, start));
  assert.deepEqual(weekView(reopened, plan, third), weekView(book, plan, third));
  assert.equal(planCopy(reopened, plan, second, "again", start, [0, 1, 2]).replace, null);
});

test("empty and invalid selections and a source equal to the target produce no edits", () => {
  const plan = { "2026-12-14.0": "영어", "2026-12-21.1": "물리" };
  const book = bookFrom(null, plan);
  for (const [source, selection] of [
    [start, []], [start, [-1, 7, "0", 0.25, null]],
    [second, [0]], [second, null],
  ]) {
    const result = planCopy(book, plan, second, "test", source, selection);
    assert.equal(result.fill, null);
    assert.equal(result.replace, null);
    assert.equal(result.overwriteCount, 0);
    assert.equal(result.clearCount, 0);
  }
});

test("selection across layouts matches weekday and both time boundaries", () => {
  const source = {
    ...template,
    rows: [
      { ...basic.rows[1], id: "first", name: "첫 수업" },
      { ...basic.rows[2], id: "later", start: "10:45" },
    ],
    cols: [{ id: "wed", day: 2, name: "수요일" }],
    cells: { "first:wed": "영어", "later:wed": "물리" },
  };
  const plan = { "2026-12-23.2": "한국사" };
  const book = applyWeek(bookFrom(null, plan), source, start, false);

  const result = planCopy(book, plan, second, "test", start, [2]);
  assert.equal(result.layoutChanged, true);
  assert.deepEqual(result.dayCounts, [0, 0, 2, 0, 0, 0, 0]);
  assert.equal(result.unmatched, 1);
  assert.equal(result.fill.count, 1);
  assert.equal(result.replace, null);
  const copied = weekView(result.fill.book, plan, second);
  assert.equal(copied.items["r1:d2"].value, "영어");
  assert.equal(copied.items["r2:d2"].value, "한국사");
  assert.equal(copied.items["r1:d0"].value, "");
  assert.equal(copied.t.id, "base");
});

test("selection can replace equal time slots in a renamed layout without overwriting other times", () => {
  const source = {
    ...template,
    rows: [{ ...basic.rows[1], id: "lesson", name: "수업" }],
    cells: { "lesson:d0": "국어" },
  };
  const plan = { "2026-12-21.0": "수학", "2026-12-21.1": "영어" };
  const book = applyWeek(bookFrom(null, plan), source, start, false);
  const result = planCopy(book, plan, second, "test", start, [-1, 0, "1"]);

  assert.equal(result.unmatched, 0);
  assert.equal(result.fill, null);
  assert.deepEqual(result.replace.changes, { "2026-12-21.1": "국어" });
  assert.equal(templateAt(result.replace, second), basic);
  assert.equal(weekView(result.replace, plan, second).items["r0:d0"].value, "수학");
});

test("ambiguous same-time columns across layouts cannot receive a selected lesson", () => {
  const source = {
    ...template,
    cols: [...basic.cols, { id: "otherMon", day: 0, name: "월요일 2" }],
  };
  const plan = { "2026-12-14.0": "국어", "2026-12-21.0": "수학" };
  const book = applyWeek(bookFrom(null, plan), source, start, false);

  const result = planCopy(book, plan, second, "test", start, [0]);
  assert.equal(result.unmatched, 1);
  assert.equal(result.fill, null);
  assert.equal(result.replace, null);
});

test("a missed time on one day leaves other exact matches usable without erasing blanks", () => {
  const source = {
    ...template,
    rows: [basic.rows[0], basic.rows[1], { ...basic.rows[2], start:"10:45" }],
    cells: { "r2:d0": "독서", "r0:d2": "미적분", "r1:d2": "영어" },
  };
  const plan = {
    "2026-12-21.0": "국어", "2026-12-22.0": "물리",
    "2026-12-23.0": "수학", "2026-12-23.2": "체육",
  };
  const book = applyWeek(bookFrom(null, plan), source, start, false);
  const result = planCopy(book,plan,second,"test",start,[0,2]);
  assert.equal(result.unmatched,1);
  assert.equal(result.fill.count,1);
  assert.equal(result.overwriteCount,1);
  assert.equal(result.clearCount,0);
  assert.deepEqual(result.replace.changes,{"2026-12-23.0":"미적분","2026-12-23.1":"영어"});
});
