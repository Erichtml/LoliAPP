# 跨应用键盘 API（当前 appid 尾2）

日期：2026-10-11。状态：已纳入1.17.0发布；用户已确认此前1.16.67功能验收通过。助手独立验证范围与1.17.0在线升级限制见 `releases/1.17.0.md`。

## 能力与边界

- 产品 appid 保持 `8001687764241342`；不依赖、也不改成 Desktop 分支的尾1。
- 调用方只需 HTTP GET 能力和跨应用 `navTo`；不需要 Admin/Worker/NapCat 管理令牌，也不必拥有 Shell/Datas 权限。
- 服务仅监听 `127.0.0.1:18090`。不提供通用文件服务、`/@file/` 或任意路径读取。
- 桌面已加载时使用原生 floating modal；尚未加载桌面时进入键盘页。冷启动不经过桌面更新入口，1999 原有链路保持。
- 内部应用键盘事件保持原有行为；外部调用不会把结果广播到内部页面事件。
- 本地应用不是可靠的授权身份；随机请求ID作为短期结果访问凭据，禁止记录ID与输入/输出。原生分配128位随机量，无弱随机降级；不能把此机制当作对设备root权限的防护。
- 浏览器 Origin/Sec-Fetch 请求及非本机 Host 被拒绝；接口面向原生miniapp HTTP模块，不是公开网页API。

## 推荐：复制调用 SDK

SDK：`tools/keyboard-client.js`。将此文件复制到调用方源码，按其相对目录导入。

下面例子要求调用方已有 `bridge.Fetch`。如果使用其他HTTP库，提供等价的 `fetchModule.fetch(url, options)` 即可，返回对象含HTTP状态及JSON正文，不需要新增文件权限。

```js
import { requestExternalKeyboard } from './keyboard-client.js';

async function editText() {
  const module = require('bridge');
  const native = module.default || module;
  const result = await requestExternalKeyboard({
    fetchModule: native.Fetch,
    navTo: (route, options) => $falcon.navTo(route, options),
    text: '',
    placeholder: '请输入内容',
    inputMode: 'text',
  });
  if (!result.cancelled) {
    // 使用 result.value；不要写入诊断日志。
  }
}
```

SDK默认向原生服务申请随机ID；冷启动先拉起本应用的index，再请求服务，绝不借桌面更新流程启动键盘。HTTP挂起超时后复用同一个ID及原参数，不重建输入；超过调用期限返回结构化错误。需要手工提供ID时，使用新的不可猜测ID，1至64个[A-Za-z0-9_-]字符，不可复用已完成ID。

## HTTP 协议

### GET /ping

返回 `ok:1`、`api:loli-keyboard`、`version:1`、当前 `appid`、键盘页面、端口、请求ID端点、结果保留时间等。调用方必须校验appid，不能把其他进程占据端口时的响应当成本应用。

### GET /request-id

返回 `{requestId, appid}`。ID为 `kb_` 加32个小写十六进制字符，来自 `/dev/urandom` 的16字节。原生能力或随机源不可用时返回503 `secure_random_unavailable`，不能用时间戳或Math.random假装替代。

### GET /kb?kbReq=...&data=...&placeholder=...&inputMode=...

所有参数须URL编码。可选caller为调用方自己的已注册falcon返回URI（16位appid及合法页面名），SDK对应caller选项；用于没有moveToBack能力的固件，服务会映射为键盘页kbCaller。返回路由也参与请求一致性校验，不允许重挂时篡改。连接挂起等待用户完成/取消；响应：

```json
{"value":"用户输入","cancelled":false,"ts":1234567890}
```

取消时value为空；示例时间戳是协议示例，不是真实设备事实。

- 同ID、同参数：重新挂起同一次输入，不打开第二个键盘。
- 同ID、不同参数：409 `request_conflict`。
- 不同ID并发：409 `busy`。
- 原生长轮询60秒超时：504 `hold_timeout`，复用ID重挂。
- 输入期限5分钟：504 `input_timeout`，释放UI和请求。
- 单次最多8个等待者；原生最多8个pending。
- text/result最多4096个UTF-16单元；placeholder最多256；超过限制400/413或保留编辑状态，不能静默截断。
- 请求头64KiB，以容纳4096中文字符的URL编码；正文上限1MiB，读超时5秒。业务接口只接受GET。
- 支持text/chinese/english/number/password；cn/en/numeric/tel/url/email按现有键盘模式归一化。

### GET /result?kbReq=...

仅查询专用键盘结果；未完成/过期404 `not_ready`；非法ID400。已完成结果保留60秒，最多32条。HTTP主通道不写结果文件；密码结果只在短期内存中，永不落盘。

## 显式 navTo 降级

需要使用调用方已生成的安全ID：

```js
$falcon.navTo('falcon://8001687764241342/tools_keyboard', {
  kbReq: requestId,
  data: '预填内容',
  inputMode: 'text',
});
```

优先通过 `/result` 收取结果。原生HTTP确实不可用且调用方有合法文件读取能力时，非密码输入可使用专用结果文件降级；SDK的 `readFallback(requestId)` 由调用方提供，不默认扩大权限。

原生Datas键为 `kbexternal` + requestId逐字符ASCII小写hex编码，文件在现有Datas目录 `/userdisk/loli/datas/<键>.db`。例如ID `a-` 编为 `kbexternal612d`，避免原生alnum清洗造成 `-`/`_` 碰撞。记录包含value/cancelled/ts/expires；必须拒绝过期记录。启动及运行中仅清理该专用命名空间，不碰账号、凭据或QQ数据。

密码模式无HTTP时明确不可用；不提供“把密码放到公共文件”的降级。写文件失败不宣称回传成功，用户可以重试或取消。

## 错误处理

SDK拒绝时error.code是稳定错误码；不要记录包含用户内容的URL或原始底层异常。常见码：invalid_request、busy、request_conflict、input_timeout、keyboard_not_running、secure_random_unavailable、password_requires_native_http。

## 验证证据与限制

- 请求状态机、HTTP映射、SDK、取消/超时/重挂/边界测试：见 `test/loliapp-external-keyboard*.test.mjs` 和 `test/loliapp-keyboard-client.test.mjs`。
- 实际Node回环HTTP和WebSocket协议测试已实施，但不是Falcon原生或真机测试。
- x7原生源码重编、AArch64/GLIBC<=2.17检查是兼容性证据，不能替代真机启动、悬浮、Rime压力及其他应用调用验证。
- 已硬编码尾1的外部应用必须改调用方或采用新SDK；不修改本产品appid去迁就它。外部调用方源码及真机运行仍需验收。

