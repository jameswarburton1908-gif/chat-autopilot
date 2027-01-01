const {test}=require("node:test");
const assert=require("node:assert/strict");
const core=require("../core.js");

test("send confirmation requires a new user message",()=>{
  assert.equal(core.sendAccepted(4,5),true);
  assert.equal(core.sendAccepted(4,4),false);
  assert.equal(core.sendAccepted(4,3),false);
});

test("an empty composer is not proof that a send was accepted",()=>{
  assert.equal(core.sendAccepted(4,4,""),false);
});

test("invalid message counts cannot confirm delivery",()=>{
  assert.equal(core.sendAccepted(NaN,5),false);
  assert.equal(core.sendAccepted(4,Infinity),false);
  assert.equal(core.sendAccepted("4","5"),false);
});

test("turn limits are clamped to the supported range",()=>{
  assert.equal(core.clampTurns(0),1);
  assert.equal(core.clampTurns(99),50);
  assert.equal(core.clampTurns(12),12);
});

test("terminal markers must occupy a complete line",()=>{
  assert.equal(core.terminalState("Done\n[[TASK_COMPLETE]]"),"complete");
  assert.equal(core.terminalState("Please help\n[[NEEDS_USER_INPUT]]"),"needs-input");
  assert.equal(core.terminalState("The token [[TASK_COMPLETE]] appears in an example."),"continue");
});
