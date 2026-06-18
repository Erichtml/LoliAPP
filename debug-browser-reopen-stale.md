[OPEN] browser-reopen-stale

- Symptom:
  - 退出浏览器页后再次打开，页面直接显示上次内容。
  - 没有重新走预期的加载流程。
  - `webui.vue` 的清理日志显示未发现残留 WPE 子进程。

- Scope:
  - `ui/src/pages/apps/browser.vue`
  - `ui/src/pages/apps/webui.vue`

- Hypotheses:
  - A: `browser.vue` 页面实例没有真正销毁，再次进入时只是复用已有页面状态。
  - B: `bridge` 导出的 `webuiPlayer` 是进程级单例，页面退出时没有真正 reset 内部 URL/状态。
  - C: `webui.vue` 只是重新 `navTo('apps_browser')`，但路由层实际没有创建新页面实例。
  - D: 浏览器页在 `onShow()` 时命中了“已初始化”分支，只做恢复，不做冷启动。
  - E: 键盘/外部页面返回后留下了待恢复状态，使后续再次进入被误判为已准备完成。

- Evidence Plan:
  - 给 `browser.vue` 增加可见/网络埋点，记录 `mounted`、`beforeDestroy`、`onShow`、`onUnload`、`startBrowserInit`、`releaseBrowser` 的实例状态。
  - 给 `webui.vue` 增加打开前埋点，记录每次 `navTo('apps_browser')` 前后的状态。
  - 等原设备在手上后复现一次，对照确认是页面复用、单例残留，还是恢复分支误判。

- Status:
  - Session opened.
  - Instrumentation added in `browser.vue` to surface `instanceId`, current `openToken`, last `openToken`, and whether cold-start branch is entered via visible status text.
  - Latest user report: forcing cold start via `openToken` did not change behavior; browser still reopens with the previous page state.
  - Next step: reproduce once on the original device and capture the exact visible `DBG show ...` / `DBG cold ...` text.
