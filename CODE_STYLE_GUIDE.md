# 项目代码规范

日期：2026-06-18

本规范适用于 `LoliAPP-main` 仓库中的 miniapp 前端、PulseBox 前端、Python 服务脚本、C++ 原生桥接层、配置文件和 GitHub 提交流程。规则参考了 Google JavaScript/TypeScript/C++ Style Guide、PEP 8、Vue 官方 Style Guide、OWASP Secure Coding Practices、GitHub Secret Scanning、Conventional Commits 和 EditorConfig，并结合当前项目的实际技术栈进行裁剪。

## 1. 基本原则

### 1.1 一致性优先

同一文件、同一模块内的风格必须一致。新代码遵循本文档；修改历史代码时，优先保持局部一致，不为纯格式化扩大 diff。

```js
// 推荐：只改必要逻辑，保持周围风格
if (!session) return null

// 不推荐：在同一个 PR 中顺手重排整个文件
if (!session) {
  return null;
}
```

### 1.2 可读性优先于技巧

代码应让后续维护者快速判断意图。避免为了减少几行代码而使用隐晦表达式。

```js
// 推荐
const hasValidToken = Boolean(token && token.length >= 16)
if (!hasValidToken) return

// 不推荐
if (!(token && token.length >= 16)) return
```

### 1.3 宿主环境边界清晰

`bridge`、`global`、`browser`、`sixi` 是 miniapp 宿主注入模块，不是普通 npm 依赖。访问这些模块必须带降级处理，并在类型声明或文档中说明。

```js
function getBridge() {
  try {
    return require('bridge')
  } catch (err) {
    return globalThis.bridge || null
  }
}
```

## 2. 文件格式与通用排版

### 2.1 编码、换行和缩进

- 所有文本源码使用 UTF-8。
- 使用 LF 换行。
- 默认 2 空格缩进；Python 使用 4 空格缩进。
- 不使用 Tab 缩进。
- 文件末尾保留一个换行。

这些规则由 `.editorconfig` 统一声明。

```editorconfig
[*]
charset = utf-8
end_of_line = lf
indent_style = space
indent_size = 2

[*.py]
indent_size = 4
```

### 2.2 行宽

- JS/TS/Vue/C++：建议 100 列以内，最多 120 列。
- Python：建议 99 列以内；长注释和 docstring 尽量更短。
- URL、长路径、宿主模块错误信息可例外，但不要为了对齐牺牲可读性。

```py
# 推荐
response = await fetch_json(
    url=api_url,
    timeout=REQUEST_TIMEOUT,
    headers=default_headers,
)

# 不推荐
response = await fetch_json(url=api_url, timeout=REQUEST_TIMEOUT, headers=default_headers)
```

### 2.3 空行

- 顶层模块之间用空行分组。
- 函数体内只用空行分隔逻辑段，不在函数开头或结尾放空行。
- 避免连续多个空行。

```js
function normalizeToken(value) {
  const token = String(value || '').trim()
  if (!token) return ''

  return token.slice(0, 128)
}
```

## 3. 命名规范

### 3.1 文件和目录

- 现有 Vue 页面目录保持当前路由约定，如 `pages/tools/settings.vue`。
- 新增 JS/TS 工具模块使用 `kebab-case` 或项目已有命名方式；同一目录不要混用多种风格。
- Python 文件使用 `snake_case.py`。
- C++ 文件沿用当前模块名，如 `Fetch.cpp`、`Files.h`；新增模块与目录名保持一致。

```text
ui/src/res/activity-status.js
ui/src/pages/apps/chaty.vue
PulseBox-master/PulseBox-master/ui/src/utils/licenseService.ts
```

### 3.2 JavaScript / TypeScript

- 变量、函数：`lowerCamelCase`。
- 类、组件构造对象：`UpperCamelCase`。
- 常量：模块级不可变常量使用 `UPPER_SNAKE_CASE`。
- 私有约定：内部 helper 可使用前导 `_`，但不要导出。

