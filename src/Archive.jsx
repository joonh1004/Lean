import ReviewImageButton from "./ReviewImageButton";
import ReviewButton from "./ReviewButton";
import reviewStyles from "./review-button.css?raw";
import glassUrl from "./lean-glass.webp";
import archiveStyles from "./archiveDashboard.css?raw";
import { pastePhotos } from "./clipboardPhotos";
import { reviewSchedule } from "./reviewSchedule";
import { questionSource, questionTitle, textbookFolder } from "./questionTitle";
import QuestionStars, { starsCss } from "./QuestionStars";
import { planWrongExam, examCandidates, composeWrongExam } from "./wrongExam";
import ArchiveFolders, { folderCss, entireLibrary } from "./ArchiveFolders";
import Registration from "./Registration";
import { queueCss } from "./ScanQueueBar";
import React, { useState, useEffect, useRef } from "react";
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
.review-decision{border-top:1px solid #dce4ee;padding-top:16px}
.review-decision button{min-width:90px;min-height:44px;font-weight:700}
.review-decision .pass{color:#146044;background:#e8f6f0;border-color:#c6e8dc}
.review-decision .fail{color:#963831;background:#fff1ef;border-color:#f5d4ce}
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

.archive-library{display:grid;grid-template-columns:clamp(215px,22vw,310px) minmax(0,1fr);gap:22px;align-items:start}
.archive-library .archive-folders{position:sticky;top:12px;overflow:auto;max-height:80vh;padding-right:12px;border-right:1px solid #dce4ee}
.archive-library h2{overflow-wrap:anywhere}
@media(max-width:760px){.archive-library{grid-template-columns:minmax(0,1fr);gap:12px}.archive-library .archive-folders{position:static;max-height:32vh;border-right:none;border-bottom:1px solid #dce4ee;padding:0 0 10px}}

${archiveStyles}
${reviewStyles}
</style><body><div id="root"></div></body></html>`;
const tabs = ["학습 통계", "문제 등록", "보관함", "복습", "문항지"];
const icons = {
  stats: (
    <>
      <rect x="3" y="11" width="4" height="10" rx="1.4" />
      <rect x="10" y="4" width="4" height="17" rx="1.4" />
      <rect x="17" y="8" width="4" height="13" rx="1.4" />
    </>
  ),
  add: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path className="cut" d="M7.5 12h9M12 7.5v9" />
    </>
  ),
  folder: (
    <>
      <path d="M2 7Q2 4 5 4H9L12 7H19Q22 7 22 10V17Q22 20 19 20H5Q2 20 2 17Z" />
      <path className="cut" d="M3 10h18" />
    </>
  ),
  review: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path className="cut" d="M12 7v5l3 2" />
    </>
  ),
  paper: (
    <>
      <rect x="5" y="2" width="14" height="20" rx="3" />
      <path className="cut" d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  book: <path d="M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V20" />,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  plus: <path d="M5 12h14M12 5v14" />,
  refresh: <path d="M20 10a8 8 0 1 0 0 5M20 4v6h-6" />,
};
const tabIcons = ["stats", "add", "folder", "review", "paper"];
function Icon({ name }) {
  return (
    <svg aria-hidden="true" className="ar-icon" viewBox="0 0 24 24">
      {icons[name]}
    </svg>
  );
}

function StudyOverview({ today, attempts, next, review, count, all, open, showAll }) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today);
    date.setDate(date.getDate() - 6 + i);
    return { date, count: 0 };
  });
  let correct = 0;
  for (const attempt of attempts) {
    const stamp = Date.parse(attempt.created_at);
    if (stamp < week[0].date.getTime() || stamp > Date.now()) continue;
    const index = (new Date(stamp).getDay() - week[0].date.getDay() + 7) % 7;
    week[index].count++;
    if (attempt.correct) correct++;
  }
  const total = week.reduce((sum, d) => sum + d.count, 0);
  const peak = Math.max(1, ...week.map((d) => d.count));
  const rate = total ? Math.round((100 * correct) / total) : 0;
  return (
    <div className="ar-dashboard">
      <section className="card ar-hero" style={{ backgroundImage: "url(" + glassUrl + ")" }}>
        <div>
          <h2>오늘의 복습</h2>
          <div className="ar-num">
            {count}
            <span>문제 남음</span>
          </div>
        </div>
        <div className="ar-glass">
          {next && (
            <>
              <h2>{next.topic || next.subject}</h2>
              <p>{questionSource(next) || next.subject}</p>
            </>
          )}
          {review}
        </div>
      </section>
      <section className="card ar-chart">
        <div className="ar-pair">
          <h2>주간 풀이</h2>
          <small>최근 7일</small>
        </div>
        <div className="ar-pair">
          <div className="ar-num">
            {total}
            <span>문제</span>
          </div>
          <small>하루 평균 {(total / 7).toFixed(1)}문제</small>
        </div>
        <div className="ar-bars">
          {week.map(({ date, count }, i) => {
            const label = date.toLocaleDateString("ko-KR") + " " + count + "문제";
            return (
              <div key={date.getTime()} title={label} aria-label={label} role="img">
                <b
                  className={i === 6 ? "today" : count === peak ? "peak" : ""}
                  style={{ height: count ? (76 * count) / peak + "%" : "3px" }}
                >
                  {i === 6 && <i>{count}</i>}
                </b>
                {"일월화수목금토"[date.getDay()]}
              </div>
            );
          })}
        </div>
      </section>
      <section className="card">
        <div className="ar-pair">
          <h2>정답률</h2>
          <small>최근 7일</small>
        </div>
        <div className="ar-ring" style={{ "--rate": rate + "%" }}>
          <div>{total ? rate + "%" : "–"}</div>
        </div>
        <div className="ar-legend">
          <span>정답 {correct}</span>
          <span>오답 {total - correct}</span>
        </div>
      </section>
      <section className="card ar-list">
        <div className="ar-pair">
          <h2>최근 등록한 문항</h2>
          <button onClick={showAll}>
            전체 보기 <Icon name="arrow" />
          </button>
        </div>
        {all.slice(0, 3).map((q) => (
          <div className="ar-row" key={q.id}>
            <div className="ar-tile">
              <Icon name="book" />
            </div>
            <div>
              <strong>{q.topic || q.subject}</strong>
              <small>{questionSource(q) || q.subject}</small>
            </div>
            <button onClick={() => open(q)}>
              풀기 <Icon name="arrow" />
            </button>
          </div>
        ))}
        {!all.length && <p>아직 등록한 문항이 없어요.</p>}
      </section>
    </div>
  );
}

export default function Archive({ client, owner, reviewRequest, onReviewCount, onReviewTopic, displayName }) {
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
          <Panel reviewRequest={reviewRequest} onReviewCount={onReviewCount} onReviewTopic={onReviewTopic} displayName={displayName} key={owner} client={client} owner={owner} root={root} />,
          root,
        )}
    </>
  );
}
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
function Panel({ client, owner, root, reviewRequest, onReviewCount, onReviewTopic, displayName }) {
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
  const answerPhoto = useRef(null);
  const [revealed, setRevealed] = useState(false);
  function clearGrade() {
    setRevealed(false);
    G(null);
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
          ? "아카이브 요청 실패 (" + e.code + "). 로그인과 연결을 확인해 주세요."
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
    const logs = history.get(q.id) || [];
    return {
      ...q,
      logs,
      wrong: logs.filter((a) => !a.correct).length,
      ...reviewSchedule(q.created_at, logs),
    };
  });
  const visible = all.filter(q =>
    (folder.subject === null || q.subject === folder.subject) &&
    (folder.textbook === null || textbookFolder(q) === folder.textbook) &&
    (folder.topic === null || q.topic === folder.topic) &&
    (folder.id === null || q.id === folder.id) &&
    [q.topic,q.prompt,q.purpose,q.subject,textbookFolder(q),questionTitle(q),questionSource(q)].join(" ").toLowerCase().includes(term.trim().toLowerCase())
  );
  const now = Date.now(),
    today = new Date().setHours(0, 0, 0, 0);
  const done = attempts.filter((a) => Date.parse(a.created_at) >= today).length;
  const queue = all
    .filter((q) => q.due <= now)
    .sort((a, b) => a.due - b.due)
    .slice(0, Math.max(0, 5 - done));
  useEffect(() => {
    if (!ready) return;
    onReviewCount?.(queue.length);
    onReviewTopic?.(queue[0]?.topic || "");
  }, [ready, queue.length, queue[0]?.topic, onReviewCount, onReviewTopic]);
  useEffect(() => {
    if (reviewRequest) go(3);
  }, [reviewRequest]);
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
    C({ ...item, reviewNumber: done + 1 });
    V("");
    W(null);
    clearGrade();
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
    selectFolder({subject:item.subject,textbook:textbookFolder(item),topic:item.topic,id:null});
    S("");
    go(2);
  }
  async function mark(correct) {
    const { data, error } = await client
      .from("lean_attempts")
      .insert({
        owner_id: owner,
        question_id: current.id,
        response: response.trim() || (work ? "사진 답안" : ""),
        correct,
        feedback: grade?.feedback || "직접 채점",
      })
      .select()
      .single();
    if (error) throw error;
    A([data, ...attempts]);
    C(null);
    clearGrade();
    W(null);
    V("");
    go(3);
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
      pastePhotos(event, ([image]) => attachPhoto(image), N);
    }
    // Focus may still be in the workspace when the archive is reopened.
    doc.addEventListener("paste", paste);
    document.addEventListener("paste", paste);
    return () => {
      doc.removeEventListener("paste", paste);
      document.removeEventListener("paste", paste);
    };
  }, [root, ready, busy, tab, current]);
  async function checkAnswer() {
    const result = await ai(
      "grade",
      {
        prompt: current.prompt,
        answer: current.answer,
        response,
        photos: [current.photo && "문제", work && "학생 풀이"].filter(Boolean),
      },
      [current.photo, work].filter(Boolean),
    );
    G(result);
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
    <ReviewButton
      disabled={!current && !queue.length}
      onClick={() => (current ? go(3) : run(() => start(queue[0])))}
    >
      {current
        ? "풀이 계속하기"
        : queue.length
          ? "복습 시작"
          : "오늘 예정된 문제가 없어요"}
    </ReviewButton>
  );
  return (
    <main>
      <fieldset disabled={busy} aria-busy={busy}>
        <header className="ar-header">
          <nav aria-label="아카이브">
            {tabs.map((label, i) => (
              <button
                key={label}
                title={label}
                aria-label={i===3 ? label+" "+queue.length : label}
                aria-current={tab===i ? "page" : undefined}
                onClick={() => go(i)}
              >
                <Icon name={tabIcons[i]}/><span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="ar-pair">
            <h1>{tab===0 ? (displayName ? displayName+"님의 학습 기록" : "학습 기록") : tabs[tab]}</h1>
            <button aria-label="새로고침" title="새로고침" onClick={() => run(load)}><Icon name="refresh"/></button>
            {(tab===0 || tab===2) && <button aria-label="새 문제 등록" onClick={()=>go(1)}><Icon name="plus"/>문제 등록</button>}
          </div>
        </header>
        {!busy && note && <p role="status">{note}</p>}
        {ready && (
          <>
            {tab === 0 && (
              <>
                <StudyOverview today={today} attempts={attempts} count={queue.length}
                  next={current || queue[0]} review={review} all={all}
                  open={(q)=>run(()=>start(q))}
                  showAll={()=>{selectFolder(entireLibrary); S(""); go(2);}}
                />
                <details className="card ar-breakdown">
                  <summary>과목별 학습 기록 · 오늘 풀이 {done}건</summary>
                  <div className="tools">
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
                </details>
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
                <h2>{[folder.subject,folder.textbook,folder.topic].filter(Boolean).join(" / ") || "보관함"} · {visible.length}</h2>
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
                          <em>{q.mastered ? "복습 완료" : q.due <= now ? "복습 가능" : new Date(q.due).toLocaleDateString()+" 복습"}</em>
                        </div>
                        <div className="bank-actions">
                          <button className="main" onClick={()=>run(()=>start(q))}>문제 풀기</button>
                          <button className="soft" onClick={()=>run(async()=>{
                            if (localImages) await writeImage(owner,q);
                            else {
                              const {downloadArchiveImage} = await import("./exportArchiveImage.jsx");
                              await downloadArchiveImage(q, i + 1);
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
                <div className="review-heading">
                  <h2>오늘의 복습</h2>
                  {current && (
                    <ReviewImageButton key={current.id} prompt={current.prompt}
                      number={current.reviewNumber} notify={N} />
                  )}
                </div>
                {!current ? (
                  review
                ) : (
                  <article>
                    <QuestionPaper prompt={current.prompt} number={current.reviewNumber} />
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
                    <div className="tools">
                      <input
                        ref={answerPhoto}
                        type="file"
                        accept="image/*"
                        aria-label="답안 사진"
                        onChange={(event) => {
                          const file = event.target.files[0];
                          event.target.value = "";
                          if (file) attachPhoto(file);
                        }}
                      />
                      <button className="soft" onClick={() => answerPhoto.current.click()}>
                        {work ? "사진 변경" : "답안 사진 선택"}
                      </button>
                      {work && (
                        <button onClick={() => { W(null); clearGrade(); }}>사진 제거</button>
                      )}
                      <small>사진은 채점에만 사용해요.</small>
                    </div>
                    {work && <img src={work} alt="답안 사진" />}
                    <div className="tools">
                      <button
                        className="main"
                        disabled={(!response.trim() && !work) || (!!grade && grade.result !== "unsure")}
                        onClick={() => run(checkAnswer)}
                      >
                        채점
                      </button>
                      {!revealed && (
                        <button onClick={() => setRevealed(true)}>정답 확인</button>
                      )}
                    </div>
                    {grade && (
                      <p aria-live="polite">
                        {{ correct: "정답", wrong: "오답", unsure: "판단 보류" }[grade.result]}
                      </p>
                    )}
                    {grade?.result === "wrong" && current.purpose?.trim() && !revealed && (
                      <div className="review-hint">
                        <strong>힌트</strong>
                        <p>{current.purpose}</p>
                      </div>
                    )}
                    {revealed && (
                      <div className="review-answer">
                        <p>{current.answer ? "정답 · " + current.answer : "정답 미등록"}</p>
                        {grade?.feedback && <p>{grade.feedback}</p>}
                        {current.photo && (
                          <details>
                            <summary>원본 사진</summary>
                            <img src={current.photo} alt="문제 원본" />
                          </details>
                        )}
                      </div>
                    )}
                    <div className="tools review-decision">
                      <strong>최종 기록</strong>
                      <button className="pass" onClick={() => run(() => mark(true))}>Pass</button>
                      <button className="fail" onClick={() => run(() => mark(false))}>Fail</button>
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
