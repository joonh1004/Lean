import assert from "node:assert/strict";
import test from "node:test";
import { reviewSchedule } from "../src/reviewSchedule.js";

const createdAt = "2026-12-01T00:00:00Z";
const latest = Date.parse("2026-12-20T12:30:00Z");
const day = 86_400_000;

function schedule(...results) {
  const logs = results.map((correct, index) => ({
    correct,
    created_at: new Date(latest - index * day).toISOString(),
  }));
  return reviewSchedule(createdAt, logs);
}

test("new questions are due immediately and each pass extends the interval", () => {
  assert.deepEqual(schedule(), { due: Date.parse(createdAt), streak: 0, mastered: false });
  for (const [index, days] of [1, 3, 7, 14].entries()) {
    const streak = index + 1;
    assert.deepEqual(schedule(...Array(streak).fill(true)), {
      due: latest + days * day,
      streak,
      mastered: false,
    });
  }
});

test("five or more consecutive passes stop scheduled review, including legacy logs", () => {
  for (const streak of [5, 6]) {
    assert.deepEqual(schedule(...Array(streak).fill(true), false), {
      due: Infinity,
      streak,
      mastered: true,
    });
  }
});

test("a fail resets the streak and schedules review one day later", () => {
  assert.deepEqual(schedule(false, true, true, true, true, true), {
    due: latest + day, streak: 0, mastered: false,
  });
  assert.deepEqual(schedule(true, true, false, true, true, true), {
    due: latest + 3 * day, streak: 2, mastered: false,
  });
});
