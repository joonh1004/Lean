import React, { useRef, useState } from 'react';
import { captureLocal, importLocal, localGuard, registry, restoreLocal, finishRestore, withUnchangedLocal } from './syncLocal.js';
import { createSyncRemote, decodeSnapshot, digest, encodeSnapshot, syncStatus } from './syncProtocol.js';
import config from 'virtual:lean-sync-config';
import './sync.css';
import { bindMember, memberName } from './workspaceStorage.js';
import Login, { AccountContext, choosePersistence } from './Login.jsx';
import { useAutoSync } from './useAutoSync.js';

const supported = () => window.isSecureContext && navigator.locks && crypto.subtle && window.indexedDB;
const statusText = {
  empty: '클라우드에 아직 저장된 작업공간이 없어요.',
  same: '이 브라우저와 클라우드가 같아요.',
  local: '이 브라우저의 저장된 내용이 변경됐어요.',
  cloud: '클라우드에 더 새 버전이 있어요.',
  conflict: '두 복사본이 다르거나 공통 기준이 없어요. 자동으로 합치지 않아요.',
  unreadable: '현재 클라우드 복사본을 읽을 수 없어요. 일반 전송과 다운로드는 차단했어요.',
};
function readable(payload) {
  if (payload === null) return false;
  try { decodeSnapshot(payload); return true; }
  catch { return false; }
}
const keyFor = (owner, id) => `lean.sync.base.v1.${config.url}.${owner}.${id}`;
function readBase(owner) {
  try { return JSON.parse(localStorage.getItem(keyFor(owner, registry().id))); }
  catch { return null; }
}
function remember(owner, id, revision, payload) {
  // This is only a comparison hint: lack of storage must not hide a completed write.
  try { localStorage.setItem(keyFor(owner, id), JSON.stringify({ revision, payload })); } catch { }
}
function saveFile(payload) {
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'lean-cloud-backup.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function SyncPanel({ problemSave, children }) {
  const profile = useRef(null);
  const [logoSlot, setLogoSlot] = useState(null);
  const dialog = useRef(null), client = useRef(null), working = useRef(false);
  const [sessionUser, setUser] = useState(undefined), [busy, setBusy] = useState(false);
  const [comparison, setComparison] = useState(null), [message, setMessage] = useState(''), [error, setError] = useState('');
  // Ignore restored sessions from the old login flow.
  const account = sessionUser && !/^[a-z][a-z0-9_]{3,19}@lean-users[.]invalid$/.test(sessionUser.email || "") ? null : sessionUser;
  const [verified, setVerified] = useState(null);
  const user = verified && verified.id === account?.id ? account : null;
  const {auto, ready: synced} = useAutoSync({ config: supported() ? config : null, client, dialog, working, user, setUser, setComparison, problemSave, readBase, remember });
  const [authError, setAuthError] = useState("");
  React.useEffect(() => {
    let closed = false;
    setAuthError("");
    if (!account) {
      setVerified(null);
      dialog.current?.close();
      return;
    }
    // Confirm access through the owner's RLS policy before mounting local records.
    async function check() {
      try {
        const {data, error} = await client.current.from("lean_sync_workspace")
          .select("owner_id,username,original_owner,role,revision").eq("owner_id", account.id).maybeSingle();
        if (closed) return;
        if (error || !data) throw Error();
        bindMember(data, account.id);
        // Only reuse a workspace after confirming the owner and server revision.
        const base = readBase(account.id);
        const current = Number.isSafeInteger(data.revision) && data.revision > 0 &&
          base?.revision === data.revision && /^[a-f0-9]{64}$/.test(base.payload);
        setVerified({ id: account.id, admin: data.role === "admin", current });
      } catch {
        if (!closed) setAuthError("계정 정보를 확인하지 못했어요. 인터넷 연결과 Supabase의 003 역할 SQL 적용 여부를 확인해 주세요.");
      }
    }
    void check();
    return () => { closed = true; };
  }, [account?.id]);
  let backups = [];
  try { if (user) backups = registry().backups; } catch { }

  async function run(action, onError) {
    if (working.current) return;
    working.current = true;
    setBusy(true); setError(''); setMessage('');
    try { await action(); }
    catch (err) { onError?.(); setError(err instanceof Error ? err.message : '동기화 요청을 완료하지 못했어요. 다시 비교해 주세요.'); }
    finally { working.current = false; setBusy(false); }
  }
  async function signIn(event, signup) {
    event.preventDefault();
    const form = event.currentTarget;
    const inputs = new FormData(form);
    await run(async () => {
      const id = inputs.get("id").trim().toLowerCase();
      const password = inputs.get("password");
      const validId = /^[a-z][a-z0-9_]{3,19}$/.test(id);
      if (!validId) throw Error("아이디는 영문자로 시작하는 4~20자의 영문, 숫자, 밑줄 조합이에요.");
      if (signup && password !== inputs.get("repeat")) throw Error("비밀번호가 일치하지 않아요.");
      if (signup && new TextEncoder().encode(password).length > 72) throw Error("비밀번호는 72바이트 이하로 입력해 주세요.");
      choosePersistence(inputs.has("keep"));
      const credentials = {email: id + "@lean-users.invalid", password};
      const {data,error} = signup
        ? await client.current.auth.signUp(credentials)
        : await client.current.auth.signInWithPassword(credentials);
      if (error?.status === 429) throw Error("요청이 너무 많아요. 잠시 후 다시 시도해 주세요.");
      if (signup && (["user_already_exists","email_exists"].includes(error?.code) || /already registered|already exists/i.test(error?.message || "")))
        throw Error("이미 사용 중인 아이디예요.");
      if (signup && error) throw Error("가입하지 못했어요. 아이디 중복과 가입 설정을 확인해 주세요.");
      if (error || !data.user) throw Error("아이디 또는 비밀번호를 확인해 주세요.");
      if (!data.session) throw Error("로그인을 완료하지 못했어요. 가입 설정을 확인해 주세요.");
      setUser(data.user);
      setComparison(null);
      setMessage('');
    });
  }
  async function signOut() {
    await run(async () => {
      const { error } = await client.current.auth.signOut({ scope: 'local' });
      if (error) throw new Error('로그아웃 요청이 실패했어요. 연결을 확인하고 다시 시도하세요.');
      setUser(null); setComparison(null);
      location.reload();
      setMessage('로그아웃했어요. 이 브라우저에 저장된 내용은 그대로예요.');
    });
  }
  const remote = () => createSyncRemote(client.current);
  const invalidate = () => setComparison(null);

  async function compare() {
    invalidate();
    await run(async () => {
      const [cloud, guard] = await Promise.all([remote().read(user.id), localGuard()]);
      const unreadable = cloud.payload !== null && !readable(cloud.payload);
      let previous = null;
      if (unreadable) {
        const backup = await remote().previous(user.id, cloud.revision);
        if (readable(backup)) previous = backup;
      }
      let localPayload = null, localError = '';
      try { localPayload = await encodeSnapshot(await captureLocal(guard)); }
      catch (err) { localError = err.message; }
      const cloudHash = unreadable ? null : await digest(cloud.payload);
      const localHash = await digest(localPayload);
      const status = await withUnchangedLocal(guard, () => {
        const result = unreadable ? 'unreadable' : syncStatus(readBase(user.id), { ...cloud, payload: cloudHash }, localHash);
        if (result === 'same') { remember(user.id, registry().id, cloud.revision, cloudHash); finishRestore(); }
        return result;
      });
      setComparison({ owner: user.id, cloud, cloudHash, guard, localPayload, localError, previous, status });
    });
  }
  async function send(source) {
    const { cloud, guard, localPayload, previous, status } = comparison;
    const repair = status === 'unreadable';
    if (source === 'previous' && !repair) return;
    const payload = source === 'previous' ? previous : localPayload;
    if (payload === null) return;
    const confirmText = repair
      ? `읽을 수 없는 클라우드 버전 ${cloud.revision}을 ${source === 'previous' ? '검증된 이전 클라우드 백업' : '이 브라우저의 저장된 복사본(문제 원본 포함)'}으로 교체해 복구할까요? 이전 클라우드 백업과 이 브라우저의 데이터는 그대로 둡니다.`
      : cloud.payload === null
        ? '저장된 작업공간 전체(문제 원본 포함)를 Supabase에 처음 복사할까요?'
        : '클라우드 작업공간 전체를 이 브라우저의 복사본으로 교체할까요? 직전 클라우드 복사본 하나만 백업됩니다.';
    if (!window.confirm(confirmText)) return;
    await run(() => withUnchangedLocal(guard, async () => {
      const api = remote();
      const hash = await digest(payload);
      const revision = await api[repair ? 'repair' : 'write'](user.id, cloud.revision, payload);
      if (revision === null) throw new Error('다른 기기가 먼저 저장했어요. 덮어쓰지 않았습니다. 다시 비교해 주세요.');
      if (revision !== cloud.revision + 1) throw new Error('저장 결과를 확인하지 못했어요. 다시 비교해 주세요.');
      const result = await api.read(user.id);
      if (result.revision !== revision || result.payload !== payload)
        throw new Error('전송 이후 클라우드가 바뀌었거나 확인할 수 없어요. 다시 비교해 주세요.');
      if (source === 'local') { remember(user.id, registry().id, revision, hash); finishRestore(); }
      invalidate();
      setMessage(`클라우드 버전 ${revision} ${repair ? '복구' : '저장'}를 확인했어요.`);
    }), invalidate);
  }
  async function download() {
    if (problemSave.isPending()) return;
    const { owner, cloud, cloudHash, guard } = comparison;
    if (!window.confirm('저장하지 않은 편집은 사라져요. 지금 저장된 작업공간은 로컬 백업으로 남기고, 비교한 클라우드 버전을 열까요?')) return;
    await run(async () => {
      const verifyAccount = async () => {
        const { data, error } = await client.current.auth.getSession();
        if (error || user.id !== owner || data?.session?.user?.id !== owner)
          throw new Error('동기화 계정을 확인하지 못했어요. 다시 로그인하고 비교해 주세요.');
      };
      await importLocal(decodeSnapshot(cloud.payload), guard, {
        verifyRemote: async () => {
          await verifyAccount();
          const current = await remote().read(owner);
          if (current.revision !== cloud.revision || current.payload !== cloud.payload)
            throw new Error('클라우드가 바뀌었어요. 다시 비교해 주세요.');
          await verifyAccount();
        },
        afterActivate: id => remember(owner, id, cloud.revision, cloudHash),
      });
      location.reload();
    }, invalidate);
  }
  async function savePrevious() {
    await run(async () => {
      const payload = await remote().previous(user.id);
      if (payload === null) { setMessage('이전 클라우드 백업이 아직 없어요.'); return; }
      saveFile(payload);
      setMessage('이전 클라우드 백업 파일을 내보냈어요. 개인 정보가 포함돼 있어요.');
    });
  }

  if (!config || !supported()) return <Login notice={!config ? "Supabase 연결 설정을 확인해 주세요." : "HTTPS와 최신 브라우저가 필요해요."} />;
  if (account === undefined && !auto) return null;
  if (account === undefined) return <Login notice={auto}>
    {auto && <button onClick={() => location.reload()}>다시 시도</button>}
  </Login>;
  if (!account) return <Login clearError={() => setError("")} onSubmit={signIn} busy={busy} error={error} />;
  if (!user && !authError) return null;
  if (!user) return <Login notice={authError} error={error}>
    {authError && <><button onClick={() => location.reload()}>다시 시도</button>
      <button disabled={busy} onClick={signOut}>로그아웃</button></>}
  </Login>;
  const open = () => { if (!problemSave.isPending()) dialog.current?.showModal(); };
  const ready = synced || verified.current;
  const issue = ["로컬 백업", "충돌 · 비교 필요", "동기화 재시도", "연결 오류"].includes(auto);
  return <>
    {ready && <dialog ref={profile} className="logout-panel" aria-label="계정 설정"
      onCancel={event => { if (working.current) event.preventDefault(); }}>
      <button type="button" className="logout-close" aria-label="닫기" disabled={busy}
        onClick={() => profile.current.close()}>×</button>
      {error && <p role="alert">{error}</p>}
      <div ref={setLogoSlot} />
      {backups.length > 0 && <button type="button" className="sync-access" onClick={() => { profile.current.close(); open(); }}>계정 관리 및 동기화</button>}
      <button type="button" className="logout-action" disabled={busy} onClick={signOut}>로그아웃</button>
    </dialog>}
    {ready ? <AccountContext.Provider value={() => {
      if (problemSave.isPending() || working.current) return;
      setError("");
      profile.current?.showModal();
    }}>{children(verified.admin, client.current, verified.id, logoSlot)}</AccountContext.Provider> :
      issue ? <Login notice={auto}>
        <button onClick={open}>계정 관리 및 동기화</button>
      </Login> : null}
    {ready && issue && <button type="button" className="sync-launch" onClick={open}>{auto}</button>}
    <dialog ref={dialog} aria-busy={busy} className="sync-panel" aria-labelledby="sync-title"
      onCancel={event => { if (working.current) event.preventDefault(); }}>
      <header><h2 id="sync-title">기기 동기화</h2>
        <button type="button" disabled={busy} onClick={() => dialog.current.close()}>닫기</button></header>
      <p>로그아웃해도 이 브라우저에 저장된 기록은 남아요.</p>
            <p>계정: {memberName}</p>
            <div className="sync-actions">
              <button onClick={compare} disabled={busy}>저장된 복사본 비교</button>
              <button onClick={savePrevious} disabled={busy}>이전 클라우드 백업 파일 저장</button>
              <button onClick={signOut} disabled={busy}>로그아웃</button>
            </div>
            {comparison && <section aria-label="비교 결과">
              <p role="status">{statusText[comparison.status]} (클라우드 버전 {comparison.cloud.revision})</p>
              {comparison.localError && <p role="alert">이 브라우저에서 전송할 수 없어요: {comparison.localError}</p>}
              <div className="sync-actions">
                {comparison.status === 'unreadable' ? <>
                  {comparison.previous !== null && <button onClick={() => send('previous')} disabled={busy}>이전 클라우드 백업으로 클라우드 복구</button>}
                  {comparison.localPayload !== null && <button onClick={() => send('local')} disabled={busy}>이 브라우저 복사본으로 클라우드 복구</button>}
                  {comparison.previous === null && comparison.localPayload === null && <p>복구에 사용할 수 있는 복사본이 없어요.</p>}
                </> : <>
                  {comparison.localPayload !== null && !['same', 'cloud'].includes(comparison.status) && <button onClick={() => send('local')} disabled={busy}>
                    {comparison.status === 'empty' ? '클라우드에 처음 복사' : '이 브라우저 복사본을 클라우드에 저장'}
                  </button>}
                  {comparison.cloud.payload !== null && comparison.status !== 'same' && <button onClick={download} disabled={busy || !!problemSave.pending}>이 브라우저 백업 후 클라우드 복사본 열기</button>}
                </>}
              </div>
            </section>}
      {supported() && backups.length > 0 && <section aria-label="로컬 백업">
        <h3>이 브라우저의 백업</h3>
        {backups.map(({ id, at }) => <button key={id} disabled={busy || !!problemSave.pending} onClick={() => {
          if (problemSave.isPending()) return;
          if (window.confirm('저장하지 않은 편집은 사라져요. 현재 작업공간을 백업하고 선택한 로컬 백업을 열까요?'))
            run(async () => { await restoreLocal(id); location.reload(); });
        }}>{new Date(at).toLocaleString()} · {id === 'legacy' ? '기존 브라우저 데이터' : id.slice(0, 8)} 열기</button>)}
      </section>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  </>;
}
