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

Version 0.2.5 adds an explicit popup-to-page start handshake: the content script reloads its running state from storage, confirms that the active page matches the target conversation, and reports failure to the popup if it cannot be reached. Resume keeps the in-memory duplicate-send guard intact. CI includes a Chromium smoke test for this handshake. Version 0.2.4 hardens send confirmation: a cleared composer alone is no longer treated as proof that a message was accepted. Version 0.2.3 adds a configurable prompt, in-page status panel, exact-URL target scoping, draft protection, delivery confirmation and basic unit tests. Headless Chromium tests run against a controlled ChatGPT-like page; a manual smoke test in the actual ChatGPT website is still required before treating this as reliable for long unattended tasks.
