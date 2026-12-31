import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium, devices, webkit } from "@playwright/test";

const bundle = await build({
  bundle: true,
  write: false,
  stdin: {
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    loader: "jsx",
    contents: `
      import React from "react";
      import {createRoot} from "react-dom/client";
      import {flushSync} from "react-dom";
      import QuestionPaper, {paperCss,readFigure} from "./src/QuestionPaper.jsx";

      const style = document.createElement("style");
      style.textContent = paperCss;
      document.head.append(style);
      const root = createRoot(document.getElementById("app"));
      window.showFigure = (figure) => {
        const markup = "@figure " + JSON.stringify(figure);
        flushSync(() => root.render(<QuestionPaper prompt={"합성 문항의 다음 그림을 보시오.\\n" + markup}/>));
        return readFigure(markup);
      };
    `,
  },
});

const browsers = [
  ["desktop Chrome", chromium, { channel: "chrome" }, { viewport: {width: 1440, height: 900} }],
  ["landscape iPad WebKit", webkit, {}, devices["iPad Pro 11 landscape"]],
];

const diagonal = {
  kind: "plot",
  segments: [[0, 0, 1000, 1000]],
  points: [["A", 1000, 0]],
  curves: [[[0, 1000], [1000, 0]]],
};

for (const [name, engine, launch, options] of browsers) {
  await test(name, async t => {
    const browser = await engine.launch(launch);
    try {
      const page = await browser.newPage({ ...options, offline: true });
      await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>body{margin:0}*{box-sizing:border-box}main{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;padding:16px}</style>
        <main><div></div><div id="app"></div></main>`);
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const show = figure => page.evaluate(value => window.showFigure(value), figure);
      const svg = page.locator("svg[role=img]");
      const readShape = () => svg.evaluate(node => {
        const box = node.viewBox.baseVal;
        const view = node.getBoundingClientRect();
        const firstLine = node.querySelector("line");
        const rects = [...node.querySelectorAll("rect")];
        const labels = [...node.querySelectorAll("text")];
        return {
          viewWidth: view.width,
          viewHeight: view.height,
          box: [box.width, box.height],
          lines: node.querySelectorAll("line").length,
          ropeEnds: [...node.querySelectorAll("line[stroke-dasharray]")].map(line => line.x2.baseVal.value),
          diagonal: firstLine && [
            firstLine.x1.baseVal.value, firstLine.y1.baseVal.value,
            firstLine.x2.baseVal.value, firstLine.y2.baseVal.value,
          ],
          dots: [...node.querySelectorAll("circle")].map(dot => [dot.cx.baseVal.value, dot.cy.baseVal.value]),
          curve: node.querySelector("polyline")?.getAttribute("points"),
          rects: rects.length,
          labels: labels.map(el => el.textContent),
          center: rects.map((rect, i) => {
            const label = labels[i];
            const face = rect.getBBox();
            const text = label.getBBox();
            return {
              sameX: Math.abs(label.x.baseVal[0].value - face.x - face.width / 2) < 0.001,
              sameY: Math.abs(label.y.baseVal[0].value - face.y - face.height / 2) < 0.001,
              insideFace: text.x >= face.x && text.x + text.width <= face.x + face.width,
            };
          }),
          labelsFit: labels.every(el => {
            const bbox = el.getBBox();
            const point = new DOMPoint(bbox.x, bbox.y).matrixTransform(node.getCTM().inverse().multiply(el.getCTM()));
            return point.x >= -0.01 && point.y >= -0.01 &&
              point.x + bbox.width <= box.width + 0.01 &&
              point.y + bbox.height <= box.height + 0.01;
          }),
          extraLabel: labels[1] && {
            x: labels[1].x.baseVal[0].value,
            y: labels[1].y.baseVal[0].value,
            anchor: labels[1].getAttribute("text-anchor"),
          },
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        };
      });

      await t.test("legacy plot uses the original square mapping and point", async () => {
        assert.deepEqual(await show(diagonal), diagonal);
        const shape = await readShape();
        assert.deepEqual(shape.diagonal, [0, 0, 320, 320]);
        assert.deepEqual(shape.box, [376, 370]);
        assert.equal(shape.curve, "0,320 320,0");
        assert.deepEqual(shape.dots, [[320, 0]]);
      });

      await t.test("pool preserves label order and centers each number", async () => {
        const pool = { kind: "pool", labels: ["007", "4", "19", "2", "3", "1", "20", "155"] };
        assert.deepEqual(await show(pool), pool);
        const shape = await readShape();
        assert.deepEqual(shape.labels, pool.labels);
        assert.equal(shape.rects, pool.labels.length);
        assert.equal(shape.lines, 3 * (pool.labels.length - 1));
        assert.ok(shape.center.every(label => label.sameX && label.sameY && label.insideFace));
        assert.ok(Math.abs(shape.viewWidth / shape.viewHeight - 1020 / 460) < 0.01);
        assert.equal(shape.overflow, false);
      });

      await t.test("pool renders one and 32 lane boundaries and starting blocks", async () => {
        for (const count of [1, 32]) {
          const pool = { kind: "pool", labels: Array.from({ length: count }, (_, i) => String(i + 1)) };
          assert.deepEqual(await show(pool), pool);
          const shape = await readShape();
          assert.equal(shape.lines, 3 * (count - 1));
          assert.equal(shape.rects, count);
          assert.ok(shape.ropeEnds.every(x => x > 93 && x < 927), "lanes stay inside the pool");
          assert.deepEqual(shape.labels, pool.labels);
          assert.ok(shape.center.every(label => label.sameX && label.sameY && label.insideFace));
          assert.equal(shape.overflow, false);
        }
      });

      await t.test("plot proportions and text-only positions work at both aspect limits", async () => {
        for (const aspect of [0.25, 2, 4]) {
          const plot = {
            ...diagonal, aspect,
            labels: [["가나다라마바사아자차카타파하", 0, 1000]],
          };
          assert.deepEqual(await show(plot), plot);
          const shape = await readShape();
          const [x1,y1,x2,y2] = shape.diagonal;
          assert.equal((x2 - x1) / (y2 - y1), aspect);
          assert.deepEqual(shape.extraLabel, {x:0, y:y2, anchor:"middle"});
          assert.deepEqual(shape.labels, ["A", plot.labels[0][0]]);
          assert.deepEqual(shape.dots, [[x2, 0]]);
          assert.equal(shape.curve, "0," + y2 + " " + x2 + ",0");
          assert.equal(shape.labelsFit, true);
          assert.equal(shape.overflow, false);
          assert.ok(Math.abs(shape.viewWidth / shape.viewHeight - shape.box[0] / shape.box[1]) < 0.01);
        }
      });

      await t.test("new labels render on a square plot without an aspect", async () => {
        const plot = { ...diagonal, labels: [["B", 500, 500]] };
        assert.deepEqual(await show(plot), plot);
        const shape = await readShape();
        assert.deepEqual(shape.diagonal, [0, 0, 320, 320]);
        assert.deepEqual(shape.extraLabel, {x:160, y:160, anchor:"middle"});
        assert.deepEqual(shape.dots, [[320, 0]]);
      });

      await t.test("invalid data shows the figure review marker", async () => {
        for (const figure of [
          { kind:"pool", labels:[] }, { kind:"pool", labels:Array(33).fill("9") },
          { kind:"pool", labels:["2", 3] }, { kind:"pool", labels:["1000"] },
          { kind:"pool", labels:["1\n"] },
          { ...diagonal, aspect:0.24 }, { ...diagonal, aspect:4.01 }, { ...diagonal, aspect:"2" },
          { ...diagonal, labels:[["B", -1, 500]] }, { ...diagonal, labels:[[" ", 5, 5]] },
          { ...diagonal, labels:[["B", 5]] },
        ]) {
          assert.equal(await show(figure), null, JSON.stringify(figure));
          await page.getByText("[그림 확인]", {exact:true}).waitFor();
          assert.equal(await svg.count(), 0);
        }
      });
    } finally {
      await browser.close();
    }
  });
}
