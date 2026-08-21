# safety — 安全底线（编辑涉及桥接/输入/命令的 UI 前必读）

HaaS UI 页面通过 `bridge` 执行原生操作，安全风险比纯前端高。以下安全约束必须在设计时遵守。

## 1. 路径注入防护

**任何来自用户输入或页面参数的路径，必须先校验再使用。**

模板参考（`shell.vue` 的 `_sanitizePath`）：
```js
_sanitizePath(p) {
  if (typeof p !== 'string') return '';
  // 禁止 shell 特殊字符，防命令注入
  if (/[;|$`(){}[\]<>#&!~*?\\\n\r]/.test(p)) return '';
  var t = p.trim();
  if (!t || t.length > 1024) return '';
  return t;
}
```

**必须过滤的字符**：`;` `|` `$` `` ` `` `()` `{}` `[]` `<>` `#` `&` `!` `~` `*` `?` `\` 换行回车

**应用场景**：
- `openPty` 后 `cd {path}` 的命令拼接
- `fsAction({ cmd: 'rm', path })` 的文件操作
- `openSystemVideo(path)` 的播放器跳转
- `readFile(path)` 的文件读取
- 任何 `exec()` 或 `shell` 命令拼接中的路径参数

## 2. 命令注入防护

**禁止把用户输入直接拼进 shell 命令字符串。**

反面示例（模板 keyboard.vue 曾有的风险写法）：
```js
// 危险：path 可能含引号或特殊字符
var cmd = "curl -F 'file=@" + filePath + "' " + url;
```

安全做法：
- 路径用单引号包裹并转义内部单引号：`path.replace(/'/g, "'\\''")`
- 或用 `bridge.Files.fsAction` 而非 `shell.exec` 做文件操作（fsAction 内部用 fork+execvp，不经 shell 解析）
- 网络请求 URL 用 `bridge.Fetch.fetch` 而非 curl 命令

## 3. 文件操作边界

- `fsAction` 的 `rm` 操作必须先弹确认（`modal.confirm`），且路径校验
- 文件路径必须限制在 `/userdisk/` 或明确允许的目录，禁止 `../` 路径穿越
- `readFile` 大文件要分页（参考 reader.vue 分页引擎），避免内存溢出

## 4. 网络请求安全

- `bridge.Fetch.fetch` 的 URL 必须来自配置（`api-config.js`），不拼接用户输入
- 敏感信息（API Key）存 `Dbase`，不写死在代码
- 不使用 `verifySSL: false`（除非确有必要且注明）

## 5. 数据存储安全

- `Dbase` 存储键带模块前缀（`tools_`、`novel_`），避免冲突和越权读写
- 不存储明文密码（模板已移除 QQ 登录逻辑，新页面也不要引入）
- 敏感配置（API Key）通过键盘页输入，不硬编码

## 6. 组件输入安全

- `openKeyboard` 的用户输入要 trim + 长度限制
- 用户输入用于 `Dbase` 键名时过滤特殊字符
- 图片路径 `file://` 拼接前校验路径合法性

## 7. 反模式（禁止）

- `eval()` / `new Function()` 执行用户输入
- `innerHTML` / `v-html` 渲染未过滤内容（用 RichText 组件的受控模式）
- 把设备路径 `/etc/`、`/system/` 等暴露给用户操作
- 未经确认直接删除文件
