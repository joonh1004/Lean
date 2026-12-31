import { questionSource } from "./questionTitle";
import React, { useState } from "react";
import PhotoViewer, { viewerCss } from "./PhotoViewer";
import QuestionCrop, { cropCss } from "./QuestionCrop";
import QuestionStars from "./QuestionStars";
import QuestionPaper, { paperCss } from "./QuestionPaper";
import mathCss from "katex/dist/katex.min.css?inline";

export const registrationCss = mathCss + paperCss + cropCss + viewerCss + `
.check-grid,.check-meta{display:grid;gap:18px;grid-template-columns:repeat(2,minmax(0,1fr))}
.check-meta{grid-template-columns:minmax(0,1fr) minmax(0,2fr) minmax(0,1fr);gap:0 16px}
.folder-field{display:flex;align-items:flex-end;gap:4px;min-width:0}
.folder-field label{flex:1;min-width:0}
.folder-field select{width:44px;min-height:44px;margin:0 0 19px;padding:0 8px;border:1px solid #dce4ee;border-radius:10px;background-color:white;font-size:16px}
.check-grid .card{margin:0;min-width:0}
.check-grid:has(> :only-child){grid-template-columns:minmax(0,1fr)}
.check-grid .tools{margin:0 0 18px}
.check-grid h3{margin:0 auto 0 0}
.empty-sheet{padding:20px 14px;color:#9ba9ba;font:bold 22px Georgia,serif}
.question-crop{margin:0 auto}
.check-grid .convert{display:flex;justify-content:center;margin:18px auto 0}
.check-grid textarea{min-height:250px;resize:vertical;line-height:1.8}
.check-grid .tools button{padding:8px 13px}
.book-field{display:flex;align-items:center;gap:12px;width:fit-content;max-width:100%;white-space:normal;flex-wrap:wrap}
.book-field input{width:clamp(165px,30vw,320px);min-width:0;font-weight:400}
.check-grid .book-source{overflow-wrap:anywhere;display:block;margin:2px 0 10px}
.reg-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.reg-head h2{margin:0}
.reg-save{display:flex;justify-content:flex-end}
@media(max-width:760px){.check-grid,.check-meta{grid-template-columns:minmax(0,1fr);gap:12px}.check-meta label{margin:6px 0 0}.folder-field select{margin-bottom:5px}}
@media screen and (any-pointer:coarse) {
  .registration-fields{display:grid;gap:16px;margin-top:18px}
  .registration-fields label{margin:0;min-width:0}
  .registration-fields input{margin:6px 0 0;height:46px;padding-inline:13px;font-weight:400}
  .registration-fields .folder-field{gap:6px}
  .registration-fields .folder-field select{
    flex:0 0 46px;width:46px;height:46px;margin:0;padding:0;
    -webkit-appearance:none;appearance:none;
    background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6' fill='none' stroke='%233a4a61' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/20px no-repeat;
  }
  .rating-save .main{min-height:46px;padding-inline:22px}
}
@media screen and (any-pointer:coarse) and (max-height:480px){
  .registration-fields{gap:10px;margin-top:12px}
  .registration-fields input{margin-top:4px}
}
@media screen and (any-pointer:coarse) and (min-width:620px) and (max-width:760px){
  .check-meta{grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) minmax(0,1fr)}
}
@media print{details.source-photo{display:none}article{break-inside:avoid}}
`;

export default function QuestionRegistration({input, blocked, draft, change, original, setPhoto, convert, save, recovering, cropping, setCropping: crop, questions = []}) {
  const [editing, edit] = useState(!draft.photo && !draft.prompt);
  const {photo,prompt} = draft;
  const hasQuestion = !!prompt.trim();
  const showEditor = editing;
  const field = (key, label, limit) => (
    <label>{label}<input value={draft[key]} maxLength={limit}
      onChange={e => change({...draft, [key]:e.target.value})}/></label>
  );
  const folderField = (key, label, limit) => {
    const names = new Set();
    for (const q of questions) {
      if (key === "topic" && q.subject.trim() !== draft.subject.trim()) continue;
      const name = q[key].trim();
      if (name) names.add(name);
    }
    return <div className="folder-field">
      {field(key, label, limit)}
      {names.size > 0 && <select value="" aria-label={`기존 ${label} 선택`} title={`기존 ${label} 선택`}
        onChange={e => change({...draft, [key]:e.target.value})}>
        <option value="" disabled hidden></option>
        {[...names].sort((a,b)=>a.localeCompare(b,"ko")).map(name =>
          <option key={name} value={name}>{name}</option>)}
      </select>}
    </div>;
  };
  return <>
    <div className="reg-head">
      <h2>{photo && hasQuestion ? "문제 확인" : "문제 등록"}</h2>
      <div className="tools">
        <button type="button" className="photo-pick" onClick={()=>input.current.click()}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="3.5" width="18" height="17" rx="3"/><circle cx="8" cy="9" r="1.6"/><path d="m3 17 4-4 3 3 5-5 5 5"/>
          </svg>
          {photo ? "사진 변경" : "문제 사진 첨부"}
        </button>
        {photo && <button onClick={()=>setPhoto(null)}>사진 제거</button>}
      </div>
    </div>
    <div className="check-grid">
      {photo && <div className="card">
        <div className="tools">
          <h3>{photo === original ? "원본 사진" : "선택한 영역"}</h3>
          {photo !== original && <button onClick={()=>setPhoto(original)}>원본 복원</button>}
          <button onClick={()=>crop(!cropping)}>{cropping ? "돌아가기" : "영역 선택"}</button>
        </div>
        {cropping ? <QuestionCrop photo={photo} onCrop={url=>setPhoto(url,original)}/> :
          <><PhotoViewer photo={photo}/>
          {!blocked && <button className="main convert" onClick={()=>convert(()=>edit(false))}>
            {recovering ? "결과 다시 받기" : hasQuestion ? "다시 변환" : "AI 문항 변환"}
          </button>}</>}
      </div>}
      <div className="card">
        <div className="tools">
          <h3>{showEditor ? "문항 입력" : "문항 미리보기"}</h3>
          <button className="soft" disabled={showEditor && !hasQuestion} onClick={()=>edit(!showEditor)}>
            {showEditor ? "미리보기" : hasQuestion ? "수정" : "직접 입력"}
          </button>
        </div>
        {hasQuestion && questionSource(draft) && <small className="book-source">{questionSource(draft)}</small>}
        {showEditor ? <textarea aria-label="문제" maxLength={6000} value={prompt}
          onChange={e=>change({...draft,prompt:e.target.value})}/> :
          hasQuestion ? <QuestionPaper prompt={prompt}/> : <div className="empty-sheet" aria-hidden="true">1.</div>}
      </div>
    </div>
    <div className="registration-fields">
      <div className="check-meta">
        {folderField("subject","과목",60)}{folderField("topic","단원",100)}{field("answer","정답 (선택)",1500)}
      </div>
      {field("purpose","학습 목적 (선택)",500)}
      <div className="rating-save"><QuestionStars value={draft.stars}/><button className="main" disabled={cropping || /\[(그림 )?확인\]/.test(prompt) || !hasQuestion || !draft.topic.trim() || !draft.subject.trim()} onClick={save}>보관함에 저장</button></div>
    </div>
  </>;
}
