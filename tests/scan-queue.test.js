import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { createScanQueue } from "../src/scanQueue.js";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function fixture() {
  const events = [],
    starts = [];
  const queue = createScanQueue({
    process(job, id) {
      starts.push(id);
      return job.promise;
    },
    update(...event) {
      events.push(event);
    },
  });
  return { queue, events, starts };
}

test("FIFO starts one job at a time and rejects duplicate IDs until completion", async () => {
  const { queue, events, starts } = fixture();
  const a = deferred(),
    b = deferred();
  assert.equal(queue.add("a", a), true);
  assert.equal(queue.add("a", b), false);
  assert.equal(queue.add("b", b), true);
  assert.equal(queue.add("b", a), false);
  b.resolve("second");
  await tick();
  assert.deepEqual(starts, ["a"]);
  a.resolve("first");
  await tick();
  assert.deepEqual(events, [
    ["a", "waiting"],
    ["a", "running"],
    ["b", "waiting"],
    ["a", "ready", "first"],
    ["b", "running"],
    ["b", "ready", "second"],
  ]);
  assert.equal(queue.add("a", a), true);
  await tick();
  assert.deepEqual(starts, ["a", "b", "a"]);
});

test("failure preserves the exception and advances to the next job", async () => {
  const { queue, events, starts } = fixture();
  const a = deferred(),
    b = deferred();
  const error = new Error("scan failed");
  queue.add(1, a);
  queue.add(2, b);
  a.reject(error);
  b.resolve(42);
  await tick();
  assert.deepEqual(starts, [1, 2]);
  assert.deepEqual(events.slice(-3), [
    [1, "failed", error],
    [2, "running"],
    [2, "ready", 42],
  ]);
  assert.equal(events.at(-3)[2], error);
});

test("pause finishes current, holds new work, and resumes in order after removal", async () => {
  const { queue, events, starts } = fixture();
  const a = deferred(),
    b = deferred(),
    c = deferred();
  queue.add(1, a);
  queue.add(2, b);
  queue.add(3, b);
  queue.pause();
  queue.pause();
  queue.add(4, c);
  assert.equal(queue.remove(1), false);
  assert.equal(queue.remove(2), true);
  assert.equal(queue.remove(2), false);
  a.resolve(1);
  await tick();
  assert.deepEqual(starts, [1]);
  assert.deepEqual(events.slice(-4), [
    [2, "paused"],
    [3, "paused"],
    [4, "paused"],
    [1, "ready", 1],
  ]);
  queue.resume();
  queue.resume();
  assert.deepEqual(events.slice(-3), [
    [3, "waiting"],
    [4, "waiting"],
    [3, "running"],
  ]);
  b.resolve(3);
  c.resolve(4);
  await tick();
  assert.deepEqual(starts, [1, 3, 4]);
  assert.deepEqual(events.at(-1), [4, "ready", 4]);
});

test("disposing drops pending work and suppresses late success or failure", async () => {
  for (const outcome of ["resolve", "reject"]) {
    const { queue, events, starts } = fixture();
    const job = deferred();
    queue.add(1, job);
    queue.add(2, job);
    const before = events.slice();
    queue.dispose();
    queue.pause();
    queue.resume();
    assert.equal(queue.add(3, job), false);
    assert.equal(queue.remove(2), false);
    job[outcome](new Error("late"));
    await tick();
    assert.deepEqual(starts, [1]);
    assert.deepEqual(events, before);
  }
});