```js
const MAX_RETRY_COUNT = 3

function normalizeDeviceId(rawValue) {
  return String(rawValue || '').trim()
}

class FetchUpdater {
  start() {}
}
```

### 3.3 Python

- 函数、变量、模块：`snake_case`。
- 类：`CapWords`。
- 常量：`UPPER_SNAKE_CASE`。
- 内部函数或属性：单下划线前缀。
- 异常类以 `Error` 结尾。

```py
MAX_CLIENT_MSG_ID_LENGTH = 128

class InvalidTokenError(Exception):
    pass

def sanitize_token(value):
    token = str(value or "").strip()
    return token[:MAX_CLIENT_MSG_ID_LENGTH]
```

### 3.4 C++

- 类名：`UpperCamelCase`。
- 函数名：优先沿用当前模块风格；新增跨模块 API 使用清晰动词短语。
- 成员变量：统一使用可辨识后缀或前缀，不在同一类中混用。
- 宏和编译常量：`UPPER_SNAKE_CASE`。

```cpp
class FileBridge {
 public:
  bool ReadText(const std::string& path, std::string* output);

 private:
  std::string root_path_;
};
```

## 4. JavaScript / TypeScript 规范

### 4.1 变量声明

默认使用 `const`，需要重新赋值时使用 `let`，不使用 `var`。每条声明只声明一个变量。

```js
// 推荐
const url = createApiUrl(baseUrl)
let retryCount = 0

// 不推荐
var url = createApiUrl(baseUrl), retryCount = 0
```

### 4.2 模块导入导出

- 导入放在文件顶部，按第三方、宿主模块、本地模块分组。
- 工具模块优先使用命名导出。
- Vue SFC 可沿用 `export default`，因为这是当前 Vue 页面结构的实际约定。
- TypeScript 中仅用于类型的导入使用 `import type`。

```ts
import type { LicenseCache } from './utils/licenseService'
import { checkLicense } from './utils/licenseService'

export function getStatusText(status: LicenseCache['status']) {
  return status === 'active' ? 'Active' : 'Inactive'
}
```

### 4.3 字符串与分号

- JS/TS/Vue 脚本默认使用单引号。
- 不强制分号；新代码不写分号，除非周围文件大量使用分号或语法需要。
- 多变量插值使用模板字符串。

```js
const label = '系统设置'
const url = `${baseUrl}/admin/api/devices?token=${encodeURIComponent(token)}`
```

### 4.4 对象、数组和解构

- 使用字面量 `{}`、`[]`，不使用 `new Object()` 或 `new Array()`。
- 多行对象/数组允许尾逗号，便于 diff。
- 参数超过 3 个且含义不明显时使用对象参数。

```js
// 推荐
openDialog({
  title: '登录失败',
  message: '请检查账号或网络',
  retryable: true,
})

// 不推荐
openDialog('登录失败', '请检查账号或网络', true)
```

### 4.5 异步与错误处理

- UI 事件处理必须捕获可预期错误，并给出用户可理解的状态。
- 不要吞掉错误；确实需要忽略时写明原因。
- 网络请求必须设置超时。

```js
async function loadDevices() {
  this.loading = true
  try {
    const data = await fetchDevices({ timeout: 15 })
    this.devices = data.items || []
  } catch (err) {
    this.errorText = '设备列表加载失败'
  } finally {
    this.loading = false
  }
}
```

```js
try {
  bridge = require('bridge')
} catch (err) {
  // Web preview does not provide the native bridge module.
  bridge = null
}
```

### 4.6 数字解析与类型转换

- 使用 `Number()` 并检查 `Number.isFinite()`。
- 需要指定进制时才使用 `parseInt(value, radix)`。
- 不使用一元 `+` 做隐式转换。

```js
const count = Number(rawCount)
if (!Number.isFinite(count)) {
  throw new Error('Invalid count')
}
```

### 4.7 定时器和事件监听

页面内注册的定时器、事件监听、后台轮询必须在 `onUnload`/`release` 中清理，防止多页面重复执行。

