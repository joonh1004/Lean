import Archive from "./Archive.jsx";
import { memberName } from "./workspaceStorage.js";
import WorkspaceNav from "./WorkspaceNav.jsx";
import { splitLesson } from "./studyCatalog.js";
import StudySchedule, { getScheduleSummary } from "./StudySchedule";
import QuoteLibrary from "./QuoteLibrary";
import WorkspaceDashboard from "./WorkspaceDashboard";
import React, { useState, useRef, useEffect } from "react";
import { dateKey, monthDays } from "./calendar";
import { recordColor } from "./recordColors";
import { localWrite, workspaceStorage } from "./workspaceStorage.js";
import {
  createRecord,
  updateRecord,
  deleteRecord,
  RECORDS_KEY,
  loadRecords,
  saveRecords,
} from "./records";
import RecordEditor from "./RecordEditor";
import Repository from "./Repository.jsx";
import RelationChoices from "./RelationChoices";
import { linkResource, unlinkResource } from "./repository";
import { useEditorSession } from "./useEditorSession.js";
import "./editor.css";
function TodayFocus({ today, reviewCount, reviewTopic, openReview, openSchedule }) {
  const [clock, tick] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const { now, upcoming } = React.useMemo(() => getScheduleSummary(clock), [clock]);
  const lesson = now?.value ? now : upcoming;
  return (
    <section className="day-focus">
      <div>
        <h2>{lesson && lesson === now ? "진행 중인 수업" : "다음 수업"}</h2>
        <strong>{lesson ? splitLesson(lesson.value)[0] : "수업 없음"}</strong>
        {lesson && <p>
          {lesson.date !== today && lesson.date.slice(5).replace("-", "/") + " · "}
          {lesson.r.name}　{lesson.r.start} – {lesson.r.end}
        </p>}
      </div>
      <div className="day-glass">
        <h2>{openReview ? "오늘의 복습" : "주간 시간표"}</h2>
        {openReview && reviewCount != null && <p>남은 문항 {reviewCount}개{reviewTopic && " · " + reviewTopic}</p>}
        <button onClick={openReview || openSchedule}>
          {openReview ? "복습 열기" : "시간표 열기"}<span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}

export default function Workspace({ client, owner, isAdmin, sampleTasks, sampleEvents, problemSave }) {
  const [reviewCount, setReviewCount] = useState(null);
  const [reviewTopic, setReviewTopic] = useState("");
  const [reviewRequest, setReviewRequest] = useState(0);
  const sampleView = isAdmin &&
    new URLSearchParams(location.search).get("view") === "calendar-sample";
  const [view, setView] = useState(sampleView ? "calendar" : "today"),
    [mode, setMode] = useState("할 일");
  const [month, setMonth] = useState(() =>
    sampleView
      ? new Date(2026, 7, 1)
      : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [selected, setSelected] = useState(
    sampleView ? null : dateKey(new Date()),
  );
  async function read() {
    try {
      const timestamp = "2026-08-01T00:00:00.000Z";
      const seed = {
        version: 1,
        records: [
          ...(isAdmin ? sampleTasks : []).map(({ due, ...t }) => ({
            ...createRecord(
              {
                type: "task",
                title: t.title,
                date: t.date,
                subject: t.subject,
                dueDate: due ? t.date : null,
              },
              t.id,
              timestamp,
            ),
            done: t.done,
            isSample: true,
          })),
          ...(isAdmin ? sampleEvents : []).map((e) => ({
            ...createRecord({ type: "event", ...e }, e.id, timestamp),
            isSample: true,
          })),
        ],
      };
      const store = await localWrite(() => loadRecords(workspaceStorage, seed));
      setData({ store, error: "" });
    } catch {
      setData({
        store: null,
        error:
          "기록을 읽거나 저장하지 못했어요. 기존 데이터는 변경하지 않았어요.",
      });
    }
  }
  const [picker, setPicker, closePicker] = useEditorSession();
  const [resourceSelection, setResourceSelection] = useState(null);
  const [data, setData] = useState({ store: null, error: "" }),
    [detail, setDetail] = useState(false),
    [editor, setEditor] = useState(null);
  const opener = useRef(null),
    returnItem = useRef(null),
    dialogRoot = useRef(null),
    heading = useRef(null);
  const records = data.store?.records || [],
    tasks = records.filter((r) => r.type === "task"),
    events = records.filter((r) => r.type === "event");
  const relationOwner = picker &&
    (records.find((item) => item.id === picker.owner.id) || picker.owner);
  const today = dateKey(new Date()),
    days = monthDays(month.getFullYear(), month.getMonth()),
    items = mode === "할 일" ? tasks : events;
  const surface = picker
    ? "picker"
    : editor
      ? "editor"
      : detail
        ? "detail"
        : null;
  useEffect(() => { void read(); }, []);
  async function commit(next) {
    await localWrite(() => {
      const raw = workspaceStorage.getItem(RECORDS_KEY);
      // A queued mutation must not overwrite a newer same-workspace copy.
      if (raw === null || JSON.stringify(JSON.parse(raw)) !== JSON.stringify(data.store))
        throw new Error("Records changed; reload before editing");
      saveRecords(workspaceStorage, next);
    });
    setData({ store: next, error: "" });
  }
  async function toggle(item) {
    try {
      await commit(updateRecord(data.store, item.id, { done: !item.done }));
    } catch {
      setData((previous) => ({
        ...previous,
        error: "저장하지 못했어요. 다시 시도해 주세요.",
      }));
    }
  }
  function edit(type, date, record, event) {
    if (!data.store) return;
    if (!detail)
      opener.current = event?.currentTarget || document.activeElement;
    returnItem.current = record?.id || null;
    setEditor({ type, date, record });
  }
  async function save(draft) {
    const next = editor.record
      ? updateRecord(data.store, editor.record.id, draft)
      : {
          ...data.store,
          records: [...data.store.records, createRecord(draft)],
        };
    await commit(next);
    setEditor((current) => current === editor ? null : current);
  }
  async function remove(id) {
    await commit(deleteRecord(data.store, id));
    setEditor((current) => current === editor ? null : current);
  }
  function calendar(type = "할 일") {
    if (problemSave.isPending()) return;
    const now = new Date();
    setMode(type);
    setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelected(dateKey(now));
    setDetail(false);
    setView("calendar");
  }
  useEffect(() => {
    if (view === "today") heading.current?.focus();
  }, [view]);
  useEffect(() => {
    if (!surface) {
      const fallback =
        view === "today"
          ? heading.current
          : document.querySelector(`[aria-label="${selected} 상세"]`);
      (opener.current?.isConnected ? opener.current : fallback)?.focus();
      return;
    }
    const root = dialogRoot.current;
    const item =
      surface === "detail" && returnItem.current
        ? [...root.querySelectorAll("[data-edit-id]")].find(
            (el) => el.dataset.editId === returnItem.current,
          )
        : null;
    (
      item ||
      root.querySelector("[data-autofocus]") ||
      root.querySelector("button")
    )?.focus();
    const key = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (surface === "picker") setPicker(null);
        else if (surface === "editor") setEditor(null);
        else setDetail(false);
      }
      if (e.key === "Tab") {
        const controls = [
          ...root.querySelectorAll("button,input,textarea,select"),
        ].filter((el) => !el.disabled && el.offsetParent !== null);
        const first = controls[0],
          last = controls.at(-1);
        if (!root.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [surface]);
  const move = (n) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
    setSelected(null);
  };
  function add(type, date, event) {
    edit(type, date, null, event);
  }
  const addDate =
    selected ||
    days.find((day) => Number(day.slice(5, 7)) === month.getMonth() + 1);
  const stamp = records.some((r) => r.isSample) ? "샘플 포함" : null;
  function row(item, context) {
    return (
      <div
        className={`${context === "detail" ? "detail-item" : "today-item"} ${item.done ? "done" : ""}`}
        data-record-color={recordColor(item.color)}
        key={item.id}
      >
        {item.type === "task" ? (
          <input
            type="checkbox"
            aria-label={item.title}
            checked={item.done}
            onChange={() => toggle(item)}
          />
        ) : (
          context === "today" && <time>{item.time || "종일"}</time>
        )}
        <span>
          <small>
            {item.subject}
            {context === "detail" && item.time && ` · ${item.time}`}
            {item.dueDate && ` · 마감 ${item.dueDate}`}
          </small>
          <span className="full-title">{item.title}</span>
        </span>
        <button
          className="edit-entry"
          data-edit-id={item.id}
          aria-label={`수정 ${item.title}`}
          onClick={(e) => edit(item.type, item.date, item, e)}
        >
          수정
        </button>
        {isAdmin && context === "detail" && (
          <div className="record-relations">
            <button
              aria-label={`자료 연결 ${item.title}`}
              onClick={() => {
                returnItem.current = item.id;
                setPicker({ owner: item });
              }}
            >
              자료 연결
            </button>
            {item.linkedRecordIds
              .map((id) => records.find((r) => r.id === id))
              .filter(
                (resource) =>
                  resource && ["note", "link"].includes(resource.type),
              )
              .map((resource) => (
                <div key={resource.id}>
                  <span>
                    <button
                      onClick={() => {
                        setResourceSelection(resource.id);
                        setDetail(false);
                        setView("repository");
                      }}
                    >
                      {resource.type === "note" ? "메모" : "링크"} ·{" "}
                      {resource.title}
                    </button>
                  </span>
                  <button
                    aria-label={`연결 해제 ${resource.title}`}
                    onClick={async () => {
                      try {
                        await commit(
                          unlinkResource(data.store, item.id, resource.id),
                        );
                      } catch {
                        setData((previous) => ({
                          ...previous,
                          error: "연결 해제하지 못했어요. 다시 시도해 주세요.",
                        }));
                      }
                    }}
                  >
                    연결 해제
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>
    );
  }
  function navigate(next) {
    if (problemSave.isPending()) return;
    if (next === "calendar") return calendar();
    if (next === "repository") setResourceSelection(null);
    setDetail(false);
    setView(next);
  }

  function openReview() {
    if (problemSave.isPending()) return;
    setReviewRequest(value => value + 1);
    navigate("archive");
  }

  const selectedItems = items.filter(item => item.date === selected);
  const todayTasks = tasks.filter(item => item.date === today);
  const completed = todayTasks.filter(item => item.done).length;
  return (
    <div className="shell lean-workspace">
      <WorkspaceNav view={view} isAdmin={isAdmin} navigate={navigate}
        disabled={!!problemSave.pending} inert={surface ? "" : undefined} />
      <main inert={surface ? "" : undefined}>
        {data.error && (
          <p className="storage-error" role="alert">
            {data.error}
            {!data.store && (
              <button onClick={read}>다시 시도</button>
            )}
          </p>
        )}
        {isAdmin && client && owner && (
          <section hidden={view !== "archive"} aria-label="수학 아카이브">
            <Archive client={client} owner={owner} displayName={memberName}
              reviewRequest={reviewRequest} onReviewCount={setReviewCount} onReviewTopic={setReviewTopic} />
          </section>
        )}
        {isAdmin && view === "archive" ? null : view === "study" ? (
          <StudySchedule />
        ) : isAdmin && view === "quotes" ? (
          <QuoteLibrary />
        ) : isAdmin && view === "dashboard" ? (
          <WorkspaceDashboard />
        ) : view === "today" ? (
          <section className="today-view" aria-labelledby="today-heading">
            <header className="today-header">
              <div>
                <h1 id="today-heading" ref={heading} tabIndex={-1}>
                  오늘
                </h1>
                <time dateTime={today}>{today.replaceAll("-", ". ")}</time>
              </div>
              {stamp && <span className="sample">{stamp}</span>}
            </header>
            <div className="today-board">
              <TodayFocus today={today} reviewCount={reviewCount} reviewTopic={reviewTopic}
                openReview={isAdmin ? openReview : null} openSchedule={() => navigate("study")} />
              <StudySchedule onOpen={() => navigate("study")} />
            <div className="today-columns">
              {[
                ["task", "할 일", tasks],
                ["event", "일정", events],
              ].map(([type, label, list]) => (
                <section
                  key={type}
                  className="today-panel"
                  aria-label={`오늘 ${label}`}
                >
                  <div className="today-panel-title">
                    <h2>{label}</h2>
                    <div className="panel-actions">
                      <button
                        aria-label={`${label} 추가`}
                        disabled={!data.store}
                        onClick={(e) => add(type, today, e)}
                      >
                        추가
                      </button>
                      <button onClick={() => calendar(label)}>캘린더</button>
                    </div>
                  </div>
                  {list.filter((r) => r.date === today).length ? (
                    list
                      .filter((r) => r.date === today)
                      .map((item) => row(item, "today"))
                  ) : (
                    <p className="empty">{label} 없음</p>
                  )}
                  {type === "task" && todayTasks.length > 0 && (
                    <div className="day-progress">
                      <progress aria-label="할 일 완료" value={completed} max={todayTasks.length} />
                      {completed} / {todayTasks.length} 완료
                    </div>
                  )}
                </section>
              ))}
            </div>
            </div>
          </section>
        ) : isAdmin && view === "repository" ? (
          data.store ? (
            <Repository
              store={data.store}
              commit={commit}
              initialSelection={resourceSelection}
              problemSave={problemSave}
            />
          ) : (
            <p className="empty">저장소를 불러오지 못했어요.</p>
          )
        ) : (
          <div className="calendar-board">
          <section className="calendar" aria-label="월간 캘린더">
            <div className="toolbar">
              <div className="month-nav">
                <h2>
                  {month.getFullYear()}년 {month.getMonth() + 1}월
                </h2>
                {stamp && <span className="sample">{stamp}</span>}
                <button aria-label="이전 달" onClick={() => move(-1)}>
                  ‹
                </button>
                <button aria-label="다음 달" onClick={() => move(1)}>
                  ›
                </button>
                <button
                  className="today-btn"
                  onClick={() => {
                    const now = new Date();
                    setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelected(dateKey(now));
                  }}
                >
                  오늘
                </button>
              </div>
              <div className="calendar-actions">
                <div className="tabs" role="tablist" aria-label="캘린더 종류">
                  {["할 일", "일정"].map((x) => (
                    <button
                      role="tab"
                      aria-label={x}
                      aria-selected={mode === x}
                      className={mode === x ? "active" : ""}
                      key={x}
                      onClick={() => setMode(x)}
                    >
                      {x === "할 일" ? "✓" : "◷"} <span>{x}</span>
                    </button>
                  ))}
                </div>
                <button
                  className="add-record"
                  aria-label={`${mode} 추가`}
                  disabled={!data.store}
                  onClick={(e) =>
                    add(mode === "할 일" ? "task" : "event", addDate, e)
                  }
                >
                  추가
                </button>
              </div>
            </div>
            <div className="weekdays">
              {["일", "월", "화", "수", "목", "금", "토"].map((day) => (
                <div key={day}>{day}</div>
              ))}
            </div>
            <div className="grid">
              {days.map((day, index) => {
                const list = items.filter((r) => r.date === day),
                  outside = Number(day.slice(5, 7)) !== month.getMonth() + 1;
                return (
                  <button
                    key={day}
                    className={`day ${outside ? "outside" : ""} ${selected === day ? "selected" : ""} ${index % 7 === 0 ? "sunday" : ""}`}
                    aria-label={`${day} 상세`}
                    aria-pressed={selected === day}
                    onClick={(e) => {
                      opener.current = e.currentTarget;
                      returnItem.current = null;
                      setSelected(day);
                      setDetail(true);
                    }}
                  >
                    <span className={`date ${day === today ? "is-today" : ""}`}>
                      {Number(day.slice(-2))}
                    </span>
                    <span className="entries">
                      {list.slice(0, 3).map((item) => (
                        <span
                          key={item.id}
                          className={`entry ${item.done ? "done" : ""} tone-${item.subject}`}
                          data-record-color={recordColor(item.color)}
                          title={item.title}
                        >
                          <span className="entry-mark">
                            {item.type === "task"
                              ? item.done
                                ? "☑"
                                : "□"
                              : item.time || "종일"}
                          </span>
                          <span className="entry-text">
                            <b>{item.subject}</b> {item.title}
                          </span>
                          {item.dueDate && <span className="due">마감</span>}
                        </span>
                      ))}
                      {list.length > 3 && (
                        <span className="more">+{list.length - 3}개</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
          <section className="calendar-summary">
            <h2>{selected ? Number(selected.slice(5, 7)) + "월 " + Number(selected.slice(8)) + "일" : "날짜 선택"}</h2>
            {selected && <>
              <p>{mode} · {selectedItems.length}개</p>
              {selectedItems.map(item => (
                <div key={item.id}>
                  <small>{item.time || item.subject}</small>
                  <strong>{item.title}</strong>
                </div>
              ))}
              <button onClick={event => {
                opener.current = event.currentTarget;
                setDetail(true);
              }}>상세 보기 →</button>
            </>}
          </section>
          </div>
        )}
      </main>
      {surface && (
        <div
          ref={dialogRoot}
          className={`overlay ${editor || picker ? "editor-overlay" : ""}`}
          onClick={() =>
            picker
              ? setPicker(null)
              : editor
                ? setEditor(null)
                : setDetail(false)
          }
        >
          {isAdmin && picker ? (
            <section
              className="record-editor repo-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="relation-heading"
              onClick={(e) => e.stopPropagation()}
            >
              <RelationChoices
                store={data.store}
                owner={relationOwner}
                onConnect={async (taskId, resourceId) => {
                  await commit(linkResource(data.store, taskId, resourceId));
                  closePicker(picker);
                }}
                onCancel={() => setPicker(null)}
              />
            </section>
          ) : editor ? (
            <div onClick={(e) => e.stopPropagation()}>
              <RecordEditor
                key={editor.record?.id || `new-${editor.type}`}
                {...editor}
                onSave={save}
                onDelete={remove}
                onCancel={() => setEditor(null)}
              />
            </div>
          ) : (
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="detail-heading"
              className="drawer"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="drawer-top">
                <span>{mode}</span>
                <button aria-label="상세 닫기" onClick={() => setDetail(false)}>
                  ×
                </button>
              </div>
              <h2 id="detail-heading">
                {Number(selected.slice(5, 7))}월 {Number(selected.slice(-2))}일
              </h2>
              <div className="detail-count">
                <span>{items.filter((r) => r.date === selected).length}개</span>
                <button
                  className="add-record"
                  aria-label={`${mode} 추가`}
                  disabled={!data.store}
                  onClick={(e) =>
                    add(mode === "할 일" ? "task" : "event", selected, e)
                  }
                >
                  추가
                </button>
              </div>
              {data.error && (
                <p role="alert" className="field-error">
                  {data.error}
                </p>
              )}
              <div className="detail-list">
                {items
                  .filter((r) => r.date === selected)
                  .map((item) => row(item, "detail"))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
