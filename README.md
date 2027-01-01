# Chat Autopilot

A Chrome Manifest V3 extension prototype that keeps an opted-in ChatGPT conversation moving through consecutive assistant turns.

## What it does

- Runs only on `https://chatgpt.com/*`.
- Adds Start / Resume, Pause, and Stop-and-reset controls in the extension popup.
- After an assistant response appears stable and generation has stopped, sends a fixed continuation prompt.
- Limits consecutive continuation prompts (1–50; default 10).
- Pauses when the assistant uses `[[TASK_COMPLETE]]` or `[[NEEDS_USER_INPUT]]`.
- Stores its small control state in Chrome local storage.

## Install locally

1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose this repository folder.
5. Open or reload a ChatGPT conversation.
6. Send the task you want worked on.
7. Open the Chat Autopilot extension and select **Start / Resume**.

Keep the ChatGPT tab open and active enough for the page to remain loaded. Pause or stop the extension whenever needed.

## Important prototype limitations

ChatGPT's website DOM and button labels can change. This prototype uses DOM selectors and should be tested against the current ChatGPT UI before relying on it. It does not bypass login, CAPTCHAs, rate limits, safety controls, or approval prompts. It does not access private APIs or use an API key. It does not guarantee that the assistant will always emit the completion markers; the turn limit and manual Pause/Stop controls are the fallback.

The extension sends continuation prompts as ordinary messages in the open conversation. It does not impersonate a person outside the user's own signed-in browser session.

## Next steps

- Add a visible in-page status indicator and turn history.
- Improve streaming/completion detection and composer compatibility.
- Add an allowlist of conversations and a per-task continuation instruction.
- Add automated UI tests against a controlled test page.
