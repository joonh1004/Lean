import React, { useState, useRef, useEffect } from "react";
import DateChevron from "./DateChevron";
import { dateKey, monthDays } from "./calendar";

const weekdays = [..."일월화수목금토"];

export function dayTitle(day) {
  return Number(day.slice(5,7)) + "월 " + Number(day.slice(8)) + "일 (" +
    weekdays[new Date(day+"T12:00:00").getDay()] + ")";
}

export default function MultiDateCalendar({ initialDay, selected, onChange, onDone, disabled }) {
  const today = dateKey(new Date());
  const [month, setMonth] = useState(() => (selected[0] || initialDay || today).slice(0,7));
  const [year, number] = month.split("-").map(Number);
  const days = monthDays(year, number - 1);
  const board = useRef(null);
  useEffect(() => {
    // Move focus off the text input so the iPad keyboard closes.
    board.current?.focus({preventScroll:true});
    board.current?.scrollIntoView({block:"nearest"});
  }, []);
  function move(delta) {
    const next = new Date(month+"-01T12:00:00");
    next.setMonth(next.getMonth()+delta);
    setMonth(dateKey(next).slice(0,7));
  }
  return (
    <section id="record-dates" className="date-board" aria-label="여러 날짜 선택"
      ref={board} tabIndex={-1}>
      <div className="date-month">
        <strong aria-live="polite">{year}년 {number}월</strong>
        <button type="button" disabled={disabled || month===today.slice(0,7)}
          onClick={()=>setMonth(today.slice(0,7))}>이번 달</button>
        <button type="button" disabled={disabled || month==="0001-01"} aria-label="이전 달"
          onClick={()=>move(-1)}><DateChevron previous /></button>
        <button type="button" disabled={disabled || month==="9999-12"} aria-label="다음 달"
          onClick={()=>move(1)}><DateChevron /></button>
      </div>
      <div className="date-days">
        {weekdays.map(day=><span key={day} aria-hidden="true">{day}</span>)}
        {days.map(day=>{
          if (!day.startsWith(month+"-")) return <span key={day} aria-hidden="true"/>;
          const chosen = selected.includes(day);
          return <button type="button" key={day} disabled={disabled}
            aria-label={day} aria-pressed={chosen} aria-current={day===today?"date":undefined}
            onClick={()=>onChange(chosen?selected.filter(d=>d!==day):[...selected,day].sort())}>
            {Number(day.slice(8))}
          </button>;
        })}
      </div>
      <div className="date-footer">
        <button type="button" disabled={disabled || !selected.length} onClick={()=>onChange([])}>전체 해제</button>
        <span aria-live="polite">{selected.length}개 선택</span>
        <button type="button" disabled={disabled} onClick={onDone}>선택 완료</button>
      </div>
    </section>
  );
}
