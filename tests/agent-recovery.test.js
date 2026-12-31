import test from "node:test";
import assert from "node:assert/strict";
import { readProgress } from "../src/progressStream.js";
import { createClient } from "@supabase/supabase-js";
import * as stream from "../src/progressStream.js";

const frames = (...events) => new Response(
  events.map(event => "data: " + JSON.stringify(event) + "\n\n").join(""),
  { headers: { "Content-Type": "text/event-stream" } },
);

test("a temporary result lookup error is distinguishable from a terminal error", async () => {
  const response = frames({progress:55, ticket:"proof"}, {error:"조회 지연", pauseQueue:true, canResume:true});
  const saved = [];
  await assert.rejects(readProgress(response, () => {}, value => saved.push(value)),
    { canResume: true, pauseQueue: true });
  assert.deepEqual(saved, ["proof"]);
});

test("non-object SSE frames are treated as an interruption", async () => {
  await assert.rejects(readProgress(frames(null), () => {}, () => {}),
    { disconnected: true, pauseQueue: true });
});

function fixture(...replies) {
  const requests = [];
  const client = createClient("https://lean.invalid", "test", {
    auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
    global: { fetch: async (_, opts) => {
      requests.push(JSON.parse(opts.body));
      const response = replies.shift();
      if (!response) throw new TypeError("network disconnected");
      return response;
    } },
  });
  const scan = (options) => stream.invokeArchiveAgent(client, "scan", {}, ["photo"], () => {}, options);
  return { requests, scan };
}

const lookup = {task:"scan",data:{progress:true,resume:true,ticket:"proof"},images:[]};
const issued = {progress:55,ticket:"proof"};
const temporary = {error:"조회 중단",pauseQueue:true,canResume:true};

test("SDK restores once using only the ticket on a stream break or temporary server interruption", async () => {
  for (const initial of [frames(issued), frames(issued, temporary)]) {
    const { scan, requests } = fixture(initial, frames({result:{prompt:"2+2"}}));
    const saved = [];
    assert.deepEqual(await scan({onTicket: t => saved.push(t)}), {prompt:"2+2"});
    assert.deepEqual(saved, ["proof"]);
    assert.deepEqual(requests, [{task:"scan",data:{progress:true},images:["photo"]}, lookup]);
  }
});

test("a second disconnect holds the queue, and a saved ticket never dispatches a new session", async () => {
  const { scan, requests } = fixture(frames(issued), frames(), frames({result:{prompt:"2+2"}}));
  await assert.rejects(scan(), {keepTicket:true, pauseQueue:true});
  assert.equal(requests.length, 2);
  assert.deepEqual(await scan({ticket:"proof"}), {prompt:"2+2"});
  assert.deepEqual(requests.slice(1), [lookup, lookup]);
});

test("expired proof stops safely with no fallback to a paid request", async () => {
  const { scan, requests } = fixture(Response.json({error:"invalid",pauseQueue:false}, {status:400}));
  await assert.rejects(scan({ticket:"proof"}), e => e.pauseQueue && !e.keepTicket && /비용/.test(e.message));
  assert.deepEqual(requests, [lookup]);
});

test("access denials and gateway failures with JSON bodies stop pending photos", async () => {
  for (const status of [401,403,429,503]) {
    const { scan, requests } = fixture(Response.json({}, {status}));
    await assert.rejects(scan(), {pauseQueue:true});
    assert.equal(requests.length, 1);
  }
});

test("no automatic replay before a ticket or after a terminal failure", async () => {
  for (const initial of [frames(),frames(temporary), frames(issued, {error:"권한 없음",pauseQueue:true})]) {
    const { scan, requests } = fixture(initial);
    await assert.rejects(scan(), {pauseQueue:true});
    assert.equal(requests.length, 1);
  }
});

test("a denied lookup saves the ticket for a manual read but never loops", async () => {
  const denial = {error:"권한 없음",pauseQueue:true,keepTicket:true};
  const { scan, requests } = fixture(frames(issued,denial),frames(denial));
  await assert.rejects(scan(), {pauseQueue:true,keepTicket:true});
  assert.equal(requests.length, 1);
  await assert.rejects(scan({ticket:"proof"}), {pauseQueue:true,keepTicket:true});
  assert.deepEqual(requests[1], lookup);
  assert.equal(requests.length, 2);
});