```js
onLoad() {
  this.timer = setInterval(() => {
    this.refresh()
  }, 30000)
}

onUnload() {
  if (this.timer) clearInterval(this.timer)
}
```

## 5. Vue / Miniapp 页面规范

### 5.1 单文件组件结构

Vue SFC 使用固定顺序：`template`、`script`、`style`。页面状态集中放在 `data()`，跨页面复用逻辑放到 `res/`、`utils/` 或 mixin/composable。

```vue
<template>
  <div class="settings-page">
    <text class="title">{{ title }}</text>
  </div>
</template>

<script>
export default {
  data() {
    return {
      title: '系统设置',
    }
  },
}
</script>

<style scoped>
.settings-page {
  padding: 16px;
}
</style>
```

### 5.2 组件和页面职责

- 页面负责路由、加载状态和用户交互。
- 工具模块负责 API URL、数据解析、缓存策略。
- 不在模板中写复杂表达式。

```vue
<!-- 推荐 -->
<text>{{ formattedDeviceName }}</text>

<!-- 不推荐 -->
<text>{{ device && device.name ? device.name.trim().slice(0, 20) : 'Unknown' }}</text>
```

### 5.3 Vue 官方优先级规则

必须遵守 Vue 官方 Priority A 规则，例如 `v-for` 必须设置稳定 `key`，避免 `v-if` 与 `v-for` 在同一元素上制造难读逻辑。

```vue
<!-- 推荐 -->
<div v-for="item in devices" :key="item.id">
  <text>{{ item.name }}</text>
</div>

<!-- 不推荐 -->
<div v-for="item in devices">
  <text>{{ item.name }}</text>
</div>
```

### 5.4 样式规范

- 类名使用 `kebab-case`。
- 页面根元素使用页面名作为前缀，减少样式冲突。
- 不依赖全局样式修复局部组件。

```css
.settings-page {}
.settings-header {}
.settings-action-button {}
```

## 6. Python 规范

### 6.1 导入顺序

导入分三组：标准库、第三方、本地模块。每组之间保留一个空行。

```py
import asyncio
import json
from pathlib import Path

import websockets

from app_config import load_config
```

### 6.2 函数设计

- 函数只做一件事。
- 参数过多时使用数据类或配置对象。
- 返回值语义保持一致，不混用 `None`、`False`、空列表表示不同错误。

```py
def get_user_data(token):
    if not token:
        raise ValueError("token is required")
    return users_data.setdefault(token, create_default_user(token))
```

### 6.3 异常处理

- 捕获具体异常，不使用裸 `except:`。
- `try` 块只包住可能失败的最小代码。
- 需要转换异常时保留上下文。

```py
try:
    payload = json.loads(raw_text)
except json.JSONDecodeError as exc:
    raise ValueError("invalid JSON payload") from exc
```

### 6.4 日志

- 默认不输出调试日志；通过环境变量显式开启。
- 日志中不得打印完整 token、cookie、密码、API key。
- 错误日志记录事件类型和必要上下文，不记录敏感原文。

```py
DEBUG = os.environ.get("CHATY_DEBUG", "").lower() in {"1", "true", "yes", "on"}

def mask_token(token):
    token = str(token or "")
    return token[:4] + "***" if len(token) > 4 else "***"
```

## 7. C++ / 原生桥接规范

### 7.1 资源管理

优先使用 RAII 管理资源，不手动散落 `new`/`delete`。文件、网络、线程等资源必须在错误路径也能释放。

```cpp
std::ifstream file(path);
if (!file.is_open()) {
  return false;
}
```

### 7.2 错误返回

桥接层对外返回结构化错误，不把 C++ 异常或底层路径直接暴露给 JS 层。

```cpp
BridgeResult result;
if (!IsPathAllowed(path)) {
  result.code = "E_FORBIDDEN";
  result.message = "Path is not allowed";
  return result;
}
```

### 7.3 输入校验

