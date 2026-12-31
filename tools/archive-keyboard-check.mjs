// The browser driver cannot open the iPad system keyboard. Keep the layout
// viewport at full size and independently move the visible area over the app.
export async function checkKeyboard(page, frame, engine, check) {
  const purpose = frame.getByLabel("학습 목적 (선택)", {exact:true});
  const answer = frame.getByLabel("정답 (선택)", {exact:true});
  const area = page.locator("iframe");
  const save = frame.getByRole("button", {name:"보관함에 저장", exact:true});
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
  const resize = async (height, offsetTop, event = "resize", scale = 1) => {
    await page.evaluate(({height, offsetTop, event, scale}) => {
      const target = window.visualViewport;
      for(const [name,value] of Object.entries({height,offsetTop,scale}))
        Object.defineProperty(target,name,{configurable:true,value});
      target.dispatchEvent(new Event(event));
    },{height,offsetTop,event,scale});
    await settle();
  };
  const inspect = async (id, field, withSave = true) => {
    const m = await area.evaluate(el => {
      const viewport = window.visualViewport;
      const top = viewport.offsetTop;
      const bottom = top + viewport.height;
      const shell = document.querySelector(".lean-workspace");
      const nav = shell.querySelector(".workspace-header").getBoundingClientRect();
      const f = el.getBoundingClientRect();
      const doc = el.contentDocument;
      const active = doc.activeElement.getBoundingClientRect();
      const button = doc.querySelector(".rating-save button").getBoundingClientRect();
      return {
        header:Math.round(nav.top-top), end:Math.round(f.bottom-bottom),
        inputTop:Math.round(active.top),inputGap:Math.round(f.height-active.bottom),
        saveGap:Math.round(f.height-button.bottom),scroll:doc.querySelector("#root").scrollTop,
        overlap:Math.min(f.bottom,bottom)-Math.max(f.top,top),
        overflow:Math.max(0,shell.scrollWidth-shell.clientWidth)
      };
    });
    const key=engine+" "+id;
    console.log(key,JSON.stringify(m));
    check(await field.evaluate(el=>el.ownerDocument.activeElement===el),key+" lost focus");
    check(Math.abs(m.header)<=1 && Math.abs(m.end)<=1 && m.overlap>100,key+" empty or shifted viewport");
    check(m.inputTop>=0 && m.inputGap>=0, key+" hidden input");
    check(!withSave || m.saveGap>=8,key+" hidden save");
    check(m.overflow<=1,key+" horizontal overflow");
  };
  await save.scrollIntoViewIfNeeded();
  await purpose.tap();
  await settle();
  const sizes = await frame.locator(".check-meta input,.folder-field select,.rating-save button,.sq-item .sq-remove,.sq-actions button,.check-grid .tools button").evaluateAll(els=>
    els.filter(el=>el.getClientRects().length).map(el=>[el.tagName,el.offsetWidth,el.offsetHeight]));
  check(sizes.every(([,w,h])=>w>=44 && h>=44),engine+" undersized touch controls "+JSON.stringify(sizes.filter(([,w,h])=>w<44||h<44)));
  const fieldRow = await frame.locator(".check-meta input,.folder-field select").evaluateAll(els=>els.map(e=>e.getBoundingClientRect().bottom));
  check(Math.max(...fieldRow)-Math.min(...fieldRow)<2,engine+" input baseline mismatch");
  const fieldTops = await frame.locator(".check-meta input,.folder-field select").evaluateAll(els=>els.map(e=>e.getBoundingClientRect().top));
  check(Math.max(...fieldTops)-Math.min(...fieldTops)<0.5,engine+" uneven control tops");
  const focusInside = await purpose.evaluate(el=>{
    const css = getComputedStyle(el);
    return parseFloat(css.outlineOffset)+parseFloat(css.outlineWidth)<=0;
  });
  check(focusInside,engine+" focus ring clipped by frame edge");
  await resize(386,0);
  await inspect("open",purpose);
  await resize(820,0);
  await inspect("close with focus",purpose);
  // A scroll event alone may arrive after keyboard resize has finished.
  await resize(386,0);
  await resize(386,434,"scroll");
  await inspect("reopen+pan",purpose);
  await resize(386,182,"scroll");
  await inspect("pan only",purpose);
  await resize(386,434,"scroll");
  if (engine === "chromium") {
    const ime = await page.context().newCDPSession(page);
    for (const text of ["ㅈ","조","조ㄱ","조건"]) {
      await ime.send("Input.imeSetComposition",{text,selectionStart:text.length,selectionEnd:text.length});
    }
    await ime.send("Input.insertText",{text:"조건"});
    await ime.detach();
    await page.keyboard.insertText("을 다시 확인");
  } else await page.keyboard.insertText("조건을 다시 확인");
  await inspect("Korean input",purpose);
  if (engine === "webkit" && process.env.LEAN_KEYBOARD_PREVIEW) {
    await page.screenshot({path:process.env.LEAN_KEYBOARD_PREVIEW,
      clip:{x:0,y:434,width:1180,height:386}});
  }
  check(await purpose.inputValue()==="조건을 다시 확인",engine+" lost Korean text");
  await answer.focus();
  await settle();
  await inspect("previous field",answer,false);
  await purpose.focus();
  await settle();
  const manual=await area.evaluate(el=>{
    const root=el.contentDocument.querySelector("#root");
    root.scrollTop-=55;
    return root.scrollTop;
  });
  await resize(386,410,"scroll");
  check(Math.abs(await area.evaluate(el=>el.contentDocument.querySelector("#root").scrollTop)-manual)<2,engine+" rewound deliberate scroll");
  await area.evaluate(el=>{el.contentDocument.querySelector("#root").scrollTop=0});
  await resize(820,0);
  check(await area.evaluate(el=>el.contentDocument.querySelector("#root").scrollTop)<2,
    engine+" keyboard close reset manual reading position");
  await resize(394,420);
  await inspect("third open",purpose);
  check(await purpose.inputValue()==="조건을 다시 확인",engine+" text changed on keyboard cycle");
  await resize(340,350,"resize",1.7);
  check(await page.locator(".lean-workspace").evaluate(el=>el.getBoundingClientRect().height>=810),engine+" pinch zoom constrained");
  check(await page.locator(".lean-workspace").evaluate(el=>
    getComputedStyle(el).position!=="fixed" && getComputedStyle(document.documentElement).overflow!=="hidden"),
    engine+" browser pan locked at high zoom");
  await resize(820,0);
  await purpose.blur();
  await page.setViewportSize({width:820,height:1180});
  await resize(1180,0);
  await purpose.tap();
  await resize(760,420);
  await inspect("portrait",purpose);
  check(await purpose.inputValue()==="조건을 다시 확인",engine+" text changed on rotation");
  await resize(1180,0);
  await purpose.blur();
  await page.setViewportSize({width:1024,height:768});
  await resize(768,0);
  await frame.getByRole("button",{name:"수정",exact:true}).tap();
  const text=frame.getByRole("textbox",{name:"문제",exact:true});
  await text.focus();
  await resize(284,484);
  await inspect("short editor",text,false);
  await resize(768,0);
  await frame.getByRole("button",{name:"미리보기",exact:true}).tap();
  await page.evaluate(()=>{
    for(const key of ["height","offsetTop","scale"])delete window.visualViewport[key];
    window.visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.setViewportSize({width:1180,height:820});
  await settle();
}
