// Run from the project root. All accounts, photos, entries and requests are synthetic.
import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mkdtemp } from "node:fs/promises";
import assert from "node:assert/strict";
import { checkKeyboard } from "./archive-keyboard-check.mjs";

const entry = resolve("scroll-fixture.jsx").replaceAll("\\", "/");
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import Workspace from "./src/Workspace.jsx";
import {QuoteContext} from "./src/QuoteContext";
import "./src/style.css";
import "./src/flow.css";
import "./src/workspace-theme.css";
const owner = 'TEST-SCROLL';
window.saved = [];
const client = {
  functions: {invoke: async () => new Promise(resolve => {
    window.finishScan = () => resolve({data:{prompt:"합성 문항",topic:"조합",answer:"2"}});
  })},
  from(name) {
    return { select(){return this},eq(){return this},order(){return this},
      insert(row){if(name!=="lean_questions") throw Error("Unexpected write");window.saved.push(row);this.id=row.id;return this},
      single(){return {data:{id:this.id,created_at:"2026-01-02"}}},
      in(){return {data:[]}},range(){return {data:name==="lean_questions"?questions:[]}} };
  }
};
const photo = n => {
  const c=document.createElement("canvas"); c.width=440;c.height=590;
  const ctx=c.getContext("2d");ctx.fillStyle="#eee";ctx.fillRect(0,0,440,590);
  ctx.fillStyle="black";ctx.font="24px serif";ctx.fillText("Test "+n,12,47);
  return c.toDataURL("image/jpeg");
};
const prompt = "네 학생에게 나누는 경우의 수를 구하시오.\\n(가) 첫 번째 조건\\n(나) 두 번째 조건";
const longMath = "$"+String.fromCharCode(92)+"overbrace{"+ "1234567890".repeat(11)+"}$";
const questions=Array.from({length:12},(_,i)=>({id:"question"+i,subject:"수학",topic:"조합",answer:"2",created_at:"2026-01-01",prompt:i===0?longMath:prompt}));
async function start(){
  const db=await new Promise(resolve=>{const req=indexedDB.open("lean-scan-drafts",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("queues");req.onsuccess=()=>resolve(req.result)});
  const group=new Set();
  const items=Array.from({length:7},(_,i)=>{
    const pending=i===1||i===6;
    const draft={subject:"수학",textbook:"합성 교재",topic:"조합",prompt:pending?"":prompt,answer:"13",purpose:"",stars:2,photo:photo(i)};
    return {id:"p"+i,revision:1,draft,converted:pending?null:{prompt},status:pending?"waiting":"ready",
      job:pending?{auto:true,photo:draft.photo,group}:null};
  });
  const tx=db.transaction("queues","readwrite");
  tx.objectStore("queues").put({revision:2,snapshot:{items,batch:true,selected:"p2"}},owner);
  await new Promise(r=>tx.oncomplete=r);db.close();
  createRoot(document.querySelector("#root")).render(
    <QuoteContext.Provider value={{state:{days:{}, quotes:[]},day:"2026-01-01"}}>
      <Workspace isAdmin={true} client={client} owner={owner}
        sampleEvents={[]} sampleTasks={[]} problemSave={{isPending:()=>false}}/>
    </QuoteContext.Provider>);
}
start();
`;
const server = await createServer({
  configFile:false,envFile:false,cacheDir:await mkdtemp(join(tmpdir(),"lean-scroll-")),
  define:{__LEAN_LOCAL_DASHBOARD__:"false"},
  plugins:[{name:"scroll-fixture",resolveId(id){
    if(id==="/scroll-fixture.jsx")return entry;
    if(id==="virtual:lean-sync-config")return "\0"+id;
  },load(id){
    if(id===entry)return fixture;
    if(id==="\0virtual:lean-sync-config")return "export default null";
  }}],
  server:{host:"127.0.0.1",port:0,hmr:false},
});
await server.listen();
const base = "http://127.0.0.1:"+server.httpServer.address().port;
const failures=[];
const check=(pass,description)=>{if(!pass)failures.push(description)};
async function audit(engine){
  const browser=await engine.launch(engine===chromium?{channel:"chrome"}:{});
  try {
    const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:1180,height:820}});
    p.setDefaultTimeout(8000);
    p.on("pageerror",e=>{console.error(e.message);failures.push(e.message)});
    await p.route("**/*",r=>{
      const url=new URL(r.request().url());
      if(url.origin!==base)return r.abort();
      if(url.pathname==="/__lean/archive-image")return r.fulfill({json:{saved:true}});
      if(url.pathname==="/demo")return r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/scroll-fixture.jsx"></script>'});
      return r.continue();
    });
    await p.goto(base+"/demo");
    const button = (scope,name) => scope.getByRole("button",{name,exact:true});
    await button(p,"아카이브").tap();
    const f=p.frameLocator("iframe");
    await button(f,"문제 등록").tap();
    await f.locator(".scan-meter").waitFor();
    await p.waitForFunction(()=>Boolean(window.finishScan));
    const bottom = async (name,last) => {
      const metrics=await p.locator("iframe").evaluate(async el=>{
        const win=el.contentWindow, doc=el.contentDocument;
        const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
        await settle();
        const root=doc.querySelector("#root");
        window.scrollTo(0,0);
        root.scrollTop=1e7;win.scrollTo(0,1e7);
        await settle();
        return {
          outerY:document.documentElement.scrollHeight-innerHeight,
          outerX:document.documentElement.scrollWidth-innerWidth,
          innerX:Math.max(doc.documentElement.scrollWidth-doc.documentElement.clientWidth,root.scrollWidth-root.clientWidth),
          frameBottom:Math.round(el.getBoundingClientRect().bottom-innerHeight),
          gap:Math.round(innerHeight-(el.getBoundingClientRect().top+doc.querySelector("main").getBoundingClientRect().bottom)),
        };
      });
      const box=await last.boundingBox(), {height,width}=p.viewportSize();
      const gap=box?Math.round(height-box.y-box.height):-999;
      const id=engine.name()+" "+width+"x"+height+" "+name;
      console.log(id,JSON.stringify({...metrics,buttonGap:gap}));
      check(metrics.outerY<=1 && metrics.frameBottom<=1,id+" competing scroll areas");
      check(metrics.outerX<=1 && metrics.innerX<=1,id+" clipped horizontally");
      check(gap>=32 && box.y>=0 && box.x+box.width<=width+1,id+" final control inaccessible");
    };
    const save=button(f,"보관함에 저장");
    await checkKeyboard(p, f, engine.name(), check);
    if(process.env.LEAN_KEYBOARD_ONLY) return;
    // Deliver native gesture events to the photo and the adjacent preview.
    // Mobile WebKit supports tap and programmatic scrolling, not swipe or wheel.
    const cdp=engine===chromium ? await p.context().newCDPSession(p) : null;
    for(const selector of [".photo-viewer img",".check-grid .lean-paper"]){
      await f.locator(selector).evaluate(el => el.scrollIntoView({block:"center"}));
      const frame=p.locator("iframe");
      const pos=await f.locator(selector).boundingBox();
      const x=Math.round(pos.x+pos.width/2), y=Math.round(pos.y+pos.height*0.7);
      const before=await frame.evaluate(el=>el.contentDocument.querySelector("#root").scrollTop);
      if(cdp){
        for(let i=0;i<=10;i++){
          await cdp.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",
            touchPoints:[{x,y:y-i*24}]});
        }
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      } else {
        await frame.evaluate(el=>el.contentDocument.querySelector("#root").scrollBy(0,240));
      }
      await p.waitForFunction(last=>document.querySelector("iframe").contentDocument.querySelector("#root").scrollTop>last+15,before);
    }
    await cdp?.detach();
    for(const [width,height] of [[1180,820],[820,1180],[1024,768],[768,1024],[744,480],[390,844],[1180,420]]){
      await p.setViewportSize({width,height});
      await bottom("registration",save);
    }
    await p.setViewportSize({width:1180,height:820});
    await bottom("before next scan",save);
    if(process.env.LEAN_SCROLL_PREVIEW && engine===webkit)await p.screenshot({path:process.env.LEAN_SCROLL_PREVIEW});
    await p.evaluate(()=>window.finishScan());
    await f.locator(".sq-pick small[data-state=ready]").nth(5).waitFor();
    const rect=await save.boundingBox();
    check(rect.y+rect.height<=820,"save moved offscreen when the next scan started");
    await f.getByLabel("학습 목적 (선택)").fill("임시 입력 보존");
    await p.setViewportSize({width:1180,height:460});
    await bottom("short viewport",save);
    await p.setViewportSize({width:1180,height:820});
    await bottom("after resize",save);
    await button(f,"보관함").tap();
    await bottom("library",button(f,"문제 풀기").last());
    for (const [width,height] of [[820,1180],[390,844]]) {
      await p.setViewportSize({width,height});
      await bottom("library",button(f,"문제 풀기").last());
    }
    await p.setViewportSize({width:1180,height:820});
    await button(f,"문제 풀기").first().tap();
    await bottom("review",button(f,"Fail"));
    await button(f,"문항지").tap();
    await bottom("exam",button(f,"문항 선별"));
    await button(f,"학습 통계").tap();
    await bottom("statistics",f.locator("details.ar-breakdown summary"));
    await button(p,"오늘").tap();
    await button(p,"아카이브").tap();
    await button(f,"문제 등록").tap();
    assert.equal(await f.locator(".sq-pick").count(),7);
    assert.equal(await f.getByLabel("학습 목적 (선택)").inputValue(),"임시 입력 보존");
    await bottom("reopened",save);
    for(const label of ["오늘","시간표","캘린더","명언","작업 대시보드","아카이브"]){
      await button(p,label).tap();
      assert.equal(await button(p,label).getAttribute("aria-current"),"page");
      check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1), label+" outer overflow");
      if(label!=="아카이브") check(await p.locator(".lean-workspace").evaluate(el=>
        getComputedStyle(el).position!=="fixed" && !el.style.getPropertyValue("--archive-top")),label+" retained keyboard layout");
    }
    await f.getByLabel("학습 목적 (선택)").tap();
    await p.evaluate(()=>{
      const view=window.visualViewport;
      Object.defineProperty(view,"height",{value:386,configurable:true});
      Object.defineProperty(view,"offsetTop",{value:434,configurable:true});
      view.dispatchEvent(new Event("resize"));
    });
    await p.waitForFunction(()=>Math.abs(document.querySelector("iframe").getBoundingClientRect().bottom-820)<2 &&
      document.querySelector("iframe").getBoundingClientRect().height<386);
    await save.tap();
    await f.locator(".sq-pick").nth(6).waitFor({state:"detached",timeout:15000});
    assert.deepEqual(await p.evaluate(()=>window.saved.map(q=>[q.id,q.purpose,q.answer])),
      [["p2","임시 입력 보존","13"]]);
    assert.equal(await f.locator(".sq-pick").count(),6);
    console.log(engine.name(),"single tap saved the selected draft once and retained the other six");
  }finally{await browser.close()}
}
try {
  for(const engine of [webkit,chromium])await audit(engine);
  assert.deepEqual(failures,[]);
}finally{await server.close()}
