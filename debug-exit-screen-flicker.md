[OPEN] exit-screen-flicker

- Symptom:
  - Browser page loads successfully.
  - After exiting the browser/app, the screen flickers severely.

- Scope:
  - `ui/src/pages/apps/browser.vue`
  - `jsapi/src/Webui/Webui.cpp`
  - Device runtime state via `adb shell`

- Hypotheses:
  - A: WPE child processes survive page exit and keep competing for display/compositor resources.
  - B: Native shutdown order tears down EGL/surface incorrectly, causing the compositor to flash while reclaiming layers.
  - C: A page lifecycle path triggers repeated start/stop or resume during exit, causing rapid surface reattachment.
  - D: Device-side SurfaceFlinger/HWC reports layer churn or buffer queue errors during browser exit.
  - E: Exit path leaves focus/input or a system overlay in an inconsistent state, making the compositor visibly thrash.

- Evidence Plan:
  - Inspect device processes, surface/compositor state, and relevant logs via `adb shell`.
  - Correlate device evidence with current exit/shutdown code paths before deciding on instrumentation.

- Status:
  - Session opened.
  - Device identified as `Buildroot 2021.11` on RK3562, not Android shell.
  - Runtime evidence: `miniapp` PID `282` is alive, and `WPENetworkProcess` PID `3818` plus `WPEWebProcess` PID `3823` remain attached with parent PID `282`.
  - Interpretation: severe exit flicker is likely tied to incomplete browser shutdown or a hide-only lifecycle path that leaves WPE child processes alive.
  - Instrumentation added to `browser.vue` for `beforeDestroy`, `onHide`, `onUnload`, and `releaseBrowser`, plus native `shutdown/stopWorker` probe logs in `Webui.cpp`.
  - Fix applied: `browser.vue` now schedules a delayed `releaseBrowser()` on `onHide()`, and cancels it from `onShow()` to preserve transient overlay resumes.
  - Rationale: device exit path appears to emit hide without unload, so delayed shutdown closes WPE child processes on real app exit while keeping short-lived hides recoverable.
  - Hardware evidence: device is `Rockchip RK3562 Y02-1 LP4 V10`, 4x Cortex-A53 class cores (`0xd03`), `~1 GB` RAM with low free memory, DRM connector `card0-DSI-1` at `280x936p60`, GPU devfreq node `ff320000.gpu` (`300MHz..700MHz`), DMC governor `userspace`.
  - Kernel evidence: `dmesg` shows repeated `rockchip-vop2 ... atomic_disable` and `atomic_enable Update mode to 280x936p60`, matching whole-panel flicker rather than just app-surface redraw.
  - Evidence update: custom keyboard uses `navTo('tools_keyboard')`, and `tools/keyboard.vue` emits the result before calling `$page.finish()`.
  - Conclusion: browser-side recovery/load logic was running while the browser page was still hidden, explaining keyboard-return white screen and the follow-on instability.
  - Fix applied: browser page now defers overlay recovery and any keyboard-triggered `loadUrl` / `insertText` action until `onShow()` fires.
  - Next step: verify on the original device that keyboard return no longer blanks the page and no longer cascades into flicker on later exits.
