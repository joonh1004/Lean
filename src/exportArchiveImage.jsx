import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { getFontEmbedCSS } from "html-to-image";
import koreanCss from "@fontsource/nanum-myeongjo/korean-400.css?inline";
import mathCss from "katex/dist/katex.min.css?inline";
import QuestionPaper, { paperCss } from "./QuestionPaper";

const pageWidth = 1312;
const inset = 40;
const exportCss = paperCss + `
  .archive-png .lean-paper {
    box-sizing: border-box;
    font: 400 20px/1.95 "Nanum Myeongjo", "Times New Roman", serif;
    font-synthesis: none;
    padding: 39px ${inset}px 25px;
    -webkit-text-size-adjust: none;
    text-size-adjust: none;
  }
  .archive-png .qp-no { line-height: 1.3; margin-bottom: 1.3em; }
  .archive-png .qp-display, .archive-png .qp-table-scroll { overflow: visible; }
  .archive-png .katex { margin-inline: .08em; }
  .archive-png .qp-box { margin-bottom: 2em; }
`;

// Preserve the original KaTeX stylesheet and relative spacing inside the image.
// Serializing computed styles can change the widths of operators and exponents.
async function paintSheet(sheet, width, height) {
  const fonts = await getFontEmbedCSS(sheet, { preferredFontFormat: "woff2" });
  const copy = sheet.cloneNode(true);
  copy.querySelectorAll(".katex-mathml").forEach(node => node.remove());
  const style = document.createElement("style");
  style.textContent = fonts + mathCss.replace(/@font-face\s*\{[^}]*\}/g, "") + exportCss;
  copy.prepend(style);
  const html = new XMLSerializer().serializeToString(copy);
  // SVG font layout can wrap an extra line. Measure the rendered white sheet
  // against transparent space, rather than clipping it at the DOM estimate.
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  try {
    for (let extra = 100; extra <= 1600; extra *= 2) {
      const paddedHeight = height + extra;
      const scale = Math.min(2, 8192 / Math.max(width, paddedHeight),
        Math.sqrt(12000000 / (width * paddedHeight)));
      if (scale < 0.75) break;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${paddedHeight}">
        <foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
      const image = new Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await image.decode();
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(paddedHeight * scale);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const edge = ctx.getImageData(1, 0, 1, canvas.height).data;
      let bottom = canvas.height;
      while (bottom && !edge[bottom * 4 - 1]) bottom--;
      if (!bottom || bottom === canvas.height) continue;
      const output = document.createElement("canvas");
      output.width = canvas.width;
      output.height = bottom;
      const target = output.getContext("2d");
      target.fillStyle = "#fff";
      target.fillRect(0, 0, output.width, bottom);
      target.drawImage(canvas, 0, 0);
      canvas.width = 0;
      const png = output.toDataURL("image/png");
      output.width = 0;
      return png;
    }
    throw Error("한 장의 이미지로 저장하기에는 문항이 너무 큽니다.");
  } finally {
    canvas.width = 0;
  }
}

async function renderPng(prompt, number = 1) {
  const doc = window.top.document;
  const host = doc.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;right:100%;top:0;pointer-events:none";
  host.style.width = pageWidth + "px";
  const style = doc.createElement("style");
  style.textContent = koreanCss + mathCss + exportCss;
  const sheet = doc.createElement("div");
  sheet.className = "archive-png";
  host.append(style, sheet);
  doc.body.append(host);
  const root = createRoot(sheet);
  try {
    flushSync(() => root.render(<QuestionPaper prompt={prompt} number={number} />));
    // Trigger layout before waiting so KaTeX fonts are included in the load.
    sheet.getBoundingClientRect();
    await doc.fonts.ready;
    const wideElements = sheet.querySelectorAll(".katex-display > .katex, .qp-table");
    const longest = Array.from(wideElements).reduce((w, node) => Math.max(w, node.scrollWidth), 0);
    host.style.width = Math.max(pageWidth, longest + 2 * inset) + "px";
    const width = sheet.scrollWidth;
    const height = sheet.scrollHeight;
    return await paintSheet(sheet, width, height);
  } finally {
    root.unmount();
    host.remove();
  }
}

export async function saveArchiveImage(owner, question) {
  const { id, subject, topic, prompt } = question;
  const png = await renderPng(prompt);
  if (!png.startsWith("data:image/png;base64,")) throw Error("문항 이미지를 만들지 못했습니다.");
  const response = await fetch("/__lean/archive-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ owner, id, subject, topic, png }),
  });
  if (response.status !== 200 || (await response.json()).saved !== true) {
    throw Error("문항 이미지를 저장하지 못했습니다.");
  }
}

export async function reviewImageFile(prompt, number) {
  const png = await renderPng(prompt, number);
  if (!png.startsWith("data:image/png;base64,")) throw Error("문항 이미지를 만들지 못했습니다.");
  const blob = await (await fetch(png)).blob();
  return new File([blob], `Lean-${number}.png`, { type: "image/png" });
}

export async function downloadArchiveImage(question, number = 1) {
  const png = await renderPng(question.prompt, number);
  if (!png.startsWith("data:image/png;base64,")) throw Error("문항 이미지를 만들지 못했습니다.");
  const link = document.createElement("a");
  link.href = png;
  link.download = `Lean-${question.id}.png`;
  document.body.append(link);
  link.click();
  link.remove();
}
