import React, { useState, useRef, useEffect } from "react";
import { validDate, validateDraft } from "./records";
import MultiDateCalendar, { dayTitle } from "./MultiDateCalendar";
import { RECORD_COLORS, recordColor } from "./recordColors";
import { usePendingSubmission } from "./useEditorSession.js";
export default function RecordEditor({
  record,
  type,
  date,
  onSave,
  onDelete,
  onCancel,
}) {
  const [draft, setDraft] = useState(() =>
    record
      ? { ...record }
      : {
          type,
          title: "",
          date,
          subject: "",
          ...(type === "task" ? { dueDate: null } : { time: null }),
        },
  );
  const task = type === "task",
    optional = task ? "dueDate" : "time",
    label = task ? "마감일" : "시간";
  const [expanded, setExpanded] = useState(Boolean(draft[optional]));
  const [dates, setDates] = useState(null);
  const [picking, setPicking] = useState(false);
  const dateField = task ? "dueDate" : "date";
  const pickerButton = useRef(null);
  const [errors, setErrors] = useState({}),
    [failure, setFailure] = useState(""),
    [confirming, setConfirming] = useState(false);
  const { pending, isPending, run } = usePendingSubmission();
  const titleRef = useRef(null);
  const confirmCancelRef = useRef(null),
    deleteRef = useRef(null),
    wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) confirmCancelRef.current?.focus();
    else if (wasConfirming.current) deleteRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  const set = (key, value) => {
    if (isPending()) return;
    setDraft((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
    setFailure("");
  };
  const heading = `${task ? "할 일" : "일정"} ${record ? "수정" : "추가"}`;
  function changeDates(next) {
    if (isPending()) return;
    setDates(next);
    setFailure("");
    setErrors(previous => ({...previous,[dateField]:undefined}));
  }
  function openPicker() {
    const day = draft[dateField];
    changeDates(dates ?? (validDate(day) ? [day] : []));
    setPicking(true);
  }
  function closePicker() {
    if (isPending()) return;
    if (dates.length<2) {
      set(dateField, dates[0] ?? (task ? null : ""));
      setDates(null);
    }
    setPicking(false);
    requestAnimationFrame(()=>pickerButton.current?.focus({preventScroll:true}));
  }
  function dateControl() {
    return <div className="record-date-control">
      {dates === null ? (
        <input id={"record-"+dateField} type="date" required={!task}
          value={draft[dateField] || ""} disabled={!!pending}
          aria-invalid={Boolean(errors[dateField])}
          aria-describedby={errors[dateField] ? "error-"+dateField : undefined}
          onChange={e=>set(dateField,e.target.value)} />
      ) : (
        <div className="selected-days" role="group" aria-label={task?"선택한 마감일":"선택한 날짜"}>
          {!dates.length && <span>날짜를 선택해 주세요.</span>}
          {dates.map(day=><button type="button" key={day} aria-label={day+" 선택 해제"}
            disabled={!!pending} onClick={()=>{
              const next = dates.filter(d=>d!==day);
              changeDates(next);
              if (!next.length) setPicking(true);
            }}>
            {day.slice(0,4)!==date.slice(0,4) && day.slice(0,4)+"년 "}{dayTitle(day)}
            <span aria-hidden="true">×</span>
          </button>)}
        </div>
      )}
      {!record && !picking && <button type="button" ref={pickerButton} className="pick-dates"
        aria-label="여러 날짜 선택"
        id={dates!==null ? "record-"+dateField : undefined}
        disabled={!!pending} onClick={openPicker}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" fill="none"><rect x="3" y="5" width="18" height="16" rx="3"/>
          <path d="M7 3v4m10-4v4M3 10h18M7 15l3 3 6-5"/></svg>
        여러 날짜 선택
      </button>}
    </div>;
  }
  function submit(e) {
    e.preventDefault();
    if (isPending() || confirming) return;
    if (dates && !dates.length) return;
    const entry = dates ? {...draft,[dateField]:dates[0]} : draft;
    const invalid = validateDraft(entry);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      document.getElementById(`record-${Object.keys(invalid)[0]}`)?.focus();
      return;
    }
    setFailure("");
    void run(true, () => onSave(entry, dates), () => {
      setFailure("저장하지 못했어요. 다시 시도해 주세요.");
    });
  }
  function remove() {
    if (isPending()) return;
    setFailure("");
    void run(true, () => onDelete(record.id), () => {
      setFailure("삭제하지 못했어요. 다시 시도해 주세요.");
    });
  }
  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-heading"
      className={"record-editor" + (picking ? " with-dates" : "")}
      onKeyDown={e=>{
        if (picking && e.key==="Escape") {
          e.preventDefault();
          e.stopPropagation();
          closePicker();
        }
      }}
    >
      <h2 id="editor-heading">{heading}</h2>
      <form noValidate onSubmit={submit}>
        <div className="field">
          <label htmlFor="record-title">제목</label>
          <input
            data-autofocus
            id="record-title"
            ref={titleRef}
            value={draft.title}
            required
            disabled={!!pending}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? "error-title" : undefined}
            onChange={(e) => set("title", e.target.value)}
          />
          {errors.title && (
            <p id="error-title" className="field-error">
              {errors.title}
            </p>
          )}
        </div>
        {!task && (
          <div className="field">
            <label htmlFor="record-date">날짜</label>
            {dateControl()}
            {errors.date && (
              <p id="error-date" className="field-error">
                {errors.date}
              </p>
            )}
          </div>
        )}
        <div className="optional-field">
          {expanded ? (
            <>
              <div className="optional-heading">
                <label htmlFor={`record-${optional}`}>{label}</label>
                {!(task && picking) && <button
                  type="button"
                  disabled={!!pending}
                  onClick={() => setExpanded(false)}
                >
                  접기
                </button>}
              </div>
              {task ? dateControl() : <input
                id={`record-${optional}`}
                type="time"
                value={draft[optional] || ""}
                disabled={!!pending}
                aria-invalid={Boolean(errors[optional])}
                aria-describedby={
                  errors[optional] ? `error-${optional}` : undefined
                }
                onChange={(e) => set(optional, e.target.value)}
              />}
              {!(task && picking) &&
                <button
                  className="remove-value"
                  type="button"
                  disabled={!!pending}
                  onClick={() => {
                    if (task) { setDates(null); setPicking(false); }
                    set(optional, null);
                  }}
                >
                  {label} 제거
                </button>
              }
            </>
          ) : (
            <div className="optional-summary">
              <button
                type="button"
                disabled={!!pending}
                onClick={() => setExpanded(true)}
              >
                {label} {draft[optional] || (task && dates?.length) ? "펼치기" : "추가"}
              </button>
              {task && dates?.length ? <span>{dates.length}일 선택</span> :
                draft[optional] && <span>{draft[optional]}</span>}
            </div>
          )}
          {errors[optional] && (
            <p id={`error-${optional}`} className="field-error">
              {errors[optional]}
            </p>
          )}
        </div>
        <div className="field color-field">
          <label htmlFor="record-color">색상 (선택)</label>
          <select
            id="record-color"
            value={recordColor(draft.color) ?? ""}
            disabled={!!pending}
            onChange={(e) => set("color", e.target.value || null)}
          >
            <option value="">기본</option>
            {RECORD_COLORS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
        {failure && (
          <p className="field-error" role="alert">
            {failure}
          </p>
        )}
        {confirming ? (
          <div className="delete-confirm">
            <p>‘{record.title}’을 삭제할까요?</p>
            <div>
              <button
                ref={confirmCancelRef}
                type="button"
                disabled={!!pending}
                onClick={() => setConfirming(false)}
              >
                취소
              </button>
              <button
                className="danger"
                type="button"
                disabled={!!pending}
                onClick={remove}
              >
                삭제
              </button>
            </div>
          </div>
        ) : (
          <div className="editor-actions">
            <div>
              {record && (
                <button
                  className="delete-link"
                  ref={deleteRef}
                  type="button"
                  disabled={!!pending}
                  onClick={() => setConfirming(true)}
                >
                  삭제
                </button>
              )}
            </div>
            <div>
              <button type="button" onClick={onCancel}>
                취소
              </button>
              <button className="primary" type="submit" disabled={!!pending || dates?.length===0}>
                {dates?.length>1 ? dates.length+"개 저장" : "저장"}
              </button>
            </div>
          </div>
        )}
      </form>
      {picking && <MultiDateCalendar initialDay={date} selected={dates} onChange={changeDates}
        onDone={closePicker} disabled={!!pending} />}
    </section>
  );
}
