const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");

const root=path.resolve(__dirname,"..");
const corePath=path.join(root,"core.js");
const contentPath=path.join(root,"content.js");
const continuation="Continue the task and verify the next step.";
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function makePage(browser,{draft="",assistant="The initial task is underway.",acceptSend=true,pendingSend=false,delayMs=0,generationMs=0}={}){
  const context=await browser.newContext();
  const page=await context.newPage();
  await page.setContent(`<!doctype html><html><body>
    <main id="messages"><article data-message-author-role="assistant">${assistant.replace(/\n/g,"<br>")}</article></main>
    <textarea aria-label="Message">${draft}</textarea>
    <button data-testid="send-button">Send</button>
  </body></html>`);
  await page.evaluate(({continuation,acceptSend,pendingSend,delayMs,generationMs})=>{
    const state={autopilotEnabled:true,autopilotTurns:0,autopilotMaxTurns:3,autopilotPrompt:continuation,autopilotTargetUrl:location.href,autopilotReason:"Running",autopilotPendingSend:pendingSend};
    const listeners=[];
    window.__sent=[];
    window.chrome={
      storage:{
        local:{
          async get(keys){const names=Array.isArray(keys)?keys:Object.keys(state);return Object.fromEntries(names.map(k=>[k,state[k]]));},
          async set(values){Object.assign(state,values);},
        },
        onChanged:{addListener(fn){listeners.push(fn);}}
      },
      runtime:{onMessage:{addListener(fn){window.__runtimeMessageListener=fn;}}}
    };
    window.__autopilotTestState=state;
    document.querySelector('[data-testid="send-button"]').addEventListener("click",()=>{
      const input=document.querySelector("textarea");
      window.__sent.push(input.value);
      input.value="";
      if(acceptSend)setTimeout(()=>{
        document.querySelector("#messages").insertAdjacentHTML("beforeend",'<article data-message-author-role="user">Continuation</article>');
        if(generationMs>0){
          const stop=document.createElement("button");stop.setAttribute("aria-label","Stop generating");stop.textContent="Stop";document.body.append(stop);
          setTimeout(()=>{stop.remove();document.querySelector("#messages").insertAdjacentHTML("beforeend",'<article data-message-author-role="assistant">The follow-up work is complete and verified.</article>');},generationMs);
        }
      },delayMs);
    });
  },{continuation,acceptSend,pendingSend,delayMs,generationMs});
  await page.addScriptTag({path:corePath});
  await page.addScriptTag({path:contentPath});
  return {context,page};
}

test("browser sends one continuation after a stable completed response",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser);
  try{
    await page.waitForFunction(()=>window.__sent.length===1&&window.__autopilotTestState.autopilotTurns===1,{},{timeout:30000}).catch(async error=>{
      const debug=await page.evaluate(()=>({sent:window.__sent,state:window.__autopilotTestState,panel:document.querySelector("#chat-autopilot-panel")?.innerText,users:document.querySelectorAll('[data-message-author-role="user"]').length}));
      throw new Error(error.message+"; debug="+JSON.stringify(debug));
    });
    const result=await page.evaluate(()=>({sent:window.__sent,state:window.__autopilotTestState,panel:document.querySelector("#chat-autopilot-panel")?.innerText}));
    assert.equal(result.sent.length,1);
    assert.equal(result.sent[0],continuation);
    assert.equal(result.state.autopilotTurns,1);
    assert.match(result.panel,/Continuation sent/);
  }finally{await context.close();await browser.close();}
});

test("browser pauses without overwriting an existing user draft",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser,{draft:"My unsent note"});
  try{
    await page.waitForFunction(()=>window.__autopilotTestState.autopilotEnabled===false,{},{timeout:16000});
    const result=await page.evaluate(()=>({sent:window.__sent.length,draft:document.querySelector("textarea").value,reason:window.__autopilotTestState.autopilotReason}));
    assert.equal(result.sent,0);
    assert.equal(result.draft,"My unsent note");
    assert.match(result.reason,/draft/i);
  }finally{await context.close();await browser.close();}
});

test("browser pauses on a standalone task-complete marker",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser,{assistant:"The work is finished.\n[[TASK_COMPLETE]]"});
  try{
    await page.waitForFunction(()=>window.__autopilotTestState.autopilotEnabled===false,{},{timeout:16000});
    const result=await page.evaluate(()=>({sent:window.__sent.length,reason:window.__autopilotTestState.autopilotReason}));
    assert.equal(result.sent,0);
    assert.match(result.reason,/complete/i);
  }finally{await context.close();await browser.close();}
});
test("browser pauses when composer clears but no user message is created",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser,{acceptSend:false});
  try{
    await page.waitForFunction(()=>window.__autopilotTestState.autopilotEnabled===false,{},{timeout:20000});
    const result=await page.evaluate(()=>({sent:window.__sent.length,turns:window.__autopilotTestState.autopilotTurns,reason:window.__autopilotTestState.autopilotReason}));
    assert.equal(result.sent,1);
    assert.equal(result.turns,0);
    assert.match(result.reason,/did not confirm/i);
  }finally{await context.close();await browser.close();}
});

test("start handshake synchronises the in-page panel with popup storage",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser);
  try{
    const result=await page.evaluate(async()=>{
      let response;
      const keepAlive=window.__runtimeMessageListener(
        {type:"AUTOPILOT_START"},
        {},
        value=>{response=value;}
      );
      await new Promise(resolve=>setTimeout(resolve,50));
      return {keepAlive,response,panel:document.querySelector("#chat-autopilot-panel")?.innerText};
    });
    assert.equal(result.keepAlive,true);
    assert.equal(result.response.enabled,true);
    assert.equal(result.response.targetMatches,true);
    assert.match(result.panel,/Running/);
  }finally{await context.close();await browser.close();}
});

