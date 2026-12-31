import CalendarNumber from "./CalendarNumber";
import { shift } from "./studyBook.js";
import { createPortal } from "react-dom";
import { LogoSettings } from "./WorkspaceLogo";
import DateChevron from "./DateChevron";
import ReviewButton from "./ReviewButton";
import "./review-button.css";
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
  calendarDate,
  visibleOnHome,
  createRecord,
  createDatedRecords,
  updateRecord,
  deleteRecord,
  RECORDS_KEY,
  loadRecords,
  saveRecords,
} from "./records";
import RecordEditor from "./RecordEditor";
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
        {openReview
          ? <ReviewButton onClick={openReview}>복습 열기</ReviewButton>
          : <button onClick={openSchedule}>시간표 열기 →</button>}
      </div>
    </section>
  );
}

export default function Workspace({ client, owner, logoSlot, isAdmin, sampleTasks, sampleEvents, problemSave }) {
  const [reviewCount, setReviewCount] = useState(null);
  const [reviewTopic, setReviewTopic] = useState("");
  const [reviewRequest, setReviewRequest] = useState(0);
  const sampleView = isAdmin &&
    new URLSearchParams(location.search).get("view") === "calendar-sample";
  const [view, setView] = useState(sampleView ? "calendar" : "today"),
    [mode, setMode] = useState("일정");
  const [month, setMonth] = useState(() =>
    sampleView
      ? new Date(2026, 7, 1)
      : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [eventOffset, setEventOffset] = useState(0);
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
  const [today, setToday] = useState(() => dateKey(new Date()));
  useEffect(() => {
    let timer;
    function refreshDay() {
      clearTimeout(timer);
      const now = new Date();
      setToday(dateKey(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refreshDay, midnight - now);
    }
    refreshDay();
    window.addEventListener("focus", refreshDay);
    document.addEventListener("visibilitychange", refreshDay);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refreshDay);
      document.removeEventListener("visibilitychange", refreshDay);
    };
  }, []);
  const days = monthDays(month.getFullYear(), month.getMonth()),
    items = mode === "할 일" ? tasks : events;
  const surface = editor ? "editor" : detail ? "detail" : null;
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
      const checkedOn = dateKey(new Date());
      await commit(updateRecord(data.store, item.id, {
        done: !item.done,
        completedDate: item.done ? null : checkedOn,
      }));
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
  async function save(draft, dates) {
    const next = editor.record
      ? updateRecord(data.store, editor.record.id, draft)
      : {
          ...data.store,
          records: [...data.store.records, ...createDatedRecords(draft, dates)],
        };
    await commit(next);
    setEditor((current) => current === editor ? null : current);
  }
  async function remove(id) {
    await commit(deleteRecord(data.store, id));
    setEditor((current) => current === editor ? null : current);
  }
  function calendar(type = "일정", day = today) {
    if (problemSave.isPending()) return;
    const date = new Date(day + "T12:00:00");
    setMode(type);
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setSelected(day);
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
        if (surface === "editor") setEditor(null);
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
  const swipeStart = useRef(null);
  const move = (n) => {
    setMonth(current => new Date(current.getFullYear(), current.getMonth() + n, 1));
    setSelected(null);
  };
  function beginSwipe(event) {
    swipeStart.current = event.touches.length === 1 ? event.touches[0] : null;
  }
  function finishSwipe(event) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || event.touches.length || event.changedTouches.length !== 1) return;
    const end = event.changedTouches[0];
    if (end.identifier !== start.identifier) return;
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    if (Math.abs(dx) < 54 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    if (event.cancelable) event.preventDefault();
    move(dx < 0 ? 1 : -1);
  }
  function add(type, date, event) {
    edit(type, date, null, event);
  }
  const addDate =
    selected ||
    days.find((day) => Number(day.slice(5, 7)) === month.getMonth() + 1);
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
      </div>
    );
  }
  function navigate(next) {
    if (problemSave.isPending()) return;
    if (next === "calendar") return calendar();
    if (next === "today") {
      setEventOffset(0);
      window.scrollTo(0, 0);
    }
    setDetail(false);
    setView(next);
  }

  function openReview() {
    if (problemSave.isPending()) return;
    setReviewRequest(value => value + 1);
    navigate("archive");
  }

  const selectedItems = items.filter(item => calendarDate(item) === selected);
  const eventDay = shift(today, eventOffset);
  const eventDate = new Date(eventDay + "T12:00:00");
  const eventLabel = eventDate.toLocaleDateString("ko-KR", {
    year: eventDay.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
    month: "long", day: "numeric", weekday: "short",
  });
  const todayTasks = tasks.filter(item => visibleOnHome(item, today));
  return (
    <div className="shell lean-workspace">
      {logoSlot && data.store && createPortal(
        <LogoSettings store={data.store} commit={commit} />, logoSlot
      )}
      <WorkspaceNav logo={data.store?.homeLogo} view={view} isAdmin={isAdmin} navigate={navigate}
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
          <section className="archive-screen" hidden={view !== "archive"} aria-label="수학 아카이브">
            <Archive active={view === "archive"} client={client} owner={owner} displayName={memberName}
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
            </header>
            <div className="today-board">
              <TodayFocus today={today} reviewCount={reviewCount} reviewTopic={reviewTopic}
                openReview={isAdmin ? openReview : null} openSchedule={() => navigate("study")} />
              <StudySchedule onOpen={() => navigate("study")} />
            <div className="today-columns">
              {[
                ["task", "할 일", todayTasks, today],
                ["event", "일정", events.filter(item => item.date === eventDay), eventDay],
              ].map(([type, label, list, day]) => (
                <section
                  key={type}
                  className="today-panel"
                  aria-label={day === today ? `오늘 ${label}` : `${eventLabel} 일정`}
                >
                  <div className="today-panel-title">
                    <div className="panel-heading">
                      <h2>{label}</h2>
                      {type === "event" && (
                        <div className="event-nav">
                          <button aria-label="이전 날" onClick={() => setEventOffset(n => n - 1)}>
                            <DateChevron previous />
                          </button>
                          <button aria-label="다음 날" onClick={() => setEventOffset(n => n + 1)}>
                            <DateChevron />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="panel-actions">
                      <button
                        aria-label={`${label} 추가`}
                        disabled={!data.store}
                        onClick={(e) => add(type, day, e)}
                      >
                        추가
                      </button>
                      <button onClick={() => calendar(label, day)}>캘린더</button>
                    </div>
                  </div>
                  {type === "event" && day !== today && (
                    <div className="event-date">
                      <time dateTime={day} aria-live="polite">{eventLabel}</time>
                      <button onClick={() => setEventOffset(0)}>오늘</button>
                    </div>
                  )}
                  <div className="today-list" key={day} role="group" aria-label={label + " 목록"} tabIndex={0}>
                    {list.length ? (
                      list.map((item) => row(item, "today"))
                    ) : (
                      <p className="empty">{label} 없음</p>
                    )}
                  </div>
                </section>
              ))}
            </div>
            </div>
          </section>
        ) : (
          <div className="calendar-board">
          <section
            className="calendar"
            aria-label="월간 캘린더"
            onTouchStart={beginSwipe}
            onTouchEnd={finishSwipe}
            onTouchCancel={() => { swipeStart.current = null; }}
          >
            <div className="toolbar">
              <div className="month-nav">
                <h2 aria-label={`${month.getFullYear()}년 ${month.getMonth() + 1}월`}>
                  <CalendarNumber value={month.getFullYear()} digits={4} />년 <CalendarNumber value={month.getMonth() + 1} />월
                </h2>
                <button aria-label="이전 달" onClick={() => move(-1)}>
                  <DateChevron previous />
                </button>
                <button aria-label="다음 달" onClick={() => move(1)}>
                  <DateChevron />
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
                  {["일정", "할 일"].map((x) => (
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
                const list = items.filter((r) => calendarDate(r) === day),
                  outside = Number(day.slice(5, 7)) !== month.getMonth() + 1;
                return (
                  <button
                    key={index}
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
                      <CalendarNumber value={Number(day.slice(-2))} dateKey={day} />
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
          className={`overlay ${editor ? "editor-overlay" : ""}`}
          onClick={() => editor ? setEditor(null) : setDetail(false)}
        >
          {editor ? (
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
                <span>{selectedItems.length}개</span>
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
                {selectedItems.map((item) => row(item, "detail"))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
