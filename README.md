# LoliAPP

有道词典笔计算器与扩展桌面应用项目。

本仓库不仅包含一个计算器 miniapp，还整合了桌面式应用入口、聊天与消息能力、多媒体功能、B 站相关接口、浏览器子项目、PulseBox 子项目，以及一部分原生桥接代码。整体形态更接近一个运行在词典笔/IoT 设备上的轻量应用集合。

## 项目概述

LoliAPP 面向有道词典笔等横屏 IoT / miniapp 设备，提供计算器、桌面启动器、文件管理、视频播放、音乐播放、聊天、B 站浏览、消息通知和工具箱等功能。仓库同时包含多个配套子项目与服务脚本，用于支持前端 UI、接口代理、设备能力调用和服务端功能扩展。

如果你是第一次接触这个仓库，建议先从根目录的主 miniapp `ui/` 开始，再按需查看浏览器子项目、PulseBox 和 Python 服务脚本。

## 核心功能

- 计算器主页与桌面式启动器
- 工具箱页面：文件管理、视频、相机、图库、键盘、阅读器、系统设置、管理页
- 应用页面：Chaty、QQBot、音乐、网易云、B 站、番茄、Iwara、漫画、商城、浏览器等
- 桌面消息中心、后台播放控制、全局通知弹层
- Chaty WebSocket 聊天服务与管理页
- B 站登录、推荐、搜索、视频详情、弹幕、收藏、历史等接口封装
- PulseBox 子项目及其配套服务端
- `jsapi/` 原生桥接层，用于对接设备端文件、Shell、视频、输入等能力

## 项目结构

```text
LoliAPP-main/
|-- ui/                                主 miniapp（Vue + aiot-vue-cli）
|-- wangye-browse-qi-main/             浏览器子项目
|-- PulseBox-master/PulseBox-master/
|   |-- ui/                            PulseBox 前端 miniapp（Vue 2 + TypeScript）
|   `-- server/                        PulseBox 服务端（Go）
|-- jsapi/                             原生桥接层（C++）
|-- chaty.py                           Chaty WebSocket 服务
|-- api_bili.py                        B 站相关 FastAPI 路由
|-- admin.html                         Chaty 管理页面
|-- requirements.txt                   Python 依赖
`-- CODE_STYLE_GUIDE.md                项目代码规范
```

## 技术栈

### 前端 / Miniapp

- Vue 3
- Vue 2.6（PulseBox UI）
- aiot-vue-cli
- falcon-ui
- TypeScript
- Less

### 服务端 / 脚本

- Python 3.13+
- FastAPI
- websockets
- aiohttp
- requests
- bilibili-api-python

### 原生与配套

- C++
- Go（PulseBox server）
- QuickJS / 设备宿主桥接模块

## 环境要求

推荐在 Windows 环境下开发，当前仓库中的脚本与已有工作流主要围绕 PowerShell 和 aiot-cli 使用。

最低建议：

- Node.js 22+
- npm 10+
- pnpm 10+
- Python 3.13+
- 全局安装 `aiot-cli`

可选但很有帮助：

- Go 1.20+：用于 PulseBox server 二次构建
- CMake / make / gcc：用于 `jsapi/` 原生层编译

当前已验证可用的本地工具链：

- `node`
- `npm`
- `pnpm`
- `python`

当前未在本机验证到的原生工具链：

- `go`
- `cmake`
- `make`
- `gcc`

## 环境配置

### 1. Node 与 aiot-cli

```powershell
npm install -g aiot-vue-cli
```

### 2. Python 依赖

```powershell
pip install -r requirements.txt
```

### 3. PulseBox 服务端配置

PulseBox 服务端使用：

- [config.example.json](PulseBox-master/PulseBox-master/server/config.example.json)
- 本地私有配置文件 `PulseBox-master/PulseBox-master/server/config.json`

建议流程：

1. 复制 `config.example.json` 为 `config.json`
2. 填写 `admin_token`、`hmac_secret`、SMTP、支付和更新配置
3. 不要提交真实 `config.json`

### 4. 运行时 URL 配置

主 miniapp 中的接口地址定义在 [ui/src/res/base.js](ui/src/res/base.js)，默认包含：

