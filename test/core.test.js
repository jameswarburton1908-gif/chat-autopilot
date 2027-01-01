const test=require("node:test");
const assert=require("node:assert/strict");
const core=require("../core.js");
test("turn limit is clamped to 1..50",()=>{assert.equal(core.clampTurns(0),1);assert.equal(core.clampTurns(80),50);assert.equal(core.clampTurns(12),12);});
test("invalid turn limit defaults to 10",()=>{assert.equal(core.clampTurns("nope"),10);});
test("completion and input markers pause the runner",()=>{assert.equal(core.terminalState("Done [[TASK_COMPLETE]]"),"complete");assert.equal(core.terminalState("Need approval [[NEEDS_USER_INPUT]]"),"needs-input");assert.equal(core.terminalState("Still working"),"continue");});
test("continuation requires stable finished response and remaining turn budget",()=>{const base={enabled:true,generating:false,stableMs:4000,signature:"abc",lastSent:"old",maxTurns:5,turns:2,text:"work"};assert.equal(core.shouldSend(base),true);assert.equal(core.shouldSend({...base,generating:true}),false);assert.equal(core.shouldSend({...base,stableMs:1000}),false);assert.equal(core.shouldSend({...base,turns:5}),false);assert.equal(core.shouldSend({...base,text:"Done [[TASK_COMPLETE]]"}),false);});