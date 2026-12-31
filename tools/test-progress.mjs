import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import plugin from "./archive-images.js";
import fs from "node:fs";
const tmp = fs.mkdtempSync((await import("node:os")).tmpdir() + "/lean-qa-");
console.log(tmp);
let js;
const server = await createServer({
  plugins: [
    {
      name: "store",
      configureServer(s) {
        plugin().configureServer({
          middlewares: s.middlewares,
          config: { root: tmp },
        });
      },
    },
    {
      name: "fixture",
      resolveId(id) {
        if (id === "/check.jsx")
          return process.cwd().replaceAll("\\", "/") + id;
      },
      load(id) {
        if (id.endsWith("/check.jsx")) return js;
      },
    },
  ],
  configFile: false,
  envFile: false,
  server: { host: "127.0.0.1", port: 54839 },
  cacheDir: "node_modules/.archive-test-" + Date.now(),
  optimizeDeps: {
    noDiscovery: true,
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "katex",
      "html-to-image",
    ],
  },
});
await server.listen();
const base = server.resolvedUrls.local[0];
const ipad = process.env.LEAN_TEST_IPAD === "1";
const b = ipad
  ? await webkit.launch()
  : await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 1180, height: 820 },
    hasTouch: ipad,
    isMobile: ipad,
  });
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => console.log("error", e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log("bad", r.url());
  });
  await p.route(base + "check", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><style>body{margin:0;background:#f1f2f4;padding:0 4.5%}</style><section></section><script type="module" src="/check.jsx"></script>',
    }),
  );
  const prompt = "테스트 문항 $2+3$의 값은?";
  js = `import React from 'react';import {createRoot} from 'react-dom/client';import Archive from './src/Archive.jsx';import {photoHash} from './src/scanHistory.js';
window.saved=[];window.calls=Number(sessionStorage.getItem("calls")||0);window.active=0;window.high=0;window.reviews=[];const q={id:crypto.randomUUID(),created_at:'2026-01-01'};
const client={functions:{invoke:async(name,opts)=>{const i=++window.calls;
if (opts.body.data.progress) {
  window.requests ||= [];window.requests.push(opts.body);
  if (window.authFailure) return {error:{context:Response.json({},{status:401})}};
  const stream=new ReadableStream({start(c){
   window.feed = (e) => {const bytes=new TextEncoder().encode('data: '+JSON.stringify(e)+String.fromCharCode(10,10));c.enqueue(bytes.slice(0,7));c.enqueue(bytes.slice(7))};
   window.end=()=>c.close();
   if(!opts.body.data.resume){
     window.feed({progress:40});window.feed({progress:55,ticket:'signed'});window.feed({progress:70});
   }
  }});
  return {data:new Response(stream,{headers:{"Content-Type":"text/event-stream"}})}
}
const unused=0;sessionStorage.setItem("calls",String(i));window.high=Math.max(window.high,++window.active);await new Promise(r=>setTimeout(r,190));window.active--;if(i===window.fail)return {error:{context:{json:async()=>({error:"키 확인",pauseQueue:true})}}};window.sent=opts.body;return {data:{prompt:${JSON.stringify(prompt)},topic:'단원 '+i,answer:''}}}},from(name){if(name==="lean_scan_feedback")return {select(){return this},eq(){return this},order(){return this},range(){return {data:window.reviews}},upsert(x){window.reviews=[{...x,created_at:new Date().toISOString()}];return {}},delete(){window.reviews=[];return this}};return {select(){return this},eq(){return this},order(){return this},range(){if(name==="lean_saved_scan_hashes")return {data:JSON.parse(sessionStorage.getItem("savedHashes")||"[]")};return {data:name==="lean_questions"?[{id:"en",subject:"영어",topic:"문법",prompt:"Test",purpose:"",created_at:"2026-01-01"}]:[]}},in(){return {data:[q]}},insert(x){window.saved.push(x);Object.assign(q,x,{id:crypto.randomUUID()});return this},async single(){if(q.photo){const hashes=JSON.parse(sessionStorage.getItem("savedHashes")||"[]");hashes.push({id:q.id,photo_hash:await photoHash(q.photo)});sessionStorage.setItem("savedHashes",JSON.stringify(hashes))}return {data:q}}}}};
createRoot(document.querySelector('section')).render(<Archive client={client} owner="8f43ed9e-e029-448a-b69f-dfeec4be51ae"/>);`;

  await p.goto(base + "check", {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  const f = p.frameLocator("iframe"),
    btn = (name) => f.getByRole("button", { name, exact: true });
  await btn("문제 등록").click();
  await btn("문제 사진 첨부").waitFor();
  const paste = async (...colors) =>
    f.locator("body").evaluate((el, colors) => {
      const w = el.ownerDocument.defaultView,
        dt = new w.DataTransfer();
      for (const color of colors) {
        const c = w.document.createElement("canvas");
        c.width = 140;
        c.height = 90;
        const x = c.getContext("2d");
        x.fillStyle = "#fcfbf7";
        x.fillRect(0, 0, 140, 90);
        x.fillStyle = "#404658";
        x.font = "11px serif";
        x.fillText("x² + 4x = " + color.length, 14, 20);
        x.strokeStyle = "#9ba3ae";
        x.strokeRect(14, 30, 110, 34);
        x.fillText("f(x) = x + " + color.length, 20, 52);
        x.fillStyle = color;
        x.fillRect(13, 74, 15, 2);
        const raw = w.atob(c.toDataURL().split(",")[1]);
        dt.items.add(
          new w.File(
            [Uint8Array.from(raw, (x) => x.charCodeAt(0))],
            color + ".png",
            { type: "image/png" },
          ),
        );
      }
      el.dispatchEvent(
        new w.ClipboardEvent("paste", {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, colors);
  const status = async () =>
    p.evaluate(() => [window.calls, window.high, window.saved.length]);
  const wait = async (n) =>
    f
      .locator(".sq-pick small[data-state=ready]")
      .nth(n - 1)
      .waitFor();

  const reopen = async () => {
    await p.reload();
    await btn("문제 등록").click();
  };
  await p.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open("lean-scan-drafts");
      r.onsuccess = () => resolve(r.result);
      r.onerror = reject;
    });
    const tx = db.transaction("queues", "readwrite");
    tx.objectStore("queues").put(
      {
        revision: 3,
        snapshot: {
          batch: true,
          selected: "old",
          items: [
            {
              id: "old",
              status: "skipped",
              draft: { subject: "수학", prompt: "", topic: "" },
            },
          ],
        },
      },
      "8f43ed9e-e029-448a-b69f-dfeec4be51ae",
    );
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
  await reopen();
  await btn("문제 사진 첨부").waitFor();
  assert.equal(await f.locator(".sq-item").count(), 0);

  const shot = async (name) => {
    const dimensions = await f
      .locator(".scan-track")
      .evaluate((el) => [
        el.firstElementChild.getBoundingClientRect().width,
        (el.getBoundingClientRect().width *
          Number(el.ariaValueNow || el.getAttribute("aria-valuenow"))) /
          100,
      ]);
    assert.ok(Math.abs(dimensions[0] - dimensions[1]) < 1);
    if (!ipad || !process.env.OUT) return;
    const box = await f.locator(".scan-meter").boundingBox();
    await p.screenshot({
      path: process.env.OUT + "/20261228_Lean_" + name + "_v02.png",
      clip: { x: 30, y: Math.max(0, box.y - 157), width: 1120, height: 258 },
    });
  };
  const meter = f.getByRole("progressbar", { name: "문항 추출" });
  const check = async (n) =>
    f.locator('.scan-track[aria-valuenow="' + n + '"]').waitFor();
  const finish = async () =>
    p.evaluate(() => {
      window.feed({ progress: 85 });
      window.feed({ progress: 95 });
      window.feed({
        result: { prompt: "두 수의 합은?", topic: "계산", answer: "4" },
      });
      window.end();
    });
  await paste("navy");
  await btn("AI 문항 변환").click();
  await check(70);
  await shot("한장");
  await p.evaluate(() => window.end());
  await p.waitForFunction(() => window.requests.length === 2);
  assert.deepEqual(await p.evaluate(() => window.requests[1]), {
    task: "scan",
    data: { progress: true, resume: true, ticket: "signed" },
    images: [],
  });
  await finish();
  await check(100);
  await shot("완료");
  await paste("red", "blue", "green", "cyan", "pink", "gold", "gray");
  await check(21);
  await finish();
  await check(33);
  await finish();
  await check(46);
  await f.locator(".scan-track").evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.constructor.name === "CSSTransition")
        .map((a) => a.finished),
    ),
  );
  await shot("여러장");
  await p.evaluate(() => {
    window.feed({ error: "모델 접근이 거절됐어요.", pauseQueue: true });
    window.end();
  });
  await f.locator(".sq-pick small[data-state=paused]").nth(3).waitFor();
  await check(46);
  await shot("중지");
  assert.equal(await p.evaluate(() => window.requests.length), 5);

  // Only a lookup is safe when polling failed after a session was created.
  await btn("실패 1개 다시 변환").click();
  await p.waitForFunction(() => window.requests.length === 6);
  await p.evaluate(() => {
    window.feed({ error: "결과 조회 지연", pauseQueue: true, canResume: true });
    window.end();
  });
  await p.waitForFunction(() => window.requests.length === 7);
  const lookup = {task:"scan",data:{progress:true,resume:true,ticket:"signed"},images:[]};
  assert.deepEqual(await p.evaluate(() => window.requests.at(-1)), lookup);
  await p.evaluate(() => window.end());
  await f.locator(".sq-pick small[data-state=failed]").waitFor();
  await f.locator(".sq-pick").nth(3).click();
  const topic = f.getByLabel("단원", { exact: true });
  await topic.fill("직접 입력한 단원");
  await btn("결과 다시 받기").click();
  await p.waitForFunction(() => window.requests.length === 8);
  assert.deepEqual(await p.evaluate(() => window.requests.at(-1)), lookup);
  await finish();
  await p.waitForFunction(() => window.requests.length === 9);
  assert.equal(await topic.inputValue(), "직접 입력한 단원");
  await btn("대기 중지").click();
  await f.locator(".sq-pick small[data-state=paused]").nth(2).waitFor();
  // Wait for a committed draft, then simulate a page being discarded by iPadOS.
  await p.waitForFunction(async () => {
    const db = await new Promise(resolve => {
      const r = indexedDB.open("lean-scan-drafts");
      r.onsuccess = () => resolve(r.result);
    });
    const rows = await new Promise(resolve => {
      const r = db.transaction("queues").objectStore("queues").getAll();
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    const items = rows[0].snapshot.items;
    return items[4].ticket === "signed" && items[5].status === "paused";
  });
  await reopen();
  await p.waitForFunction(() => window.requests?.length === 1);
  assert.deepEqual(await p.evaluate(() => window.requests[0]), lookup);
  await finish();
  await wait(5);
  assert.equal(await f.locator(".sq-pick small[data-state=paused]").count(),3);
  await p.evaluate(() => { window.authFailure = true; });
  await btn("이어서 변환").click();
  await f.locator(".sq-pick small[data-state=paused]").nth(1).waitFor();
  assert.equal(await p.evaluate(() => window.requests.length), 2);
  assert.equal(await f.locator(".sq-pick small[data-state=failed]").count(), 1);
  console.log("PASS", ipad ? "WebKit" : "Chrome");
} finally {
  await b.close();
  await server.close();
}
