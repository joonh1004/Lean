import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { canRetryScan, createScanQueue } from "../src/scanQueue.js";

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

test("the failed photo alone can unlock the rest after a confirmed conversion", async () => {
  const { queue, events, starts } = fixture();
  const a = deferred(), b = deferred(), c = deferred();
  const error = Object.assign(new Error("server setup required"), { pauseQueue: true });
  queue.add(1, a);
  queue.add(2, b);
  a.reject(error);
  await tick();
  queue.add(3, c);
  assert.deepEqual(starts, [1]);
  assert.deepEqual(events.slice(-3), [
    [2, "paused", 1],
    [1, "failed", error],
    [3, "paused", 1],
  ]);
  const failedRetry = deferred();
  const failedRetryResult = queue.retry(1, failedRetry);
  failedRetry.reject(error);
  assert.equal(await failedRetryResult, false);
  const retry = deferred();
  const retryResult = queue.retry(1, retry);
  assert.equal(queue.retry(3, c), false);
  retry.resolve({ status: "ready" });
  assert.equal(await retryResult, true);
  assert.deepEqual(starts, [1, 1, 1, 2]);
  b.resolve(2);
  c.resolve(3);
  await tick();
  assert.deepEqual(starts, [1, 1, 1, 2, 3]);
});

test("manual pause wins even if the active request fails and is retried", async () => {
  const { queue, starts } = fixture();
  const first = deferred(), next = deferred();
  queue.add(1, first);
  queue.add(2, next);
  queue.pause();
  first.reject(Object.assign(Error("offline"), { pauseQueue: true }));
  await tick();
  await queue.retry(1, { promise: Promise.resolve({ status: "ready" }) });
  assert.deepEqual(starts, [1, 1]);
  queue.resume();
  assert.deepEqual(starts, [1, 1, 2]);
  next.resolve();
});

test("restored hold requires a usable result for the same photo", async () => {
  const { queue, starts } = fixture();
  const next = deferred();
  queue.pause(1);
  queue.add(2, next);
  await queue.retry(3, { promise: Promise.resolve({ status: "ready" }) });
  await queue.retry(1, { promise: Promise.resolve({ status: "failed" }) });
  await queue.retry(1, { promise: Promise.resolve({ duplicate: true }) });
  assert.deepEqual(starts, [3, 1, 1]);
  await queue.retry(1, { promise: Promise.resolve({ status: "ready" }) });
  assert.deepEqual(starts, [3, 1, 1, 1, 2]);
  next.resolve();
});

test("a shared failure with no waiting scans does not leave an invisible pause", async () => {
  const { queue, starts } = fixture();
  const a = deferred(), b = deferred();
  queue.add(1, a);
  a.reject(Object.assign(new Error("unavailable"), { pauseQueue: true }));
  await tick();
  queue.add(2, b);
  b.resolve(2);
  await tick();
  assert.deepEqual(starts, [1, 2]);
});

test("only untouched failed photos without a converted result can be retried", () => {
  const draft = { photo: "photo", prompt: "", topic: "", answer: "", purpose: "" };
  const failed = { status: "failed", draft };
  assert.equal(canRetryScan(failed), true);
  assert.equal(canRetryScan({ ...failed, draft: { ...draft, photo: null } }), false);
  assert.equal(canRetryScan({ ...failed, failedPhoto: draft.photo }), false);
  assert.equal(canRetryScan({ ...failed, edited: true }), false);
  assert.equal(canRetryScan({ ...failed, converted: { prompt: "previous output" } }), false);
  assert.equal(canRetryScan({ ...failed, draft: { ...draft, answer: "manual answer" } }), false);
  assert.equal(canRetryScan({ ...failed, status: "ready" }), false);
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
