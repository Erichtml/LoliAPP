# [OPEN] browser-no-frame

## Symptoms
- `browser.vue` 页面可以进入
- WPE 浏览器图像没有刷上来
- 加载网址显示 `error`

## Hypotheses
1. `webuiPlayer.start()` 已执行，但原生渲染线程没有进入可用状态，导致没有首帧回调。
2. `loadUrl()` 已发到 native，但 WPE 内部在建 view/backend 或网络阶段报错，错误只通过原生信号返回。
3. JS 层已经收到了 `onDrawFrame`/`onStateChanged`，但 canvas buffer 或 draw 流程没有真正把像素刷到页面。
4. `browser.vue` 生命周期触发了 hide/rebind/stop 相关路径，导致 renderer 启动后又被打断。
5. 运行时文件基本齐了，但宿主依赖或环境变量仍缺失，WPE 启动失败并通过 `onError` 上报。

## Status
- Session initialized
- Awaiting instrumentation