任何来自 JS、文件系统、网络的数据都视为不可信。路径、URL、命令参数必须使用 allowlist 或明确的规范化校验。

```cpp
if (path.find("..") != std::string::npos) {
  return MakeError("E_INVALID_PATH", "Invalid path");
}
```

## 8. 安全规范

### 8.1 密钥和配置

- 不提交真实 token、cookie、密码、私钥、SMTP 密码、支付密钥。
- 真实配置放在 `.env` 或 `server/config.json`，并确保被 `.gitignore` 忽略。
- 仓库只提交 `config.example.json` 这类示例文件。

```json
{
  "admin_token": "replace-with-random-admin-token",
  "hmac_secret": "replace-with-random-hmac-secret"
}
```

### 8.2 认证和会话

- 管理后台 token 必须随机生成或通过环境变量注入。
- 不在 URL、日志、错误信息中输出完整敏感凭证。
- 会话标识由服务端或宿主可信模块生成。

```py
ADMIN_TOKEN = os.environ.get("CHATY_ADMIN_TOKEN") or secrets.token_urlsafe(32)
```

### 8.3 输入输出

- 服务端必须校验所有客户端输入。
- 对文件路径、上传文件、命令参数使用 allowlist。
- 展示不可信内容前做上下文相关转义或过滤。

```py
def sanitize_client_msg_id(value):
    msg_id = str(value or "").strip()
    if len(msg_id) > MAX_CLIENT_MSG_ID_LENGTH:
        raise ValueError("client_msg_id too long")
    return msg_id
```

### 8.4 日志和错误页面

- 用户可见错误使用通用描述。
- 详细异常只写入受控日志。
- 日志不得包含密码、session、完整 token、上传文件原始敏感内容。

```js
catch (err) {
  this.errorText = '操作失败，请稍后重试'
  reportError('device_update_failed', { code: err && err.code })
}
```

## 9. 性能规范

### 9.1 前端性能

- 避免在模板中执行重计算。
- 长列表使用分页、虚拟列表或懒加载。
- 后台轮询必须有统一生命周期管理，页面卸载时停止。
- 图片和大资源不要直接塞进 JS bundle。

```js
computed: {
  visibleDevices() {
    return this.devices.slice(0, this.pageSize)
  },
}
```

### 9.2 网络请求

- 请求必须设置超时。
- 高频请求使用防抖、节流或缓存。
- 避免多个页面重复拉取同一后台状态。

```js
const CACHE_TTL_MS = 30000

function shouldRefresh(lastUpdatedAt) {
  return Date.now() - lastUpdatedAt > CACHE_TTL_MS
}
```

### 9.3 Python 服务性能

- 不在事件循环中执行长时间阻塞 I/O。
- 大文件上传、历史消息同步应分块处理。
- 缓存必须有容量上限和过期策略。

```py
if len(recent_send_cache) > MAX_RECENT_SEND_CACHE:
    recent_send_cache.popitem(last=False)
```

## 10. 注释和文档

### 10.1 何时写注释

注释解释“为什么”，不要重复“代码做了什么”。复杂协议、宿主兼容、非显然安全策略必须写注释。

```js
// Web preview does not provide native modules, so keep this fallback silent.
try {
  bridge = require('bridge')
} catch (err) {
  bridge = null
}
```

### 10.2 不要保留调试注释

提交前删除临时注释、调试说明和废弃代码块。历史原因需要保留时，写清楚过期条件或关联问题。

```js
// 不推荐
// TODO: 临时修一下，之后再说

// 推荐
// TODO(settings): remove fallback after all devices support AUTH_LOGIN_URL.
```

### 10.3 Markdown 文档

- 文档标题清晰，命令使用代码块。
- 配置示例必须使用占位值。
- 不在文档中写真实个人信息或密钥。

## 11. 依赖和构建

### 11.1 package.json

