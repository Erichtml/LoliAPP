# jsapi 桥接能力（页面可用的原生能力）

模板的 `jsapi/` 是 C++ 桥接库，编译为 `libjsapi_bridge.so`，经 `ui/libs/` 提供给前端。设计页面时要知道"能用什么原生能力"，避免设计出无法实现的功能。

## 访问方式

```js
let B = null;
try { B = require('bridge'); } catch (e) {}
if (!B && typeof bridge !== 'undefined') B = bridge;
```

页面注册上下文（模板惯例）：
```js
if (B.__pageContext) B.__pageContext.setPageId('tools_xxx');
```

## 模块能力

### Shell（shell.vue 使用）
- `openPty(cols, rows)` / `readPty()` / `writePty(data)` / `closePty()` — PTY 终端
- `isPtyRunning()` — PTY 状态
- `exec(cmd)` — 执行命令（返回 output）
- `getScreenSize()` — 屏幕物理尺寸
- `openSystemVideo(path, title)` — 系统播放器
- 其他设备方法（setBtQuality/toggleAdb/wifi 等）模板已移除，不要依赖

### Files（files.vue/reader.vue/gallery.vue 使用）
- `listFiles(path)` — 列目录
- `readFile(path)` — 读文件（`{ code, content, msg }`）
- `fsAction({ cmd, path, newPath })` — cmd: touch/mkdir/rm/mv/cp/write
- `getSystemInfo()` — 系统信息

### Video（video.vue 使用）
- `play(path, top, left, height, width, rotate)` — 播放（本地/网络 URL）
- `seek(ms)` / `pause()` / `resume()` / `stop()`
- `setRenderBuffer(buffer, w, h)` — canvas 渲染模式
- `getProxyUrl(url)` — 网络视频代理
- `getInfo()` / `getState()` — 播放状态/管线状态
- `getFrameCounter()` — canvas 帧计数
- `setPlaybackRate(rate)` / `setUseCanvasPlayer(bool)` / `setCacheBeforePlay(bool)`
- `startRecord(path, rate)` / `stopRecord()` — 录音（keyboard.vue 语音用）

### Fetch（keyboard.vue 使用）
- `fetch(url, options)` — HTTP（options: method/headers/body/timeout）
- WebSocket / 流式 / 下载（未在模板工具页使用）

### Datas / Dbase（全模板使用）
- `read(key)` / `write(key, value)` / `remove(key)` / `list()` — 键值存储
- 存储键约定：`tools_clipboard_history`、`files_last_path`、`novel_reader_progress` 等（以 `tools_` / `novel_` 前缀区分模块）
- 异步落盘（内存缓存 + 延迟 flush）

### RimeIme（keyboard.vue 中文输入）
- 万象拼音输入引擎（keyboard.vue: `M.RimeIme`），librime 内核 + 预构建词库包
- `start({fullSchema, t9Schema})` / `getStatus()` — 引擎启动与状态（ready/starting/error + 资源进度）
- `createSession({schema})` → `{ok, sessionId}` — 每布局一个会话（full/t9）
- `processKey(sessionId, keyCode, modifiers)` / `selectCandidate(sessionId, index)` / `changePage` / `clearComposition` — 输入与选词，返回状态对象（composition/candidates/commit）
- `destroySession(sessionId)` / `syncUserData()` / `importLegacyWords` — 会话清理与用户词库同步

## 设计约束

- **文件路径约定**：`/userdisk/...` 是设备存储分区（文件管理/阅读器基准路径），`/tmp/...` 临时文件
- **图片加载**：本地图片用 `file://` + 绝对路径（`'file://' + '/userdisk/xxx.png'`），设备运行时支持
- **图标资源**：放 `ui/src/res/`，用 `require('../../res/xxx.png')` 引用
- **不要设计** 依赖 Web 平台能力的功能（localStorage 部分可用但以 Dbase 为主、无 DOM API、无 WebSocket 之外的网络能力）
- 新增原生能力需要改 jsapi C++ 代码 + 重新编译（`tool/build.sh`），改动成本高，设计时优先用现有能力
