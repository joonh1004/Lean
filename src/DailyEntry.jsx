import { AccountButton } from "./Login.jsx";
import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import { dateKey } from "./calendar";
import {
  STORAGE_KEY,
  defaultState,
  assignDay,
  canEnter,
  completeDay,
  parseState,
  addQuote,
  saveQuoteState,
} from "./quotes";
import QuoteLibrary from "./QuoteLibrary";
import { QuoteContext } from "./QuoteContext";
import { localWrite, workspaceStorage } from "./workspaceStorage.js";
import { usePendingSubmission } from "./useEditorSession.js";
import "./editor.css";
const todayKey = () => dateKey(new Date());
const storageMessage =
  "이 브라우저에 저장하지 못했어. 저장 설정을 확인하고 다시 시도해줘.";
function readSession(day) {
  let state;
  let raw;
  try {
    raw = workspaceStorage.getItem(STORAGE_KEY);
    state = raw === null ? defaultState() : parseState(raw);
  } catch {
    return {
      day,
      state: null,
      error: "저장된 문구를 읽을 수 없어. 기존 데이터는 변경하지 않았어.",
    };
  }
  const assigned = assignDay(state, day);
  try {
    if (raw === null || assigned !== state) saveQuoteState(workspaceStorage, assigned);
    return { day, state: assigned, error: "" };
  } catch {
    return { day, state: assigned, error: storageMessage };
  }
}
export default function DailyEntry({ children, entry, session, pending }) {
  const { didCommitSession, isPending, setSession } = entry;
  const [managing, setManaging] = useState(false);
  const requestedDay = useRef(null);
  useLayoutEffect(() => {
    didCommitSession(session);
  }, [didCommitSession, session]);
  async function refresh(force = false) {
    if (isPending()) return;
    const day = todayKey();
    if (!force && requestedDay.current === day) return;
    requestedDay.current = day;
    let next;
    try { next = await localWrite(() => readSession(day)); }
    catch { next = { day, state: null, error: '작업공간을 열 수 없어요. 이 탭을 새로고침해 주세요.' }; }
    if (requestedDay.current === day) setSession(next);
  }
  async function commit(next) {
    const assigned = assignDay(next, session.day);
    await localWrite(() => {
      if (todayKey() !== session.day) throw new Error("Day changed; reload");
      saveQuoteState(workspaceStorage, assigned, session.state);
    });
    setSession(current => current?.day === session.day ? { ...session, state: assigned, error: "" } : current);
  }
  useEffect(() => {
    const checkDay = () => { void refresh(); };
    checkDay();
    const timer = setInterval(checkDay, 15000);
    window.addEventListener("focus", checkDay);
    document.addEventListener("visibilitychange", checkDay);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", checkDay);
      document.removeEventListener("visibilitychange", checkDay);
    };
  }, [pending]);
  async function finish(input, composing) {
    const day = todayKey();
    if (day !== session.day) {
      await refresh();
      return;
    }
    const next = completeDay(session.state, day, input, composing);
    if (next === session.state) return;
    await commit(next);
  }
  async function addFirst(text) {
    if (!text.trim()) return;
    await commit(addQuote(session.state, text));
  }
  function reportStorageError() {
    setSession(current => current?.day === session.day ? { ...current, error: storageMessage } : current);
  }
  if (!session) return null;
  if (!session.state)
    return (
      <div className="quote-stage">
        <section className="quote-panel">
          <h1>문구 저장소</h1>
          <p role="alert">{session.error}</p>
          <button
            className="primary"
            onClick={() => refresh(true)}
          >
            다시 시도
          </button>
        </section>
      </div>
    );
  const shared = { state: session.state, day: session.day, commit };
  if (session.state.days[session.day]?.completed)
    return (
      <QuoteContext.Provider value={shared}>{children}</QuoteContext.Provider>
    );
  if (managing)
    return (
      <QuoteContext.Provider value={shared}>
        <div className="shell quote-manager-shell">
          <main className="quote-manager-stage">
            <QuoteLibrary onReturn={() => setManaging(false)} />
          </main>
        </div>
      </QuoteContext.Provider>
    );
  return (
    <QuoteGate
      key={session.day}
      day={session.day}
      quote={
        session.state.quotes.length
          ? session.state.days[session.day]?.text
          : undefined
      }
      error={session.error}
      onStorageError={reportStorageError}
      onFinish={finish}
      onAdd={addFirst}
      onManage={() => setManaging(true)}
    />
  );
}
function followsKeyboard() {
  return window.visualViewport &&
    (navigator.maxTouchPoints > 0 || window.matchMedia("(any-pointer: coarse)").matches);
}
function fitTextarea(element) {
  if (!element) return;
  // Touch keyboards can pan the page to the caret when a focused textarea
  // changes height, even if its final height would have been the same.
  if (followsKeyboard()) return;
  element.style.height = "auto";
  const style = getComputedStyle(element);
  const contentHeight =
    element.scrollHeight +
    parseFloat(style.borderTopWidth) +
    parseFloat(style.borderBottomWidth);
  element.style.height = `${Math.min(240, Math.max(112, contentHeight))}px`;
  element.style.overflowY = contentHeight > 240 ? "auto" : "hidden";
}