- 每个 Node 子项目必须声明实际使用的运行依赖和开发依赖。
- 锁文件应提交，除非该子项目明确不使用包管理安装。
- `ui/` 和 `wangye-browse-qi-main/` 后续建议补齐锁文件或写明依赖安装策略。

```json
{
  "scripts": {
    "build": "aiot-cli -p",
    "build:web": "aiot-cli build-web",
    "check": "aiot-cli check"
  }
}
```

### 11.2 Python 依赖

所有 Python 第三方依赖写入 `requirements.txt`。新增依赖时必须说明用途，避免引入未使用包。

```text
websockets>=12.0
requests>=2.31
```

### 11.3 构建产物

`.amr`、`.falcon_`、`.falcon_tmp`、`dist/`、`node_modules/`、`__pycache__/` 不提交到 Git。发布包应通过 Release 或构建流程生成。

## 12. GitHub 提交规范

### 12.1 提交信息

使用 Conventional Commits：

```text
feat(chaty): add admin device list
fix(ui): prevent duplicate fetch updater timers
docs: add project code style guide
chore: update gitignore for local config
```

常用类型：

- `feat`：新功能
- `fix`：缺陷修复
- `docs`：文档
- `style`：纯格式
- `refactor`：重构
- `test`：测试
- `chore`：构建、依赖、仓库维护

### 12.2 PR / 提交前检查

提交前至少执行：

```powershell
python -m py_compile api_bili.py chaty.py test.py trim_dict.py ui\src\pages\apps\api_bili.py ui\src\pages\apps\chaty.py ui\src\pages\apps\chaty_old.py
cd ui; npm run build; npm run build:web --if-present; npm run check --if-present
cd ..\wangye-browse-qi-main; npm run build; npm run build:web --if-present; npm run check --if-present
cd ..\PulseBox-master\PulseBox-master\ui; pnpm exec tsc --noEmit --pretty false; pnpm run build
```

同时扫描：

```powershell
rg -n "\bconsole\.log\b|debugger\b" -g "*.js" -g "*.vue" -g "*.ts" -g "!**/node_modules/**" -g "!**/dist/**"
rg -n "AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9_]{20,}|-----BEGIN .*PRIVATE KEY-----" -g "!**/node_modules/**" -g "!**/.git/**"
```

### 12.3 Staging 规则

当前仓库容易混入媒体、临时文档和生成物。不要使用 `git add .`。提交前逐个确认文件：

```powershell
git status --short
git add .gitignore CODE_STYLE_GUIDE.md CODE_REVIEW_REPORT.md
git diff --cached --stat
```

## 13. 代码审查清单

审查时按以下顺序检查：

1. 是否解决了明确问题，没有混入无关重构。
2. 是否通过对应构建/测试。
3. 是否包含密钥、硬编码个人环境或生成物。
4. 是否有清晰的错误处理和用户可理解提示。
5. 是否清理定时器、事件监听、后台轮询。
6. 是否避免重复请求、无限重试、无上限缓存。
7. 是否遵守模块边界，宿主模块访问是否可降级。
8. 是否有必要注释，且没有临时调试注释。
9. 是否更新相关文档、示例配置或依赖清单。

## 14. 参考来源

- Google JavaScript Style Guide: https://google.github.io/styleguide/jsguide.html
- Google TypeScript Style Guide: https://google.github.io/styleguide/tsguide.html
- Google Python Style Guide: https://google.github.io/styleguide/pyguide.html
- Google C++ Style Guide: https://google.github.io/styleguide/cppguide.html
- PEP 8: https://peps.python.org/pep-0008/
- Vue Style Guide: https://vuejs.org/style-guide/
- Airbnb JavaScript Style Guide: https://github.com/airbnb/javascript
- OWASP Secure Coding Practices: https://owasp.org/www-project-secure-coding-practices-quick-reference-guide/stable-en/
- GitHub Secret Scanning: https://docs.github.com/code-security/secret-scanning/about-secret-scanning
- Conventional Commits: https://www.conventionalcommits.org/en/v1.0.0/
- EditorConfig: https://editorconfig.org/
