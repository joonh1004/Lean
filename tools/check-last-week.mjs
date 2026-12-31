import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect } from "@playwright/test";
import { webkit } from "playwright";
import { createServer } from "vite";
import { applyWeek, bookFrom } from "../src/studyBook.js";

const entry = resolve("last-week-fixture.jsx").replaceAll("\\", "/");
const cacheDir = await mkdtemp(join(tmpdir(), "lean-last-week-"));
const server = await createServer({
  configFile: false,
  envFile: false,
  cacheDir,
  optimizeDeps: { entries: [], include: ["react", "react-dom/client", "react-dom"] },
  plugins: [{
    name: "last-week-fixture",
    resolveId(id) { if (id === "/last-week-fixture.jsx") return entry; },
    load(id) {
      if (id === entry) return `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import StudySchedule from "./src/StudySchedule.jsx";
        createRoot(document.querySelector("#root")).render(<StudySchedule />);
      `;
    },
  }],
  server: { host: "127.0.0.1", port: 0, hmr: false },
});

await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;
try {
  browser = await webkit.launch();
  for (const viewport of [{ width: 820, height: 1180 }, { width: 1180, height: 820 }]) {
    const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true });
    await page.clock.setFixedTime(new Date("2026-12-31T12:00:00"));
    await page.addInitScript(() => {
      localStorage.setItem("lean.study.v1", JSON.stringify({
        "2026-12-21.0": "국어 (김선생님)",
        "2026-12-21.1": "영어 (박선생님)",
        "2026-12-28.0": "수학 (이선생님)",
      }));
      window.catalogWrites = 0;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "lean.subjects.v1") {
          if (window.failSave) throw new DOMException("fixture quota", "QuotaExceededError");
          window.catalogWrites++;
        }
        return setItem.call(this, key, value);
      };
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/demo") return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/last-week-fixture.jsx"></script>',
      });
      return route.continue();
    });
    await page.goto(origin + "/demo");

    const opener = page.getByRole("button", { name: "지난주 시간표 불러오기" });
    await expect(opener).toBeVisible({ timeout: 3000 });
    const triggerBox = await opener.boundingBox();
    assert.ok(triggerBox.height >= 44 && triggerBox.x + triggerBox.width <= viewport.width);
    await opener.tap();
    const dialog = page.getByRole("dialog", { name: "지난주 시간표 불러오기" });
    await expect(dialog).toContainText("2026.12.21");
    await expect(dialog).toContainText("2027.01.03");
    const fill = dialog.getByRole("button", { name: "빈칸만 채우기" });
    assert.ok((await fill.boundingBox()).height >= 44);
    await page.evaluate(() => { window.failSave = true; });
    await fill.tap();
    await expect(dialog.getByRole("alert")).toBeVisible();
    assert.equal(await page.evaluate(() => window.catalogWrites), 0);
    await page.evaluate(() => { window.failSave = false; });
    await fill.evaluate((element) => { element.click(); element.click(); });
    await expect(dialog).toBeHidden();
    assert.equal(await page.evaluate(() => window.catalogWrites), 1);
    await expect(page.getByRole("button", { name: "월 1교시 수학 (이선생님)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "월 2교시 영어 (박선생님)" })).toBeVisible();

    await opener.tap();
    await dialog.getByRole("button", { name: "한 주 전체 교체" }).tap();
    assert.equal(await page.evaluate(() => window.catalogWrites), 1);
    await dialog.getByRole("button", { name: "전체 교체", exact: true }).tap();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "월 1교시 국어 (김선생님)" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "월 1교시 국어 (김선생님)" })).toBeVisible();
    await opener.tap();
    await expect(dialog).toContainText("이미 같은 시간표예요.");
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
    await page.getByRole("button", { name: "이전 주" }).tap();
    await opener.tap();
    await expect(dialog).toContainText("지난주에 불러올 수업이 없어요.");
    await dialog.getByRole("button", { name: "닫기", exact: true }).last().tap();

    await page.getByRole("button", { name: "이번 주" }).tap();
    await page.getByRole("button", { name: "다음 주" }).tap();
    await opener.tap();
    await expect(dialog).toContainText("2027.01.04");
    await page.evaluate(() => localStorage.setItem("lean.study.v1", JSON.stringify({
      ...JSON.parse(localStorage.getItem("lean.study.v1")), "2027-01-04.0": "새로 저장한 수업",
    })));
    await dialog.getByRole("button", { name: "빈칸만 채우기" }).tap();
    await expect(dialog.getByRole("alert")).toContainText("다른 창에서 변경됐어요.");
    assert.equal(await page.evaluate(() => window.catalogWrites), 0);

    const source = {
      id: "fixture", name: "특별 시간표",
      cols: [{ id: "thu", day: 3, name: "목" }],
      rows: [
        { id: "lesson", name: "변경 교시", start: "09:25", end: "10:40", rest: false },
        { id: "break", name: "간식", start: "10:40", end: "11:00", rest: true },
      ],
      cells: { "lesson:thu": "과학 (한선생님)" },
    };
    const fixture = applyWeek(bookFrom(null), source, "2026-12-21", false);
    await page.evaluate((book) => localStorage.setItem("lean.subjects.v1", book), JSON.stringify(fixture));
    await page.reload();
    await opener.tap();
    await expect(dialog).toContainText("지난주와 시간표 구성이 달라요.");
    await expect(dialog.getByRole("button", { name: "빈칸만 채우기" })).toHaveCount(0);
    await dialog.getByRole("button", { name: "한 주 전체 교체" }).tap();
    await expect(dialog).toContainText("수업 시간, 요일, 휴식도 바뀌어요.");
    await dialog.getByRole("button", { name: "전체 교체", exact: true }).tap();
    await expect(page.getByRole("button", { name: "목 변경 교시 과학 (한선생님)" })).toBeVisible();
    await expect(page.getByRole("button", { name: /간식.*10:40/ })).toBeVisible();
    await page.getByText(/이전 시간표 기록/).tap();
    await expect(page.locator("details").getByText(/수학 \(이선생님\)/)).toBeVisible();
    await page.getByRole("button", { name: "다음 주" }).tap();
    await expect(page.getByRole("button", { name: "목 변경 교시 과학 (한선생님)" })).toHaveCount(0);
    await page.close();
    console.log(`WebKit ${viewport.width}×${viewport.height} passed`);
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
