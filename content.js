(() => {
  if(window.__chatAutopilotLoaded)return;
  window.__chatAutopilotLoaded=true;
  const core=window.ChatAutopilotCore;
  let enabled=false,turns=0,maxTurns=10,busy=false,lastObserved="",lastSent="",stableSince=0;
  let reason="Paused",targetUrl="",prompt="";
  const $=s=>document.querySelector(s);
  const visible=el=>!!el&&el.getClientRects().length>0;
  const exactUrl=()=>location.href===targetUrl;

  function makePanel(){
    if($("#chat-autopilot-panel"))return;
    const panel=document.createElement("section");
    panel.id="chat-autopilot-panel";
    panel.innerHTML=`<div class="cap-head"><b>Chat Autopilot</b><span id="cap-state">Paused</span></div><div id="cap-detail">Ready when you are.</div><div class="cap-actions"><button id="cap-resume">Start / Resume</button><button id="cap-pause">Pause</button><button id="cap-stop">Stop</button></div>`;
    const style=document.createElement("style");
    style.textContent=`#chat-autopilot-panel{position:fixed;right:18px;bottom:18px;z-index:999999;width:230px;padding:12px;background:#fff;color:#172033;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 5px 24px #0002;font:13px system-ui,sans-serif}#chat-autopilot-panel .cap-head{display:flex;justify-content:space-between;gap:8px;font-size:14px}#cap-state{color:#1769e0}#cap-detail{margin:8px 0;color:#475569;line-height:1.35}#chat-autopilot-panel .cap-actions{display:flex;gap:6px;flex-wrap:wrap}#chat-autopilot-panel #cap-resume{background:#e5f1ff;color:#1456a0}#chat-autopilot-panel button{border:0;border-radius:6px;padding:6px 10px;cursor:pointer;background:#e8edf5;color:#172033}#chat-autopilot-panel #cap-stop{background:#fbe9e9;color:#8b2020}`;
    document.documentElement.append(style,panel);
    $("#cap-resume").addEventListener("click",async()=>{
      const cfg=await chrome.storage.local.get(["autopilotTargetUrl","autopilotPrompt","autopilotMaxTurns"]);
      if(!cfg.autopilotTargetUrl||!cfg.autopilotPrompt){render("Open the extension popup to configure the conversation and continuation instruction.");return;}
      lastObserved="";lastSent="";stableSince=0;
      await chrome.storage.local.set({autopilotEnabled:true,autopilotPendingSend:false,autopilotReason:"Running"});
      await syncFromStorage(true);
      render("Running · resumed from the in-page panel");
    });
    $("#cap-pause").addEventListener("click",()=>pause("Paused by you"));
    $("#cap-stop").addEventListener("click",()=>pause("Stopped by you",true));
  }
  function render(detail){
    makePanel();
    $("#cap-state").textContent=enabled?"Running":"Paused";
    $("#cap-detail").textContent=detail||reason;
  }
  function assistantMessageNodes(){
    const explicit=[...document.querySelectorAll('[data-message-author-role="assistant"]')].filter(visible);
    if(explicit.length)return explicit;

    // Prefer ChatGPT's turn containers without assuming they live under <main>.
    const turns=[...document.querySelectorAll('[data-testid*="conversation-turn"],article')].filter(visible);
    const withResponseActions=turns.filter(turn=>{
      const actions=turn.querySelectorAll(
        'button[data-testid*="copy"],button[aria-label*="Copy"],button[aria-label*="Good response"],button[aria-label*="Bad response"],button[aria-label*="Read aloud"]'
      );
      return actions.length>0&&(turn.innerText||turn.textContent||"").trim().length>0;
    });
    if(withResponseActions.length)return withResponseActions;

    // Last-resort fallback: locate the assistant response through its Copy
    // action and walk up to the smallest useful message container. This also
    // works if ChatGPT removes both role and conversation-turn attributes.
    const copies=[...document.querySelectorAll('button[aria-label*="Copy"],button[data-testid*="copy"]')].filter(visible);
    const inferred=[];
    for(const button of copies){
      let node=button.parentElement;
      for(let depth=0;node&&depth<10;depth++,node=node.parentElement){
        const text=(node.innerText||node.textContent||"").trim();
        if(text.length>=40&&node.querySelectorAll("button").length>=1){
          inferred.push(node);
          break;
        }
      }
    }
    return [...new Set(inferred)];
  }
  function lastAssistant(){
    const nodes=assistantMessageNodes();
    return nodes[nodes.length-1]||null;
  }
  function textOf(node){return(node?.innerText||node?.textContent||"").trim();}
  function signature(text){return text.length+":"+text.slice(-300);}
  function isGenerating(){
    return [...document.querySelectorAll('button,[role="button"]')].some(el=>{
      if(!visible(el))return false;
      const label=(el.getAttribute("aria-label")||"").toLowerCase();
      const title=(el.getAttribute("title")||"").toLowerCase();
      const testid=(el.getAttribute("data-testid")||"").toLowerCase();
      const text=(el.innerText||el.textContent||"").trim().toLowerCase();
      return label.includes("stop generating")||label.includes("stop streaming")||
        label==="stop"||title.includes("stop generating")||title.includes("stop streaming")||
        testid.includes("stop-button")||testid.includes("stop-generating")||text==="stop";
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
  function userMessageCount(){
    // Keep the counting basis stable before and after a user turn appears.
    // Checking only for existing user-role nodes incorrectly falls back to
    // counting all articles when the conversation currently has no user node.
    if(document.querySelectorAll("[data-message-author-role]").length){
      return document.querySelectorAll('[data-message-author-role="user"]').length;
    }
    const turns=document.querySelectorAll('[data-testid*="conversation-turn"]');
    if(turns.length)return turns.length;
    return document.querySelectorAll("article").length;
  }
  async function pause(message,reset=false){
    enabled=false;reason=message;
    await chrome.storage.local.set({autopilotEnabled:false,autopilotPendingSend:false,autopilotReason:message,...(reset?{autopilotTurns:0}:{})});
    render(message);
  }
  function clearOwnedPrompt(input){
    if(!input)return false;
    const current=input.tagName==="TEXTAREA"?input.value:input.innerText;
    if(current!==prompt)return false;
    input.focus();
    if(input.tagName==="TEXTAREA"){
      const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")?.set;
      if(setter)setter.call(input,"");else input.value="";
    }else input.replaceChildren();
    input.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"deleteContentBackward"}));
    return true;
  }
  async function sendNext(){
    if(busy||!enabled||!exactUrl())return;
    const input=composer();
    if(!input)return pause("Could not find the message composer.");
    const draft=input.tagName==="TEXTAREA" ? input.value : input.innerText;
    if((draft||"").trim())return pause("Message box contains a draft. It was left untouched; clear or send it before resuming.");
    const beforeCount=userMessageCount();
    busy=true;
    try{
      await chrome.storage.local.set({autopilotPendingSend:true});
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
      // ChatGPT may clear the composer and begin generation before its
      // user-turn node is exposed in the DOM. Accept either independent signal,
      // but never infer delivery from the click alone.
      const deadline=Date.now()+8000;
      let accepted=false;
      while(Date.now()<deadline){
        await new Promise(r=>setTimeout(r,150));
        const afterCount=userMessageCount();
        const currentInput=composer();
        const composerCleared=!!currentInput&&!(currentInput.tagName==="TEXTAREA"?currentInput.value:currentInput.innerText).trim();
        if(core.sendAccepted(beforeCount,afterCount)||(composerCleared&&isGenerating())){accepted=true;break;}
      }
      if(!accepted){
        const finalCount=userMessageCount();
        clearOwnedPrompt(input);
        return pause(`ChatGPT did not confirm the continuation was sent (user turns ${beforeCount} → ${finalCount}; generating ${isGenerating()}). The unsent Autopilot prompt was cleared; check the conversation before resuming.`);
      }
      turns+=1;
      await chrome.storage.local.set({autopilotPendingSend:false,autopilotTurns:turns,autopilotReason:"Running"});
      lastSent=signature(textOf(lastAssistant()));
      lastObserved="";stableSince=0;
      render(`Continuation sent · ${turns}/${maxTurns}`);
    }catch(err){
      clearOwnedPrompt(input);
      await pause("Could not send continuation: "+err.message);
    }
    finally{busy=false;}
  }
  async function tick(){
    const cfg=await chrome.storage.local.get(["autopilotEnabled","autopilotTurns","autopilotMaxTurns","autopilotPrompt","autopilotTargetUrl","autopilotReason","autopilotPendingSend"]);
    enabled=!!cfg.autopilotEnabled;turns=cfg.autopilotTurns||0;maxTurns=core.clampTurns(cfg.autopilotMaxTurns||10);
    prompt=cfg.autopilotPrompt||"";targetUrl=cfg.autopilotTargetUrl||"";reason=cfg.autopilotReason||"Paused";
    if(!enabled||!exactUrl()){render(reason);stableSince=0;return;}
    // A pending-send flag is expected while this page is actively sending.
    // Only treat it as crash recovery when no in-memory send is in progress.
    if(busy)return;
    if(core.hasPendingSendRecovery(cfg.autopilotPendingSend))return pause("A previous continuation may not have been delivered before the browser restarted. Check the conversation, then resume manually.");
    // Generation is a distinct state from delivery. While ChatGPT exposes
    // a Stop control, never inspect the previous assistant turn as completed
    // and never send another continuation.
    if(isGenerating()){
      stableSince=0;
      render(`ChatGPT is generating · continuation ${turns}/${maxTurns} accepted`);
      return;
    }
    const assistantNodes=assistantMessageNodes();
    const assistant=assistantNodes[assistantNodes.length-1]||null;
    const response=textOf(assistant);
    if(!response){
      const stopVisible=isGenerating();
      const composerCount=[...document.querySelectorAll('textarea,[contenteditable="true"]')].filter(visible).length;
      const roleCount=document.querySelectorAll('[data-message-author-role="assistant"]').length;
      const turnCount=document.querySelectorAll('[data-testid*="conversation-turn"]').length;
      const articleCount=document.querySelectorAll("article").length;
      const copyCount=[...document.querySelectorAll("button")].filter(b=>visible(b)&&(/copy/i.test(b.getAttribute("aria-label")||"")||/copy/i.test(b.getAttribute("data-testid")||""))).length;
      const buttonHints=[...document.querySelectorAll("button")].filter(visible).map(b=>(b.getAttribute("aria-label")||b.getAttribute("data-testid")||"").trim()).filter(Boolean).slice(-5).join(",");
      render(`No assistant text · nodes:${assistantNodes.length} role:${roleCount} turns:${turnCount} articles:${articleCount} copy:${copyCount} · buttons:${buttonHints||"none"} · stop:${stopVisible?"yes":"no"} · composers:${composerCount}`);
      return;
    }
    const sig=signature(response);
    if(sig!==lastObserved){lastObserved=sig;stableSince=Date.now();render(`Assistant response detected · ${response.length} characters · checking stability…`);return;}
    const stableMs=stableSince?Date.now()-stableSince:0;
    // Treat an unchanged assistant response as complete after a quiet window.
    // Do not let a stale or misidentified Stop button block continuation indefinitely.
    if(!stableSince||stableMs<6000||sig===lastSent){
      render(`Response stable for ${Math.floor(stableMs/1000)}s; waiting for completion check…`);
      return;
    }
    const terminal=core.terminalState(response);
    if(terminal==="complete")return pause("Task marked complete.");
    if(terminal==="needs-input")return pause("Assistant needs your input.");
    const eligible=core.shouldSend({enabled,generating:false,stableMs,signature:sig,lastSent,maxTurns,turns,text:response});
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