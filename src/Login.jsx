import React, {createContext, useContext, useState} from "react";
import "./login.css";

export const AccountContext = createContext(null);

export function AccountButton({className}) {
  const open = useContext(AccountContext);
  return open && <button type="button" className={className} onClick={open}>계정 관리</button>;
}

// Keep old Supabase sessions. New logins can be limited to this tab.
const tabOnly = "lean.tabOnly.v1";
export function choosePersistence(keep) {
  if (keep) sessionStorage.removeItem(tabOnly);
  else sessionStorage.setItem(tabOnly, "1");
}
export const loginStorage = {
  getItem(key) {
    return (sessionStorage.getItem(tabOnly) ? sessionStorage : localStorage).getItem(key);
  },
  setItem(key,value) {
    (sessionStorage.getItem(tabOnly) ? sessionStorage : localStorage).setItem(key,value);
  },
  removeItem(key) {
    (sessionStorage.getItem(tabOnly) ? sessionStorage : localStorage).removeItem(key);
  }
};

export default function Login({onSubmit, clearError, busy, error, notice, children}) {
  const [signup,register] = useState(false);
  const [emailMode,setEmailMode] = useState(false);
  const [visible,show] = useState(false);
  return <div className="lean-entry">
    <section aria-label="Lean 로그인">
      <div className="lean-word"><span aria-hidden="true">L<i>·</i></span>Lean</div>
      {notice ? <div role="status">{notice}</div> : <form key={String(signup)} onSubmit={e=>onSubmit(e, signup)}>
        <h1>{signup?"회원가입":"로그인"}</h1>
        <label htmlFor="lean-id">아이디</label>
        <input id="lean-id" type="text" name="id" onInput={e=>setEmailMode(e.currentTarget.value.includes("@"))} placeholder={signup?"영문자로 시작하는 4~20자":"아이디 또는 기존 계정 이메일"}
          autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={busy} maxLength={signup?20:254} />
        {signup && <small>영문, 숫자, 밑줄(_) 사용 가능 · 대소문자 구분 없음</small>}
        <label htmlFor="lean-pass">비밀번호</label>
        <div className="lean-pass">
          <input id="lean-pass" name="password" type={visible?"text":"password"}
            autoComplete={signup?"new-password":"current-password"} minLength={signup?10:1} placeholder={signup?"10자 이상":"비밀번호 입력"} required disabled={busy} />
          <button type="button" onClick={()=>show(!visible)}>{visible?"숨기기":"보기"}</button>
        </div>
        {signup && <>
          <label htmlFor="lean-repeat">비밀번호 확인</label>
          <input id="lean-repeat" type="password" name="repeat" placeholder="비밀번호 다시 입력" autoComplete="new-password" required disabled={busy} />
          <small>이메일 없이 가입하므로 비밀번호를 잊으면 이메일로 복구할 수 없어요. 저장한 기록과 문제 이미지는 클라우드에 동기화돼요.</small>
        </>}
        {!signup && emailMode && <label className="lean-keep"><input type="checkbox" name="alias" disabled={busy}/>이 기기에 아이디 연결 저장 (이메일 저장)</label>}
        <label className="lean-keep"><input type="checkbox" name="keep" disabled={busy}/>로그인 유지</label>
        <button type="submit" disabled={busy}>{busy?"처리 중…":signup?"가입하고 시작하기":"로그인"}</button>
        <button className="lean-switch" type="button" disabled={busy} onClick={()=>{
          clearError(); setEmailMode(false); show(false); register(!signup);
        }}>{signup?"로그인으로 돌아가기":"회원가입"}</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      {children}
    </section>
  </div>
}
