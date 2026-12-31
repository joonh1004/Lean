// Test Workspace in disposable browser contexts with synthetic data only.
import assert from "node:assert/strict";
import { join,resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "vite";
import { chromium,webkit } from "playwright";
import { RECORDS_KEY } from "../src/records.js";

const entry=resolve("dates-fixture.jsx").replaceAll("\\","/");
const fixture=`
import React from "react";
import {createRoot} from "react-dom/client";
import Workspace from "./src/Workspace.jsx";
import "./src/style.css";
import "./src/flow.css";
import "./src/workspace-theme.css";
localStorage.setItem("lean.study.v1", JSON.stringify({
 "2026-12-21.0":"수학", "2026-12-21.1":"영어", "2026-12-22.0":"독서", "2026-12-23.1":"한국사",
 "2026-12-24.2":"물리학", "2026-12-25.0":"확률과 통계","2026-12-28.0":"국어"
}));
createRoot(document.getElementById("root")).render(<Workspace isAdmin={true}
sampleTasks={[]} sampleEvents={[]} problemSave={{isPending:()=>false}}/>);
`;
const server=await createServer({configFile:false,envFile:false,cacheDir:await mkdtemp(join(tmpdir(),"lean-dates-")),
  define:{__LEAN_LOCAL_DASHBOARD__:"false"},server:{host:"127.0.0.1",port:0,hmr:false},
  plugins:[{name:"dates-fixture",resolveId(id){
    if(id==="/dates-fixture.jsx")return entry;
    if(id==="virtual:lean-sync-config")return "\0"+id;
  },load(id){if(id===entry)return fixture;if(id==="\0virtual:lean-sync-config")return "export default null"}}]});
await server.listen();
const base="http://127.0.0.1:"+server.httpServer.address().port;
async function audit(engine){
  const touch=engine===webkit;
  const browser=await engine.launch(touch?{}:{channel:"chrome"});
  try {
    const p=await browser.newPage({isMobile:touch,hasTouch:touch,viewport:{width:1180,height:820}});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(5000);
    await p.clock.setFixedTime(new Date(2027,0,1,12));
    await p.route("**/*",r=>{
      const url=new URL(r.request().url());
      if(url.origin!==base)return r.abort();
      if(url.pathname==="/demo")return r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/dates-fixture.jsx"></script>'});
      return r.continue();
    });
    await p.goto(base+"/demo");
    const dialog=p.getByRole("dialog");
    const action=async el=>touch?el.tap():el.click();
    const click=(name,scope=dialog)=>action(scope.getByRole("button",{name,exact:true}));
    const field=name=>dialog.getByLabel(name,{exact:true});
    const read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)).records,RECORDS_KEY);
    const snapshot=async name=>{
      if(process.env.LEAN_WEEK_PREVIEW && !name.includes("week"))return;
      if(process.env.LEAN_DATES_OUT&&touch)await p.screenshot({path:join(process.env.LEAN_DATES_OUT,name+".png"),animations:"disabled"});
    };
    const assertFit=async()=>{
      const dims=await dialog.evaluate(el=>[el.scrollWidth-el.clientWidth,
        Math.ceil(el.getBoundingClientRect().right-innerWidth),Math.ceil(el.getBoundingClientRect().bottom-innerHeight)]);
      assert.ok(dims.every(n=>n<=1),JSON.stringify(dims));
      const sizes=await dialog.locator("button[aria-pressed]").evaluateAll(els=>els.map(el=>[el.offsetWidth,el.offsetHeight]));
      assert.ok(sizes.length>=28 && sizes.every(([w,h])=>w>=43 && h>=43),JSON.stringify(sizes.slice(0,2)));
    };
    await click("할 일 추가",p);
    await field("제목").fill("수학 오답 복습");
    await field("색상 (선택)").selectOption("blue");
    await click("마감일 추가");
    await field("마감일").fill("2027-01-08");
    await click("여러 날짜 선택");
    await click("2027-01-15");
    await click("2027-01-22");
    await click("2027-01-29");
    await click("2027-01-29");
    await assertFit();
    await snapshot("deadlines");
    await p.setViewportSize({width:820,height:1180});
    await assertFit();
    await snapshot("portrait");
    await click("다음 달");
    await click("2027-02-05");
    await click("이전 달");
    await click("선택 완료");
    await click("여러 날짜 선택");
    assert.equal(await dialog.getByRole("button",{name:"2027-01-08",exact:true}).getAttribute("aria-pressed"),"true");
    await click("선택 완료");
    await click("접기");
    await click("4개 저장");
    await dialog.waitFor({state:"hidden"});
    const tasks=(await read()).filter(r=>r.title==="수학 오답 복습");
    assert.deepEqual(tasks.map(t=>t.dueDate),["2027-01-08","2027-01-15","2027-01-22","2027-02-05"]);
    assert.ok(tasks.every(t=>t.date==="2027-01-01"&&t.color==="blue"&&!t.done));
    await action(p.getByRole("checkbox",{name:"수학 오답 복습"}).first());
    await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).records.filter(t=>t.done).length===1,RECORDS_KEY);
    await p.reload();
    await click("일정 추가",p);
    await field("제목").fill("수학 보충 수업");
    await click("시간 추가");
    await field("시간").fill("16:30");
    await field("색상 (선택)").selectOption("purple");
    await click("여러 날짜 선택");
    await click("2027-01-08");
    await click("이전 달");
    await click("2026-12-31");
    await click("다음 달");
    await snapshot("events");
    await p.evaluate(key=>{
      const orig=Storage.prototype.setItem;
      window.writeCount=0;
      Storage.prototype.setItem=function(k,v){
        if(k===key&&++window.writeCount===1)throw Error("synthetic storage failure");
        return orig.call(this,k,v);
      };
    },RECORDS_KEY);
    await click("3개 저장");
    await dialog.getByRole("alert").waitFor();
    assert.equal((await read()).filter(t=>t.title==="수학 보충 수업").length,0);
    await click("3개 저장");
    await dialog.waitFor({state:"hidden"});
    assert.equal(await p.evaluate(()=>window.writeCount),2);
    await p.reload();
    const events=(await read()).filter(r=>r.title==="수학 보충 수업");
    assert.deepEqual(events.map(t=>t.date),["2026-12-31","2027-01-01","2027-01-08"]);
    assert.ok(events.every(t=>t.time==="16:30"&&t.color==="purple"));
    await click("수정 수학 보충 수업",p);
    assert.equal(await dialog.getByText("여러 날짜 선택").count(),0);
    await field("제목").fill("개별 수업");
    await click("저장");
    await dialog.waitFor({state:"hidden"});
    assert.equal((await read()).filter(t=>t.title==="수학 보충 수업").length,2);
    await click("일정 추가",p);
    await field("제목").fill("취소 테스트");
    await click("여러 날짜 선택");
    await click("전체 해제");
    await click("2027-01-13");
    await p.setViewportSize({width:768,height:1024});
    await assertFit();
    await p.setViewportSize({width:390,height:690});
    await assertFit();
    await snapshot("narrow");
    await click("선택 완료");
    await click("취소");
    await dialog.waitFor({state:"hidden"});
    assert.equal((await read()).length,7);
    await p.setViewportSize({width:1180,height:820});
    await click("할 일 추가",p);
    await field("제목").fill("단일 마감일");
    await click("마감일 추가");
    await click("여러 날짜 선택");
    await click("2027-01-30");
    await click("2027-01-31");
    await click("2027-01-30 선택 해제");
    await click("선택 완료");
    assert.equal(await field("마감일").inputValue(),"2027-01-31");
    await click("마감일 제거");
    await click("저장");
    await dialog.waitFor({state:"hidden"});
    assert.equal((await read()).find(x=>x.title==="단일 마감일").dueDate,null);
    await click("캘린더",p.getByRole("navigation",{name:"주 메뉴"}));
    await click("2027-01-08 상세",p);
    await click("일정 추가");
    await field("제목").fill("연습 일정");
    await click("여러 날짜 선택");
    await click("2027-01-10");
    await click("2개 저장");
    await p.getByRole("dialog",{name:"일정 추가"}).waitFor({state:"hidden"});
    await dialog.getByText("연습 일정",{exact:true}).waitFor();
    assert.deepEqual((await read()).filter(x=>x.title==="연습 일정").map(x=>x.date),["2027-01-08","2027-01-10"]);
    await click("상세 닫기");
    await click("홈",p);
    if(process.env.LEAN_WEEK_PREVIEW){
      await click("시간표",p);
      await click("시간표 불러오기",p);
      await dialog.waitFor();
      await click("월요일");
      await click("수요일");
      await click("금요일");
      await snapshot("week");
      await click("선택 요일 교체");
      await snapshot("week-confirm");
      await click("돌아가기");
      await click("달력에서 주 선택");
      await snapshot("choose-week");
      await click("2026-12-21 주 선택");
      await p.setViewportSize({width:820,height:1180});
      await snapshot("week-portrait");
      await p.setViewportSize({width:390,height:670});
      await snapshot("week-narrow");
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await p.setViewportSize({width:320,height:640});
      const buttons=dialog.getByRole("group",{name:"불러올 요일"}).getByRole("button");
      const sizes=await buttons.evaluateAll(els=>els.map(el=>el.getBoundingClientRect().width));
      assert.ok(sizes.length===7 && sizes.every(width=>width>=44),JSON.stringify(sizes));
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await snapshot("week-split");
    }
    assert.deepEqual(errors,[]);
    console.log(engine.name(),"multi-date task, event, reload, write failure, retry, single edit, cancel and layout PASS");
  } finally {await browser.close()}
}
try {for(const engine of [webkit,chromium])await audit(engine)}
finally {await server.close()}
