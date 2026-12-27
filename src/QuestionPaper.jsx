import ExamFigure, {validFigure} from "./ExamFigure";
import React, { useLayoutEffect, useRef } from "react";
import katex from "katex";

export const paperCss = `
.lean-paper{min-width:0;background:#fff;color:#171f2b;padding:20px 14px;
  font:clamp(17px,1.6vw,20px)/1.95 Batang,"Times New Roman",serif;
  letter-spacing:0;word-break:keep-all;overflow-wrap:anywhere}
.lean-paper .qp-no{display:block;margin-bottom:1em;font-size:1.15em}
.lean-paper .qp-line{white-space:pre-wrap;min-height:1em}
.lean-paper .qp-box{border:1px solid currentColor;padding:.65em 1em;margin:1em 0}
.lean-paper .qp-table-scroll{max-width:100%;overflow-x:auto;margin:1em 0}
.lean-paper .qp-table{margin:auto;border-collapse:collapse;line-height:1.5;text-align:center}
.lean-paper .qp-table th,.lean-paper .qp-table td{padding:.4em .8em;border:1px solid #8b98a7}
.lean-paper .qp-table th{font-weight:400}
.lean-paper .qp-table .diagonal{position:relative;min-width:6em;height:3.2em;padding:0;background:linear-gradient(to top right,transparent 49.4%,#77818b 50%,transparent 50.6%)}
.diagonal>span{position:absolute;font-size:.9em}
.diagonal>span:first-child{left:.5em;bottom:.12em}
.diagonal>span+span{right:.5em;top:.12em}
.lean-paper .qp-rule{border:1px solid #555;border-radius:.45em;margin:.9em 0;padding:.6em .85em;break-inside:avoid}
.lean-paper .qp-no{color:#159ac1;font-family:Arial,sans-serif}
.lean-paper svg{break-inside:avoid}
.lean-paper .qp-options{display:flex;flex-wrap:wrap;gap:.4em 1.5em;margin-top:1.15em}
.lean-paper .qp-option{display:flex;align-items:baseline;gap:.4em;min-width:0}
.lean-paper .qp-option>div{min-width:0}
.lean-paper .katex{font-size:1.08em;white-space:normal}
.lean-paper .qp-display{display:block;overflow-x:auto;max-width:100%}
.lean-paper .katex-display{margin:.4em 0}
@media(max-width:520px){.lean-paper{padding:12px 0}}
@media print{.lean-paper{font-size:12pt;color:black;padding:0}
  .lean-paper .qp-box,.lean-paper .qp-option,.lean-paper .qp-table tr{break-inside:avoid}
  .lean-paper .qp-table-scroll{overflow:visible}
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

export function Line({ text }) {
  const pieces = text.split(/(\[(?:그림 )?확인\]|\$\$.*?\$\$|\$[^$]+\$|\\\(.*?\\\)|\\\[.*?\\\])/g);
  return <div className="qp-line">{pieces.map((piece, i) => {
    if (i % 2 === 0) return <React.Fragment key={i}>{plain(piece)}</React.Fragment>;
    if (piece.startsWith("[")) return <mark key={i}>{piece}</mark>;
    const width = /^\$[^$]/.test(piece) ? 1 : 2;
    return <MathPart key={i} source={piece.slice(width, -width)}
      display={piece.startsWith("$$") || piece.startsWith("\\[")} />;
  })}</div>;
}

function pipeCells(line) {
  const source = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  // Pipes escaped by Markdown and pipes in delimited math stay in their cell.
  const parts = source.match(/\\\||\$\$.*?\$\$|\$[^$]+\$|\\\(.*?\\\)|\\\[.*?\\\]|[\s\S]/g) ?? [];
  const cells = [""];
  for (const part of parts) {
    if (part === "|") cells.push("");
    else cells[cells.length - 1] += part === "\\|" ? "|" : part;
  }
  return cells.map(cell => cell.trim());
}

function collectTables(text) {
  const rows = text.split("\n");
  const tables = new Map();
  for (let index = 0; index < rows.length - 1; index++) {
    const header = pipeCells(rows[index]);
    const divider = pipeCells(rows[index + 1]);
    if (header.length < 2 || header.length !== divider.length ||
        !divider.every(cell => /^:?-{3,}:?$/.test(cell))) continue;
    const body = [];
    let end = index + 2;
    while (end < rows.length) {
      const cells = pipeCells(rows[end]);
      if (cells.length !== header.length) break;
      body.push(cells);
      end++;
    }
    let marker = `\uE000table-${tables.size}\uE001`;
    while (text.includes(marker)) marker += "\uE001";
    tables.set(marker, { header, body });
    rows.splice(index, end - index, marker);
  }
  return { text: rows.join("\n"), tables };
}

function Heading({cell,first}) {
  const parts=cell.split(/\s+\/\s+/);
  if(first && parts.length===2 && parts.every(t=>t.length<=6 && !t.includes("$")))
    return <th scope="col" className="diagonal"><span>{parts[0]}</span><span>{parts[1]}</span></th>;
  return <th scope="col"><Line text={cell}/></th>;
}

export function readFigure(line) {
  try {
    const figure=JSON.parse(line.trim().slice(7).trim());
    return validFigure(figure)?figure:null;
  } catch { return null; }
}

function PaperTable({ table }) {
  return <div className="qp-table-scroll">
    <table className="qp-table">
      <thead><tr>{table.header.map((cell, i) => <Heading key={i} first={i===0} cell={cell}/>)}</tr></thead>
      <tbody>{table.body.map((row, i) => <tr key={i}>
        {row.map((cell, j) => <td key={j}><Line text={cell} /></td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

// Older scans prefix each condition with @box, sometimes with blank lines.
function groupLines(stem) {
  const marker = /^[(（][가나다라마바사아자차카타파하][)）]/u;
  const groups = [];
  for (const row of stem.trim().split("\n")) {
    const normalized = row.replace(/@box[ \t]+(?=[(（][가나다라마바사아자차카타파하][)）])/gu, "");
    const parts = normalized.trimStart().startsWith("@")
      ? [row]
      : normalized.split(/[ \t]+(?=[(（][가나다라마바사아자차카타파하][)）](?=\s|\$))/u);
    for (const part of parts) {
      const line = part.trim();
      const condition = marker.test(line);
      const previous = groups.at(-1);
      if (!line && previous?.condition) continue;
      const content = condition ? line : part;
      if (condition && previous?.condition) previous.lines.push(content);
      else groups.push({ condition, lines: [content] });
    }
  }
  return groups;
}

export default function QuestionPaper({ prompt, number = 1 }) {
  const text = String(prompt ?? "").replace(/\r\n?/g, "\n").trim()
    .replace(/^(?:문제\s*)?\d{1,3}[.)]\s+/, "")
    .replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]/g, part => part.replace(/\n/g, " "));
  const { text: content, tables } = collectTables(text);
  const [stem, ...choices] = content.split(/(?=[①②③④⑤])/);
  const renderLine = (line, key) => {
    const trimmed=line.trim();
    if(trimmed.startsWith("@figure"))return <ExamFigure key={key} figure={readFigure(trimmed)}/>;
    if(trimmed.startsWith("@box "))return <div key={key} className="qp-rule"><Line text={trimmed.slice(5)}/></div>;
    return tables.has(line.trim())
    ? <PaperTable key={key} table={tables.get(line.trim())} />
    : <Line key={key} text={line} />;
  };
  const groups = groupLines(stem);
  return <div className="lean-paper">
    <strong className="qp-no">{number}.</strong>
    {groups.map(({ condition, lines }, i) => (
      <div className={condition ? "qp-box" : undefined} key={i}>
        {lines.map(renderLine)}
      </div>
    ))}
    {!!choices.length && <div className="qp-options">
      {choices.map((choice, i) => <div key={i} className="qp-option">
        <span>{choice[0]}</span>
        <div>{choice.slice(1).trim().split("\n").map(renderLine)}</div>
      </div>)}
    </div>}
  </div>;
}
