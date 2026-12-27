import { questionTitle, textbookFolder } from "./questionTitle";
import React, { useEffect, useMemo, useState } from "react";

export const folderCss = `
.archive-folders{min-width:0;color:#30455e;font-size:14px}
.archive-folders .af-row{display:flex;align-items:center;border-radius:7px;margin:2px 0}
.archive-folders .af-row:hover{background:#f1f5fa}
.archive-folders .af-row:has([aria-current=true]){background:#e2edff;color:#174980}
.archive-folders button{display:flex;align-items:center;gap:7px;min-width:0;min-height:34px;flex:1;text-align:left;padding:4px 8px 4px 2px;background:transparent;border:0;font-weight:500;color:inherit}
.archive-folders button[aria-current=true]{font-weight:700}
.archive-folders .af-toggle{flex:0 0 28px;justify-content:center;padding:0}
.archive-folders .af-toggle[aria-expanded=true] svg{transform:rotate(90deg)}
.archive-folders svg,.archive-folders small{flex:none}
.archive-folders span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.archive-folders small{font-size:12px;color:#576f8c;font-variant-numeric:tabular-nums}
.archive-folders .af-children{margin-left:14px;padding-left:5px;border-left:1px solid #dce4ee}
.archive-folders .af-root button{padding-left:8px;font-weight:700}
.archive-folders .af-leaf button{padding:6px 4px 6px 10px;font-size:13px;align-items:baseline}
.archive-folders .af-leaf span{white-space:normal;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
@media(pointer:coarse){.archive-folders button{min-height:44px}.archive-folders .af-toggle{flex-basis:36px}}
`;

function FolderIcon({ open }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="#ffe2a3"
      stroke="#a36c16" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 19V5a1 1 0 0 1 1-1h6l2 3h9a1 1 0 0 1 1 1v11H2Z" />
      {open && <path d="M2 19l3-9h18l-3 9Z" fill="#fff0c9" />}
    </svg>
  );
}

export const entireLibrary = { subject: null, textbook: null, topic: null, id: null };

export default function ArchiveFolders({ questions, selection = entireLibrary, onSelect }) {
  const { subject, textbook, topic, id } = selection;
  const groups = useMemo(() => {
    const tree = new Map();
    for (const q of questions) {
      if (!tree.has(q.subject)) tree.set(q.subject, { count: 0, books: new Map() });
      const group = tree.get(q.subject);
      group.count++;
      const name = textbookFolder(q);
      if (!group.books.has(name)) group.books.set(name, { count: 0, topics: new Map() });
      const book = group.books.get(name);
      book.count++;
      if (!book.topics.has(q.topic)) book.topics.set(q.topic, []);
      book.topics.get(q.topic).push(q);
    }
    return tree;
  }, [questions]);
  const [expanded, setExpanded] = useState(new Set());
  useEffect(() => {
    if (subject === null) return;
    setExpanded((prev) => {
      const next = new Set(prev).add(JSON.stringify([subject]));
      if (textbook !== null) next.add(JSON.stringify([subject, textbook]));
      if (topic !== null) next.add(JSON.stringify([subject, textbook, topic]));
      return next;
    });
  }, [subject, textbook, topic, id]);

  function branch(path, count, children) {
    const key = JSON.stringify(path);
    const name = path[path.length - 1];
    const [s, book = null, t = null] = path;
    const open = expanded.has(key);
    function expand(value) {
      setExpanded((prev) => {
        const next = new Set(prev);
        if (value) next.add(key);
        else next.delete(key);
        return next;
      });
    }
    return (
      <div key={key}>
        <div className="af-row">
          <button type="button" className="af-toggle" aria-expanded={open}
            aria-label={name + (open ? " 접기" : " 펼치기")} onClick={() => expand(!open)}>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
          <button type="button" title={name} aria-current={s === subject && book === textbook && t === topic && id === null}
            onClick={() => { expand(true); onSelect({ subject: s, textbook: book, topic: t, id: null }); }}>
            <FolderIcon open={open} /><span>{name}</span><small>{count}</small>
          </button>
        </div>
        {open && <div className="af-children">{children()}</div>}
      </div>
    );
  }

  return (
    <div className="archive-folders" role="group" aria-label="문항 폴더">
      <div className="af-row af-root">
        <button type="button" aria-current={subject === null} onClick={() => onSelect(entireLibrary)}>
          <FolderIcon open /><span>전체 문항</span><small>{questions.length}</small>
        </button>
      </div>
      {[...groups].map(([s, group]) => branch([s], group.count, () =>
        [...group.books].sort(([a], [b]) => a.localeCompare(b, "ko", { numeric: true }))
          .map(([name, book]) => branch([s, name], book.count, () =>
            [...book.topics].map(([t, items]) => branch([s, name, t], items.length, () =>
              items.map((q, index) => (
                <div className="af-row af-leaf" key={q.id}>
                  <button type="button" aria-current={q.id === id} title={questionTitle(q)}
                    onClick={() => onSelect({ subject: s, textbook: name, topic: t, id: q.id })}>
                    <small>{index + 1}.</small><span>{questionTitle(q)}</span>
                  </button>
                </div>
              ))
            ))
          ))
      ))}
    </div>
  );
}
