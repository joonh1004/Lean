import { questionSource, questionTitle } from "./questionTitle";
import QuestionStars, { starsCss } from "./QuestionStars";
import { planWrongExam, examCandidates, composeWrongExam } from "./wrongExam";
import ArchiveFolders, { folderCss } from "./ArchiveFolders";
import Registration from "./Registration";
import { queueCss } from "./ScanQueueBar";
import { feedbackCss } from "./ScanFeedback";
import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import QuestionPaper from "./QuestionPaper";
import { registrationCss } from "./QuestionRegistration";
import { decodeArchiveImage, maxArchivePhotoBytes } from "./decodeArchiveImage";
import preview from "./archive-preview.html?raw";

// WebKit blocks the parent React event handlers with the iframe's script sandbox.
// The static iframe document still disallows its own scripts via CSP.
const frame =
  preview.split("<body>")[0].replace(
    "<html lang=\"ko\">",
    '<html lang="ko"><meta http-equiv="Content-Security-Policy" content="script-src \'none\'; object-src \'none\'; base-uri \'none\'">',
  ) +
  `<style>
body main{margin:0;width:100%;padding:clamp(12px,3vw,36px)}
header,.tools,.tabs{display:flex;flex-wrap:wrap;align-items:center;gap:8px;height:auto}
header{justify-content:space-between}
section.card, .tools, label,article{margin:14px 0}
article{border-bottom:1px solid #dde6ef;padding:12px 0}
label:not([hidden]){display:block;font-weight:600}
.tools .photo-pick{display:inline-flex;align-items:center;gap:9px;min-height:44px;padding:0 17px;border-radius:10px;background:#213c61;border-color:#213c61;color:white;font-weight:700}
.tools .photo-pick:hover{background:#315681}
input,textarea{display:block;width:100%;font:inherit;border:1px solid #dce4ee;border-radius:10px;padding:10px;background:white;margin:5px 0}
textarea{min-height:100px}
img{display:block;max-width:100%;max-height:440px;margin:10px 0}
p{white-space:pre-wrap;overflow-wrap:anywhere}
[role=status]{color:#96420c;background:#fff4dd;padding:12px;border-radius:10px;position:sticky;top:0;z-index:2}
.review-hint{border-left:3px solid #426999;background:#eff5ff;color:#25446d;border-radius:8px;padding:14px 18px;margin:16px 0}
.review-hint p{margin:5px 0 0}
fieldset{border:none;margin:0;padding:0;min-width:0}
progress{accent-color:#305581;width:100%}
@media print{header,.tools,button,small,[role=status]{display:none!important}article{break-inside:avoid}body{background:white}}
${registrationCss}
${queueCss}
${folderCss}
${starsCss}
.bank-title,.bank-bar,.bank-stats,.bank-actions,.rating-save{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.bank-title,.bank-bar,.rating-save{justify-content:space-between}
.bank-stats{color:#526580;font-size:14px;gap:14px}
.bank-stats em{font-style:normal;color:#177253;background:#e8f6f0;border-radius:20px;padding:3px 10px;font-size:13px}
.bank-stats b{color:#1f385a}
.bank-bar{margin:10px 0 16px}
.bank-info{border-top:1px solid #e6ecf4}
.bank-info summary{cursor:pointer;padding:13px 0;font-weight:600;list-style:none;display:flex;align-items:center;justify-content:space-between}
.bank-info summary:after{content:"";width:7px;height:7px;border:solid #56718d;border-width:0 1.6px 1.6px 0;transform:rotate(45deg);margin-right:5px}
.bank-info[open] summary:after{transform:rotate(225deg)}
.exam-counts{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px}
.exam-counts span{padding:9px 12px;border:1px solid #dce4ee;border-radius:10px}
.exam-counts b{display:block;margin-top:4px}
.exam-counts .short{color:#9a4312}
@media print{.exam-options{display:none}}

${feedbackCss}
.archive-library{display:grid;grid-template-columns:clamp(215px,22vw,310px) minmax(0,1fr);gap:22px;align-items:start}
.archive-library .archive-folders{position:sticky;top:12px;overflow:auto;max-height:80vh;padding-right:12px;border-right:1px solid #dce4ee}
.archive-library h2{overflow-wrap:anywhere}
@media(max-width:760px){.archive-library{grid-template-columns:minmax(0,1fr);gap:12px}.archive-library .archive-folders{position:static;max-height:32vh;border-right:none;border-bottom:1px solid #dce4ee;padding:0 0 10px}}

</style><body><div id="root"></div></body></html>`;
export default function Archive({ client, owner }) {
  const [root, setRoot] = useState(null);
  return (
    <>
      <iframe
        title="학습 아카이브"
        srcDoc={frame}
        onLoad={(e) => setRoot(e.target.contentDocument.getElementById("root"))}
        style={{
          display: "block",
          width: "100%",
          border: 0,
          height: "calc(100dvh - 100px)",
          minHeight: 480,
        }}
      />
      {root &&
        createPortal(
          <Panel key={owner} client={client} owner={owner} root={root} />,
          root,
        )}
    </>
  );
}
const entireLibrary = {subject:null,topic:null,id:null};
const localImages = location.hostname === "127.0.0.1" && location.protocol === "http:";
async function writeImage(owner,q) {
  const {saveArchiveImage} = await import("./exportArchiveImage.jsx");
  return saveArchiveImage(owner,q);
}
const day = 86400000;
const modes = ["오답양식", "킬러 문항 연습", "취약 단원 집중", "일반 출제"];
async function picture(file) {
  if (!file) return null;
  if (file.size > maxArchivePhotoBytes) throw Error("15MB 이하의 사진을 선택해 주세요.");
  const img = await decodeArchiveImage(file);
  try {
    const c = document.createElement("canvas");
    for (let size = 1600; size >= 600; size -= 200) {
      const ratio = Math.min(1, size / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * ratio));
      c.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const src = c.toDataURL("image/jpeg", 0.85);
      if (src.length <= 550000) return src;
    }
    throw Error("문제 부분만 잘라서 다시 올려 주세요.");
  } finally {
    img.close();
  }
}
async function rows(client, table, fields, owner) {
  let out = [];
  for (;;) {
    const { data, error } = await client
      .from(table)
      .select(fields)
      .eq("owner_id", owner)
      .order("created_at", { ascending: false })
      .order("id")
      .range(out.length, out.length + 199);
    if (error) throw error;
    out = out.concat(data);
    if (data.length < 200) return out;
  }
}
function Panel({ client, owner, root }) {
  const [folder, selectFolder] = useState(entireLibrary);
  const [tab, T] = useState(0),
    [busy, B] = useState(false),
    [note, N] = useState(""),
    [ready, R] = useState(false);
  const [questions, Q] = useState([]),
    [attempts, A] = useState([]),
    [term, S] = useState(""),
    [range, H] = useState(7);
  const [current, C] = useState(null),
    [response, V] = useState(""),
    [work, W] = useState(null),
    [grade, G] = useState(null);
  const [missed, setMissed] = useState(false);
  const [revealed, setRevealed] = useState(false);
  function resetReview() {
    setMissed(false);
    clearGrade();
  }
  function clearGrade() {
    setRevealed(false);
    G(null);
  }
  function receiveGrade(result) {
    if (result.result === "wrong") setMissed(true);
    setRevealed(false);
    G(result);
  }
  const [mode, M] = useState(0),
    [paper, P] = useState([]),
    [subject, U] = useState("수학"),
    [source, F] = useState("");
  const go = (t) => {
    T(t);
    N("");
    root.ownerDocument.defaultView.scrollTo(0, 0);
  };
  async function run(fn) {
    if (busy) return;
    B(true);
    N("");
    try {
      await fn();
    } catch (e) {
      N(
        e.code
          ? "저장소 요청 실패 (" + e.code + "). 로그인과 연결을 확인해 주세요."
          : e.message || "다시 시도해 주세요.",
      );
    } finally {
      B(false);
    }
  }
  async function load() {
    const [q, a] = await Promise.all([
      rows(
        client,
        "lean_questions",
        "id,created_at,subject,topic,prompt,answer,purpose,stars,textbook,book_theme,book_step,problem_number",
        owner,
      ),
      rows(client, "lean_attempts", "*", owner),
    ]);
    Q(q.map(item => ({ ...item, subject:item.subject.trim(), topic:item.topic.trim() })));
    A(a);
    R(true);
  }
  useEffect(() => {
    run(load);
  }, []);
  async function ai(task, data, images = []) {
    const { data: result, error } = await client.functions.invoke(
      "lean-archive",
      { body: { task, data, images } },
    );
    if (error) {
      const info = await error.context?.json?.().catch(() => null);
      throw Error(
        info?.error || "AI 호출 실패. 로그인과 서버 설정을 확인해 주세요.",
      );
    }
    return result;
  }
  const history = new Map();
  for (const a of attempts) {
    if (!history.has(a.question_id)) history.set(a.question_id, []);
    history.get(a.question_id).push(a);
  }
  const all = questions.map((q) => {
    const logs = history.get(q.id) || [],
      last = logs[0];
    const streak = logs.findIndex((a) => !a.correct);
    const delay = [1, 3, 7, 14, 30][
      Math.min(4, Math.max(0, (streak < 0 ? logs.length : streak) - 1))
    ];
    return {
      ...q,
      logs,
      wrong: logs.filter((a) => !a.correct).length,
      due: last
        ? Date.parse(last.created_at) + day * delay
        : Date.parse(q.created_at),
    };
  });
  const visible = all.filter(q =>
    (folder.subject === null || q.subject === folder.subject) &&
    (folder.topic === null || q.topic === folder.topic) &&
    (folder.id === null || q.id === folder.id) &&
    [q.topic,q.prompt,q.purpose,q.subject,questionTitle(q),questionSource(q)].join(" ").toLowerCase().includes(term.trim().toLowerCase())
  );
  const now = Date.now(),
    today = new Date().setHours(0, 0, 0, 0);
  const done = attempts.filter((a) => Date.parse(a.created_at) >= today).length;
  const queue = all
    .filter((q) => q.due <= now)
    .sort((a, b) => a.due - b.due)
    .slice(0, Math.max(0, 5 - done));
  const recent = attempts.filter(
    (a) => Date.parse(a.created_at) >= today - (range - 1) * day,
  );
  const subjects = [...new Set(["수학", ...all.map((q) => q.subject)])];
  async function withPhotos(list) {
    if (!list.length) return [];
    const { data, error } = await client
      .from("lean_questions")
      .select("id,photo")
      .eq("owner_id", owner)
      .in(
        "id",
        list.map((q) => q.id),
      );
    if (error) throw error;
    return list.map((q) => ({
      ...q,
      photo: data.find((x) => x.id === q.id)?.photo,
    }));
  }
  async function start(q) {
    const [item] = await withPhotos([q]);
    C(item);
    V("");
    W(null);
    resetReview();
    go(3);
  }
  async function save(draft,id) {
    const item = {...draft,textbook:draft.textbook?.trim() || null,subject:draft.subject.trim(),topic:draft.topic.trim()};
    const { data, error } = await client
      .from("lean_questions")
      .insert({ ...item, id, owner_id: owner })
      .select("id,created_at")
      .single();
    if (error) throw error;
    const saved = { ...item, ...data, photo: null };
    Q(prev=>[saved,...prev]);
    if (localImages) {
      try { await writeImage(owner,saved); }
      catch { return {saved,pngFailed:true}; }
    }
    return {saved};
  }
  function finish(item) {
    selectFolder({subject:item.subject,topic:item.topic,id:null});
    S("");
    go(2);
  }
  async function mark(correct) {
    const { data, error } = await client
      .from("lean_attempts")
      .insert({
        owner_id: owner,
        question_id: current.id,
        response,
        correct,
        feedback: (revealed || grade?.result === "correct") && grade?.feedback
          ? grade.feedback
          : grade ? "AI 채점" : "직접 채점",
      })
      .select()
      .single();
    if (error) throw error;
    A([data, ...attempts]);
    C(null);
    resetReview();
    W(null);
    V("");
    go(3);
    N("복습 기록을 저장했어요.");
  }
  const plan = planWrongExam(all.filter(q => q.subject === subject));
  const short = mode === 0 && plan.missing.some(Boolean);
  async function exam(useAI) {
    if (short) return;
    if (mode === 0) {
      let ranked=[];
      if (useAI) {
        const candidates=examCandidates(plan);
        const {order}=await ai("exam",{
          mode:modes[0],count:30,
          items:candidates.map((q,n)=>({n,stars:q.stars,wrong:q.wrong,due:q.due<=now,
            topic:q.topic,prompt:q.prompt.slice(0,300),purpose:q.purpose.slice(0,100)}))
        });
        ranked=[...new Set(order)].filter(i=>Number.isInteger(i)&&candidates[i]).map(i=>candidates[i]);
        if (!ranked.length) throw Error("AI 선별 실패. 기본 출제를 이용해 주세요.");
      }
      P(composeWrongExam(plan,ranked));
      F(modes[0]+(useAI?" · AI 선별":" · 기본 선별"));
      return;
    }
    let list = all.filter((q) => q.subject === subject);
    const weak = (q) => {
      const a = list.filter((i) => i.topic === q.topic).flatMap((i) => i.logs);
      return a.filter((x) => !x.correct).length / (a.length || 1);
    };
    const score = (q) =>
      mode === 3
        ? q.wrong * 5 + Number(q.due <= now)
        : mode === 1
          ? Number(/킬러|고난도|어려움/.test(q.topic + q.purpose)) * 100 +
            q.wrong
          : weak(q);
    list = [...list].sort((a, b) => score(b) - score(a)).slice(0, 90);
    if (!list.length) throw Error("선택한 과목에 저장된 문제가 없어요.");
    if (useAI) {
      const { order } = await ai("exam", {
        mode: modes[mode],
        count: Math.min(30, list.length),
        items: list.map((q, n) => ({
          n,
          topic: q.topic,
          prompt: q.prompt.slice(0, 300),
          purpose: q.purpose.slice(0, 100),
          wrong: q.wrong,
          due: q.due <= now,
        })),
      });
      const chosen = [...new Set(order)].filter(
        (i) => Number.isInteger(i) && list[i],
      );
      if (chosen.length < Math.min(30, list.length))
        throw Error("AI 선별 결과가 부족해요. 기본 출제를 이용해 주세요.");
      list = chosen.map((i) => list[i]);
    }
    P(await withPhotos(list.slice(0, 30)));
    F(modes[mode] + (useAI ? " · AI 선별" : " · 기본 선별"));
  }
  function attachPhoto(image) {
    run(async () => {
      const photo = await picture(image);
      W(photo);
      clearGrade();
    });
  }
  useEffect(() => {
    if (!ready || busy || !(tab === 3 && current)) return;
    const doc = root.ownerDocument;
    const frameElement = doc.defaultView.frameElement;
    function paste(event) {
      if (event.defaultPrevented || !frameElement?.getClientRects().length ||
          document.querySelector("dialog[open]")) return;
      if (event.currentTarget === document &&
          event.target.closest?.("input,textarea,[contenteditable]")) return;
      const image = Array.from(event.clipboardData?.files ?? [])
        .find((item) => item.type.startsWith("image/"));
      if (!image) return;
      event.preventDefault();
      attachPhoto(image);
    }
    // Focus may still be in the workspace when the archive is reopened.
    doc.addEventListener("paste", paste);
    document.addEventListener("paste", paste);
    return () => {
      doc.removeEventListener("paste", paste);
      document.removeEventListener("paste", paste);
    };
  }, [root, ready, busy, tab, current]);
  function file(label, ref) {
    return (
      <label hidden={!!ref}>
        {label}
        <input
          ref={ref}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files[0];
            e.target.value = "";
            if (f) attachPhoto(f);
          }}
        />
      </label>
    );
  }
  const question = (q, number) => (
    <>
      <div className="bank-title">
        <small>{(q.textbook && !q.book_theme && !q.book_step && !q.problem_number ? questionTitle(q) : questionSource(q)) || (folder.subject ? q.topic : q.subject + " · " + q.topic)}</small>
        <QuestionStars value={q.stars}/>
      </div>
      <QuestionPaper prompt={q.prompt} number={number} />
      {q.photo && (
        <details className="source-photo">
          <summary>원본 사진</summary>
          <img src={q.photo} alt="문제 원본" />
        </details>
      )}
    </>
  );
  const review = (
    <button
      className="main"
      disabled={!current && !queue.length}
      onClick={() => (current ? go(3) : run(() => start(queue[0])))}
    >
      {current
        ? "풀이 계속하기"
        : queue.length
          ? "복습 시작 →"
          : "오늘 예정된 문제가 없어요"}
    </button>
  );
  return (
    <main>
      <fieldset disabled={busy}>
        <header>
          <h1>아카이브</h1>
          <div className="tabs">
            {[
              "학습 통계",
              "문제 등록",
              "보관함",
              "복습 " + queue.length,
              "문항지",
            ].map((v, i) => (
              <button
                key={i}
                className={tab === i ? "active" : ""}
                onClick={() => go(i)}
              >
                {v}
              </button>
            ))}
          </div>
          <button onClick={() => run(load)}>새로고침</button>
        </header>
        {(note || busy) && <p role="status">{busy ? "처리 중…" : note}</p>}
        {ready && (
          <>
            {tab === 0 && (
              <>
                <section className="card">
                  <h2>오늘의 복습</h2>
                  <p>
                    오늘 풀이 {done}건 · 남은 추천 {queue.length}문제
                  </p>
                  <progress max="5" value={Math.min(done, 5)} />
                  <div className="tools">
                    {review}
                    <button onClick={() => go(1)}>＋ 문제 등록</button>
                  </div>
                </section>
                <section className="card">
                  <div className="tools">
                    <h2>학습 기록</h2>
                    {[7, 30].map((n) => (
                      <button
                        key={n}
                        className={range === n ? "soft" : ""}
                        onClick={() => H(n)}
                      >
                        {n}일
                      </button>
                    ))}
                  </div>
                  <p>
                    전체 보관 {all.length}문제 · 최근 {range}일 풀이{" "}
                    {recent.length}건
                  </p>
                  {subjects.map((s) => {
                    const ids = new Set(
                        all.filter((q) => q.subject === s).map((q) => q.id),
                      ),
                      logs = recent.filter((a) => ids.has(a.question_id)),
                      rate = Math.round(
                        (100 * logs.filter((x) => x.correct).length) /
                          (logs.length || 1),
                      );
                    return (
                      <article key={s}>
                        {s} · {logs.length}회 ·{" "}
                        {logs.length ? rate + "%" : "풀이 기록 없음"}
                        <progress value={rate} max="100" />
                      </article>
                    );
                  })}
                </section>
              </>
            )}
            <Registration active={tab===1} root={root} client={client} owner={owner}
              questions={questions} ai={ai} run={run} busy={busy} picture={picture}
              save={save} finish={finish} notify={N}/>
            {tab === 2 && (
              <section className="card archive-library">
                <ArchiveFolders questions={all} selection={folder} onSelect={next=>{
                  selectFolder(next);
                  S("");
                  root.ownerDocument.defaultView.scrollTo(0,0);
                }}/>
                <div>
                <h2>{[folder.subject,folder.topic].filter(Boolean).join(" / ") || "보관함"} · {visible.length}</h2>
                <input aria-label="검색" placeholder="교재명, 과목, 단원, 문제 검색"
                  value={term} onChange={e=>S(e.target.value)}/>
                {!visible.length && <p>{term.trim() ? "검색 결과 없음" : "문항 없음"}</p>}
                {visible
                  .map((q, i) => (
                    <article key={q.id}>
                      {question(q, i + 1)}
                      <div className="bank-bar">
                        <div className="bank-stats">
                          <span>풀이 <b>{q.logs.length}회</b></span>
                          <span>오답 <b>{q.wrong}회</b></span>
                          <em>{q.due <= now ? "복습 가능" : new Date(q.due).toLocaleDateString()+" 복습"}</em>
                        </div>
                        <div className="bank-actions">
                          <button className="main" onClick={()=>run(()=>start(q))}>문제 풀기</button>
                          <button className="soft" onClick={()=>run(async()=>{
                            if (localImages) await writeImage(owner,q);
                            else {
                              const {downloadArchiveImage} = await import("./exportArchiveImage.jsx");
                              await downloadArchiveImage(q);
                            }
                            N("PNG를 저장했어요.");
                          })}>PNG 저장</button>
                        </div>
                      </div>
                      {q.purpose?.trim() && <details className="bank-info">
                        <summary>학습 메모</summary>
                        <p>{q.purpose}</p>
                      </details>}
                      <details className="bank-info">
                        <summary>정답과 풀이 이력</summary>
                        <p>{q.answer || "정답 미등록"}</p>
                        {q.logs.map(a=><p key={a.id}>
                          {new Date(a.created_at).toLocaleDateString()} · {a.correct?"정답":"오답"} · {a.response} · {a.feedback}
                        </p>)}
                      </details>
                    </article>
                  ))}
                </div>
              </section>
            )}
            {tab === 3 && (
              <section className="card">
                <h2>오늘의 복습</h2>
                {!current ? (
                  review
                ) : (
                  <article>
                    <QuestionPaper prompt={current.prompt} />
                    <label>
                      내 풀이
                      <textarea
                        maxLength="2000"
                        value={response}
                        onChange={(e) => {
                          V(e.target.value);
                          clearGrade();
                        }}
                      />
                    </label>
                    {file("손풀이 사진 (저장 안 됨)")}
                    {work && (
                      <>
                        <img src={work} alt="손풀이" />
                        <button
                          onClick={() => {
                            W(null);
                            clearGrade();
                          }}
                        >
                          사진 제거
                        </button>
                      </>
                    )}
                    {missed && current.purpose?.trim() && !revealed && grade?.result !== "correct" && (
                      <div className="review-hint" aria-live="polite">
                        <strong>힌트</strong>
                        <p>{current.purpose}</p>
                      </div>
                    )}
                    <div className="tools">
                      <button
                        className="soft"
                        disabled={(!response.trim() && !work) || !!grade && grade.result !== "unsure"}
                        onClick={() =>
                          run(async () =>
                            receiveGrade(
                              await ai(
                                "grade",
                                {
                                  prompt: current.prompt,
                                  answer: current.answer,
                                  response,
                                  photos: [
                                    current.photo && "문제",
                                    work && "학생 풀이",
                                  ].filter(Boolean),
                                },
                                [current.photo, work].filter(Boolean),
                              ),
                            ),
                          )
                        }
                      >
                        AI 채점
                      </button>
                      {!missed && grade?.result !== "correct" && (
                        <button onClick={() => setMissed(true)}>직접 오답 판정</button>
                      )}
                      {(missed || grade?.result === "correct") && !revealed && (
                        <button onClick={() => setRevealed(true)}>정답 확인</button>
                      )}
                    </div>
                    {grade && (
                      <p aria-live="polite">
                        {{ correct: "정답", wrong: "오답", unsure: "판단 보류" }[grade.result]}
                      </p>
                    )}
                    {revealed && (
                      <div className="review-answer">
                        {current.answer && <p>정답 · {current.answer}</p>}
                        {grade?.feedback && <p>{grade.feedback}</p>}
                        {!current.answer && !grade?.feedback && <p>정답 미등록</p>}
                        {current.photo && (
                          <details>
                            <summary>원본 사진</summary>
                            <img src={current.photo} alt="문제 원본" />
                          </details>
                        )}
                      </div>
                    )}
                    <div className="tools">
                      <button
                        className="main"
                        onClick={() => run(() => mark(true))}
                      >
                        정답으로 기록
                      </button>
                      {missed && (
                        <button onClick={() => run(() => mark(false))}>
                          오답으로 기록
                        </button>
                      )}
                    </div>
                  </article>
                )}
              </section>
            )}
            {tab === 4 && (
              <section className="card">
                <div className="exam-options">
                <h2>문항지 제작</h2>
                <div className="tools">
                  <select
                    aria-label="출제 과목"
                    value={subject}
                    onChange={(e) => {
                      U(e.target.value);
                      P([]);
                    }}
                  >
                    {subjects.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  {modes.map((s, i) => (
                    <button
                      key={s}
                      className={mode === i ? "soft" : ""}
                      onClick={() => {
                        M(i);
                        P([]);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                {mode===0 ? <>
                  <p>30문항{plan.unrated>0 ? " · 별점 미지정 "+plan.unrated+"개":""}</p>
                  <div className="exam-counts">
                    {plan.pools.map((pool,i)=><span key={pool.stars}>
                      {pool.from===pool.to?pool.to:pool.from+"~"+pool.to}번 · ★{pool.stars}{i===1?" 오답":""}
                      <b className={plan.missing[i]?"short":""}>
                        {Math.min(pool.items.length,pool.count)} / {pool.count}
                        {plan.missing[i]?" · "+plan.missing[i]+"개 부족":""}
                      </b>
                    </span>)}
                  </div>
                </> : <p>최대 30문항</p>}
                <div className="tools">
                  <button disabled={short} onClick={() => run(() => exam(false))}>
                    기본 출제
                  </button>
                  <button
                    className="main"
                    disabled={short}
                    onClick={() => run(() => exam(true))}
                  >
                    AI 자동 선별
                  </button>
                </div>
                </div>
                {!!paper.length && (
                  <>
                    <h2>
                      {source} · {paper.length}문항
                    </h2>
                    <button
                      onClick={() => root.ownerDocument.defaultView.print()}
                    >
                      인쇄 / PDF
                    </button>
                    {paper.map((q, i) => (
                      <article key={q.id}>
                        <QuestionPaper prompt={q.prompt} number={i + 1} />
                      </article>
                    ))}
                  </>
                )}
              </section>
            )}
          </>
        )}
      </fieldset>
    </main>
  );
}
