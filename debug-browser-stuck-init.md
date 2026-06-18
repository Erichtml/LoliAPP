[OPEN] browser-stuck-init

- Symptom:
  - Entering `apps/browser` stays on `Initializing`
  - Whole page is white
  - All buttons appear unresponsive

- Scope:
  - `ui/src/pages/apps/browser.vue`
  - `jsapi/src/Webui/Webui.cpp`

- Hypotheses:
  - A: Vue page mounted, but top-level click/touch handlers are not firing.
  - B: `initBrowser()` is blocked before completion, likely around canvas size/context setup.
  - C: Bridge export exists, but a native call before/around `start()` throws and leaves UI stuck.
  - D: A page layer/state issue makes the page visible but consumes all input.

- Evidence Plan:
  - Add JS-side debug reports for mount, init progress checkpoints, and toolbar/canvas click entry.
  - Reproduce once and inspect debug server logs.

- Status:
  - Reproduced once with visible checkpoint.
  - Current evidence: page reaches `startBrowserInit()` but does not reach the first `initBrowser()` checkpoint.
  - Evidence update: on-device visible message shows `DBG bridge ex ReferenceError: "fetch" is not d...`.
  - Conclusion: JS runtime lacks global `fetch`; debug instrumentation itself interrupted bridge initialization.
  - Fix applied: `debugReport()` now returns immediately when `fetch` is unavailable.
  - Evidence update: native status now reaches `abi_failed: cannot find mapped libjsapi_browser for compat symbol promotion`.
  - Conclusion: merged project renamed the host jsapi shared object to `jsapi_bridge`, but compat promotion still hardcodes the old `libjsapi_browser`.
  - Fix applied: compat promotion now resolves the current executing shared object via `dladdr()`, with fallback to `libjsapi_bridge` and then legacy `libjsapi_browser`.
  - Next step: rebuild and verify the next native checkpoint after ABI probe passes.
