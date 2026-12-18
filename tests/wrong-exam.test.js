import test from "node:test";
import assert from "node:assert/strict";
import { composeWrongExam, examCandidates, planWrongExam } from "../src/wrongExam.js";

function bank(counts = [4, 8, 13, 4, 1]) {
  return counts.flatMap((count, index) =>
    Array.from({ length: count }, (_, i) => ({
      id: `${index + 1}-${i}`, stars: index + 1, wrong: index === 1 ? 1 : 0, due: i,
    })));
}

test("difficulty ranges and counts are fixed, regardless of input order", () => {
  const items = bank().reverse();
  const plan = planWrongExam(items);
  assert.deepEqual(plan.pools.map(({ stars, count, from, to }) => [stars, count, from, to]), [
    [1, 4, 1, 4], [2, 8, 5, 12], [3, 13, 13, 25], [4, 4, 26, 29], [5, 1, 30, 30],
  ]);
  assert.deepEqual(plan.missing, [0, 0, 0, 0, 0]);
  assert.deepEqual(composeWrongExam(plan), bank());
  assert.deepEqual(items, bank().reverse());
});

test("two-star questions require prior mistakes, without borrowing from another pool", () => {
  const items = bank([50, 12, 14, 3, 0]);
  for (const item of items.slice(50, 55)) item.wrong = 0;
  const plan = planWrongExam(items);
  assert.deepEqual(plan.missing, [0, 1, 0, 1, 1]);
  assert.equal(plan.pools[1].items.length, 7);
  assert.throws(() => composeWrongExam(plan, items), /부족/);
});

test("only distinct registered questions with integer star ratings count", () => {
  const items = bank([3, 0, 0, 0, 0]);
  const invalid = [null, undefined, 0, 6, 2.5, "2"].map((stars, id) => ({ id, stars }));
  const plan = planWrongExam([...items, ...items, ...invalid, { stars: 1 }]);
  assert.equal(plan.unrated, 6);
  assert.deepEqual(plan.missing, [1, 8, 13, 4, 1]);
  assert.deepEqual(examCandidates(plan), items);
});

test("candidate limits are proportional and exclude excess items after sorting", () => {
  const items = bank([50, 50, 50, 50, 50]);
  items.at(-1).wrong = 2;
  const result = examCandidates(planWrongExam(items));
  assert.equal(result.length, 90);
  assert.deepEqual([1, 2, 3, 4, 5].map((s) => result.filter((q) => q.stars === s).length),
    [12, 24, 39, 12, 3]);
  assert.equal(result[87], items.at(-1));
});

test("AI order cannot replace wrong answers with general questions or alter their data", () => {
  const items = bank([6, 9, 14, 5, 2]);
  const find = (id) => items.find((q) => q.id === id);
  find("1-5").wrong = 3;
  find("1-4").wrong = 1;
  find("3-13").wrong = find("4-4").wrong = find("5-1").wrong = 1;
  const plan = planWrongExam(items);
  const before = composeWrongExam(plan);
  const exam = composeWrongExam(plan, [
    { id: "unknown" }, null, { id: "1-3", wrong: 99, stars: 5 }, find("1-4"),
    find("1-5"), find("1-4"), find("2-8"), find("3-0"), find("4-0"), find("5-0"),
  ]);
  assert.deepEqual(exam.slice(0, 4).map((q) => q.id), ["1-4", "1-5", "1-3", "1-0"]);
  assert.equal(exam[2], find("1-3"));
  assert.equal(exam[4], find("2-8"));
  assert.equal(exam[12], find("3-13"));
  assert.equal(exam[25], find("4-4"));
  assert.equal(exam[29], find("5-1"));
  assert.equal(new Set(exam.map((q) => q.id)).size, 30);
  assert.deepEqual(composeWrongExam(plan), before);
});

test("fallback sorts by mistake count, then earliest due date", () => {
  const items = bank([5, 8, 13, 4, 1]);
  items[1].wrong = 1;
  items[2].wrong = 1;
  items[3].wrong = 3;
  items[4].wrong = 2;
  const result = composeWrongExam(planWrongExam(items.reverse()));
  assert.deepEqual(result.slice(0, 4).map((q) => q.id), ["1-3", "1-4", "1-1", "1-2"]);
});
