# Chat Autopilot

A Chrome Manifest V3 extension prototype that keeps an opted-in ChatGPT conversation moving through consecutive turns.

## Features

- Runs on ChatGPT at `chatgpt.com` and the legacy `chat.openai.com` host.
- Start / Resume, Pause and Stop controls in the extension popup.
- An in-page status panel while a task is running.
- Configurable continuation instruction and a 1–50 turn limit.
- Conversation URL scoping: only the exact tab URL started from the popup is eligible.
- Draft protection: it pauses rather than overwriting text already in the message composer.
- Pauses on `[[TASK_COMPLETE]]` or `[[NEEDS_USER_INPUT]]`.
- Uses Chrome local storage; no API key or separate model service.

## Install locally

1. Download or clone this repository.
2. Open `chrome://extensions` and enable Developer mode.
3. Choose **Load unpacked** and select this repository folder.
4. Open a ChatGPT conversation and send the initial task.
5. Open the extension, set the turn limit and continuation instruction, then choose **Start / Resume**.

Keep the conversation tab open. Pause or stop from the popup or the in-page panel.

## Safety and limitations

This is an early prototype using visible page DOM selectors. ChatGPT can change its UI, and selector-based automation can fail. It does not bypass login, CAPTCHAs, rate limits, safety controls or approval prompts. It sends ordinary messages through the user's signed-in browser session. The turn limit is a hard stop; review the conversation before resuming.

The extension is scoped to the exact tab URL recorded when Start is pressed. Do not start it in multiple tabs expecting independent sessions; Chrome storage currently holds one active target at a time.

## Tests

Run `npm install` and `npm test` for unit tests. Run `npx playwright install chromium` and `npm run test:browser` for headless Chromium smoke tests covering continuation delivery, draft protection and completion-marker handling. CI runs both suites.

## Current status

Version 0.2.18 separates continuation delivery from ChatGPT response generation: it recognises visible Stop controls, waits while ChatGPT is generating, and only evaluates response stability after generation ends. Browser regression coverage simulates a multi-second generation period to ensure no second continuation is sent prematurely. Version 0.2.17 improves delivery confirmation by allowing delayed ChatGPT DOM updates and checking composer-clear plus generation signals. Earlier releases add the in-page Start / Resume control and interrupted-send recovery.

Version 0.2.16 adds an in-page Start / Resume button beside Pause and Stop, preserving the current continuation count when resuming. Version 0.2.15 adds interrupted-send recovery: a browser restart during a send now pauses for manual review instead of risking a duplicate continuation, and an unconfirmed Autopilot-owned prompt is cleared only when the composer still exactly matches that prompt. Version 0.2.14 broadens assistant-turn detection when ChatGPT omits its usual role and turn attributes, adds live DOM diagnostics, and confirms continuation delivery using user-turn counts with fallbacks for alternate turn containers. The browser suite includes a fallback-DOM test that verifies an actual continuation is sent and acknowledged. Earlier releases added the popup-to-page start handshake, exact-URL target scoping, draft protection, a configurable continuation prompt, turn limits, and completion/input stop markers. Headless Chromium tests use controlled ChatGPT-like pages; a manual smoke test against the live ChatGPT website is still required because ChatGPT's DOM can change independently.
