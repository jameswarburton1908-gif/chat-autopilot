const statusEl=document.getElementById("status");
const messageEl=document.getElementById("message");
const maxTurnsEl=document.getElementById("maxTurns");
const promptEl=document.getElementById("prompt");

async function activeChatTab(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id||!/^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(tab.url||""))
    throw new Error("Open a ChatGPT conversation in this tab first.");
  return tab;
}
async function refresh(){
  const cfg=await chrome.storage.local.get(["autopilotEnabled","autopilotTurns","autopilotMaxTurns","autopilotReason","autopilotPrompt"]);
  maxTurnsEl.value=cfg.autopilotMaxTurns||10;
  if(cfg.autopilotPrompt)promptEl.value=cfg.autopilotPrompt;
  statusEl.textContent=cfg.autopilotEnabled
    ? `Running · ${cfg.autopilotTurns||0}/${cfg.autopilotMaxTurns||10} continuation turns`
    : (cfg.autopilotReason||"Paused");
}
async function setMode(mode){
  try{
    const tab=mode==="start" ? await activeChatTab() : null;
    const maxTurns=Math.max(1,Math.min(50,Number(maxTurnsEl.value)||10));
    const prompt=promptEl.value.trim();
    if(mode==="start"&&!prompt)throw new Error("Enter a continuation instruction.");
    const previous=await chrome.storage.local.get(["autopilotTargetUrl","autopilotTurns","autopilotMaxTurns"]);
    const sameTask=!!tab&&previous.autopilotTargetUrl===tab.url;
    const keepTurns=sameTask&&Number(previous.autopilotTurns||0)<maxTurns;
    const state=mode==="start"
      ? {autopilotEnabled:true,autopilotPendingSend:false,autopilotTurns:keepTurns?Number(previous.autopilotTurns||0):0,autopilotMaxTurns:maxTurns,autopilotPrompt:prompt,autopilotTargetUrl:tab.url,autopilotReason:"Running"}
      : mode==="pause"
        ? {autopilotEnabled:false,autopilotReason:"Paused by you"}
        : {autopilotEnabled:false,autopilotPendingSend:false,autopilotTurns:0,autopilotReason:"Stopped and reset"};
    await chrome.storage.local.set(state);
    if(mode!=="start"&&previous.autopilotTargetUrl){
      const tabs=await chrome.tabs.query({url:[ "https://chatgpt.com/*","https://chat.openai.com/*" ]});
      const target=tabs.find(t=>t.url===previous.autopilotTargetUrl);
      if(target?.id){try{await chrome.tabs.sendMessage(target.id,{type:"AUTOPILOT_REFRESH"});}catch(_){}}
    }else if(tab?.id){
      try{
        const state=await chrome.tabs.sendMessage(tab.id,{type:"AUTOPILOT_START"});
        if(!state?.enabled||!state?.targetMatches)throw new Error("The page script did not confirm the active conversation. Reload this ChatGPT tab, then try Start again.");
      }catch(err){
        if(err.message?.includes("page script did not confirm"))throw err;
        throw new Error("Could not reach ChatGPT on this tab. Reload the ChatGPT page, then try Start again.");
      }
    }
    await refresh();
    messageEl.textContent=mode==="start"?"Autopilot started and page status synchronised.":mode==="pause"?"Paused.":"Stopped and reset.";
  }catch(err){messageEl.textContent=err.message;}
}
document.getElementById("start").addEventListener("click",()=>setMode("start"));
document.getElementById("pause").addEventListener("click",()=>setMode("pause"));
document.getElementById("stop").addEventListener("click",()=>setMode("stop"));
refresh();