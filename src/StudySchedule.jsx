import React, { useEffect, useState, useRef } from "react";
import { dateKey } from "./calendar";
import "./study.css";
import { workspaceStorage, localWrite } from "./workspaceStorage.js";

// 정규 시간표. 두 교시 사이의 빈 시간은 휴식 또는 식사로 표시합니다.
const periods = [
  ["08:00", "08:50"],
  ["09:00", "10:15"],
  ["10:30", "12:00"],
  ["13:10", "14:30"],
  ["14:45", "16:15"],
  ["16:30", "18:00"],
  ["19:10", "20:40"],
  ["20:55", "21:50"],
  ["22:05", "22:55"],
];
const teachers = {
  국어: ["김승리", "범작가"],
  수학: ["현우진"],
  영어: ["이명학"],
  한국사: ["이다지"],
  사회: ["이다지"],
  과학: ["정석준"],
};
const subjects = Object.keys(teachers);
const days = [..."월화수목금토일"];
const storageKey = "lean.study.v1";
const cell = (date, i) => date + "." + i;
const short = (date) => date.slice(5).replace("-", "/");
const pause = (i) => (i === 2 ? "점심" : i === 5 ? "저녁" : "휴식");
function shift(day, n) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
function readPlan() {
  const value = JSON.parse(workspaceStorage.getItem(storageKey) ?? "{}");
  if (
    !value ||
    Array.isArray(value) ||
    typeof value !== "object" ||
    Object.values(value).some((v) => typeof v !== "string")
  )
    throw Error();
  return value;
}
function tone(name) {
  if (subjects.includes(name)) return subjects.indexOf(name) % 6;
  return [...name].reduce((n, c) => ((n * 31) % 997) + c.charCodeAt(0), 0) % 6;
}
export default function StudySchedule({ onOpen }) {
  const [now, setNow] = useState(() => new Date());
  const [offset, move] = useState(0);
  const [plan, setPlan] = useState(() => {
    try {
      return readPlan();
    } catch {
      return null;
    }
  });
  const [edit, setEdit] = useState(null);
  const [message, notify] = useState("");
  const dialog = useRef(null);
  const grid = useRef(null);
  useEffect(() => {
    const box = grid.current;
    if (!box) return;
    const todayCell = box.querySelector(".st-today");
    box.scrollLeft = todayCell ? todayCell.offsetLeft - box.clientWidth / 2 : 0;
  }, [offset, now.toDateString()]);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 10000);
    function refresh() {
      try {
        setPlan(readPlan());
      } catch {
        setPlan(null);
      }
    }
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", tick);
    };
  }, []);
  useEffect(() => {
    if (edit) dialog.current.showModal();
  }, [edit]);
  if (!plan)
    return (
      <p role="alert">
        시간표를 읽지 못했어요. 브라우저 저장 설정을 확인해 주세요.
      </p>
    );
  const today = dateKey(now);
  const monday = shift(today, -((now.getDay() + 6) % 7) + 7 * offset);
  const week = days.map((_, i) => shift(monday, i));
  const clock = now.toTimeString().slice(0, 5);
  const current = periods.findIndex(([a, b]) => a <= clock && clock < b);
  const next = periods.findIndex(([a]) => a > clock);
  function label(i) {
    return i + 1 + "교시 · " + (plan[cell(today, i)] || "미정");
  }
  const status =
    current >= 0
      ? label(current)
      : next === 0
        ? "학습 시작 전"
        : next < 0
          ? "오늘 학습 종료"
          : pause(next - 1) + " 시간";
  async function save(update) {
    try {
      await localWrite(() => {
        const fresh = readPlan();
        const result = update(fresh);
        workspaceStorage.setItem(storageKey, JSON.stringify(fresh));
        setPlan(fresh);
        notify(result);
        dialog.current?.close();
      });
    } catch {
      notify("저장하지 못했어요. 브라우저 저장 공간과 권한을 확인해 주세요.");
    }
  }
  function dragProps(id, name) {
    const type = "application/x-lean-cell";

    return {
      draggable: !!name,
      style: { cursor: name ? "grab" : "pointer" },

      onDragStart(e) {
        e.dataTransfer.setData(type, id);
        e.dataTransfer.effectAllowed = "copyMove";
      },

      onDragOver(e) {
        if (!e.dataTransfer.types.includes(type)) return;
        e.preventDefault();

        e.dataTransfer.dropEffect = name
          ? "none"
          : e.ctrlKey ? "copy" : "move";
      },

      onDrop(e) {
        e.preventDefault();

        const from = e.dataTransfer.getData(type);

        if (!from || from === id || name || !plan[from])
          return;

        const copy = e.ctrlKey;

        save((data) => {
          if (data[from] !== plan[from] || data[id]) {
            return "시간표가 변경됐어요. 다시 시도해 주세요.";
          }

          data[id] = data[from];

          if (!copy) delete data[from];

          return "";
        });
      },
    };
  }
  const banner = (
    <div className="st-banner">
      <div>
        <small>지금　{clock}</small>
        <strong>{status}</strong>
      </div>
      <div>
        <small>{next < 0 ? "내일 08:00" : "다음　" + periods[next][0]}</small>
        {next < 0
          ? "1교시 · " + (plan[cell(shift(today, 1), 0)] || "미정")
          : label(next)}
      </div>
      {onOpen ? (
        <button onClick={onOpen}>시간표 열기 →</button>
      ) : (
        <span>
          오늘 배정
          <b>{periods.filter((_, i) => plan[cell(today, i)]).length} / 9</b>
        </span>
      )}
    </div>
  );
  if (onOpen) return <div className="study">{banner}</div>;
  function change(n) {
    move(n);
    notify("");
  }
  return (
    <section className="study">
      <div className="st-bar">
        <h1>시간표</h1>
      </div>
      {banner}
      <div className="st-bar">
        <button aria-label="이전 주" onClick={() => change(offset - 1)}>
          ‹
        </button>
        <strong>
          {monday.slice(0, 4)}. {short(monday)} – {short(week[6])}
        </strong>
        <button aria-label="다음 주" onClick={() => change(offset + 1)}>
          ›
        </button>
        <button onClick={() => change(0)}>이번 주</button>
        <small role="status">{message}</small>
      </div>
      <div className="st-scroll" ref={grid}>
        <table aria-label="주간 공부 시간표">
          <thead>
            <tr>
              <th>교시</th>
              {week.map((day, d) => (
                <th key={day} className={day === today ? "st-today" : ""}>
                  {days[d]} <small>{short(day)}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map(([start, end], i) => (
              <React.Fragment key={start}>
                <tr>
                  <th scope="row">
                    {i + 1}교시{i === 8 ? " · 자율" : ""}
                    <small>
                      {start}–{end}
                    </small>
                  </th>
                  {week.map((day, d) => {
                    const id = cell(day, i),
                      name = plan[id] || "";
                    return (
                      <td key={day} className={day === today ? "st-col" : ""}>
                        <button
                          {...dragProps(id, name)}
                          aria-current={
                            day === today && current === i ? "time" : undefined
                          }
                          data-tone={name ? tone(name.split(" (")[0]) : undefined}
                          aria-label={
                            day +
                            " " +
                            days[d] +
                            "요일 " +
                            (i + 1) +
                            "교시 " +
                            (name || "빈칸")
                          }
                          onClick={() => {
                            notify("");
                            setEdit({
                              id,
                              name,
                              title:
                                short(day) +
                                " (" +
                                days[d] +
                                ") · " +
                                (i + 1) +
                                "교시",
                              start,
                              end,
                            });
                          }}
                        >
                          {name ? (
                            <>
                              <div>{name.split(" (")[0]}</div>

                              {name.includes(" (") && (
                                <small
                                  style={{
                                    display: "block",
                                    fontSize: "11px",
                                    marginTop: "3px",
                                  }}
                                >
                                  ({name.split(" (")[1]}
                                </small>
                              )}
                            </>
                          ) : (
                            "+"
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
                {(i === 2 || i === 5) && (
                  <tr>
                    <td className="st-meal" colSpan={8}>
                      <span>
                        {pause(i)}　{end} – {periods[i + 1][0]}
                      </span>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="st-title"
        onClose={() => setEdit(null)}
      >
        {edit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = e.currentTarget.subject.value.trim();
              if (name)
                save((data) => {
                  data[edit.id] = name;
                  return "";
                });
            }}
          >
            <h2 id="st-title">{edit.title}</h2>
            <p>
              {edit.start} – {edit.end}
            </p>
            <input
              type="hidden"
              name="subject"
              value={edit.selected || ""}
            />

            <div
              className="st-chips"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: "8px",
              }}
            >
              {subjects.map((s) => (
                <button
                  type="button"
                  key={s}
                  style={{
                    background:
                      edit.subject === s ? "#365789" : "#f0f4fa",
                    color:
                      edit.subject === s ? "white" : "#243247",
                  }}
                  onClick={() => {
                    setEdit({
                      ...edit,
                      subject: s,
                      selected:
                        teachers[s].length === 1
                          ? `${s} (${teachers[s][0]})`
                          : "",
                    });
                  }}
                >
                  {s}
                </button>
              ))}
            </div>

            {edit.subject === "국어" && (
              <>
                <p>선생님 선택</p>

                <div className="st-chips">
                  {teachers.국어.map((teacher) => (
                    <button
                      type="button"
                      key={teacher}
                      style={{
                        background:
                          edit.selected === `국어 (${teacher})`
                            ? "#365789"
                            : "#f0f4fa",
                        color:
                          edit.selected === `국어 (${teacher})`
                            ? "white"
                            : "#243247",
                      }}
                      onClick={() =>
                        setEdit({
                          ...edit,
                          selected: `국어 (${teacher})`,
                        })
                      }
                    >
                      {teacher}
                    </button>
                  ))}
                </div>
              </>
            )}

            {edit.subject && edit.subject !== "국어" && (
              <p>담당 선생님 · {teachers[edit.subject][0]}</p>
            )}
            {message && <p role="alert">{message}</p>}
            <div className="st-bar">
              {edit.name && (
                <button
                  type="button"
                  onClick={() =>
                    save((data) => {
                      delete data[edit.id];
                      return "";
                    })
                  }
                >
                  비우기
                </button>
              )}
              <button
                style={{ marginLeft: "auto" }}
                type="button"
                onClick={() => dialog.current.close()}
              >
                취소
              </button>
              <button className="st-save">저장</button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
