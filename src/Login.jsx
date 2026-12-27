import React, { createContext, useContext, useState } from "react";
import "./login.css";
import { memberName } from "./workspaceStorage.js";

export const AccountContext = createContext(null);

export function AccountButton({ className }) {
  const open = useContext(AccountContext);
  return (
    open && (
      <button
        type="button"
        className={className + " profile-trigger"}
        onClick={open}
        aria-haspopup="dialog"
        aria-label="계정 설정"
        title="계정 설정"
      >
        {memberName[0]?.toUpperCase()}
      </button>
    )
  );
}

// Keep old Supabase sessions. New logins can be limited to this tab.
const tabOnly = "lean.tabOnly.v1";
export function choosePersistence(keep) {
  if (keep) sessionStorage.removeItem(tabOnly);
  else sessionStorage.setItem(tabOnly, "1");
}
export const loginStorage = {
  getItem(key) {
    return (
      sessionStorage.getItem(tabOnly) ? sessionStorage : localStorage
    ).getItem(key);
  },
  setItem(key, value) {
    (sessionStorage.getItem(tabOnly) ? sessionStorage : localStorage).setItem(
      key,
      value,
    );
  },
  removeItem(key) {
    (sessionStorage.getItem(tabOnly)
      ? sessionStorage
      : localStorage
    ).removeItem(key);
  },
};

export default function Login({
  onSubmit,
  clearError,
  busy,
  error,
  notice,
  children,
}) {
  const [signup, register] = useState(false);
  const [visible, show] = useState(false);
  return (
    <div className="lean-entry">
      <section aria-label="Lean 로그인">
        <div className="lean-word">
          <span>Lean</span>
        </div>
        <div className="lean-fields">
          {notice ? (
            <div role="status">{notice}</div>
          ) : (
            <form key={String(signup)} onSubmit={(e) => onSubmit(e, signup)}>
              <h1>{signup ? "회원가입" : "로그인"}</h1>
              <label htmlFor="lean-id">아이디</label>
              <input
                id="lean-id"
                type="text"
                name="id"
                placeholder={signup ? "영문자로 시작하는 4~20자" : undefined}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                disabled={busy}
                maxLength={20}
              />
              <label htmlFor="lean-pass">비밀번호</label>
              <div className="lean-pass">
                <input
                  id="lean-pass"
                  name="password"
                  type={visible ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  minLength={signup ? 8 : 1}
                  placeholder={signup ? "8자 이상" : undefined}
                  required
                  disabled={busy}
                />
                <button type="button" onClick={() => show(!visible)}>
                  {visible ? "숨기기" : "보기"}
                </button>
              </div>
              {signup && (
                <>
                  <label htmlFor="lean-repeat">비밀번호 확인</label>
                  <input
                    id="lean-repeat"
                    type="password"
                    name="repeat"
                    autoComplete="new-password"
                    required
                    disabled={busy}
                  />
                </>
              )}
              <label className="lean-keep">
                <input type="checkbox" name="keep" disabled={busy} />
                로그인 유지
              </label>
              <button type="submit" disabled={busy} aria-busy={busy}>
                {signup ? "가입하고 시작하기" : "로그인"}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 12h16m-6-6 6 6-6 6" />
                </svg>
              </button>
              <button
                className="lean-switch"
                type="button"
                disabled={busy}
                onClick={() => {
                  clearError();
                  show(false);
                  register(!signup);
                }}
              >
                {signup ? "로그인으로 돌아가기" : "회원가입"}
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          {children}
        </div>
      </section>
    </div>
  );
}
