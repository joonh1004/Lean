import DateChevron from "./DateChevron";
import WeekPicker, { weekRange } from "./WeekPicker";
import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { dateKey } from "./calendar";
import { workspaceStorage as store, localWrite } from "./workspaceStorage.js";
import { catalogKey, splitLesson } from "./studyCatalog.js";
import {
  basic,
  bookFrom,
  weekView,
  applyWeek,
  planWeekCopy,
  isWeekCopy,
  weekdayCols,
  shift,
  monday,
  days,
  key,
  palette,
  tone,
  paint,
  rangeError,
} from "./studyBook.js";
import "./study.css";
const uuid = () => crypto.randomUUID();
const short = (d) => d.slice(5).replace("-", "/");
const steps = ["시간과 행", "요일과 열", "과목·선생님", "수업 배치", "적용"];
function read() {
  try {
    const original = store.getItem("lean.study.v1"),
      raw = store.getItem(catalogKey),
      plan = JSON.parse(original ?? "{}");
    if (
      !plan ||
      typeof plan !== "object" ||
      Array.isArray(plan) ||
      Object.values(plan).some((v) => typeof v !== "string")
    )
      throw Error();
    return { original, raw, plan, book: bookFrom(raw, plan) };
  } catch {
    return null;
  }
}
function Modal({ title, close, children, wide = false, className = "", returnFocus }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => {
      d.close();
      returnFocus?.current?.focus({ preventScroll: true });
    };
  }, [returnFocus]);
  return (
    <dialog
      className={wide ? `st-wide ${className}` : className}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="st-bar">
        <h2>{title}</h2>
        <button className="st-x" aria-label="닫기" onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
const importLabel = "시간표 불러오기";
function WeekImportDialog({ book, plan, copy, error, resetError, close, save, returnFocus }) {
  const { week, snapshotId } = copy;
  const [sourceWeek, setSourceWeek] = useState(() => shift(week, -7));
  const [selected, setSelected] = useState(null);
  const [calendar, setCalendar] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const chooseButton = useRef(null);
  const result = planWeekCopy(book, plan, week, snapshotId, sourceWeek, selected);
  const { sourceLessons, targetLessons, layoutChanged, fill, replace, dayCounts,
    unmatched, overwriteCount, clearCount } = result;
  const whole = selected === null;
  const active = selected?.filter(day => dayCounts[day]);
  const scope = whole ? "한 주 전체" : active.map(day => days[day]).join("·") + "요일";

  function chooseWeek(value) {
    if (pending.current) return;
    setSourceWeek(value);
    resetError();
    if (calendar) {
      setCalendar(false);
      requestAnimationFrame(() => chooseButton.current?.focus({preventScroll:true}));
    }
  }
  function chooseDay(day) {
    if (pending.current) return;
    resetError();
    if (day === null) setSelected(null);
    else setSelected(prev => prev?.includes(day)
      ? prev.filter(d => day !== d)
      : [...(prev || []), day].sort((a,b) => a-b));
  }

  async function submit(next, notice) {
    if (pending.current || !next) return;
    pending.current = true;
    setSaving(true);
    if (await save(next, notice)) return;
    pending.current = false;
    setSaving(false);
  }
  function cancel() {
    if (!pending.current) close();
  }
  let message;
  if (sourceWeek === week) message = "적용할 주와 같은 주예요. 다른 주를 선택해 주세요.";
  else if (selected?.length === 0) message = "불러올 요일을 선택해 주세요.";
  else if (!sourceLessons) message = whole ? "불러올 수업이 없어요." : "선택한 요일에 수업이 없어요.";
  else if (replacing) {
    if (whole && layoutChanged) {
      message = `대상 주의 기존 수업 ${targetLessons}개를 포함해 한 주 전체를 교체해요. 수업 시간, 요일, 휴식도 바뀌어요.`;
    } else {
      message = `${scope}의 기존 수업 ${overwriteCount}개가 바뀌어요.`;
      if (clearCount) message += ` 이 중 ${clearCount}개는 빈칸이 돼요.`;
      if (fill) message += ` 빈칸에는 수업 ${fill.count}개를 추가해요.`;
      if (unmatched) message += ` 시간이 맞지 않는 수업 ${unmatched}개는 제외해요.`;
    }
  } else if (whole && layoutChanged) message = "시간표 구성이 달라요. 한 주를 교체하거나 요일을 골라 주세요.";
  else if (unmatched) {
    message = (fill ? `빈칸에 수업 ${fill.count}개를 채워요. ` : "") +
      `요일과 시간이 일치하지 않는 수업 ${unmatched}개는 제외돼요.`;
  } else if (!fill && !replace) message = "이미 같은 시간표예요.";
  else if (fill) message = `빈칸에 수업 ${fill.count}개를 채워요.`;
  else message = "채울 수 있는 빈칸이 없어요.";

  return (
    <Modal title={importLabel} className="st-copy-dialog" close={cancel} returnFocus={returnFocus}>
      <div className="st-copy-target"><span>적용할 주</span><strong>{weekRange(week)}</strong></div>
      <div className="st-copy-heading">불러올 주</div>
      {calendar ? (
        <WeekPicker value={sourceWeek} onChange={chooseWeek} onBack={() => chooseWeek(sourceWeek)} />
      ) : (
        <>
          <div className="st-source-nav">
            <button aria-label="불러올 주 이전 주" disabled={saving || replacing}
              onClick={() => chooseWeek(shift(sourceWeek, -7))}><DateChevron previous /></button>
            <button className="st-source-date" ref={chooseButton} disabled={saving || replacing}
              aria-label="달력에서 주 선택" onClick={() => setCalendar(true)}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <rect x="3" y="5" width="18" height="16" rx="3" />
                <path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1" />
              </svg>
              <span aria-live="polite">{weekRange(sourceWeek)}</span>
            </button>
            <button aria-label="불러올 주 다음 주" disabled={saving || replacing}
              onClick={() => chooseWeek(shift(sourceWeek, 7))}><DateChevron /></button>
          </div>
          <div className="st-copy-heading">
            <span>불러올 요일</span>
            <button className="st-all-week" aria-pressed={whole} disabled={saving || replacing}
              onClick={() => chooseDay(null)}>한 주 전체</button>
          </div>
          <div className="st-copy-days" role="group" aria-label="불러올 요일">
            {days.map((day, index) => {
              const count = dayCounts[index];
              const checked = selected?.includes(index) || false;
              return (
                <button key={day} aria-label={day+"요일"} aria-pressed={checked}
                  aria-describedby={"st-copy-count-"+index}
                  disabled={saving || replacing || (!count && !checked)}
                  onClick={() => chooseDay(index)}>
                  <span>{day}</span>
                  <small id={"st-copy-count-"+index}>{count ? count+"개" : "없음"}</small>
                </button>
              );
            })}
          </div>
          <p role="status" className="st-copy-summary">{message}</p>
          {error && <p role="alert">{error}</p>}
          <div className="st-bar st-copy-actions">
            {replacing ? (
              <>
                <button disabled={saving} onClick={() => {resetError();setReplacing(false);}}>돌아가기</button>
                  <button className="st-del" onClick={() => submit(replace, unmatched ? "시간이 맞는 수업만 반영했어요." : scope + " 시간표를 교체했어요.")} disabled={saving}>
                  {whole ? "전체 교체" : "교체하기"}
                </button>
              </>
            ) : (
              <>
                <button onClick={cancel} disabled={saving}>취소</button>
                {replace && (overwriteCount > 0 || !fill) && (
                  <button onClick={() => {resetError();setReplacing(true);}} disabled={saving}>
                    {whole ? "한 주 전체 교체" : unmatched ? "일치 수업 교체" : "선택 요일 교체"}
                  </button>
                )}
                {fill && (
                  <button className="st-save" onClick={() => submit(fill.book, `빈칸에 수업 ${fill.count}개를 채웠어요.`)} disabled={saving}>
                    빈칸만 채우기
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
function Actions({ close, save, label = "저장", remove, disabled }) {
  return (
    <div className="st-bar st-actions">
      {remove && (
        <button className="st-del" onClick={remove}>
          삭제
        </button>
      )}
      <button style={{ marginLeft: "auto" }} onClick={close}>
        취소
      </button>
      <button className="st-save" disabled={disabled} onClick={save}>
        {label}
      </button>
    </div>
  );
}
function Subjects({ subjects, done, close, initial }) {
  const [original, select] = useState(initial || ""),
    found = subjects.find((v) => v[0] === original);
  const [name, set] = useState(original),
    [list, teachers] = useState(found?.[1].join(", ") || ""),
    [color, pick] = useState(found?.[2] ?? null);
  function choose(s, a = [], c = null) {
    select(s);
    set(s);
    teachers(a.join(", "));
    pick(c);
  }
  const s = name.trim(),
    a = [
      ...new Set(
        list
          .split(/[,，]/)
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    ];
  const error = /[()]/.test(name + list)
    ? "괄호는 사용할 수 없어요."
    : subjects.some((v) => v[0] === s && s !== original)
      ? "이미 있는 과목이에요."
      : "";
  const rows = subjects.filter((v) => v[0] !== original);
  const selected = color ?? tone(s);
  return (
    <Modal title="과목 관리" close={close}>
      <div className="st-chips">
        {subjects.map((v) => (
          <button
            key={v[0]}
            style={paint(v[0], subjects)}
            aria-pressed={v[0] === original}
            onClick={() => choose(...v)}
          >
            {v[0]}
          </button>
        ))}
        <button onClick={() => choose("")}>＋ 새 과목</button>
      </div>
      <label>
        과목 이름
        <input
          maxLength={40}
          value={name}
          onChange={(e) => {
            set(e.target.value);
            if (!original) pick(null);
          }}
        />
      </label>
      <label>과목 색상</label>
      <div className="st-swatches">
        {palette.map(([label, , , dot], i) => (
          <button
            key={label}
            title={label}
            aria-label={label + " 색상"}
            aria-pressed={i === selected}
            style={{ background: "#" + dot }}
            onClick={() => pick(i)}
          />
        ))}
      </div>
      <label>
        선생님 (선택)
        <input
          value={list}
          placeholder="여러 명은 쉼표로 구분"
          onChange={(e) => teachers(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <Actions
        close={close}
        label="목록 저장"
        disabled={!s || !!error}
        remove={found ? () => done(rows) : null}
        save={() => {
          const next = [s, a, selected];
          done(
            found
              ? subjects.map((v) => (v === found ? next : v))
              : [...subjects, next],
            s,
            original,
          );
        }}
      />
    </Modal>
  );
}
function Lesson({ cell, subjects, save, close, manage }) {
  const [s, t] = splitLesson(cell.value),
    [subject, set] = useState(s),
    [teacher, pick] = useState(t);
  const options = subjects.find((v) => v[0] === subject)?.[1] || [];
  return (
    <Modal title={cell.c.name + " · " + cell.r.name} close={close}>
      <p>
        {cell.r.start} – {cell.r.end}
      </p>
      <div className="st-chips">
        {(s && !subjects.some((v) => v[0] === s)
          ? [...subjects, [s, []]]
          : subjects
        ).map(([name, a]) => (
          <button
            key={name}
            aria-pressed={name === subject}
            style={paint(name, subjects)}
            onClick={() => {
              set(name);
              pick(a.length === 1 ? a[0] : "");
            }}
          >
            {name}
          </button>
        ))}
        <button onClick={manage}>＋ 과목 추가</button>
      </div>
      {subject && (
        <>
          <label>선생님 (선택)</label>
          <div className="st-chips">
            {[...new Set(["", ...options, teacher])].map((v) => (
              <button
                key={v}
                aria-pressed={teacher === v}
                onClick={() => pick(v)}
              >
                {v || "지정 안 함"}
              </button>
            ))}
          </div>
        </>
      )}
      <Actions
        close={close}
        disabled={!subject}
        remove={cell.value ? () => save("") : null}
        save={() => save(subject + (teacher ? " (" + teacher + ")" : ""))}
      />
    </Modal>
  );
}
function Table({
  t,
  subjects,
  items,
  week,
  today,
  open,
  transfer,
  clearCell,
  focus,
  clock,
  selectedId,
}) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current,
      th = el.querySelector(".st-today");
    el.scrollLeft = th ? th.offsetLeft - el.clientWidth / 2 : 0;
  }, [week, today]);
  return (
    <div className="st-scroll" ref={ref}>
      <table style={{ minWidth: `calc(var(--time-width, 105px) + ${t.cols.length} * var(--lesson-width, 94px))` }}>
        <thead>
          <tr>
            <th>시간</th>
            {t.cols.map((c) => {
              const d = week && c.day >= 0 ? shift(week, c.day) : null;
              return (
                <th key={c.id} className={d && d === today ? "st-today" : ""}>
                  <button disabled={!focus} onClick={() => focus(c, "cols")}>
                    {c.name} {d && <small>{short(d)}</small>}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r) =>
            r.rest ? (
              <tr key={r.id}>
                <td colSpan={t.cols.length + 1} className="st-meal">
                  <button disabled={!focus} onClick={() => focus(r, "rows")}>
                    {r.name}　{r.start} – {r.end}
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={r.id}>
                <th>
                  <button disabled={!focus} onClick={() => focus(r, "rows")}>
                    {r.name}
                    <small>
                      {r.start} – {r.end}
                    </small>
                  </button>
                </th>
                {t.cols.map((c) => {
                  const k = key(r, c),
                    cell = items?.[k] ?? {
                      id: k,
                      value: t.cells[k] || "",
                      r,
                      c,
                    },
                    active = today && cell.date === today;
                  const [s, a] = splitLesson(cell.value);
                  const accepts = (e) =>
                    transfer &&
                    (!cell.value ||
                      (!e.ctrlKey &&
                        e.dataTransfer.types.includes(
                          "application/x-lean-cell",
                        )));
                  return (
                    <td className={active ? "st-col" : ""} key={c.id}>
                      <button
                        disabled={!open}
                        data-selected={selectedId === cell.id || undefined}
                        aria-label={
                          c.name + " " + r.name + " " + (cell.value || "빈칸")
                        }
                        aria-current={
                          active && r.start <= clock && clock < r.end
                            ? "time"
                            : undefined
                        }
                        style={s ? paint(s, subjects) : undefined}
                        draggable={!!transfer && !!s}
                        onDragStart={(e) =>
                          e.dataTransfer.setData(
                            "application/x-lean-cell",
                            cell.id,
                          )
                        }
                        onDragOver={(e) => {
                          if (accepts(e)) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (accepts(e)) transfer(e, cell.id, cell.value);
                        }}
                        onContextMenu={(e) => {
                          if (
                            e.ctrlKey &&
                            e.button === 2 &&
                            cell.value &&
                            clearCell
                          ) {
                            e.preventDefault();
                            clearCell(cell.id);
                          }
                        }}
                        onClick={() => open(cell)}
                      >
                        {s || "＋"}
                        {a && <small>({a})</small>}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
function reorder(arr, i, j) {
  const a = arr.slice(),
    [v] = a.splice(i, 1);
  a.splice(j, 0, v);
  return a;
}
function Field({ row, entry, t, done, close }) {
  const [v, set] = useState(entry),
    list = row ? t.rows : t.cols,
    old = list.find((x) => x.id === v.id);
  const update = (k, x) => set({ ...v, [k]: x });
  const next = old ? list.map((x) => (x === old ? v : x)) : [...list, v];
  const error = row ? rangeError([v, ...list.filter((x) => x !== old)]) : "";
  return (
    <Modal
      title={(row ? "시간 행" : "열") + (old ? " 수정" : " 추가")}
      close={close}
    >
      {row && (
        <div className="st-chips">
          {["수업", "휴식"].map((s, i) => (
            <button
              key={s}
              aria-pressed={v.rest === !!i}
              onClick={() => update("rest", !!i)}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <label>
        {row ? "행" : "열"} 이름
        <input
          value={v.name}
          maxLength={36}
          onChange={(e) => update("name", e.target.value)}
        />
      </label>
      {row ? (
        <div className="st-times">
          {["start", "end"].map((k, i) => (
            <label key={k}>
              {i ? "종료" : "시작"} 시간
              <input
                type="time"
                value={v[k]}
                onChange={(e) => update(k, e.target.value)}
              />
            </label>
          ))}
        </div>
      ) : (
        <label>
          요일 연결
          <select
            value={v.day}
            onChange={(e) => update("day", +e.target.value)}
          >
            <option value={-1}>연결 안 함</option>
            {days.map((s, i) => (
              <option key={s} value={i}>
                {s}요일
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <Actions
        close={close}
        disabled={!!error || !v.name.trim()}
        remove={
          old && list.length > 1
            ? () => done(list.filter((x) => x !== old))
            : null
        }
        save={() => done(next)}
      />
    </Modal>
  );
}
function Studio({ start, week, plan, book, save, close, error }) {
  const [t, set] = useState(start),
    [step, go] = useState(0),
    [date, choose] = useState(week),
    [repeat, toggle] = useState(true);
  const [subjects, update] = useState(book.subjects),
    [field, edit] = useState(null),
    [cell, pick] = useState(null),
    [manage, show] = useState(null);
  const row = step === 0,
    k = row ? "rows" : "cols",
    arr = t[k];
  const preview =
    step === 4 && date
      ? weekView(applyWeek(book, t, monday(date), repeat), plan, monday(date))
      : null;
  const canApply = t.rows.some((r) => !r.rest) && t.name.trim() && date;
  const [dirty, mark] = useState(false);
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    if (dirty) window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  function change(v) {
    mark(true);
    set({ ...t, ...v });
  }
  function exit() {
    if (!dirty || window.confirm("저장하지 않은 변경사항을 닫을까요?")) close();
  }
  function place(id, v, from) {
    const cells = { ...t.cells };
    if (from) {
      if (cells[id]) cells[from] = cells[id];
      else delete cells[from];
    }
    if (v) cells[id] = v;
    else delete cells[id];
    change({ cells });
    pick(null);
  }
  function finish() {
    const cells = {};
    for (const r of t.rows)
      for (const c of t.cols) {
        const id = key(r, c);
        if (!r.rest && t.cells[id]) cells[id] = t.cells[id];
      }
    const template = { ...t, cells, name: t.name.trim() };
    save(
      applyWeek({ ...book, subjects }, template, monday(date), repeat),
      monday(date),
    );
  }
  function add(rest) {
    if (!row) return edit({ id: uuid(), day: -1, name: "" });
    const max = t.rows.reduce((a, r) => (r.end > a ? r.end : a), "00:00");
    const [h, m] = max.split(":").map(Number),
      end = Math.min(1439, h * 60 + m + (rest ? 10 : 50));
    edit({
      id: uuid(),
      name: rest ? "휴식" : t.rows.filter((r) => !r.rest).length + 1 + "교시",
      rest,
      start: max,
      end:
        String(Math.floor(end / 60)).padStart(2, "0") +
        ":" +
        String(end % 60).padStart(2, "0"),
    });
  }
  return createPortal(
    <div
      className="study st-studio"
      role="dialog"
      aria-label="템플릿 편집"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !field && !cell && manage === null) exit();
      }}
    >
      <div className="st-top">
        <button onClick={exit}>‹ 시간표</button>
        <strong>{t.name}</strong>
      </div>
      <div className="st-steps">
        {steps.map((s, i) => (
          <button
            key={s}
            aria-current={i === step ? "step" : undefined}
            onClick={() => go(i)}
          >
            <b>{i + 1}</b>
            {s}
          </button>
        ))}
      </div>
      <div className="st-layout">
        <div className="st-panel">
          <h2>{["시간대", "열 구성", "내 과목", "과목", "적용 범위"][step]}</h2>
          {step < 2 ? (
            <>
              {!row && (
                <div className="st-chips">
                  {[5, 7].map((n) => (
                    <button
                      key={n}
                      onClick={() => change({ cols: weekdayCols(n) })}
                    >
                      {n === 5 ? "평일" : "일주일"}
                    </button>
                  ))}
                  <button onClick={() => add(false)}>직접 구성</button>
                </div>
              )}
              {arr.map((v, i) => (
                <div
                  key={v.id}
                  className="st-line"
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData(
                      "application/x-lean-order",
                      String(i),
                    )
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = e.dataTransfer.getData(
                      "application/x-lean-order",
                    );
                    if (from !== "") change({ [k]: reorder(arr, +from, i) });
                  }}
                >
                  <button onClick={() => edit(v)}>
                    {v.name}
                    <small>
                      {row
                        ? v.start + " – " + v.end
                        : v.day >= 0
                          ? days[v.day] + "요일"
                          : ""}
                    </small>
                  </button>
                  {[-1, 1].map((d) => (
                    <button
                      key={d}
                      aria-label={v.name + (d < 0 ? " 위로" : " 아래로")}
                      disabled={!arr[i + d]}
                      onClick={() => change({ [k]: reorder(arr, i, i + d) })}
                    >
                      {d < 0 ? "↑" : "↓"}
                    </button>
                  ))}
                </div>
              ))}
              <div className="st-add">
                <button onClick={() => add(false)}>
                  ＋ {row ? "시간 행" : "열 추가"}
                </button>
                {row && <button onClick={() => add(true)}>＋ 휴식 행</button>}
              </div>
            </>
          ) : step < 4 ? (
            <>
              {subjects.map(([s, a]) => (
                <div className="st-line" key={s}>
                  <button
                    draggable={step === 3}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/x-lean-subject", s)
                    }
                    onClick={() => show(s)}
                  >
                    <i
                      style={{
                        background:
                          "#" + palette[subjects.find((x) => x[0] === s)[2]][3],
                      }}
                    />
                    {s}
                    <small>{a.join(", ")}</small>
                  </button>
                </div>
              ))}
              <div className="st-add">
                <button onClick={() => show("")}>＋ 과목 추가</button>
              </div>
            </>
          ) : (
            <>
              <label>
                템플릿 이름
                <input
                  value={t.name}
                  maxLength={40}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </label>
              <label>
                시작하는 주
                <input
                  type="date"
                  min="1000-01-01"
                  max="9998-12-31"
                  value={date}
                  onChange={(e) =>
                    choose(e.target.value ? monday(e.target.value) : "")
                  }
                />
              </label>
              {["매주 반복", "선택한 주만 적용"].map((s, i) => (
                <label key={s}>
                  <input
                    type="radio"
                    checked={repeat === !i}
                    onChange={() => toggle(!i)}
                  />{" "}
                  {s}
                </label>
              ))}
              <p className="st-note">기존 일정 유지 · 빈칸에만 적용</p>
              {!t.rows.some((r) => !r.rest) && (
                <p role="alert">수업 행을 추가해 주세요.</p>
              )}
            </>
          )}
        </div>
        <div className="st-panel">
          <h2>
            시간표 미리보기
            <small>
              {t.rows.length}행 × {t.cols.length}열
            </small>
          </h2>
          <Table
            t={t}
            subjects={subjects}
            items={preview?.items}
            focus={(v, type) => {
              go(type === "rows" ? 0 : 1);
              edit(v);
            }}
            open={
              preview
                ? undefined
                : (v) => {
                    go(3);
                    pick(v);
                  }
            }
            clearCell={preview ? undefined : (id) => place(id, "")}
            transfer={
              preview
                ? undefined
                : (e, id) => {
                    const from = e.dataTransfer.getData(
                        "application/x-lean-cell",
                      ),
                      s = e.dataTransfer.getData("application/x-lean-subject");
                    if (from === id) return;
                    if (from && Object.hasOwn(t.cells, from) && t.cells[from])
                      place(id, t.cells[from], e.ctrlKey ? null : from);
                    else if (s && subjects.some((v) => v[0] === s)) {
                      const r = t.rows.find((v) => v.id === id.split(":")[0]),
                        c = t.cols.find((v) => v.id === id.split(":")[1]);
                      pick({ id, r, c, value: s });
                    }
                  }
            }
          />
        </div>
      </div>
      <div className="st-foot">
        <button onClick={() => (step ? go(step - 1) : exit())}>‹ 이전</button>
        {error && <p role="alert">{error}</p>}
        <button
          className="st-save"
          disabled={step === 4 && !canApply}
          onClick={() => (step === 4 ? finish() : go(step + 1))}
        >
          {step === 4
            ? "저장하고 적용"
            : step === 3
              ? "미리보기"
              : "다음 · " + steps[step + 1]}
        </button>
      </div>
      {field && (
        <Field
          entry={field}
          row={row}
          t={t}
          close={() => edit(null)}
          done={(list) => {
            change({ [k]: list });
            edit(null);
          }}
        />
      )}
      {cell && (
        <Lesson
          cell={cell}
          subjects={subjects}
          close={() => pick(null)}
          manage={() => show("")}
          save={(v) => place(cell.id, v)}
        />
      )}
      {manage !== null && (
        <Subjects
          initial={manage}
          subjects={subjects}
          close={() => show(null)}
          done={(next, s, old) => {
            update(next);
            show(null);
            mark(true);
            if (old && s && old !== s) {
              const cells = { ...t.cells };
              for (const [id, value] of Object.entries(cells))
                if (splitLesson(value)[0] === old)
                  cells[id] = s + value.slice(old.length);
              change({ cells });
            }
          }}
        />
      )}
    </div>,
    document.body,
  );
}
function Start({ close, begin }) {
  const [name, set] = useState(""),
    [copy, choose] = useState(false);
  return (
    <Modal title="템플릿 만들기" close={close} wide>
      <label>
        템플릿 이름
        <input
          maxLength={40}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="st-start">
        {["빈 시간표", "현재 시간표 복사"].map((s, i) => (
          <button
            key={s}
            aria-pressed={copy === !!i}
            onClick={() => choose(!!i)}
          >
            <span>
              {Array.from({ length: 12 }, (_, j) => (
                <i
                  key={j}
                  style={{
                    background:
                      i && j % 3 ? "#" + palette[j % 6][1] : "#e7edf6",
                  }}
                />
              ))}
            </span>
            {s}
          </button>
        ))}
      </div>
      <Actions
        close={close}
        label="만들기"
        disabled={!name.trim()}
        save={() => begin(name.trim(), copy)}
      />
    </Modal>
  );
}
function summarizeDay({ book, plan }, today, clock) {
  function dayItems(d) {
    const { items } = weekView(book, plan, monday(d));
    return Object.values(items)
      .filter((a) => a.date === d)
      .sort((a, b) => a.r.start.localeCompare(b.r.start));
  }
  const list = dayItems(today),
    now = list.find((a) => a.r.start <= clock && a.r.end > clock),
    next = list.find((a) => a.value && a.r.start > clock);
  let upcoming = next,
    day = today;
  for (let i = 1; i <= 7 && !upcoming; i++) {
    day = shift(today, i);
    upcoming = dayItems(day).find((a) => a.value);
  }
  return { list, now, upcoming };
}

export function getScheduleSummary(now = new Date()) {
  const data = read();
  return data
    ? summarizeDay(data, dateKey(now), now.toTimeString().slice(0, 5))
    : { list: [], now: undefined, upcoming: undefined };
}

function TodayClasses({ summary, subjects, onOpen }) {
  const { list, now, upcoming } = summary;
  const strip = useRef(null);
  const active = now || upcoming;
  useEffect(() => {
    const container = strip.current;
    const current = container?.querySelector("[data-focus]");
    if (current) container.scrollLeft = current.offsetLeft - container.clientWidth / 2 + current.offsetWidth / 2;
  }, [active?.id]);
  return (
    <section className="study st-compact">
      <div className="st-bar">
        <h2>오늘의 시간표</h2>
        <button onClick={onOpen}>주간 보기 <span aria-hidden="true">→</span></button>
      </div>
      {list.length ? (
        <div className="st-strip" ref={strip} tabIndex={0} aria-label="교시별 수업">
          {list.map((lesson) => (
            <div key={lesson.id} data-focus={active === lesson || undefined}
              aria-current={now === lesson ? "time" : undefined}
              style={lesson.value ? paint(lesson.value, subjects) : undefined}
              title={lesson.value}>
              <small>{lesson.r.name}</small>
              <strong>{splitLesson(lesson.value)[0] || "미정"}</strong>
              <small>{lesson.r.start}</small>
            </div>
          ))}
        </div>
      ) : <p>오늘 수업 없음</p>}
    </section>
  );
}

function ScheduleDetail({ lesson, summary, open, clock }) {
  const { list, now, upcoming } = summary;
  const [subject, teacher] = splitLesson(lesson?.value || "");
  return (
    <section className="st-detail">
      {lesson && (
        <>
          <small>{lesson.date && short(lesson.date)} {lesson.c.name} · {lesson.r.name}</small>
          <h2>{subject || "빈 시간"}</h2>
          <p><small>수업 시간</small>{lesson.r.start} – {lesson.r.end}</p>
          {teacher && <p><small>선생님</small>{teacher}</p>}
          <button className="st-save" onClick={() => open(lesson)}>수업 변경</button>
        </>
      )}
      <p><small>지금　{clock}</small>{now ? now.value || "미정" : !list.length ? "오늘 수업 없음" :
        list.every((item) => item.r.end <= clock) ? "오늘 학습 종료" :
        list[0].r.start > clock ? "학습 시작 전" : "휴식 시간"}</p>
      {upcoming && (
        <p><small>다음 수업　{short(upcoming.date)} {upcoming.r.start}</small>{upcoming.value}</p>
      )}
      <p>오늘 배정　{list.filter((v) => v.value).length} / {list.length}</p>
    </section>
  );
}

export default function StudySchedule({ onOpen }) {
  const [now, tick] = useState(() => new Date()),
    today = dateKey(now),
    clock = now.toTimeString().slice(0, 5);
  const [selectedSlot, selectSlot] = useState(null);
  const copyTrigger = useRef(null);
  const [chosen, move] = useState(null),
    week = chosen || monday(today);
  const [data, refresh] = useState(read),
    [error, warn] = useState(""),
    [start, create] = useState(false),
    [draft, edit] = useState(null),
    [cell, pick] = useState(null),
    [manage, show] = useState(false),
    [copy, openCopy] = useState(null),
    [copyNotice, setCopyNotice] = useState(null);
  const busy = !!(start || draft || cell || manage || copy);
  useEffect(() => {
    if (!copyNotice) return;
    const timer = setTimeout(() => setCopyNotice(null), 3200);
    return () => clearTimeout(timer);
  }, [copyNotice]);
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 10000);
    const reload = () => {
      if (!busy) refresh(read());
    };
    window.addEventListener("storage", reload);
    if (!busy) reload();
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", reload);
    };
  }, [busy]);
  if (!data) return <p role="alert">시간표를 읽지 못했어요.</p>;
  const { book, plan } = data,
    { t, items, extra } = weekView(book, plan, week),
    subjects = book.subjects;
  async function save(next, when) {
    try {
      await localWrite(() => {
        const latest = read();
        if (
          !latest ||
          latest.raw !== data.raw ||
          latest.original !== data.original
        )
          throw Error("changed");
        const raw = JSON.stringify(next);
        bookFrom(raw);
        store.setItem(catalogKey, raw);
        refresh({ ...data, raw, book: next });
      });
      warn("");
      if (when) {
        move(when);
        edit(null);
      }
      if (manage) show(false);
      else pick(null);
      return true;
    } catch (e) {
      if (!draft && (manage || cell)) {
        show(false);
        pick(null);
      }
      warn(
        e.message === "changed"
          ? "다른 창에서 변경됐어요. 다시 열어 주세요."
          : "시간표를 저장하지 못했어요.",
      );
      return false;
    }
  }
  function change(changes) {
    save({ ...book, changes: { ...book.changes, ...changes } });
  }
  const currentCells = () => Object.fromEntries(Object.entries(items)
    .filter(([, item]) => item.value)
    .map(([slot, item]) => [slot, item.value]));
  function begin(name, copyCurrent) {
    edit(
      copyCurrent
        ? { ...t, name, id: uuid(), cells: currentCells() }
        : {
            name,
            id: uuid(),
            cells: {},
            cols: weekdayCols(5),
            rows: [
              {
                name: "1교시",
                id: uuid(),
                start: "08:00",
                end: "08:50",
                rest: false,
              },
            ],
          },
    );
    create(false);
  }
  const summary = summarizeDay(data, today, clock);
  if (onOpen) return <TodayClasses {...{ summary, subjects, onOpen }} />;
  const slots = Object.values(items);
  const lesson = slots.find((item) => item.id === selectedSlot)
    || slots.find((item) => item.id === summary.now?.id)
    || slots.find((item) => item.id === summary.upcoming?.id)
    || slots[0];
  function openLesson(item) {
    selectSlot(item.id);
    pick(item);
  }
  function beginWeekImport() {
    warn("");
    setCopyNotice(null);
    openCopy({ week, snapshotId: uuid() });
  }
  async function saveWeekImport(next, message) {
    if (!(await save(next))) return false;
    if (copy.week !== week) move(copy.week);
    setCopyNotice({ week: copy.week, message });
    openCopy(null);
    return true;
  }
  const copiedLayout = isWeekCopy(t);
  const choices = [basic, ...book.templates];
  return (
    <section className="study st-weekly">
      <div className="st-bar">
        <h1>시간표</h1>
        <select
          aria-label="템플릿 선택"
          value={t.id}
          onChange={(e) =>
            edit(
              e.target.value === "base"
                ? { ...basic, id: uuid(), name: "기본 시간표 사본" }
                : choices.find((v) => v.id === e.target.value),
            )
          }
        >
          {copiedLayout && <option value={t.id} disabled>{t.name}</option>}
          {choices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.id === t.id ? t.name : v.name}
            </option>
          ))}
        </select>
        <button onClick={() => show(true)}>과목 관리</button>
        <button
          onClick={() => {
            if (copiedLayout) begin(t.name, true);
            else edit(t === basic ? { ...t, id: uuid(), name: "기본 시간표 사본" } : t);
          }}
        >
          템플릿 편집
        </button>
        <button className="st-save" onClick={() => create(true)}>
          ＋ 템플릿 만들기
        </button>
      </div>
      <div className="st-week-grid">
        <section className="st-week-card">
          <div className="st-bar st-navigation">
            <strong>
              {week.slice(0, 4)}. {short(week)} – {short(shift(week, 6))}
            </strong>
            <button aria-label="이전 주" onClick={() => move(shift(week, -7))}>
              <DateChevron previous />
            </button>
            <button aria-label="다음 주" onClick={() => move(shift(week, 7))}>
              <DateChevron />
            </button>
            <button onClick={() => move(null)}>이번 주</button>
            <button ref={copyTrigger} className="st-copy-trigger" onClick={beginWeekImport}>{importLabel}</button>
          </div>
          {error && !copy && <p role="alert">{error}</p>}
          <div role="status" className="st-copy-status">
            {copyNotice?.week === week && copyNotice.message}
          </div>
          <Table
            {...{ t, subjects, items, week, today, clock }}
            open={openLesson}
            selectedId={lesson?.id}
            clearCell={(id) => change({ [id]: "" })}
            transfer={(e, id, targetValue) => {
              const from = e.dataTransfer.getData("application/x-lean-cell"),
                src = Object.values(items).find((v) => v.id === from);
              if (from !== id && src?.value)
                change({
                  [id]: src.value,
                  ...(!e.ctrlKey && { [from]: targetValue }),
                });
            }}
          />
          {!!extra.length && (
            <details>
              <summary>이전 시간표 기록 · {extra.length}</summary>
              {extra.map((v) => (
                <p key={v.id}>
                  {v.id.includes("/")
                    ? ""
                    : short(v.id.slice(0, 10)) +
                      " · " +
                      (+v.id.split(".")[1] + 1) +
                      "교시　"}
                  {v.value}
                </p>
              ))}
            </details>
          )}
        </section>
        <ScheduleDetail {...{ lesson, summary, clock }} open={openLesson} />
      </div>
      {copy && (
        <WeekImportDialog
          book={book}
          plan={plan}
          copy={copy}
          error={error}
          resetError={() => warn("")}
          save={saveWeekImport}
          returnFocus={copyTrigger}
          close={() => {
            warn("");
            openCopy(null);
          }}
        />
      )}
      {start && <Start begin={begin} close={() => create(false)} />}
      {draft && (
        <Studio
          start={draft}
          {...{ book, plan, week, save, error }}
          close={() => edit(null)}
        />
      )}
      {cell && (
        <Lesson
          cell={cell}
          subjects={subjects}
          close={() => pick(null)}
          manage={() => show(true)}
          save={(value) => change({ [cell.id]: value })}
        />
      )}
      {manage && (
        <Subjects
          subjects={subjects}
          done={(subjects) => save({ ...book, subjects })}
          close={() => show(false)}
        />
      )}
    </section>
  );
}
