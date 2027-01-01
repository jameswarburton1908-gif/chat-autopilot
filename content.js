(() => {
  if(window.__chatAutopilotLoaded)return;
  window.__chatAutopilotLoaded=true;
  const core=window.ChatAutopilotCore||{
    clampTurns:value=>{const n=Number(value);return Number.isFinite(n)?Math.max(1,Math.min(50,Math.floor(n)||1)):10;},
    terminalState:text=>{const lines=String(text||"").split(/\\r?\\n/).map(line=>line.trim());return lines.includes("[[TASK_COMPLETE]]")?"complete":lines.includes("[[NEEDS_USER_INPUT]]")?"needs-input":"continue";},
    shouldSend:({enabled,generating,stableMs,signature,lastSent,maxTurns,turns,text})=>!!enabled&&!generating&&!!text&&stableMs>=3200&&signature!==lastSent&&turns<maxTurns,
    sendAccepted:(beforeCount,afterCount)=>Number.isFinite(beforeCount)&&Number.isFinite(afterCount)&&afterCount>beforeCount,
    isInitialConversationTransition:(targetUrl,currentUrl)=>{try{const target=new URL(targetUrl),current=new URL(currentUrl);return target.origin===current.origin&&target.pathname==="/"&&/^\\/c\\//.test(current.pathname);}catch(_){return false;}}
  };
  let enabled=false,turns=0,maxTurns=10,busy=false,lastObserved="",lastSent="",stableSince=0;
  let reason="Paused",targetUrl="",prompt="";
  const $=s=>document.querySelector(s);
  const visible=el=>!!el&&el.getClientRects().length>0;
  const exactUrl=()=>location.href===targetUrl;

  function makePanel(){
    if($("#chat-autopilot-panel"))return;
    const panel=document.createElement("section");
    panel.id="chat-autopilot-panel";
    panel.innerHTML=`<div class="cap-head"><b>Chat Autopilot</b><span id="cap-state">Paused</span></div><div id="cap-detail">Ready when you are.</div><div class="cap-actions"><button id="cap-pause">Pause</button><button id="cap-stop">Stop</button></div>`;
    const style=document.createElement("style");
    style.textContent=`#chat-autopilot-panel{position:fixed;right:18px;bottom:18px;z-index:999999;width:230px;padding:12px;background:#fff;color:#172033;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 5px 24px #0002;font:13px system-ui,sans-serif}#chat-autopilot-panel .cap-head{display:flex;justify-content:space-between;gap:8px;font-size:14px}#cap-state{color:#1769e0}#cap-detail{margin:8px 0;color:#475569;line-height:1.35}#chat-autopilot-panel .cap-actions{display:flex;gap:8px}#chat-autopilot-panel button{border:0;border-radius:6px;padding:6px 10px;cursor:pointer;background:#e8edf5;color:#172033}#chat-autopilot-panel #cap-stop{background:#fbe9e9;color:#8b2020}`;
    document.documentElement.append(style,panel);
    $("#cap-pause").addEventListener("click",()=>pause("Paused by you"));
    $("#cap-stop").addEventListener("click",()=>pause("Stopped by you",true));
  }
  function render(detail){
    makePanel();
    $("#cap-state").textContent=enabled?"Running":"Paused";
    $("#cap-detail").textContent=detail||reason;
  }
  function lastAssistant(){
    const nodes=[...document.querySelectorAll('[data-message-author-role="assistant"]')];
    return nodes[nodes.length-1]||null;
  }
  function textOf(node){return(node?.innerText||"").trim();}
  function signature(text){return text.length+":"+text.slice(-300);}
  function isGenerating(){
    return [...document.querySelectorAll('button,[role="button"]')].some(el=>{
      if(!visible(el))return false;
      const label=(el.getAttribute("aria-label")||"").toLowerCase();
      const testid=(el.getAttribute("data-testid")||"").toLowerCase();
      return label.includes("stop generating")||label==="stop"||testid.includes("stop-button");
    });
  }
  function composer(){
    const candidates=[...document.querySelectorAll('textarea,[contenteditable="true"]')].filter(visible);
    return candidates.find(el=>{
      const meta=((el.getAttribute("aria-label")||"")+" "+(el.getAttribute("placeholder")||"")).toLowerCase();
      return meta.includes("message")||el.tagName==="TEXTAREA";
    })||candidates[candidates.length-1]||null;
  }
  function sendButton(){
    const buttons=[...document.querySelectorAll("button")].filter(visible);
    return buttons.find(b=>(b.getAttribute("data-testid")||"").includes("send-button"))
      ||buttons.find(b=>/^(send|send message)$/i.test(b.getAttribute("aria-label")||""));
  }
  async function pause(message,reset=false){
    enabled=false;reason=message;
    await chrome.storage.local.set({autopilotEnabled:false,autopilotReason:message,...(reset?{autopilotTurns:0}:{})});
    render(message);
  }
  async function sendNext(){
    if(busy||!enabled||!exactUrl())return;
    const input=composer();
    if(!input)return pause("Could not find the message composer.");
    const draft=input.tagName==="TEXTAREA" ? input.value : input.innerText;
    if((draft||"").trim())return pause("Message box contains a draft. It was left untouched; clear or send it before resuming.");
    const beforeCount=document.querySelectorAll('[data-message-author-role="user"]').length;
    busy=true;
    try{
      input.focus();
      if(input.tagName==="TEXTAREA"){
        const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")?.set;
        if(setter)setter.call(input,prompt);else input.value=prompt;
        input.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText",data:prompt}));
      }else{
        input.replaceChildren(document.createTextNode(prompt));
        input.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText",data:prompt}));
      }
      await new Promise(r=>setTimeout(r,300));
      const button=sendButton();
      if(button&&!button.disabled)button.click();
      else input.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",code:"Enter",bubbles:true}));
      const deadline=Date.now()+2500;
      let accepted=false;
      while(Date.now()<deadline){
        await new Promise(r=>setTimeout(r,150));
        const afterCount=document.querySelectorAll('[data-message-author-role="user"]').length;
        if(core.sendAccepted(beforeCount,afterCount)){accepted=true;break;}
      }
      if(!accepted)return pause("ChatGPT did not confirm the continuation was sent. No further prompt will be sent.");
      turns+=1;
      await chrome.storage.local.set({autopilotTurns:turns,autopilotReason:"Running"});
      lastSent=signature(textOf(lastAssistant()));
      lastObserved="";stableSince=0;
      render(`Continuation sent · ${turns}/${maxTurns}`);
    }catch(err){await pause("Could not send continuation: "+err.message);}
    finally{busy=false;}
  }
  async function tick(){
    const cfg=await chrome.storage.local.get(["autopilotEnabled","autopilotTurns","autopilotMaxTurns","autopilotPrompt","autopilotTargetUrl","autopilotReason"]);
    enabled=!!cfg.autopilotEnabled;turns=cfg.autopilotTurns||0;maxTurns=core.clampTurns(cfg.autopilotMaxTurns||10);
    prompt=cfg.autopilotPrompt||"";targetUrl=cfg.autopilotTargetUrl||"";reason=cfg.autopilotReason||"Paused";
    if(enabled&&core.isInitialConversationTransition(targetUrl,location.href)){
      targetUrl=location.href;
      await chrome.storage.local.set({autopilotTargetUrl:targetUrl});
      render("Conversation detected; monitoring response…");
    }
    if(!enabled||!exactUrl()){render(reason);stableSince=0;return;}
    if(busy||isGenerating()){render("Waiting for ChatGPT to finish…");stableSince=0;return;}
    const response=textOf(lastAssistant());
    if(!response)return;
    const sig=signature(response);
    if(sig!==lastObserved){lastObserved=sig;stableSince=Date.now();render("Response received; checking it has finished…");return;}
    if(!stableSince||Date.now()-stableSince<3200||sig===lastSent)return;
    const terminal=core.terminalState(response);
    if(terminal==="complete")return pause("Task marked complete.");
    if(terminal==="needs-input")return pause("Assistant needs your input.");
    const eligible=core.shouldSend({enabled,generating:false,stableMs:Date.now()-stableSince,signature:sig,lastSent,maxTurns,turns,text:response});
    if(!eligible)return pause("Turn limit reached or continuation is not eligible.");
    await sendNext();
  }
  async function syncFromStorage(resetDetection=false){
    const cfg=await chrome.storage.local.get(["autopilotEnabled","autopilotTurns","autopilotMaxTurns","autopilotPrompt","autopilotTargetUrl","autopilotReason"]);
    enabled=!!cfg.autopilotEnabled;turns=cfg.autopilotTurns||0;maxTurns=core.clampTurns(cfg.autopilotMaxTurns||10);
    prompt=cfg.autopilotPrompt||"";targetUrl=cfg.autopilotTargetUrl||"";reason=cfg.autopilotReason||"Paused";
    if(resetDetection){lastObserved="";stableSince=0;}
    render(enabled&&exactUrl()?"Running":reason);
    return {enabled, targetMatches:exactUrl(), reason};
  }
  chrome.runtime.onMessage.addListener((msg,_sender,sendResponse)=>{
    if(msg?.type==="AUTOPILOT_REFRESH"||msg?.type==="AUTOPILOT_START"){
      syncFromStorage(msg.type==="AUTOPILOT_START").then(state=>sendResponse(state));
      return true;
    }
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==="local"&&changes.autopilotEnabled&&!changes.autopilotEnabled.newValue){enabled=false;reason="Paused";render(reason);}
  });
  makePanel();
  chrome.storage.local.get(["autopilotEnabled","autopilotReason"]).then(cfg=>{enabled=!!cfg.autopilotEnabled;reason=cfg.autopilotReason||"Paused";render(reason);});
  setInterval(()=>tick().catch(err=>pause("Autopilot error: "+err.message)),1000);
})();