- `API_BASE_URL`
- `AUTH_API_BASE_URL`
- `APP_UPDATE_BASE_URL`
- `CHATY_WS_URL`
- `WUZIQ_WS_URL`

部分地址支持通过 `globalThis.LOLIAPP_CONFIG` 覆盖，以适配不同设备或环境。

## 安装步骤

### 主 miniapp

```powershell
cd C:\Users\hjinh\Documents\计算器软件\LoliAPP-main\ui
npm install
```

如果当前目录没有本地 `node_modules`，但你已经全局安装了 `aiot-cli`，部分命令依然可能运行成功。不过为了保证依赖一致，仍建议安装。

### 浏览器子项目

```powershell
cd C:\Users\hjinh\Documents\计算器软件\LoliAPP-main\wangye-browse-qi-main
npm install
```

### PulseBox 前端

```powershell
cd C:\Users\hjinh\Documents\计算器软件\LoliAPP-main\PulseBox-master\PulseBox-master\ui
pnpm install
```

### Python 服务脚本

```powershell
cd C:\Users\hjinh\Documents\计算器软件\LoliAPP-main
pip install -r requirements.txt
```

## 使用方法

### 1. 启动主 miniapp 预览

```powershell
cd ui
npm run start
```

### 2. 构建主 miniapp

```powershell
cd ui
npm run build
```

常用脚本：

- `npm run build`
- `npm run build:web`
- `npm run build:prod`
- `npm run check`
- `npm run upload`

### 3. 构建浏览器子项目

```powershell
cd wangye-browse-qi-main
npm run build
```

### 4. 构建 PulseBox 前端

```powershell
cd PulseBox-master\PulseBox-master\ui
pnpm exec tsc --noEmit --pretty false
pnpm run build
```

### 5. 启动 Chaty 服务

```powershell
cd C:\Users\hjinh\Documents\计算器软件\LoliAPP-main
python chaty.py
```

常用环境变量：

- `CHATY_HOST`
- `CHATY_PORT`
- `CHATY_ADMIN_TOKEN`
- `CHATY_DEBUG`

启动后可访问：

- `/admin`
- `/admin/api/devices`
- WebSocket 服务入口

### 6. 接入 B 站 FastAPI 路由

`api_bili.py` 提供一组 `APIRouter` 路由，通常用于挂载到现有 FastAPI 应用中。

示意：

```py
from fastapi import FastAPI
from api_bili import router as bili_router

app = FastAPI()
app.include_router(bili_router)
```

## API 接口说明

README 中只给出高频接口概览，详细字段建议直接查看源码：

- [api_bili.py](api_bili.py)
- [ui/src/pages/apps/api_bili.py](ui/src/pages/apps/api_bili.py)
- [chaty.py](chaty.py)

### B 站相关接口

认证与登录：

- `GET /bili/login/qrcode/generate`
- `GET /bili/login/qrcode/poll`
- `POST /bili/user/info`

内容浏览：

- `POST /bili/recommend`
- `POST /bili/feed/following`
- `POST /bili/search`
- `GET /bili/hot`
- `GET /bili/video/detail/{bvid}`
- `GET /bili/video/related/{bvid}`

播放与代理：

- `POST /bili/video/url`
- `GET /bili/video/url/{bvid}`
- `GET /bili/proxy/download`
- `GET /bili/proxy/stream`

互动与收藏：

- `POST /bili/fav/folders`
- `POST /bili/fav/videos`
- `POST /bili/video/danmaku`
- `GET /bili/video/danmaku/{bvid}`

扩展版本接口在 `ui/src/pages/apps/api_bili.py` 中更完整，还包含：

- 评论
- 用户卡片与统计
- 历史记录
- 点赞、投币、三连、关注
- 收藏夹创建与删除

### Chaty 接口

Chaty 主要包含两部分：

HTTP 管理端：

- `GET /admin`
- `GET /admin.html`
- `GET /admin/api/devices`

WebSocket：

- 由 `chaty.py` 启动的 WebSocket 服务承载登录、在线状态、私聊、群聊、历史同步与消息确认

### 前端运行时接口配置

