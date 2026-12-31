import React, { useEffect, useRef, useState } from "react";
import DateChevron from "./DateChevron";
import { dateKey } from "./calendar";
import { days, monday, shift } from "./studyBook";

export function weekRange(week) {
  const end = shift(week, 6);
  const start = week.replaceAll("-", ".");
  const finish = end.slice(end.slice(0,4) === week.slice(0,4) ? 5 : 0).replaceAll("-", ".");
  return start + " – " + finish;
}

export default function WeekPicker({ value, onChange, onBack }) {
  const [month, setMonth] = useState(() => value.slice(0, 7));
  const selectedWeek = useRef(null);
  useEffect(() => { selectedWeek.current?.focus({preventScroll:true}); }, []);
  const weeks = [];
  // A week straddling two months is selectable from either month.
  for (let start = monday(month + "-01"); weeks.length < 6 && start.slice(0,7) <= month; start = shift(start, 7)) {
    weeks.push(start);
  }
  function move(delta) {
    const next = new Date(month + "-01T12:00:00");
    next.setMonth(next.getMonth() + delta);
    setMonth(dateKey(next).slice(0,7));
  }
  return (
    <div className="st-week-picker">
      <div className="st-source-nav">
        <button type="button" aria-label="이전 달" onClick={() => move(-1)}><DateChevron previous /></button>
        <strong aria-live="polite">{month.slice(0,4)}년 {Number(month.slice(5))}월</strong>
        <button type="button" aria-label="다음 달" onClick={() => move(1)}><DateChevron /></button>
      </div>
      <div className="st-date-stripe st-day-head" aria-hidden="true">
        {days.map(day => <span key={day}>{day}</span>)}
      </div>
      {weeks.map(start => (
        <button type="button" key={start} className="st-date-stripe" ref={start === value ? selectedWeek : null}
          aria-label={start + " 주 선택"} aria-pressed={start === value}
          onClick={() => onChange(start)}>
          {days.map((_, i) => {
            const date = shift(start, i);
            return <span key={date} className={date.startsWith(month) ? "" : "outside"}>
              {Number(date.slice(-2))}
            </span>;
          })}
        </button>
      ))}
      <div className="st-bar st-copy-actions">
        <button onClick={() => setMonth(dateKey(new Date()).slice(0,7))}>이번 달</button>
        <button onClick={onBack}>돌아가기</button>
      </div>
    </div>
  );
}
