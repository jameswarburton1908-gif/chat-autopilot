(() => {
  if (window.__chatAutopilotLoaded) return;
  window.__chatAutopilotLoaded = true;

  const CONTINUE_PROMPT = "Continue working on the task I gave you. Do not merely describe the next steps: carry out the next concrete piece of work, verify the result, and then continue. Keep going until the task is genuinely complete. If you have completed the entire task, end your response with the exact marker [[TASK_COMPLETE]]. If you are blocked and genuinely need my decision, permission, credentials, or missing information, explain precisely what is needed and end with the exact marker [[NEEDS_USER_INPUT]]. Otherwise, do not use either marker.";
  let enabled = false;
  let turns = 0;
  let maxTurns = 10;
  let lastSignature = "";
  let stableSince = 0;
  let lastObservedSignature = "";
  let busy = false;

  const visible = el => !!el && el.getClientRects().length > 0;
  function lastAssistant() {
    const nodes = [...document.querySelectorAll('[data-message-author-role="assistant"]')];
    return nodes[nodes.length - 1] || null;
  }
  function assistantText(node) {
    return (node?.innerText || "").trim();
  }
  function isGenerating() {
    return [...document.querySelectorAll('button,[role="button"]')].some(el => {
      if (!visible(el)) return false;
      const label = (el.getAttribute("aria-label") || "").toLowerCase();
      const testid = (el.getAttribute("data-testid") || "").toLowerCase();
      return label.includes("stop generating") || label === "stop" || testid.includes("stop-button");
    });
  }
  function signature(text) {
    return text.length + ":" + text.slice(-240);
  }
  function composer() {
    const candidates = [...document.querySelectorAll('textarea,[contenteditable="true"]')].filter(visible);
    return candidates.find(el => {
      const label = (el.getAttribute("aria-label") || "").toLowerCase();
      const placeholder = (el.getAttribute("placeholder") || "").toLowerCase();
      return label.includes("message") || placeholder.includes("message") || el.tagName === "TEXTAREA";
    }) || candidates[candidates.length - 1] || null;
  }
  function sendButton() {
    const buttons = [...document.querySelectorAll('button')].filter(visible);
    return buttons.find(b => (b.getAttribute("data-testid") || "").includes("send-button"))
      || buttons.find(b => /^(send|send message)$/i.test(b.getAttribute("aria-label") || ""));
  }
  async function sendContinuation() {
    if (busy || !enabled) return;
    const input = composer();
    if (!input) return pause("Could not find the ChatGPT message box.");
    busy = true;
    try {
      input.focus();
      if (input.tagName === "TEXTAREA") {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
        setter ? setter.call(input, CONTINUE_PROMPT) : input.value = CONTINUE_PROMPT;
        input.dispatchEvent(new InputEvent("input", {bubbles:true, inputType:"insertText", data:CONTINUE_PROMPT}));
      } else {
        input.replaceChildren();
        input.textContent = CONTINUE_PROMPT;
        input.dispatchEvent(new InputEvent("input", {bubbles:true, inputType:"insertText", data:CONTINUE_PROMPT}));
      }
      await new Promise(resolve => setTimeout(resolve, 250));
      const button = sendButton();
      if (button && !button.disabled) button.click();
      else {
        input.dispatchEvent(new KeyboardEvent("keydown", {key:"Enter", code:"Enter", bubbles:true}));
      }
      turns += 1;
      await chrome.storage.local.set({autopilotTurns:turns, autopilotReason:"Running"});
      lastSignature = signature(assistantText(lastAssistant()));
      stableSince = 0;
    } catch (err) {
      pause("Could not send the continuation prompt: " + err.message);
    } finally {
      busy = false;
    }
  }
  async function pause(reason) {
    enabled = false;
    await chrome.storage.local.set({autopilotEnabled:false, autopilotReason:reason});
  }
  async function tick() {
    const cfg = await chrome.storage.local.get(["autopilotEnabled","autopilotTurns","autopilotMaxTurns"]);
    enabled = !!cfg.autopilotEnabled;
    turns = cfg.autopilotTurns || 0;
    maxTurns = cfg.autopilotMaxTurns || 10;
    if (!enabled || busy || isGenerating()) { stableSince = 0; return; }
    const node = lastAssistant();
    const text = assistantText(node);
    if (!text) return;
    const sig = signature(text);
    if (sig !== lastObservedSignature) {
      lastObservedSignature = sig;
      stableSince = Date.now();
      return;
    }
    if (!stableSince || Date.now() - stableSince < 2800 || sig === lastSignature) return;

    if (text.includes("[[TASK_COMPLETE]]")) return pause("Task marked complete.");
    if (text.includes("[[NEEDS_USER_INPUT]]")) return pause("Paused: the assistant needs your input.");
    if (turns >= maxTurns) return pause("Maximum turn limit reached.");
    await sendContinuation();
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "AUTOPILOT_REFRESH") {
      lastObservedSignature = "";
      stableSince = 0;
    }
  });
  chrome.storage.local.get(["autopilotEnabled","autopilotTurns","autopilotMaxTurns"]).then(cfg => {
    enabled = !!cfg.autopilotEnabled;
    turns = cfg.autopilotTurns || 0;
    maxTurns = cfg.autopilotMaxTurns || 10;
  });
  setInterval(() => { tick().catch(err => pause("Autopilot error: " + err.message)); }, 1200);
})();