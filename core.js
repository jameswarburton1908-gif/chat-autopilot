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
    return turns<maxTurns;
  }
  function shouldTreatAsGenerating(isGenerating,stableMs){return !!isGenerating&&stableMs<8000;}
  function sendAccepted(beforeCount,afterCount){return Number.isFinite(beforeCount)&&Number.isFinite(afterCount)&&afterCount>beforeCount;}
  function hasPendingSendRecovery(pending){return pending===true;}
  const api={clampTurns,terminalState,shouldSend,shouldTreatAsGenerating,sendAccepted,hasPendingSendRecovery};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.ChatAutopilotCore=api;
})(typeof globalThis!=="undefined"?globalThis:this);