test("browser continues after a completed recommendation without a question",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser,{assistant:"The review is complete. I recommend improving validation next. There are no questions for the user."});
  try{
    await page.waitForFunction(()=>window.__sent.length===1&&window.__autopilotTestState.autopilotTurns===1,{},{timeout:16000});
    const result=await page.evaluate(()=>({sent:window.__sent.length,turns:window.__autopilotTestState.autopilotTurns}));
    assert.equal(result.sent,1);assert.equal(result.turns,1);
  }finally{await context.close();await browser.close();}
});

test("browser detects an assistant response when role and turn attributes are absent",async()=>{
  const browser=await chromium.launch({headless:true});
  const context=await browser.newContext();
  const page=await context.newPage();
  try{
    await page.setContent(`<!doctype html><html><body>
      <div id="response" class="message">This assistant response has enough text to be detected through its response toolbar even when role and turn attributes are missing.
        <div class="toolbar"><button aria-label="Copy">Copy</button></div>
      </div>
      <textarea aria-label="Message"></textarea>
      <button data-testid="send-button">Send</button>
    </body></html>`);
    await page.evaluate(({continuation})=>{
      const state={autopilotEnabled:true,autopilotTurns:0,autopilotMaxTurns:3,autopilotPrompt:continuation,autopilotTargetUrl:location.href,autopilotReason:"Running"};
      window.chrome={storage:{local:{async get(keys){const names=Array.isArray(keys)?keys:Object.keys(state);return Object.fromEntries(names.map(k=>[k,state[k]]));},async set(values){Object.assign(state,values);}},onChanged:{addListener(){}}},runtime:{onMessage:{addListener(){}}}};
      window.__autopilotTestState=state;window.__sent=[];
      document.querySelector('[data-testid="send-button"]').addEventListener("click",()=>{window.__sent.push(document.querySelector("textarea").value);document.body.insertAdjacentHTML("beforeend",'<article class="user-turn">Continuation accepted</article>');});
    },{continuation});
    await page.addScriptTag({path:corePath});
    await page.addScriptTag({path:contentPath});
    await page.waitForFunction(()=>window.__sent.length===1&&window.__autopilotTestState.autopilotTurns===1,{},{timeout:30000}).catch(async error=>{
      const debug=await page.evaluate(()=>({sent:window.__sent,state:window.__autopilotTestState,panel:document.querySelector("#chat-autopilot-panel")?.innerText}));
      throw new Error(error.message+"; debug="+JSON.stringify(debug));
    });
    const result=await page.evaluate(()=>({sent:window.__sent,turns:window.__autopilotTestState.autopilotTurns,panel:document.querySelector("#chat-autopilot-panel")?.innerText}));
    assert.equal(result.sent.length,1);
    assert.equal(result.turns,1);
    assert.match(result.panel,/Continuation sent/);
  }finally{await context.close();await browser.close();}
});

test("browser restart with an uncertain pending send pauses for manual recovery",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser,{pendingSend:true});
  try{
    await page.waitForFunction(()=>window.__autopilotTestState.autopilotEnabled===false,{},{timeout:3000});
    const result=await page.evaluate(()=>({sent:window.__sent.length,reason:window.__autopilotTestState.autopilotReason,pending:window.__autopilotTestState.autopilotPendingSend}));
    assert.equal(result.sent,0);
    assert.match(result.reason,/browser restarted/i);
    assert.equal(result.pending,false);
  }finally{await context.close();await browser.close();}
});

test("in-page Start / Resume control clears recovery pause and preserves turn count",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser);
  try{
    await page.evaluate(()=>{window.__autopilotTestState.autopilotEnabled=false;window.__autopilotTestState.autopilotTurns=2;window.__autopilotTestState.autopilotPendingSend=true;});
    await page.locator("#cap-resume").click();
    const result=await page.evaluate(()=>({enabled:window.__autopilotTestState.autopilotEnabled,pending:window.__autopilotTestState.autopilotPendingSend,turns:window.__autopilotTestState.autopilotTurns,panel:document.querySelector("#chat-autopilot-panel")?.innerText}));
    assert.equal(result.enabled,true);
    assert.equal(result.pending,false);
    assert.equal(result.turns,2);
    assert.match(result.panel,/resumed from the in-page panel/i);
  }finally{await context.close();await browser.close();}
});

test("browser allows delayed user-turn DOM confirmation",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser,{delayMs:4000});
  try{
    await page.waitForFunction(()=>window.__sent.length===1&&window.__autopilotTestState.autopilotTurns===1,{},{timeout:15000});
    const result=await page.evaluate(()=>({sent:window.__sent.length,turns:window.__autopilotTestState.autopilotTurns,reason:window.__autopilotTestState.autopilotReason}));
    assert.equal(result.sent,1);
    assert.equal(result.turns,1);
    assert.equal(result.reason,"Running");
  }finally{await context.close();await browser.close();}
});

test("browser waits for ChatGPT generation to finish before considering another continuation",async()=>{
  const browser=await chromium.launch({headless:true});
  const {context,page}=await makePage(browser,{generationMs:5000});
  try{
    await page.waitForFunction(()=>window.__autopilotTestState.autopilotTurns===1&&document.querySelector('[aria-label="Stop generating"]'),{},{timeout:12000});
    await page.waitForTimeout(1800);
    const during=await page.evaluate(()=>({sent:window.__sent.length,panel:document.querySelector("#chat-autopilot-panel")?.innerText}));
    assert.equal(during.sent,1);
    assert.match(during.panel,/ChatGPT is generating/i);
  }finally{await context.close();await browser.close();}
});