function bindQuoteViewport(stage) {
  const view = window.visualViewport;
  if (!followsKeyboard()) return;
  let frame = 0;
  function reset() {
    stage.removeAttribute("data-quote-viewport");
    stage.style.removeProperty("--quote-height");
    stage.style.removeProperty("--quote-top");
  }
  function measure() {
    frame = 0;
    if (Math.abs(view.scale - 1) > 0.01) {
      reset();
      return;
    }
    const height = Math.floor(view.height);
    if (height <= 0) return;
    // The keyboard can move the visible rectangle without a window resize.
    // A fixed stage only needs the offset within the layout viewport.
    stage.style.setProperty("--quote-height", height + "px");
    stage.style.setProperty("--quote-top", Math.max(0, Math.round(view.offsetTop)) + "px");
    stage.dataset.quoteViewport = height < 590 ? "compact" : "full";
  }
  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(measure);
  }
  const events = [
    [view, "resize"], [view, "scroll"], [window, "resize"], [window, "scroll"],
    [window, "pageshow"], [stage, "focusin"], [stage, "focusout"],
  ];
  for (const [target, type] of events) target.addEventListener(type, schedule);
  measure();
  return () => {
    for (const [target, type] of events) target.removeEventListener(type, schedule);
    window.cancelAnimationFrame(frame);
    reset();
  };
}

function QuoteGate({
  day, quote, error, onStorageError, onFinish, onAdd, onManage,
}) {
  const [input, setInput] = useState("");
  const { pending, isPending, run } = usePendingSubmission();
  const stage = useRef(null);
  useLayoutEffect(() => bindQuoteViewport(stage.current), []);
  const compositionRef = useRef(false),
    field = useRef(null);
  function updateInput(e) {
    if (!isPending()) setInput(e.currentTarget.value);
  }
  function finishComposition(e) {
    compositionRef.current = false;
    updateInput(e);
  }
  useLayoutEffect(() => {
    fitTextarea(field.current);
  }, [input, quote]);
  useEffect(() => {
    const resize = () => fitTextarea(field.current);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useLayoutEffect(() => {
    // Never show the first-quote draft as a completed transcription.
    setInput("");
    field.current?.focus({ preventScroll: true });
  }, [quote]);
  // A final Hangul syllable can stay under composition until the user taps Start.
  const matched = canEnter(input, quote);
  return (
    <div ref={stage} className="quote-stage">
      <section className="quote-panel" aria-label="오늘의 문구">
        <div className="quote-meta">
          <AccountButton />
          <time dateTime={day}>{day.replaceAll("-", ". ")}</time>
        </div>
        {quote ? (
          <>
            <blockquote>{quote}</blockquote>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (compositionRef.current) field.current.blur();
                const value = field.current.value;
                if (canEnter(value, quote, compositionRef.current)) {
                  void run(
                    true,
                    () => onFinish(value, compositionRef.current),
                    onStorageError,
                  );
                }
              }}
            >
              <label htmlFor="quote-input">문구 입력</label>
              <textarea
                id="quote-input"
                ref={field}
                value={input}
                disabled={!!pending}
                onChange={updateInput}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing &&
                      !compositionRef.current && matched) {
                    e.preventDefault();
                    e.currentTarget.form.requestSubmit();
                  }
                }}
                onCompositionStart={() => {
                  if (isPending()) return;
                  compositionRef.current = true;
                }}
                onCompositionEnd={finishComposition}
                onBlur={finishComposition}
              />
              <div className="quote-actions">
                <button
                  className="primary"
                  type="submit"
                  disabled={!!pending || !matched}
                >
                  시작
                </button>
              </div>
            </form>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (input.trim()) void run(true, () => onAdd(input), onStorageError);
            }}
          >
            <h1>첫 문구</h1>
            <textarea
              id="first-quote"
              aria-label="문구"
              ref={field}
              value={input}
              disabled={!!pending}
              onChange={updateInput}
            />
            <div className="quote-actions">
              <button className="primary" disabled={!!pending || !input.trim()}>
                저장
              </button>
            </div>
          </form>
        )}
        <button
          className="manage-quotes"
          disabled={!!pending}
          onClick={() => {
            if (!isPending()) onManage();
          }}
        >
          명언 관리
        </button>
        {!pending && error && (
          <p className="storage-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
