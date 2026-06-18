# PulseBox

本项目采用 GNU Affero General Public License v3.0 or later (AGPLv3+) 许可。

PulseBox 是适用于有道词典笔的 Falcon / HaaS UI miniapp，当前项目聚焦两块核心能力：

- 音乐搜索、下载、在线播放与本地播放器
- AI 对话与历史对话管理（已合并在同一页面中）

## 项目结构

- `ui/`：前端页面与样式，基于 Vue 3 + TypeScript
- `jsapi/`：原生 QuickJS 扩展模块，当前模块名为 `sixi`
- `tools/`：统一构建与辅助脚本
- `docs/`：保留的项目文档

## 当前 active 页面

- `pages/index/index.vue`：音乐首页、搜索、下载、本地播放器
- `pages/aiChat/aiChat.vue`：AI 聊天与历史对话合并页
- `pages/deviceInfo/deviceInfo.vue`：设备信息页
- `pages/softKeyboard/softKeyboard.vue`：内置键盘占位页

## AI 配置

出于安全考虑，仓库不再内置默认 AI 接口地址、密钥和模型名。

首次使用 AI 功能前，请先在应用内自行配置你的服务：
- 打开“功能设置”
- 进入 AI 相关设置
- 填入你自己的接口地址、API Key 和模型

如果不配置，AI 功能将不可用，但音乐与本地功能不受影响。

## 构建方式

统一使用构建脚本：

```bash
./tools/build.sh
./tools/build.sh -c
```

说明：
- 构建前会检查版本号
- UI 通过 `App.setViewPort(840)` 开启基于 840px 设计稿的运行时分辨率适配，不再使用构建期屏幕 profile
- 构建脚本会自动编译 `jsapi/` 并将 `libjsapi_sixi.so` 复制到 `ui/libs/`
- 构建完成后产物在 `dist/`

## 分辨率适配

应用启动时在 `ui/src/app.js` 中调用：

```js
this.setViewPort(750)
```

CSS / Less 中的尺寸按 840px 宽度设计稿直接编写，运行时由 Falcon 按实际屏幕宽度缩放。不要再添加构建期分辨率 profile，也不要通过脚本改写 `common.less` 中的尺寸。

## 命名约定

当前原生模块名与前端 import 名统一为：

```ts
import sixi from 'sixi'
```

或：

```ts
import { Shell } from 'sixi'
```
