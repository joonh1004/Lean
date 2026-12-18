import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "@playwright/test";

const bundle = await build({
  bundle: true,
  write: false,
  stdin: {
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    loader: "jsx",
    contents: `
      import React from "react";
      import { createPortal } from "react-dom";
      import { createRoot } from "react-dom/client";
      import PhotoViewer, { viewerCss } from "./src/PhotoViewer.jsx";

      const doc = document.querySelector("iframe").contentDocument;
      doc.head.appendChild(doc.createElement("style")).textContent = viewerCss;
      const root = createRoot(document.querySelector("#app"));
      window.showPhoto = (width, height) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").fillRect(0, 0, width, height);
        root.render(createPortal(<PhotoViewer photo={canvas.toDataURL()}/>, doc.body));
      };
      window.showPhoto(800, 600);
    `,
  },
});

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setContent(`<!doctype html><div id="app"></div>
    <iframe width="720" height="640" sandbox="allow-same-origin allow-modals"
      srcdoc="<!doctype html><body></body>"></iframe>`);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const frame = page.frameLocator("iframe");
  const img = frame.locator(".photo-viewer img");
  const zoomed = frame.locator("[data-zoomed]");
  await img.evaluate((node) => node.decode());
  const initial = await img.boundingBox();
  const x = initial.x + initial.width / 2;
  const y = initial.y + initial.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -160);
  await zoomed.waitFor();
  await img.waitFor({ state: "visible" });
  await img.hover(); // Playwright waits for stable bounding boxes.
  const enlarged = await img.boundingBox();
  assert.ok(enlarged.width > initial.width * 1.2);
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "left" });
  await frame.locator("[data-dragging]").waitFor();
  await page.mouse.move(x + 26, y - 18, { steps: 5 });
  await page.mouse.up();
  await frame.locator("[data-dragging]").waitFor({ state: "detached" });
  const moved = await img.boundingBox();
  assert.ok(Math.abs(moved.x - enlarged.x - 26) < 1);
  assert.ok(Math.abs(moved.y - enlarged.y + 18) < 1);
  await page.mouse.wheel(0, 160);
  await zoomed.waitFor({ state: "detached" });
  assert.deepEqual(await img.boundingBox(), initial);

  await page.mouse.wheel(0, -160);
  await zoomed.waitFor();
  await page.evaluate(() => window.showPhoto(600, 800));
  await zoomed.waitFor({ state: "detached" });
  await img.evaluate((node) => node.decode());
  assert.deepEqual(await img.evaluate((node) => [node.naturalWidth, node.style.transform]), [600, ""]);
  assert.deepEqual(errors, []);
  console.log("PhotoViewer passed: iframe wheel zoom, left drag, zoom out, photo reset");
} finally {
  await browser.close();
}
