(function(root){
  function clampTurns(value){const n=Number(value);return Number.isFinite(n)?Math.max(1,Math.min(50,Math.floor(n)||1)):10;}
  function terminalState(text){
    if(typeof text!=="string")return "continue";
    const lines=text.split(/\r?\n/).map(line=>line.trim());
    if(lines.includes("[[TASK_COMPLETE]]"))return "complete";
    if(lines.includes("[[NEEDS_USER_INPUT]]"))return "needs-input";
    return "continue";
  }
  function shouldSend({enabled,generating,stableMs,signature,lastSent,maxTurns,turns,text}){
    if(!enabled||generating||!text||stableMs<3200||signature===lastSent)return false;
    if(terminalState(text)!=="continue")return false;
    // Continuation is based on response completion, not whether the assistant asked a question.
    return turns<maxTurns;
  }
  function isInitialConversationTransition(targetUrl,currentUrl){
    try{
      const target=new URL(targetUrl),current=new URL(currentUrl);
      return target.origin===current.origin&&/^\\/$/.test(target.pathname)&&/^\\/c\\//.test(current.pathname);
    }catch(_){return false;}
  }
  function sendAccepted(beforeCount,afterCount){return Number.isFinite(beforeCount)&&Number.isFinite(afterCount)&&afterCount>beforeCount;}
  const api={clampTurns,terminalState,shouldSend,sendAccepted,isInitialConversationTransition};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.ChatAutopilotCore=api;
})(typeof globalThis!=="undefined"?globalThis:this);