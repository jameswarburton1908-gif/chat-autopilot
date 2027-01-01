const statusEl = document.getElementById("status");
const messageEl = document.getElementById("message");
const maxTurnsEl = document.getElementById("maxTurns");

async function activeChatTab() {
  const tabs = await chrome.tabs.query({active: true, currentWindow: true});
  const tab = tabs[0];
  if (!tab?.id || !tab.url?.startsWith("https://chatgpt.com/")) {
    throw new Error("Open chatgpt.com and select the conversation first.");
  }
  return tab;
}

async function refresh() {
  const cfg = await chrome.storage.local.get(["autopilotEnabled", "autopilotTurns", "autopilotMaxTurns", "autopilotReason"]);
  maxTurnsEl.value = cfg.autopilotMaxTurns || 10;
  statusEl.textContent = cfg.autopilotEnabled
    ? `Running · ${cfg.autopilotTurns || 0}/${cfg.autopilotMaxTurns || 10} turns`
    : (cfg.autopilotReason || "Paused");
}
async function setMode(mode) {
  try {
    const tab = await activeChatTab();
    const maxTurns = Math.max(1, Math.min(50, Number(maxTurnsEl.value) || 10));
    if (mode === "start") {
      await chrome.storage.local.set({autopilotEnabled:true, autopilotMaxTurns:maxTurns, autopilotReason:"Running"});
    } else if (mode === "pause") {
      await chrome.storage.local.set({autopilotEnabled:false, autopilotReason:"Paused by you"});
    } else {
      await chrome.storage.local.set({autopilotEnabled:false, autopilotTurns:0, autopilotReason:"Stopped and reset"});
    }
    try { await chrome.tabs.sendMessage(tab.id, {type:"AUTOPILOT_REFRESH"}); } catch (_) {}
    await refresh();
    messageEl.textContent = mode === "start" ? "Autopilot started." : mode === "pause" ? "Paused." : "Stopped and reset.";
  } catch (err) {
    messageEl.textContent = err.message;
  }
}
document.getElementById("start").addEventListener("click", () => setMode("start"));
document.getElementById("pause").addEventListener("click", () => setMode("pause"));
document.getElementById("stop").addEventListener("click", () => setMode("stop"));
refresh();