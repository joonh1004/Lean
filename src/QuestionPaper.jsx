import React, { useLayoutEffect, useRef } from "react";
import katex from "katex";

export const paperCss = `
.lean-paper{min-width:0;background:#fff;color:#171f2b;padding:20px 14px;
  font:clamp(17px,1.6vw,20px)/1.95 Batang,"Times New Roman",serif;
  letter-spacing:0;word-break:keep-all;overflow-wrap:anywhere}
.lean-paper .qp-no{display:block;margin-bottom:1em;font-size:1.15em}
.lean-paper .qp-line{white-space:pre-wrap;min-height:1em}
.lean-paper .qp-box{border:1px solid currentColor;padding:.65em 1em;margin:1em 0}
.lean-paper .qp-options{display:flex;flex-wrap:wrap;gap:.4em 1.5em;margin-top:1.15em}
.lean-paper .qp-option{display:flex;align-items:baseline;gap:.4em;min-width:0}
.lean-paper .qp-option>div{min-width:0}
.lean-paper .katex{font-size:1.08em;white-space:normal}
.lean-paper .qp-display{display:block;overflow-x:auto;max-width:100%}
.lean-paper .katex-display{margin:.4em 0}
@media(max-width:520px){.lean-paper{padding:12px 0}}
@media print{.lean-paper{font-size:12pt;color:black;padding:0}
  .lean-paper .qp-box,.lean-paper .qp-option{break-inside:avoid}
  .lean-paper .qp-display{overflow:visible;white-space:normal}}
`;

function MathPart({ source, display = false }) {
  const node = useRef(null);
  useLayoutEffect(() => {
    const target = node.current;
    try {
      katex.render(source, target, {
        displayMode: display, trust: false, strict: "ignore",
        throwOnError: true, maxExpand: 150, maxSize: 10,
      });
    } catch {
      target.textContent = source;
    }
  }, [source, display]);
  return <span className={display ? "qp-display" : undefined} ref={node} />;
}

// Leave ordinary words and punctuation in the printed text font.
const plainMath = /[a-zA-Z0-9α-ω√(−-][a-zA-Z0-9α-ω√²³⁴⁵⁶⁷⁸⁹⁰₀-₉ₙ₊ˣ'′()^_{}=+*×÷−/≤≥≠<>. -]*/g;
function plain(text) {
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(plainMath)) {
    const raw = match[0].trimEnd().replace(/[.]+$/, "");
    if (!/[a-zA-Zα-ω√^_=+×÷≤≥≠<>]/.test(raw) ||
        /[A-Za-z]{2,}/.test(raw.replace(/\b(sin|cos|tan|log|ln|lim|sqrt)/g, ""))) continue;
    const source = raw.replace(/−/g, "-").replace(/′/g, "'")
      .replace(/(sin|cos|tan|log|ln|lim|sqrt)(?![A-Za-z])/g, "\\$& ")
      .replace(/([_^])(-?\d{2,}|-\d)/g, "$1{$2}")
      .replace(/√/g, "\\sqrt ");
    parts.push(text.slice(start, match.index), <MathPart key={match.index} source={source} />);
    start = match.index + raw.length;
  }
  return [...parts, text.slice(start)];
}

function Line({ text }) {
  const pieces = text.split(/(\[(?:그림 )?확인\]|\$\$.*?\$\$|\$[^$]+\$|\\\(.*?\\\)|\\\[.*?\\\])/g);
  return <div className="qp-line">{pieces.map((piece, i) => {
    if (i % 2 === 0) return <React.Fragment key={i}>{plain(piece)}</React.Fragment>;
    if (piece.startsWith("[")) return <mark key={i}>{piece}</mark>;
    const width = /^\$[^$]/.test(piece) ? 1 : 2;
    return <MathPart key={i} source={piece.slice(width, -width)}
      display={piece.startsWith("$$") || piece.startsWith("\\[")} />;
  })}</div>;
}

export default function QuestionPaper({ prompt, number = 1 }) {
  const text = String(prompt ?? "").replace(/\r\n?/g, "\n").trim()
    .replace(/^(?:문제\s*)?\d{1,3}[.)]\s+/, "")
    .replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]/g, part => part.replace(/\n/g, " "));
  const [stem, ...choices] = text.split(/(?=[①②③④⑤])/);
  const groups = [];
  for (const line of stem.trim().split(/\n|[ \t]+(?=\([가나다라마]\)\s)/)) {
    const condition = /^\([가나다라마]\)/.test(line.trimStart());
    if (condition && groups.at(-1)?.condition) groups.at(-1).lines.push(line);
    else groups.push({ condition, lines: [line] });
  }
  return <div className="lean-paper">
    <strong className="qp-no">{String(number).padStart(2, "0")}.</strong>
    {groups.map(({ condition, lines }, i) => (
      <div className={condition ? "qp-box" : undefined} key={i}>
        {lines.map((line, j) => <Line key={j} text={line} />)}
      </div>
    ))}
    {!!choices.length && <div className="qp-options">
      {choices.map((choice, i) => <div key={i} className="qp-option">
        <span>{choice[0]}</span>
        <div>{choice.slice(1).trim().split("\n").map((line, j) =>
          <Line key={j} text={line} />)}</div>
      </div>)}
    </div>}
  </div>;
}
