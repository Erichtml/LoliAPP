# error-handling — 异常处理模式

页面在桥接不可用、数据缺失、操作失败时的降级与恢复策略。每条路径都要有退路。

## 1. 桥接模块不可用

**检测**：
```js
let B = null;
try { B = require('bridge'); } catch (e) {}
if (!B && typeof bridge !== 'undefined') B = bridge;
if (!B || !B.Files) {
  // 降级：禁用依赖桥接的功能，提示用户
  this.bridgeAvailable = false;
  this.toast('文件模块不可用，部分功能受限');
}
```

**降级策略**：
- 功能降级而非页面崩溃（如 gallery 无法列目录时显示空态而非白屏）
- 提示用户具体原因（"文件读取模块不可用"），而非静默失败
- 保留可正常使用的功能（如终端的键盘部分在 PTY 失败时仍可用）

## 2. 异步操作失败

**文件读取失败**：
```js
let r = this.filesBridge.readFile(path);
if (r.code !== 0) {
  this.toast('读取失败: ' + r.msg);
  return; // 不进入后续分页逻辑
}
```

**网络请求失败**：
- `bridge.Fetch.fetch` 用 `.catch()` 捕获，显示"请求失败：{原因}"
- 超时必须有 timeout 设置（模板 15-45s），不无限等待

**PTY 启动失败**：
```js
var ok = this.shell.openPty(COLS, ROWS);
if (!ok) {
  this.statusText = 'PTY启动失败';
  this.addScrollback({ text: '[错误] 无法启动终端', fg: 1, bg: 0 });
  return; // 不进入读取循环
}
```

## 3. 数据缺失/损坏

- `Dbase.read` 返回 null/undefined 时用默认值兜底：
  ```js
  var settings = this.Dbase.read('my_key') || { brightness: 1.0 };
  ```
- JSON 解析失败用 try/catch：
  ```js
  try { var data = JSON.parse(stored); } catch (e) { data = {}; }
  ```
- 分页缓存损坏时重新分页（reader.vue 的 restorePaginationCache 失败则 startPagination）

## 4. 跨页面通信失败

- `$falcon.navTo` 失败时降级为 `this.$page.finish()`（goBack 模式）
- `openKeyboard` 返回 null（用户取消/失败）时不执行后续操作：
  ```js
  const input = await openKeyboard(defaultText);
  if (input === null) return; // 用户取消，不做任何修改
  ```

## 5. 用户操作中断

- 页面 onUnload/onHide 时清理所有定时器、事件监听、桥接资源（PTY、Video player）
- 清理顺序：停止轮询 → 注销事件 → 释放桥接 → 清理状态

## 6. 构建失败

- 前端打包失败：检查 `app.json` 路由、资源路径、less 语法
- jsapi 编译失败：检查工具链路径、CMake 配置
- 参考 `checklists/preflight.md` 的构建检查项

## 原则

- **不崩溃**：任何异常都不应导致页面白屏或闪退
- **不静默**：失败必须告知用户（toast/状态文本/空态）
- **有退路**：每个功能点都有降级方案或明确的"不可用"提示
