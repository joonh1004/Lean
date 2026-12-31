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
const b = ipad ? await webkit.launch() : await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1180, height: 820 }, hasTouch: ipad, isMobile: ipad });
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => console.log("error", e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log("bad", r.url());
  });
  await p.route(base + "check", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><style>body{margin:0;background:#f9fbff}</style><section></section><script type="module" src="/check.jsx"></script>',
    }),
  );
  const prompt = "테스트 문항 $2+3$의 값은?";
  js = `import React from 'react';import {createRoot} from 'react-dom/client';import Archive from './src/Archive.jsx';import {photoHash} from './src/scanHistory.js';
window.saved=[];window.calls=Number(sessionStorage.getItem("calls")||0);window.active=0;window.high=0;window.reviews=[];const q={id:crypto.randomUUID(),created_at:'2026-01-01'};
const client={functions:{invoke:async(name,opts)=>{const i=++window.calls;sessionStorage.setItem("calls",String(i));window.high=Math.max(window.high,++window.active);await new Promise(r=>setTimeout(r,190));window.active--;if(i===window.fail)return {error:{context:{json:async()=>({error:"키 확인",pauseQueue:true})}}};window.sent=opts.body;return {data:{prompt:${JSON.stringify(prompt)},topic:'단원 '+i,answer:''}}}},from(name){if(name==="lean_scan_feedback")return {select(){return this},eq(){return this},order(){return this},range(){return {data:window.reviews}},upsert(x){window.reviews=[{...x,created_at:new Date().toISOString()}];return {}},delete(){window.reviews=[];return this}};return {select(){return this},eq(){return this},order(){return this},range(){if(name==="lean_saved_scan_hashes")return {data:JSON.parse(sessionStorage.getItem("savedHashes")||"[]")};return {data:name==="lean_questions"?[{id:"en",subject:"영어",topic:"문법",prompt:"Test",purpose:"",created_at:"2026-01-01"}]:[]}},in(){return {data:[q]}},insert(x){window.saved.push(x);Object.assign(q,x,{id:crypto.randomUUID()});return this},async single(){if(q.photo){const hashes=JSON.parse(sessionStorage.getItem("savedHashes")||"[]");hashes.push({id:q.id,photo_hash:await photoHash(q.photo)});sessionStorage.setItem("savedHashes",JSON.stringify(hashes))}return {data:q}}}}};
createRoot(document.querySelector('section')).render(<Archive client={client} owner="8f43ed9e-e029-448a-b69f-dfeec4be51ae"/>);`;

  await p.goto(base + "check", {waitUntil:"domcontentloaded",timeout:20000});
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
        x.fillStyle = color;
        x.fillRect(0, 0, 140, 90);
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
  await paste("red", "red", "blue", "blue", "green");
  await wait(3);
  const count = () => f.locator(".sq-item").count();
  assert.equal(await count(), 3);
  assert.deepEqual(await status(), [3, 1, 0]);
  await f.locator(".sq-pick").nth(1).click();
  await btn("영역 선택").click();
  assert.equal(await btn("준비된 3개 저장").isDisabled(), true, "영역 선택 중 일괄 저장 차단");
  await btn("돌아가기").click();
  assert.equal(await btn("준비된 3개 저장").isEnabled(), true);
  await btn("영역 선택").click();
  await f.locator(".sq-pick").nth(0).click();
  await btn("영역 선택").waitFor();
  assert.equal(await btn("준비된 3개 저장").isEnabled(), true);
  await f.locator(".sq-pick").nth(1).click();
  const topic = f.getByLabel("단원", { exact: true });
  await topic.fill("수정단원");
  const encoded = await f.locator(".photo-viewer img").getAttribute("src");
  await f
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "duplicate.png",
      mimeType: "image/png",
      buffer: await p
        .evaluate(() => {
          const c = document.createElement("canvas");
          c.width = 140;
          c.height = 90;
          const x = c.getContext("2d");
          x.fillStyle = "red";
          x.fillRect(0, 0, 140, 90);
          return c.toDataURL().split(",")[1];
        })
        .then((x) => Buffer.from(x, "base64")),
    });
  await wait(3);
  assert.equal(await topic.inputValue(), "수정단원");
  assert.equal(
    await f.locator(".photo-viewer img").getAttribute("src"),
    encoded,
  );
  await paste("red", "blue", "orange");
  await wait(4);
  assert.equal(await count(), 4);
  assert.equal(await topic.inputValue(), "수정단원");
  await reopen();
  await wait(4);
  assert.equal(await count(), 4);
  assert.equal(await topic.inputValue(), "수정단원");
  assert.deepEqual(await status(), [4, 0, 0]);
  await btn("준비된 4개 저장").click();
  await f.locator(".archive-library").waitFor({ timeout: 14000 });
  await reopen();
  await btn("문제 사진 첨부").waitFor();
  await paste("red", "blue", "green");
  await f.getByText(/이미 보관한 문항/).waitFor();
  await f.locator(".scan-queue").waitFor({ state: "hidden" });
  await btn("문제 사진 첨부").waitFor();
  assert.deepEqual(await status(), [4, 0, 0]);
  await paste("red", "red", "purple");
  await wait(1);
  assert.equal(await count(), 1);
  assert.equal(await topic.inputValue(), "단원 5");
  assert.deepEqual(await status(), [5, 1, 0]);
  await reopen();
  await wait(1);
  assert.equal(await count(), 1);
  // A project failure must stop the batch without losing existing work.
  await p.evaluate(() => { window.fail = 6; });
  await paste("gold", "black", "white", "pink", "cyan", "navy", "brown");
  const stopped = f.locator(".sq-pick small[data-state=paused]");
  await stopped.nth(5).waitFor();
  assert.deepEqual(await status(), [6, 1, 0]);
  assert.equal(await count(), 8);
  assert.equal(await topic.inputValue(), "단원 5");
  await reopen();
  await stopped.nth(5).waitFor();
  assert.deepEqual(await status(), [6, 0, 0]);
  await p.evaluate(() => { window.fail = 7; });
  await btn("실패 1개 다시 변환").click();
  await btn("실패 1개 다시 변환").waitFor();
  assert.equal(await stopped.count(), 6);
  assert.deepEqual(await status(), [7, 1, 0]);
  await f.locator(".sq-pick").nth(1).click();
  await btn("AI 문항 변환").click();
  await wait(8);
  assert.equal(await stopped.count(), 0);
  assert.deepEqual(await status(), [14, 1, 0]);
  assert.equal(await f.locator(".sq-pick small[data-state=failed]").count(), 0);
  console.log("PASS");
} finally {
  await b.close();
  await server.close();
}

