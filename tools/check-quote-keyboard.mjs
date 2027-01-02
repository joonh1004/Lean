// Synthetic, local-only daily gate. Reproduce keyboard pan separately from resize.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import { STORAGE_KEY } from "../src/quotes.js";

const fixture = `
import React, {useState, useSyncExternalStore} from "react";
import {createRoot} from "react-dom/client";
import DailyEntry from "./src/DailyEntry.jsx";
import {createDailyEntryState} from "./src/dailyEntryState.js";
import {bindMember} from "./src/workspaceStorage.js";
import {AccountContext} from "./src/Login.jsx";
import "./src/style.css";
import "./src/flow.css";
import "./src/sync.css";
import "./src/workspace-theme.css";
bindMember({owner_id:"test",username:"sample",original_owner:true},"test");
function Gate() {
  const [entry]=useState(createDailyEntryState);
  const state=useSyncExternalStore(entry.subscribe,entry.getSnapshot);
  return <AccountContext.Provider value={()=>{ window.accountOpened=true; }}>
    <DailyEntry entry={entry} {...state}><h1>오늘</h1></DailyEntry>
  </AccountContext.Provider>;
}
createRoot(document.querySelector("#root")).render(<Gate/>);
`;
const entry = resolve("quote-keyboard-fixture.jsx").replaceAll("\\","/");
const server = await createServer({
  configFile:false, envFile:false, cacheDir:await mkdtemp(join(tmpdir(),"lean-quote-")),
  server:{host:"127.0.0.1", port:0, hmr:false},
  optimizeDeps:{entries:[], include:["react","react-dom","react-dom/client"]},
  plugins:[{name:"quote-keyboard-fixture",resolveId(id){
    if(id==="/quote-keyboard.jsx")return entry;
  },load(id){if(id===entry)return fixture;}}],
});
await server.listen();
const base="http://127.0.0.1:"+server.httpServer.address().port;
const failures=[];
const sample="오늘의 질문을 한 줄로 남기자.";
async function audit(engine){
  const browser=await engine.launch(engine===chromium?{channel:"chrome"}:{});
  try{
    const p=await browser.newPage({viewport:{width:1180,height:820},hasTouch:true,isMobile:true});
    const check=(ok,why)=>{if(!ok) failures.push(engine.name()+" "+why)};
    p.setDefaultTimeout(6000);
    p.on("pageerror",e=>failures.push(e.message));
    const intercept=r=>{
      const url=new URL(r.request().url());
      if(url.origin!==base)return r.abort();
      if(url.pathname==="/demo")return r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/quote-keyboard.jsx"></script>'});
      return r.continue();
    };
    await p.route("**/*",intercept);
    await p.clock.setFixedTime(new Date(2027,0,2,18,10));
    const path=base+"/demo";
    await p.goto(path);
    const field = p.locator("#quote-input");
    const start = p.getByRole("button",{name:"시작",exact:true});
    const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    async function seed(text){
      await p.evaluate(({key,text})=>localStorage.setItem(key,JSON.stringify({
        version:1,quotes:text?[{id:"q",text}]:[],days:{},bag:[],lastId:null,
      })),{key:STORAGE_KEY,text});
      await p.reload();
      await p.locator(".quote-panel textarea").waitFor();
    }
    async function viewport(height,offsetTop,type="resize",scale=1){
      await p.evaluate(({height,offsetTop,type,scale})=>{
        for(const [k,v] of Object.entries({height,offsetTop,scale}))
          Object.defineProperty(window.visualViewport,k,{value:v,configurable:true});
        window.visualViewport.dispatchEvent(new Event(type));
      },{height,offsetTop,type,scale});
      await settle();
    }
    async function inspect(name){
      const coords=await p.evaluate(()=>{
        const v=visualViewport;
        const rect=s=>{
          const r=document.querySelector(s)?.getBoundingClientRect();
          return r?[Math.round(r.top-v.offsetTop),Math.round(r.bottom-v.offsetTop)]:null;
        };
        return {quote:rect("blockquote, .quote-panel h1"),field:rect(".quote-panel textarea"),
          start:rect(".quote-actions .primary"),manage:rect(".manage-quotes"),
          height:v.height,overflow:document.documentElement.scrollWidth-innerWidth};
      });
      const {quote,field:box,start:submit,height}=coords;
      check([quote,box,submit,coords.manage].every(r=>r&&r[0]>=0&&r[1]<=height),name+" outside "+JSON.stringify(coords));
      check(quote[1]<=box[0]&&box[1]<=submit[0]&&coords.overflow<=1,name+" overlaps");
      console.log(engine.name(),name,JSON.stringify(coords));
      return box;
    }
    async function shot(name){
      if(!process.env.LEAN_QUOTE_OUT||engine!==webkit)return;
      const clip=await p.evaluate(()=>({x:0,y:visualViewport.offsetTop,width:innerWidth,height:visualViewport.height}));
      await p.screenshot({path:join(process.env.LEAN_QUOTE_OUT,name+".png"),clip,animations:"disabled"});
    }
    await field.waitFor();
    await seed(sample);
    await field.tap();
    await viewport(386,0);
    const initial=await inspect("open");
    await shot("open");
    const ime=engine===chromium?await p.context().newCDPSession(p):null;
    if(!ime)await field.dispatchEvent("compositionstart");
    for(const [index,text] of ["ㅇ","오","온","오늘"].entries()){
      if(ime)await ime.send("Input.imeSetComposition",{text,selectionStart:text.length,selectionEnd:text.length});
      else await field.fill(text);
      await viewport(386,[154,410,220,434][index],"scroll");
      const box=await inspect("typing-"+index);
      check(Math.abs(initial[0]-box[0])<2,"jump at "+index);
      check(await field.evaluate(el=>document.activeElement===el),"focus lost");
    }
    if(ime){
      await ime.send("Input.insertText",{text:"오늘"});await ime.detach();
    } else await field.dispatchEvent("compositionend",{data:"오늘"});
    await shot("typing");
    assert.equal(await field.inputValue(),"오늘");
    assert.equal(await start.isDisabled(),true);
    await viewport(820,0);
    await inspect("closed");
    await viewport(386,434);
    await inspect("reopened");
    assert.equal(await field.inputValue(),"오늘");
    // The final marked syllable is committed by tapping Start, not by an
    // Enter event which belongs to an in-progress composition.
    await field.dispatchEvent("compositionstart");
    await field.fill(sample);
    await field.dispatchEvent("keydown",{key:"Enter",isComposing:true});
    assert.equal(await field.isVisible(),true);
    await start.tap();
    await p.getByRole("heading",{name:"오늘",exact:true}).waitFor();
    assert.equal(await p.evaluate(key=>Object.values(JSON.parse(localStorage.getItem(key)).days)[0].completed,STORAGE_KEY),true);
    await seed(sample);
    await field.tap();
    await viewport(280,540);
    await inspect("short keyboard");
    await viewport(386,434);
    await viewport(300,200,"resize",1.6);
    check(await field.evaluate(el=>getComputedStyle(el.closest(".quote-stage")).position!=="fixed"),"zoom locked");
    await viewport(820,0);
    await p.setViewportSize({width:820,height:1180});
    await viewport(720,460);
    await inspect("portrait");
    await field.fill(sample);
    await field.dispatchEvent("compositionstart");
    await field.dispatchEvent("keydown",{key:"Enter",isComposing:true});
    assert.ok(await field.isVisible());
    await field.dispatchEvent("compositionend",{data:"자"});
    await start.tap();
    await p.getByRole("heading",{name:"오늘",exact:true}).waitFor();
    assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).overflow==="hidden"),false);
    await p.reload();
    await p.getByRole("heading",{name:"오늘",exact:true}).waitFor();
    await p.setViewportSize({width:1180,height:820});
    await seed(sample.repeat(25));
    await field.tap();
    await viewport(350,420);
    await field.fill(sample.repeat(25));
    await inspect("long");
    await shot("long");
    check(await p.locator("blockquote").evaluate(el=>el.scrollHeight>el.clientHeight&&getComputedStyle(el).overflowY==="auto"),"long text not scrollable");
    await field.press("Enter");
    await p.getByRole("heading",{name:"오늘",exact:true}).waitFor();
    await seed("");
    await p.locator("#first-quote").tap();
    await viewport(356,410);
    await inspect("first");
    await p.locator("#first-quote").fill(sample);
    await p.getByRole("button",{name:"저장",exact:true}).tap();
    await field.waitFor();
    assert.equal(await field.inputValue(),"");
    await inspect("after first");
    assert.equal(await start.isDisabled(),true);
    await p.getByRole("button",{name:"계정 설정"}).tap();
    check(await p.evaluate(()=>window.accountOpened),"account button obscured");
    await p.getByRole("button",{name:"명언 관리"}).tap();
    await p.getByRole("heading",{name:"명언",exact:true}).waitFor();
    check(await p.evaluate(()=>getComputedStyle(document.body).overflow!=="hidden"),"manager locked");
    await p.setViewportSize({width:390,height:844});
    await seed(sample);
    await field.tap();
    await viewport(360,462);
    await field.fill("오늘의 질문");
    await inspect("narrow");
    await shot("narrow");
    await p.evaluate(()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(k==="joonh.workspace.quoteGate.v1"&&window.failWrite)throw Error("test quota");
        return write.call(this,k,v);
      };
      window.failWrite=true;
    });
    await field.fill(sample);
    await start.tap();
    await p.getByRole("alert").waitFor();
    assert.equal(await field.inputValue(),sample);
    await inspect("write failure");
    await p.evaluate(()=>{window.failWrite=false});
    await start.tap();
    await p.getByRole("heading",{name:"오늘",exact:true}).waitFor();
    const desktop=await browser.newPage({viewport:{width:1440,height:900}});
    await desktop.route("**/*",intercept);
    await desktop.goto(path);
    const box=desktop.locator("#quote-input");
    await box.waitFor();
    assert.equal(await box.evaluate(el=>getComputedStyle(el.closest(".quote-stage")).position),"static");
    await box.fill(sample.repeat(35));
    assert.equal((await box.boundingBox()).height,240);
    await box.fill(await desktop.locator("blockquote").innerText());
    await box.press("Enter");
    await desktop.getByRole("heading",{name:"오늘",exact:true}).waitFor();
    await desktop.close();
    console.log(engine.name(),"gate behavior passed");
  }finally{await browser.close()}
}
try{
  for(const engine of [webkit,chromium])await audit(engine);
  assert.deepEqual(failures,[]);
}finally{await server.close()}