[ui/src/res/base.js](ui/src/res/base.js) 中定义了主要接口入口：

- `BILI_API_URL`
- `FANQIE_API_URL`
- `MUSIC_API_URL`
- `CHATS_API_URL`
- `XVIDS_API_URL`
- `IWARA_API_URL`
- `CHATY_WS_URL`

## 验证与测试

当前仓库没有完整统一的自动化测试框架，但以下检查已经适合作为日常验证基线。

### Python 语法检查

```powershell
python -m py_compile api_bili.py chaty.py test.py trim_dict.py ui\src\pages\apps\api_bili.py ui\src\pages\apps\chaty.py ui\src\pages\apps\chaty_old.py
```

### 前端构建检查

```powershell
cd ui
npm run build
npm run build:web --if-present
npm run check --if-present
```

```powershell
cd wangye-browse-qi-main
npm run build
npm run build:web --if-present
npm run check --if-present
```

```powershell
cd PulseBox-master\PulseBox-master\ui
pnpm exec tsc --noEmit --pretty false
pnpm run build
```

### 调试与敏感信息扫描

```powershell
rg -n "\bconsole\.log\b|debugger\b" -g "*.js" -g "*.vue" -g "*.ts" -g "!**/node_modules/**"
rg -n "AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9_]{20,}|-----BEGIN .*PRIVATE KEY-----" -g "!**/node_modules/**" -g "!**/.git/**"
```

## 常见问题（FAQ）

### 1. 为什么 `ui` 可以构建，但会提示 `bridge`、`global`、`browser` 等模块找不到？

这些模块属于设备宿主注入的原生能力，不是标准 npm 包。Web 构建时出现警告通常是预期现象，只要设备环境存在对应模块即可。

### 2. 为什么 README 里的某些页面名称和界面截图不完全一致？

仓库中存在历史演进、多子项目并存和部分中文编码问题，README 以当前代码结构和功能职责为准做归纳说明。

### 3. 为什么 PulseBox 有前端和服务端两个目录？

`PulseBox-master/PulseBox-master/ui` 是 miniapp 前端，`PulseBox-master/PulseBox-master/server` 是 Go 服务端，分别承担设备端 UI 与后台服务职责。

### 4. 为什么本地无法编译 `jsapi/`？

`jsapi/` 依赖原生工具链。当前机器如果缺少 `go`、`cmake`、`make`、`gcc`，就只能做源码级检查，不能完成完整原生构建。

### 5. 仓库里为什么有很多未跟踪文件和媒体资源？

当前工作区历史上积累了文档、媒体、测试文件和生成物。提交代码前不要直接 `git add .`，应逐个确认 staging 范围。

### 6. Chaty 默认是否会输出调试日志？

不会。当前默认关闭调试输出，只有显式设置 `CHATY_DEBUG=1` 时才开启。

### 7. 是否可以直接提交 `server/config.json`？

不建议。真实配置文件已经被 `.gitignore` 忽略，仓库中应只保留示例配置。

## 贡献指南

本项目为闭源项目，不接受公开的外部代码贡献、Issue 流转或未经授权的二次分发。

如你属于项目团队或获得了明确授权，开始修改前建议先阅读：

- [CODE_STYLE_GUIDE.md](CODE_STYLE_GUIDE.md)

推荐提交信息格式：

```text
feat(chaty): add admin device list
fix(ui): prevent duplicate fetch updater timers
docs: rewrite project readme
chore: update gitignore rules
```

提交前建议检查：

```powershell
git status --short
git diff --stat
```

## 许可说明

本项目代码不开源，默认采用“保留所有权利（All Rights Reserved）”方式管理。

这意味着：

- 未经项目所有者明确书面授权，不得公开分发、转载、二次发布或商用
- 未经授权，不建议基于本仓库内容创建公开衍生项目
- 若存在内部协作、定制开发或商务授权需求，应由项目所有者单独说明许可范围

如后续需要对外开放部分代码或文档，建议单独拆分模块并为对应仓库补充明确许可文件。

## 参考文档

- 项目代码规范：[CODE_STYLE_GUIDE.md](CODE_STYLE_GUIDE.md)
