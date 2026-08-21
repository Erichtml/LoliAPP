# HaaS 平台事实（适配 /workspace 模板）

从 HaaS UI 官方文档 + 模板源码提炼的平台事实。任何设计命令都先读本文件。

## 运行时

- HaaS UI 是阿里云 AIoT 跨平台显示框架，Vue.js 子集（模板用 Vue 3 编译链，运行时为 falcon 环境）
- 全局对象 `$falcon`：提供 `$falcon.App`、`$falcon.Page`、`$falcon.navTo`、`$falcon.on/off/trigger`、`$falcon.env`、`$falcon.jsapi`
- 应用入口 `app.js` 继承 `$falcon.App`，`onLaunch` 中调用 `setViewPort(640)` 设基准宽度
- 页面可继承 `$falcon.Page` 或直接指向 .vue（框架自动创建 Page 实例）
- `app.json` 声明 pages：key 为页面名，value 为 .vue 路径；必须有 index 页面

## 生命周期

### App
- `onLaunch(options)` — 应用启动，全局一次
- `onShow()` / `onHide()` — 前后台切换
- `onDestroy()` — 应用销毁前

### Page
- `onLoad(options)` — 首次启动，可在此 setRootComponent
- `onNewOptions(options)` — 重新启动（其他应用 navTo 再次进入）
- `onShow()` / `onHide()` — 前后台
- `onUnload()` — 页面卸载

### 事件
- `$falcon.on(name, callback)` 注册，`$falcon.off(name, callback)` 注销 —— **必须成对**，防止内存泄漏
- `$falcon.trigger(name, payload)` 触发自定义事件
- 模板的 `base-page.js` 已封装：`$page.on/off/trigger`、`setTimeout/setInterval` 自动清理、`acquireFetchUpdater/releaseFetchUpdater`

## 模板现有结构

```
ui/
├── package.json          # name/appid/version（appid 需替换）
├── res/ios_icon.png      # 应用图标
└── src/
    ├── app.js            # $falcon.App 入口，setViewPort(640)
    ├── app.json          # 页面注册
    ├── base-page.js      # Page 基类（生命周期/事件/timer 管理）
    ├── pages/
    │   ├── index/index.vue        # 工具入口页
    │   └── tools/                 # 5 个工具页
    │       ├── shell.vue          # 终端（PTY）
    │       ├── files.vue          # 文件管理
    │       ├── video.vue          # 视频播放
    │       ├── reader.vue         # 文本阅读
    │       ├── gallery.vue        # 图片查看
    │       └── keyboard.vue       # 键盘
    ├── res/
    │   ├── base.js                # openKeyboard 工具
    │   ├── playbackSettings.js    # 播放/亮度设置
    │   └── svg/ video/            # 图标资源
    ├── styles/
    │   ├── var.less               # 样式变量
    │   ├── base.less              # 基础类
    │   ├── mixin.less             # mixin
    │   └── md-color.less          # Material 色板
    └── utils/api-config.js        # API 配置（占位）
```

## 原生桥接（jsapi）

页面通过 `require('bridge')` 或全局 `bridge` 访问原生能力：

| 模块 | 能力 |
|---|---|
| `bridge.Shell` | `openPty/readPty/writePty/closePty`（终端）、`exec`、`getScreenSize`、`openSystemVideo` |
| `bridge.Files` | `listFiles/readFile/fsAction`（touch/mkdir/rm/mv/cp/write）、`getSystemInfo` |
| `bridge.Video` | `play/seek/pause/resume/stop`、`setRenderBuffer`、`getProxyUrl`、`startRecord/stopRecord` |
| `bridge.Fetch` | `fetch`（HTTP）、WebSocket、下载 |
| `bridge.Datas` (`Dbase`) | `read/write/remove/list` 键值存储 |
| `bridge.RimeIme` | 万象拼音输入引擎（librime）：start/createSession/processKey/selectCandidate/syncUserData |

访问模式（模板惯例）：
```js
let B = null;
try { B = require('bridge'); } catch (e) {}
if (!B && typeof bridge !== 'undefined') B = bridge;
this.filesBridge = new B.Files();
this.Dbase = B.Datas || B.Dbase;
```

## 键盘调用

`import { openKeyboard } from '../../res/base.js'` → `const input = await openKeyboard(defaultText)`。输入法页面路由为 `tools_keyboard`，事件 `tools_keyboard_result_N`。

## 构建

`tool/build.sh`：
1. jsapi 交叉编译（cvi 默认）→ `jsapi/dist/libjsapi_bridge.so`
2. 同步 .so 到 `ui/libs/`
3. 前端依赖安装 + aiot-vue-cli 兼容 patch
4. `aiot-cli -c -q -p` 打包 → `ui/*.amr`

新增页面后需注册到 `ui/src/app.json` 才能导航。
