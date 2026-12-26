import React, { useEffect, useRef, useState } from "react";

export const feedbackCss = `
.scan-feedback{margin:12px 0;font-size:14px;color:#213c61}
.scan-feedback summary{cursor:pointer;padding:8px 0;font-weight:600}
.scan-feedback summary small{margin-left:10px;color:#466286;font-weight:400}
.scan-feedback .feedback-line{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:6px 0}
.scan-feedback button{padding:7px 11px;font-size:inherit;border-radius:9px}
.scan-feedback button[aria-pressed=true]{background:#e7effb;color:#213c61;border-color:#426999}
.scan-feedback .feedback-item{border-top:1px solid #e1e8f0;padding:4px 0}
.scan-feedback time{font-variant-numeric:tabular-nums}
@media print{.scan-feedback{display:none}}
`;

const labels = {
  omission: "누락",
  addition: "불필요한 추가",
  recognition: "오인식",
  order: "순서 오류",
  layout: "배치 오류",
};
const pageSize = 5;
const describe = (types) =>
  types.length ? types.map((type) => labels[type]).join(" · ") : "정확함";

function Editor({ saved, submit, retry = false }) {
  const [draft, setDraft] = useState(saved);
  const pending = useRef(null);
  const selected = draft ?? [];

  useEffect(() => () => pending.current?.flush(), []);

  function select(next, immediate = false) {
    clearTimeout(pending.current?.timer);
    pending.current = null;
    setDraft(next);
    const same = next === null || saved === null
      ? next === saved
      : next.length === saved.length && saved.every((type) => next.includes(type));
    if (same) return;
    if (immediate) {
      submit(next);
      return;
    }
    const flush = () => {
      clearTimeout(pending.current?.timer);
      pending.current = null;
      submit(next);
    };
    pending.current = { timer: setTimeout(flush, 400), flush };
  }

  return (
    <>
      <div className="feedback-line" role="group" aria-label={retry ? "추출 수정 의견" : "추출 평가"}>
        <button type="button" aria-pressed={draft !== null && !selected.length}
          onClick={() => select([])}>정확함</button>
        {Object.entries(labels).map(([type, label]) => {
          const pressed = selected.includes(type);
          return (
            <button key={type} type="button" aria-pressed={pressed} onClick={() => {
              const next = pressed ? selected.filter((v) => v !== type) : [...selected, type];
              select(next.length ? next : null);
            }}>{label}</button>
          );
        })}
      </div>
      {saved !== null && <div className="feedback-line">
        <button type="button" onClick={() => select(null, true)}>철회</button>
      </div>}
    </>
  );
}

function FeedbackPanel({ client, owner, extractionId, run, onCorrection }) {
  const history = useRef(null);
  const [current, setCurrent] = useState(null);
  const [result, setResult] = useState(null);
  const table = () => client.from("lean_scan_feedback");

  async function load(page) {
    const offset = page * pageSize;
    const { data, error } = await table()
      .select("extraction_id,types,created_at")
      .eq("owner_id", owner)
      .order("created_at", { ascending: false })
      .order("extraction_id", { ascending: false })
      .range(offset, offset + pageSize);
    if (error) throw error;
    if (!data.length && page > 0) return load(page - 1);
    const match = data.find((row) => row.extraction_id === extractionId);
    if (match) setCurrent(match.types);
    setResult({ page, rows: data.slice(0, pageSize), more: data.length > pageSize });
  }

  function submit(id, types, retry = false) {
    run(async () => {
      const { error } = types === null
        ? await table().delete().eq("owner_id", owner).eq("extraction_id", id)
        : await table().upsert(
          { owner_id: owner, extraction_id: id, types },
          { onConflict: "owner_id,extraction_id" },
        );
      if (error) throw error;
      if (id === extractionId) setCurrent(types);
      if (retry && types?.length) onCorrection?.(id, types);
      if (history.current?.open) {
        setResult(null);
        await load(id === extractionId && current === null ? 0 : result?.page ?? 0);
      }
    });
  }

  return (
    <div className="scan-feedback">
      {extractionId && (
        <details>
          <summary>추출 평가{current && <small>{describe(current)}</small>}</summary>
          <Editor key={JSON.stringify(current)} saved={current} retry={!!onCorrection}
            submit={(types) => submit(extractionId, types, true)} />
        </details>
      )}
      <details ref={history} onToggle={(e) => {
        if (e.target !== e.currentTarget || !e.currentTarget.open) return;
        setResult(null);
        run(() => load(0));
      }}>
        <summary>지난 평가</summary>
        {result && !result.rows.length && <small>평가 없음</small>}
        {result?.rows.map(({ extraction_id: id, types, created_at: date }) => (
          <details className="feedback-item" key={id}>
            <summary>
              <time dateTime={date}>{new Date(date).toLocaleString("ko-KR")}</time>
              <small>{describe(types)}</small>
            </summary>
            <Editor saved={types} submit={(next) => submit(id, next)} />
          </details>
        ))}
        {result && (result.page > 0 || result.more) && (
          <div className="feedback-line">
            <button type="button" disabled={!result.page}
              onClick={() => run(() => load(result.page - 1))}>이전</button>
            <span>{result.page + 1}</span>
            <button type="button" disabled={!result.more}
              onClick={() => run(() => load(result.page + 1))}>다음</button>
          </div>
        )}
      </details>
    </div>
  );
}

export default function ScanFeedback(props) {
  return <FeedbackPanel key={JSON.stringify([props.owner, props.extractionId])} {...props} />;
}
