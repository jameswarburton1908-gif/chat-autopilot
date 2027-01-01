const test=require("node:test");
const assert=require("node:assert/strict");
const core=require("../core.js");
test("turn limit is clamped to 1..50",()=>{assert.equal(core.clampTurns(0),1);assert.equal(core.clampTurns(80),50);assert.equal(core.clampTurns(12),12);});
test("invalid turn limit defaults to 10",()=>{assert.equal(core.clampTurns("nope"),10);});
test("completion and input markers pause the runner",()=>{assert.equal(core.terminalState("Done.\n[[TASK_COMPLETE]]"),"complete");assert.equal(core.terminalState("Need approval.\n[[NEEDS_USER_INPUT]]"),"needs-input");assert.equal(core.terminalState("Still working"),"continue");});
test("continuation requires stable finished response and remaining turn budget",()=>{const base={enabled:true,generating:false,stableMs:4000,signature:"abc",lastSent:"old",maxTurns:5,turns:2,text:"work"};assert.equal(core.shouldSend(base),true);assert.equal(core.shouldSend({...base,generating:true}),false);assert.equal(core.shouldSend({...base,stableMs:1000}),false);assert.equal(core.shouldSend({...base,turns:5}),false);assert.equal(core.shouldSend({...base,text:"Done.\n[[TASK_COMPLETE]]"}),false);});
test("a continuation counts only after a new user message appears",()=>{
  assert.equal(core.sendAccepted(4,5),true);
  assert.equal(core.sendAccepted(4,4,""),false);
  assert.equal(core.sendAccepted(4,4,"still in composer"),false);
  assert.equal(core.sendAccepted(4,3),false);
});
test("continuation is refused when disabled or response is empty",()=>{
  const base={enabled:true,generating:false,stableMs:4000,signature:"new",lastSent:"old",maxTurns:5,turns:2,text:"work"};
  assert.equal(core.shouldSend({...base,enabled:false}),false);
  assert.equal(core.shouldSend({...base,text:""}),false);
});

test("terminal markers must be standalone lines to avoid quoted-text false positives",()=>{
  assert.equal(core.terminalState("The marker [[TASK_COMPLETE]] is used by the extension."),"continue");
  assert.equal(core.terminalState("Finished work.\n[[TASK_COMPLETE]]"),"complete");
});

test("initial homepage target follows the first newly-created ChatGPT conversation only",()=>{
  assert.equal(core.isInitialConversationTransition("https://chatgpt.com/","https://chatgpt.com/c/abc123"),true);
  assert.equal(core.isInitialConversationTransition("https://chatgpt.com/","https://chatgpt.com/"),false);
  assert.equal(core.isInitialConversationTransition("https://chatgpt.com/c/old","https://chatgpt.com/c/new"),false);
  assert.equal(core.isInitialConversationTransition("https://chatgpt.com/","https://chat.openai.com/c/abc123"),false);
});

test("continuation does not depend on the assistant asking a question",()=>{
  const base={enabled:true,generating:false,stableMs:4000,signature:"recommendation",lastSent:"old",maxTurns:5,turns:1};
  assert.equal(core.shouldSend({...base,text:"The first stage is complete. I recommend implementing the next improvement."}),true);
  assert.equal(core.shouldSend({...base,text:"Tests passed. Two issues remain; I will address the first next."}),true);
  assert.equal(core.shouldSend({...base,text:"Would you like me to continue?"}),true);
});
