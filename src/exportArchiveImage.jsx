import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { toPng } from "html-to-image";
import mathCss from "katex/dist/katex.min.css?inline";
import QuestionPaper, { paperCss } from "./QuestionPaper";

async function renderPng(prompt, number = 1) {
  const doc = window.top.document;
  const host = doc.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;right:100%;top:0;width:960px;pointer-events:none";
  const style = doc.createElement("style");
  style.textContent = mathCss + paperCss + `
    .archive-png .lean-paper{box-sizing:border-box;font-size:24px;padding:44px 52px}
    .archive-png .qp-display,.archive-png .qp-table-scroll{overflow:visible}
  `;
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
    const formulas = sheet.querySelectorAll(".katex-display > .katex, .qp-table");
    const longest = Array.from(formulas).reduce((w, node) => Math.max(w, node.scrollWidth), 0);
    host.style.width = Math.max(960, longest + 104) + "px";
    const width = sheet.scrollWidth;
    const height = sheet.scrollHeight;
    const pixelRatio = Math.min(2, 8192 / Math.max(width, height),
      Math.sqrt(12000000 / (width * height)));
    if (pixelRatio < 0.75) throw Error("한 장의 이미지로 저장하기에는 문항이 너무 큽니다.");
    return await toPng(sheet, {
      width, height, pixelRatio, backgroundColor: "#fff", preferredFontFormat: "woff2",
      filter: (node) => !node.classList?.contains("katex-mathml"),
    });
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
