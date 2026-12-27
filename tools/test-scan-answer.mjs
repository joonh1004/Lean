import { createServer } from "vite";
import { chromium, devices, webkit } from "playwright";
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
const tablet = process.argv.includes("--ipad");
const b = tablet ? await webkit.launch() : await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage(tablet ? devices["iPad (gen 7)"] : { viewport: { width: 1180, height: 920 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => console.log("error", e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log("bad", r.url());
  });
  await p.route(base + "check", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;background:#f9fbff}</style><section></section><script type="module" src="/check.jsx"></script>',
    }),
  );
  const prompt = [
    "테스트 문항 $2+3$의 값은?",
    "| 수준 / 과목 | 수학 | 국어 |",
    "|---|---|---|",
    "| I | A | B |",
    "@box 조건 $x>0$",
    "@box (가) 첫 번째 조건",
    "",
    "@box (나) 두 번째 조건",
    "(다) 세 번째 조건",
    '@figure {"kind":"cards","values":["1","2","3"]}',
    '@figure {"kind":"cube","cols":3,"rows":3,"depth":2,"points":[["A",0,0,0],["B",3,3,2],["C",3,0,0],["D",3,1,0]]}',
    '@figure {"kind":"roads","cols":5,"rows":3,"segments":[[0,0,5,0],[0,0,0,3]],"points":[["A",0,3],["P",2,0]]}',
    '@figure {"kind":"plot","segments":[[10,500,900,500]],"curves":[[[0,0],[500,900],[900,100]]]}'
  ].join("\n");
  js = `import React from 'react';import {createRoot} from 'react-dom/client';import Archive from './src/Archive.jsx';
window.saved=[];window.calls=Number(sessionStorage.getItem("calls")||0);window.active=0;window.high=0;const q={id:crypto.randomUUID(),created_at:'2026-01-01'};
const client={functions:{invoke:async(name,opts)=>{const i=++window.calls;sessionStorage.setItem("calls",String(i));window.high=Math.max(window.high,++window.active);await new Promise(r=>setTimeout(r,190));window.active--;if(i===window.fail)return {error:{}};window.sent=opts.body;return {data:{prompt:${JSON.stringify(prompt)},topic:'단원 '+(i===4?1:i),book_theme:i===1?'1~6':'',book_step:i===1?'2':'',problem_number:i===3?'':String(i===4?6:i+5),answer:['② 3','8','','② 3'][i-1]}}}},from(name){if(name==="lean_scan_feedback")throw Error("Unexpected feedback access");return {select(){return this},eq(){return this},order(){return this},range(){return {data:name==="lean_questions"?[{id:"other",subject:"수학",textbook:"다른 교재",topic:"단원 1",prompt:"Test",purpose:"",created_at:"2026-01-01"}]:[]}},in(){return {data:[q]}},insert(x){window.saved.push(x);Object.assign(q,x,{id:crypto.randomUUID()});return this},single(){return {data:q}}}}};
createRoot(document.querySelector('section')).render(<Archive client={client} owner="8f43ed9e-e029-448a-b69f-dfeec4be51ae"/>);`;

  await p.goto(base + "check",{waitUntil:"domcontentloaded",timeout:20000});
  const f = p.frameLocator("iframe"),
    btn = (name) => f.getByRole("button", { name, exact: true });
  await (tablet ? btn("문제 등록").tap() : btn("문제 등록").click());
  await btn("문제 사진 첨부").waitFor();
  const paste = async (...colors) => {
    const asText = colors.length === 1 && colors[0] === "red";
    const target = asText ? f.getByRole("textbox", { name: "문제", exact: true }) : f.locator("body");
    return target.evaluate((el, { colors, asText }) => {
      const w = el.ownerDocument.defaultView,
        dt = new w.DataTransfer();
      for (const color of colors) {
        const c = w.document.createElement("canvas");
        c.width = 140;
        c.height = 90;
        const x = c.getContext("2d");
        x.fillStyle = color;
        x.fillRect(0, 0, 140, 90);
        if (asText) {
          dt.setData("text/plain", c.toDataURL("image/jpeg"));
          continue;
        }
        const raw = w.atob(c.toDataURL().split(",")[1]);
        dt.items.add(
          new w.File(
            [Uint8Array.from(raw, (x) => x.charCodeAt(0))],
            color + ".png",
            { type: "image/png" },
          ),
        );
      }
      const inserted = el.dispatchEvent(
        new w.ClipboardEvent("paste", {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        }),
      );
      if (inserted) throw new Error("Image paste was not intercepted.");
    }, { colors, asText });
  };
  const status = async () =>
    p.evaluate(() => [window.calls, window.high, window.saved.length]);
  const wait = async (n) =>
    f
      .locator(".sq-pick small[data-state=ready]")
      .nth(n - 1)
      .waitFor();

  const reopen = async () => {
    await p.reload();
    await (tablet ? btn("문제 등록").tap() : btn("문제 등록").click());
  };

  await f.getByLabel("교재명",{exact:true}).fill("시발점");
  if (tablet) {
    const chooser = p.waitForEvent("filechooser");
    await btn("문제 사진 첨부").tap();
    const files = await Promise.all(["red", "green", "blue"].map(async (color) => {
      const png = await p.evaluate(color => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL().split(",")[1];
      }, color);
      return { name: color + ".png", mimeType: "image/png", buffer: Buffer.from(png, "base64") };
    }));
    await (await chooser).setFiles(files);
  } else {
    await paste("red");
    await paste("green", "blue");
  }
  await wait(3);
  assert.equal(await f.locator(".lean-paper svg[role=img]").count(),4);
  assert.equal(await f.locator(".qp-table .diagonal").count(),1);
  assert.equal(await f.locator(".qp-rule").count(),1);
  assert.equal(await f.locator(".qp-box").count(), 1);
  assert.equal(await f.locator(".qp-box .qp-line").count(), 3);
  assert.equal(await f.getByText(/추출 평가|지난 평가/).count(), 0);
  assert.equal(await p.evaluate(() => window.calls), 3);
  await btn("다시 변환").click();
  await p.waitForFunction(() => window.calls === 4 && !window.active);
  assert.equal(await p.evaluate(() => window.sent.data.correction), undefined);
  await wait(3);
  const answer = f.locator('input[maxlength="1500"]');
  const pick = (i) => f.locator(".sq-pick").nth(i).click();
  assert.equal(await answer.inputValue(), "② 3");
  await answer.fill("③ 5");
  await pick(1);
  assert.equal(await answer.inputValue(), "8");
  await pick(2);
  assert.equal(await answer.inputValue(), "");
  await answer.fill("7");
  await p.waitForFunction(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("lean-scan-drafts", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const request = db.transaction("queues").objectStore("queues")
          .get("8f43ed9e-e029-448a-b69f-dfeec4be51ae");
        request.onsuccess = () => resolve(
          request.result?.snapshot?.items?.some((item) => item.draft.answer === "7"),
        );
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
  await reopen();
  await wait(3);
  await pick(0);
  assert.equal(await answer.inputValue(), "③ 5");
  await btn("준비된 3개 저장").click();
  await f.locator(".archive-library").waitFor({ timeout: 14000 });
  assert.deepEqual(await p.evaluate(() => window.saved.map((x) => x.answer)), [
    "③ 5",
    "8",
    "7",
  ]);
  assert.deepEqual(await p.evaluate(()=>window.saved.map(q=>q.textbook)),["시발점","시발점","시발점"]);
  assert.deepEqual(await p.evaluate(()=>window.saved.map(q=>q.problem_number)),["6","7",null]);
  await f.locator(".af-root button").click();
  await f.getByLabel("검색",{exact:true}).fill("시발점");
  assert.equal(await f.locator("article").count(),3);
  const folders = f.locator(".archive-folders");
  await folders.getByText("다른 교재", { exact: true }).click();
  assert.equal(await f.locator("article").count(), 1);
  await folders.getByRole("button", { name: "다른 교재 접기" }).click();
  await folders.locator('.af-row:not(.af-leaf) button[title="시발점"]').click();
  assert.equal(await f.locator("article").count(), 3);
  await f.locator(".archive-folders").getByText("단원 1",{exact:true}).click();
  await f.locator('.af-leaf button[title="시발점"]').first().waitFor();
  assert.equal(await f.locator("article").count(), 1);
  await (tablet ? btn("문제 등록").tap() : btn("문제 등록").click());
  assert.equal(await f.getByLabel("교재명",{exact:true}).inputValue(),"시발점");
  console.log("textbook and source labels PASS");
  console.log("answer autofill, editing, persistence, batch save PASS");
} finally {
  await b.close();
  await server.close();
}
