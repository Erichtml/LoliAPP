# LoliAPP

有道词典笔计算器与轻量桌面应用项目。

LoliAPP 面向有道词典笔等 IoT / miniapp 设备，提供计算器、桌面启动器、工具箱、多媒体、聊天、B 站相关功能和设备能力桥接。当前仓库已清理掉网页浏览器子项目、PulseBox 子项目、根目录调试记录、测试文件、临时文档和大体积词库文件，保留主应用与必要的配套代码。

## 项目概述

本项目主体位于 `ui/`，使用 `aiot-vue-cli` 构建 miniapp。`jsapi/` 负责设备原生能力桥接，根目录保留少量 Python / HTML 辅助脚本，用于 B 站接口、Chaty 服务和管理页面。

## 核心功能

- 计算器主页与桌面式启动器
- 工具箱页面：文件管理、视频、相机、图库、键盘、阅读器、系统设置、管理页
- 应用页面：Chaty、QQBot、音乐、网易云、B 站、番茄、Iwara、漫画、商城等
- 桌面消息中心、后台播放控制、全局通知弹层
- Chaty WebSocket 聊天服务与管理页
- B 站登录、推荐、搜索、视频详情、弹幕、收藏、历史等接口封装
- `jsapi/` 原生桥接层，用于对接设备端文件、Shell、视频、输入等能力

## 项目结构

```text
LoliAPP-main/
|-- ui/                    主 miniapp（Vue + aiot-vue-cli）
|-- jsapi/                 原生桥接层（C++）
|-- tools/                 项目工具脚本
|-- api_bili.py            B 站相关 FastAPI 路由
|-- chaty.py               Chaty WebSocket 服务
|-- admin.html             Chaty 管理页面
|-- CODE_STYLE_GUIDE.md    项目代码规范
`-- README.md              项目说明文档
```

## 技术栈

- Vue 3
- aiot-vue-cli
- falcon-ui
- TypeScript
- Less
- Python
- FastAPI / WebSocket
- C++
- QuickJS / 设备宿主桥接模块

## 环境要求

推荐在 Windows 环境下开发。

- Node.js 22+
- npm 10+
- Python 3.13+
- 全局安装 `aiot-cli`

可选：

- CMake / make / gcc：用于 `jsapi/` 原生层编译

## 安装步骤

安装 aiot 构建工具：

```powershell
npm install -g aiot-vue-cli
```

安装主 miniapp 依赖：

```powershell
cd ui
npm install
```

## 使用方法

启动主 miniapp 预览：

```powershell
cd ui
npm run start
```

构建主 miniapp：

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

启动 Chaty 服务：

```powershell
python chaty.py
```

常用环境变量：

- `CHATY_HOST`
- `CHATY_PORT`
- `CHATY_ADMIN_TOKEN`
- `CHATY_DEBUG`

## API 接口说明

### B 站接口

`api_bili.py` 提供可挂载到 FastAPI 应用中的 B 站相关路由。

示例：

```py
from fastapi import FastAPI
from api_bili import router as bili_router

app = FastAPI()
app.include_router(bili_router)
```

常用接口包括：

- `GET /bili/login/qrcode/generate`
- `GET /bili/login/qrcode/poll`
- `POST /bili/user/info`
- `POST /bili/recommend`
- `POST /bili/search`
- `GET /bili/hot`
- `GET /bili/video/detail/{bvid}`
- `POST /bili/video/url`
- `GET /bili/proxy/download`
- `GET /bili/proxy/stream`
- `POST /bili/fav/folders`
- `POST /bili/fav/videos`
- `POST /bili/video/danmaku`

### Chaty 接口

HTTP 管理端：

- `GET /admin`
- `GET /admin.html`
- `GET /admin/api/devices`

WebSocket：

- 由 `chaty.py` 启动的 WebSocket 服务承载登录、在线状态、私聊、群聊、历史同步与消息确认。

## 验证与测试

Python 语法检查：

```powershell
python -m py_compile api_bili.py chaty.py ui\src\pages\apps\api_bili.py ui\src\pages\apps\chaty.py ui\src\pages\apps\chaty_old.py
```

主 miniapp 构建检查：

```powershell
cd ui
npm run build
npm run check
```

敏感信息扫描：

```powershell
rg -n "AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9_]{20,}|-----BEGIN .*PRIVATE KEY-----" -g "!**/node_modules/**" -g "!**/.git/**"
```

## 常见问题（FAQ）

### 为什么构建时提示 `bridge`、`global` 等模块找不到？

这些模块属于设备宿主注入的原生能力，不是标准 npm 包。Web 构建时出现警告通常是预期现象，只要设备环境存在对应模块即可。

### 为什么无法直接编译 `jsapi/`？

`jsapi/` 依赖原生工具链。当前机器如果缺少 CMake、make、gcc 等工具，只能做源码级检查，不能完成完整原生构建。

### 是否可以提交本地配置文件？

不建议。真实环境变量、服务端配置、构建产物、临时文档、调试截图、测试音视频和大体积词库都不应提交到仓库。

## 协作说明

本项目为闭源项目，不接受公开的外部代码贡献、Issue 流转或未经授权的二次分发。

团队内部修改前建议先阅读：

- [CODE_STYLE_GUIDE.md](CODE_STYLE_GUIDE.md)

推荐提交信息格式：

```text
feat(chaty): add admin device list
fix(ui): prevent duplicate fetch updater timers
docs: update readme
chore: clean repository files
```

提交前建议检查：

```powershell
git status --short
git diff --stat
```

## 许可说明

本项目代码不开源，默认采用“保留所有权利（All Rights Reserved）”方式管理。

未经项目所有者明确书面授权，不得公开分发、转载、二次发布、创建公开衍生项目或商用。
