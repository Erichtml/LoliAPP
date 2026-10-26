# 06 api-gateway

> 这份文档回答一个问题：**`services/api-gateway` 是什么、监听哪里、暴露哪些端点、数据落在哪、客户端怎么连、以及"为什么不能直接改它"。**
> 只读盘点，未修改任何源码、未启动服务。所有路径相对 `loli/` 根。证据标签：`[observed]` 直接读到 / `[inferred]` 有理由推断 / `[unknown]` 未核实。

---

## 一句话职责

一个**独立部署、不随 AMR 下发的 Node 服务**：给手机小程序做「第三方媒体/账号上游」的受限反向代理 + 客户端版本闸门 + 一个带登录和 CSRF 的 Web 管理台，管理台可改上游地址、回滚配置、做只读探活。它**不是**通用 URL 代理（`services/api-gateway/README.md:12` 明令禁止），也不承载 QQ/NapCat（`README.md:3`）。

**它同时是生成物，不是手写源码**：`services/api-gateway/source-index.json:1-23` 记录 generator `scripts/export-loliapp-gateway.mjs`（generatorVersion 1.0、generatedAt `2026-10-17T15:29:22.810Z`、sourceCommit `5ad1965fbfe44ea57c79c189b63de64b4749763f`、`workingTreeUncommitted: true`、inputScope 为"显式白名单：runtime/public/deployment，不含 env、会话、数据、凭据、依赖"），并列出 22 个文件的 sha256；每个 `.mjs`/`.js` 首行都是 `// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->`。`README.md:3` 说明它由维护工程导出、禁止手改 `[observed]`。

---

## 进程与部署

### 监听与启动

| 项 | 值 | 证据 |
|---|---|---|
| 启动命令 | `node server/src/gateway/index.mjs` | `services/api-gateway/package.json:9-11` |
| 运行时 | Node ≥ 20，ESM（`"type": "module"`），私有包 | `services/api-gateway/package.json:2-7` |
| 唯一依赖 | `ws@8.21.3`（WebSocket 转发用） | `services/api-gateway/package.json:13-14` |
| 监听地址 | 默认 `127.0.0.1`，**只接受 `127.0.0.1` / `::1`**（`API_GATEWAY_HOST` 只允许这两个值） | `services/api-gateway/server/src/gateway/index.mjs:10-18` |
| 监听端口 | 默认 `10005`，允许范围 1024–65535（`API_GATEWAY_PORT`） | 同上 |
| 对外来源 | `API_GATEWAY_PUBLIC_ORIGIN` 默认 `https://luoli.tesbin.top:10003`（用于 Origin 校验） | 同上 |
| 数据目录 | `API_GATEWAY_DATA_DIR` 默认 `../../data/api-gateway`，启动即 `umask 0o077` + `mkdir 0o700` | `index.mjs:19-29` |
| 启动日志 | `calculator-api-gateway listening on localhost port …` | `index.mjs:27` |
| 退出 | 监听 SIGTERM/SIGINT 走优雅关闭 | `index.mjs:31` |

启动时装配的对象（`index.mjs:19-29`）：`GatewayRegistry`（读 `upstreams.json`）、`StateStore`（`admin-sessions.json`，`persistDelayMs: 0`）、`AuthService`、`LatestVersionPolicy`、`createGatewayHttpServer({ trustProxy: true })`；`:25` 起每小时清理过期管理会话。

### 环境变量（3 个硬必填，其余有默认）

`services/api-gateway/deploy/gateway.env.example:1-8` 列出 6 个（**全是占位符，仓库不含真实值**）。实际校验在 `server/src/gateway/index.mjs:10-18`：

- **硬必填**（否则 `:12` 抛 `Configure gateway administrator credentials and independent session secret`）：`API_GATEWAY_ADMIN_USER`（非空）、`API_GATEWAY_ADMIN_PASSWORD`（长度 ≥12）、`API_GATEWAY_SESSION_SECRET`（≥32）。
- **有默认值，可以不设**：`API_GATEWAY_HOST` 默认 `127.0.0.1`（`:13`；且只接受 `127.0.0.1` 或 `::1`，否则 `:14` 抛错）、`API_GATEWAY_PORT` 默认 `10005`（须 1024–65535 整数）、`API_GATEWAY_PUBLIC_ORIGIN` 默认 `https://luoli.tesbin.top:10003`（`:15`）、`API_GATEWAY_DATA_DIR` 默认 `<gateway>/../../data/api-gateway`（`:16`）。

### 守护方式

`services/api-gateway/deploy/calculator-api-gateway.service`（25 行）`[observed]`：`User/Group=calculator-api-gateway`、`WorkingDirectory=/opt/bixia-api-gateway/current`、`EnvironmentFile=/opt/bixia-api-gateway/run/gateway.env`、`ExecStart=/usr/bin/node …/server/src/gateway/index.mjs`、`Restart=on-failure`、`RestartSec=3`、`UMask=0077`、`NoNewPrivileges=true`、`PrivateTmp=true`、`ProtectSystem=strict`、`ProtectHome=true`、`ReadWritePaths=/opt/bixia-api-gateway/data`、`TimeoutStopSec=15`。

### 反向代理（TLS 与对外端口）

`services/api-gateway/deploy/calculator-support.gateway.conf`（101 行）：

- `:6-29` `server { listen 10002 ssl; }`，`server_name luoli.tesbin.top`，证书 `/etc/letsencrypt/live/luoli.tesbin.top/`，`location /` → `http://127.0.0.1:10004`（**既有反馈管理站**，与网关联动但不同进程）。
- `:30-101` `server { listen 10003 ssl; }`：`= /admin` → 302 `/admin/`；`^~ /admin/`、`^~ /gateway-assets/`、`^~ /api/gateway-admin/`、`^~ /api/gateway/` 全部 → `127.0.0.1:10005`（即网关）；其余 `location /` → `127.0.0.1:10004`。
- WebSocket：`:4` `map $http_upgrade $loli_gateway_connection`、`:83-85` 传 `Upgrade`/`Connection`、`proxy_read_timeout 3600s`。
- 隐私处理：`:5` 自定义日志格式 `loli_api_privacy` 不记 query string；`:88` `error_log /dev/null crit` 以免错误日志留下 cookie/WS token。

**结论**：网关**只监听回环地址**（`API_GATEWAY_HOST` 只接受 `127.0.0.1` 或 `::1`，`index.mjs:13-14`），默认 `127.0.0.1:10005`（端口可用 `API_GATEWAY_PORT` 改，范围 1024–65535）；对外只有 nginx 的 10003（客户端/管理台）与 10002（反馈站）两个 TLS 端口 `[observed]`。

---

## 端点清单

### 网关自身（`services/api-gateway/server/src/gateway/http.mjs`，63 行）

| 方法 | 路径 | 用途 | 关键字段 | 行号 |
|---|---|---|---|---|
| GET | `/health`、`/api/gateway-admin/health` | 健康检查 | 固定返回 `{ok:true, service:'calculator-api-gateway'}` | `http.mjs:34` |
| GET | `/`、`/admin` | 跳管理台 | 302 → `/admin/` | `http.mjs:35` |
| GET | `/admin/` | 管理台页面 | 静态 `index.html`（另有 `/gateway-assets/app.js`、`style.css`） | `http.mjs:11-15` |
| POST | `/api/gateway-admin/login` | 管理员登录 | body 用户名/密码；每 IP 每分钟 5 次（超限 429 `RATE_LIMITED`，`:28`）；成功写 Cookie `__Host-api_gateway`（非 secure 环境降级为 `api_gateway_dev`），`Max-Age 28800`，并返回 `csrfToken` | `http.mjs:42-47` |
| GET | `/api/gateway-admin/me` | 当前登录态 | — | `http.mjs:49` |
| POST | `/api/gateway-admin/logout` | 退出 | — | `http.mjs:50` |
| GET | `/api/gateway-admin/config` | 读配置 | 返回 `{revision, providers, names, latestVersion, versionSourceAvailable}`（版本源不可达时 `latestVersion` 为 null） | `http.mjs:51-53` |
| PUT | `/api/gateway-admin/config` | 改上游 | 必须带 `revision`（乐观锁）；写入前逐个校验上游 URL | `http.mjs:55` |
| POST | `/api/gateway-admin/rollback` | 回滚 | 必须带 `revision`；从 `history` 取上一版 | `http.mjs:56` |
| POST | `/api/gateway-admin/probe` | 上游探活 | `provider` + `channel` + `baseUrl` | `http.mjs:57` |

安全细节：`origin` 必须是 https、无路径/查询/凭据（`http.mjs:17`，否则启动即抛错）；非 GET/HEAD/OPTIONS 必须 `Origin === API_GATEWAY_PUBLIC_ORIGIN`，否则 `ADMIN_ORIGIN_INVALID` 403（`:21`）；body 上限 65,536 字节且必须是 JSON 对象（`:23`）；管理台静态资源带严格 CSP + `no-store` + `nosniff` + `no-referrer`（`:38`）；未注册路径一律 404（`:40`、`:58`）；服务超时 `requestTimeout 30000 / headersTimeout 15000 / keepAliveTimeout 5000`（`:61`）。

### 代理前缀（`server/src/gateway/proxy.mjs`，125 行）

路由正则 `^/api/gateway/([a-z][a-z0-9-]{0,40})/([a-z][a-z0-9-]{0,20})(/.*)?$` → `provider / channel / path`（`proxy.mjs:35`）。**这不是通用代理**，四道闸门：

1. **版本闸门**：`x-loli-version` 头或 `_loli_version` 查询参数，两者不一致 → `CLIENT_VERSION_INVALID`；版本低于线上最新 → 426 `CLIENT_VERSION_TOO_LOW`（`proxy.mjs:38-39`、`version.mjs:34`）。
2. **provider 闸门**：未配置 → 404；`enabled:false` → 503 `PROVIDER_DISABLED`（`proxy.mjs:58-59`）。
3. **白名单闸门**：每个 provider/channel 只有 `providers.mjs:13-21` 里的正则路径能过。
4. **目标闸门**：上游必须是公网 IP、无凭据/查询/片段、路径不含 `%`/`//`/`..`，DNS 解析后钉死一个 IPv4（防 rebinding）（`targets.mjs:7-58`）；上游 3xx 一律 502 `UPSTREAM_REDIRECT_BLOCKED`，不允许被当成开放重定向（`proxy.mjs:75`）。

限额：并发 64（超限 503 `GATEWAY_BUSY`）、请求体 2MB、响应体 16MB、单次超时 20s、WS `maxPayload` 1MB（`proxy.mjs:52-53`）。Cookie 卫生：转发前剥掉 `__Host-api_gateway`、`__Host-calculator_support`、`api_gateway_dev`、`calculator_support_dev` 四个管理/反馈 Cookie（`:27-30`），上游 `set-cookie` 同样过滤（`:80`）。

**特殊通道** `GET /api/gateway/<provider>/version-check`：不转发上游，直接返回 `{ok:true, latestVersion}`，供客户端探活（`proxy.mjs:60`；客户端调用点 `ui/src/res/api-gateway-client.js:70-83`）。

**WebSocket**：`noServer` + `upgrade` 双工转发，握手超时 8s（`proxy.mjs:97-123`；入口 `http.mjs:61`→`proxy.upgrade`）。目前只有 `chaty/ws` 用（`providers.mjs:4-12` 里 `chaty.ws = ws://loli.tesbin.top:66/`）。

### 上游 provider 一览（`server/src/gateway/providers.mjs`，36 行）

| provider | 中文名 | 通道与默认上游 | 客户端页面 |
|---|---|---|---|
| `netease` | 网易云 | `http` → `http://103.236.75.12:45678/` | `pages/apps/wyyyy.vue`、`pages/apps/wyyyy/netease.js` |
| `qqmusic` | QQ 音乐 | `http` → `http://183.66.27.21:10024/`（路径 `/music/*`） | `pages/apps/music.vue` |
| `novel` | 番茄小说 | `http` → 同一台 `183.66.27.21:10024/`（路径 `/novel/*`） | `pages/apps/novel.vue` |
| `bilibili` | 哔哩哔哩 | `http` → `183.66.27.21:10024/`；`api` → `https://api.bilibili.com/`；`passport` → `https://passport.bilibili.com/`；`comments` → `https://comment.bilibili.com/` | `pages/apps/bilis.vue` |
| `chaty` | Chaty | `http` → `183.66.27.21:10024/`；`ws` → `ws://loli.tesbin.top:66/` | `pages/apps/chaty.vue`、`api-gateway-client.js:20` |
| `account-auth` | 第三方账号认证 | 通道名是 **`http`**（不是 `https`），上游值才是 `https://auth.loliyo.cc/` | `providers.mjs:10`（`upstreams:{http:'https://auth.loliyo.cc/'}`）、`providers.mjs:19`（规则键也是 `http`）；客户端 `res/base.js:99`、`:154-155`、`api-gateway-client.js:7-9`（允许列表无 https 通道） |
| `comic` | 漫画（未接入） | `enabled:false`，`upstreams.http: ''` | `comic.vue` 直连明文地址，**不经过网关** |

依据：`providers.mjs:3`（名称表）、`:4-12`（默认上游）、`:13-21`（各 provider 路径白名单）。**四个 provider 共用同一个 `183.66.27.21:10024` 上游进程** `[observed]`——那台机器挂了，B站/QQ音乐/小说/Chaty 会一起挂 `[inferred]`。

`novel` 通道还做了旧路径兼容重写（`providers.mjs:27-32`）：`/api/search`→`/novel/search`；`/novel/recommend`→`/novel/rank`（丢掉 `count`、`wts`）；`/api/catalog`→`/novel/directory/{book_id}`（`book_id` 必须纯数字，否则 `NOVEL_ID_INVALID`）；`/api/content`→`/novel/chapter/{item_id}`。这正是前端 `novel.vue:901-1207` 那些旧路径仍能工作的原因。

### 探活（`server/src/gateway/probe.mjs`，41 行）

每个 provider/channel 有固定只读样例：`netease GET /search`、`qqmusic GET /music/hot`、`novel GET /novel/search`、`bilibili GET /bili/hot` + `/x/web-interface/nav` + passport 二维码、`chaty GET /avatar` + `ws /`、`account-auth POST /api/get`（`probe.mjs:8`）；`comic` 样例为 `null` → 409 `PROBE_UNSUPPORTED`。返回 `transportOk`/`businessOk`/`httpStatus`，注释明确"不代表登录、播放或完整业务验收"。

---

## 数据与存储

**存储本体是一个 JSON 状态文件，没有任何数据库、缓存或消息队列** `[observed]`。

| 落盘物 | 位置 | 结构 / 保护 | 证据 |
|---|---|---|---|
| 上游配置 | `$API_GATEWAY_DATA_DIR/upstreams.json` | `{schemaVersion:1, revision, providers, history(最多 5 版)}`；保存用 `revision` 乐观锁（冲突 409 `CONFIG_CONFLICT`）；写入前逐条校验（DNS+公网）；`tmp + fsync + rename` 原子写，权限 `0o600`；`rollback(revision)` 取 `history.at(-1)` 再走一次 save | `registry.mjs:38-54` |
| 管理会话 | `$API_GATEWAY_DATA_DIR/admin-sessions.json` | `authSessions[随机键] = {tokenHash, csrfHash, createdAt, expiresAt}`，TTL 8 小时；哈希是 `HMAC-SHA256(SESSION_SECRET)`，明文 token 不落盘；每小时清理过期项 | `auth-service.mjs:15-25`、`index.mjs:25` |
| 进程内缓存 | 内存 | 版本源缓存 60s、最长容忍 300s；超期直接 503（不静默放行） | `version.mjs` cacheMs/maxAgeMs、`VERSION_SOURCE_UNAVAILABLE` |
| 目录权限 | `$API_GATEWAY_DATA_DIR` | `umask 0o077` + `mkdir 0o700`；systemd 只给 `/opt/bixia-api-gateway/data` 写权限 | `index.mjs:19-22`、`.service` 的 `ReadWritePaths` |

**继承来的多余代码（重要）** `[observed]`：

- `server/src/device-service.mjs`（16,556 B）：网关里只用它的 `DeviceServiceError` 类（`server/src/gateway/http.mjs:6`、`server/src/auth-service.mjs:3`）——该类在 `auth-service.mjs:14`/`:21-22` 被抛出、在 `gateway/http.mjs:59` 被捕获并映射成 `{status, error:{code,message}}`；而 `DeviceService` 本体（`:75` 起，`registerIdentity/issueDeviceToken/issuePurchaseToken/setStatus/bindWorker` 等）在整个 `services/api-gateway/server/src` 里**没有任何 `new DeviceService` 实例化点** `[observed]`。
- `server/src/state-store.mjs`：`EMPTY_STATE` schemaVersion 3 里带 `devices/tokens/workers/instances/jobs/releases/users/paymentOrders/paymentEvents/authSessions/subscriptions/paymentProducts/accounts/accountSessions/qqSwitches/siteAccounts/securityEvents/adminEvents/offlineMessages/messageLog` 等一大堆键，网关实际**只写 `authSessions`**。
- `services/api-gateway/compat/support/`（注意路径：不是 `server/src/compat/support/`；导出器 `scripts/export-loliapp-gateway.mjs:15` 把父仓库 `server/src/support/` 映射到这里）。当前只有 `index.mjs` 与 `http.mjs`，而 `index.mjs:6-8` import `./payment.mjs`、`./service.mjs`、`./http.mjs`，`http.mjs` import `./attachments.mjs` —— 后三个在产物里缺失。
  - **根因已查明（不是漏提交）**：父仓库 `server/src/support/` 里 5 个文件都在（`attachments.mjs` 7,087B / `http.mjs` 13,888B / `index.mjs` 5,184B / `payment.mjs` 4,611B / `service.mjs` 11,825B），但导出器 `scripts/export-loliapp-gateway.mjs:12` 的 `sources` 数组**只列了 `server/src/support/http.mjs` 与 `server/src/support/index.mjs` 两个**，所以导出产物缺另外三个。修法：在 `sources` 里补三行再重新导出 `node scripts/export-loliapp-gateway.mjs --target loli`。[observed]
  - 因此按当前产物直接部署，`node` 会在 ESM import 阶段失败；它默认端口 `10003`，而 nginx 把反馈站反代到 `127.0.0.1:10004`（`calculator-support.gateway.conf:19`）→ 线上应是用 `CALCULATOR_SUPPORT_PORT=10004` 覆盖 `[inferred]`。

---

## 与客户端的关系

**客户端唯一的网关地址**写死在 `ui/src/res/api-gateway-client.js:2`：`API_GATEWAY_ORIGIN = 'https://luoli.tesbin.top:10003'`（另有 `ui/src/res/calculator-support.js:2` 复用同一 origin 走反馈接口）。

链路：`res/base.js` 用 `gatewayBase(provider)` 派生各页基址（`ui/src/res/base.js:163-181`：`BILI_API_URL`/`FANQIE_API_URL`/`MUSIC_API_URL`/`CHATY_API_URL`/`CHATY_WS_URL`，`account-auth` 在 `:99`）→ 页面直接用 `<baseUrl><业务路径>` 发请求（`Fetch.fetch`）→ `wrapGatewayFetch` 给每个请求加 `x-loli-version`（`api-gateway-client.js:58-69`）→ **只有 426 会被处理**：`inspectGatewayResponse`（`:37-50`）先判 `status !== 426` 就原样返回，401 完全不拦；且 426 里还要求 `payload.error.code === 'CLIENT_VERSION_TOO_LOW'`（`:43`）才继续。命中后只调 `notify`/`warning` 弹出提示（`:46`、`openGatewayWarning` `:90`），**跳设置页是另一个动作**：用户点按钮走 `checkGatewayUpdate`（`:92`）才 `$falcon.navTo('tools_settings',{activeNav:3,from:'gateway_warning'})`。

| 客户端页面 | provider | 走不走网关 |
|---|---|---|
| `pages/apps/bilis.vue` | `bilibili`（http/api/passport/comments） | 走；直连官方域名的调用在运行时被 `rewriteGatewayUrl` 改写成网关地址（`api-gateway-client.js:22-33`） |
| `pages/apps/music.vue` | `qqmusic` | 走（含把 `https://api.loliyc.com/music/cookie/refresh` 兜回网关，`music.vue:1219`） |
| `pages/apps/novel.vue` | `novel` | 走（旧路径由网关 `providers.mjs:27-32` 重写） |
| `pages/apps/wyyyy.vue` + `pages/apps/wyyyy/netease.js` + `res/music.js` | `netease` | 走 |
| `pages/apps/chaty.vue` | `chaty`（含 WS `wss://…/api/gateway/chaty/ws/`） | 走 |
| `res/base.js` 的登录接口 | `account-auth` | 走 |
| `pages/apps/comic.vue` | `comic` | **不走**：直连 `http://183.66.27.21:10024`，因为网关里 `comic` 默认停用（`providers.mjs:11`） |
| `pages/apps/foods.vue` | — | **不走**：走另一套自建中转 `http://loli.tesbin.top:64` |
| `pages/apps/douyins.vue` | — | **不走**：用户自填 `apiBase` |
| `pages/apps/shop.vue` 的商店列表 | — | **不走**：静态件 `https://sq.kashic.cn/p/loliapp/files/shops.json`（`base.js:158`） |
| `pages/index/desktop.vue` 的更新检查 | — | **不走**：但走的是**契约区** `https://sq.kashic.cn/p/loliapp/version4.json`（`base.js:159`），**不是** `/files/*`——`/files/*` 只放静态件（AMR、shops.json 等），拼错即 404 |

版本闸门的上游：`GET https://sq.kashic.cn/loliapp/latest.json`，要求 `draft === false`、`prerelease === false`、`tag_name` 为字符串，版本格式 `^\d+\.\d+\.\d+(\.\d+)?$`（`version.mjs` 第 4、11、23 行）。

---

## 修改风险点

1. **这是生成物，手改无效。** 文件头 `GENERATED FILE: DO NOT EDIT MANUALLY`、`README.md:3`、`source-index.json` 的哈希清单三者一致。正确做法分两种：**改业务逻辑 → 改父仓库的输入源码**（`server/src/gateway/**`、`server/public/gateway/**`、`server/src/{auth-service,device-service,state-store,state-journal,state-changes}.mjs`、`server/src/support/**`、`deploy/api-gateway/**`，清单见 `scripts/export-loliapp-gateway.mjs:12`），然后 `node scripts/export-loliapp-gateway.mjs --target loli` 重新导出；**只有要调整导出范围时**才改 `sources` 白名单。直接改 `services/api-gateway/**` 会在下次导出时被覆盖，且 `--check` 的哈希比对会失配 `[observed]`（依据文件头 + `source-index.json` + README 三处自述）。
2. **加一个业务端点要先过白名单。** 前端新路径若不在 `providers.mjs:13-21` 的正则里，表现为 404/403 而不是"没实现"——最容易误判成上游故障。
3. **`comic` 是半成品占位**：`enabled:false` + 空上游（`providers.mjs:11`），管理台把它的 checkbox 强制 disabled 并写"暂无兼容上游，本次暂缓，不计作已实现"（`server/public/gateway/app.js:15-17`）。任何"漫画已接入网关"的说法都不成立。
4. **版本闸门能锁死旧客户端**：`version.mjs` 里低于最新 → 426；版本源不可达/超期 → 503（**故意不静默放行**）。`latest.json` 一旦发布错误版本号，全量走网关的功能同时不可用。
5. **配置错一次可以回滚，但只有 5 版**：`history` 上限 5（`registry.mjs`），PUT 需要 `revision`（409 保护并发），保存前会做 DNS + 公网校验——因此**不能用内网/回环/带凭据的地址做上游**（`targets.mjs:7-30`）。
6. **共用上游是单点**：`qqmusic`/`novel`/`bilibili.http`/`chaty.http` 四个指向同一个 `183.66.27.21:10024`（`providers.mjs:6-9`），而这些都是 **http 明文**；`chaty.ws` 也是 `ws://loli.tesbin.top:66/`。**`netease` 不在这台机器上**——它单独指向 `http://103.236.75.12:45678/`（`providers.mjs:5`），所以那台挂了是「B站/QQ音乐/小说/Chaty 一起挂」，网易云仍活。链路安全靠"服务不暴露 + 只允许白名单路径"而非传输加密（`README.md:27` 自述）。
7. **别把管理台链路弄脏**：Cookie 名 `__Host-` 前缀依赖 secure + path=/；nginx 已用 `error_log /dev/null crit` 与自定义日志格式去 query string（`calculator-support.gateway.conf:5`、`:88`），改动时不要恢复默认 access/error 日志，否则会把 WS token/管理会话写进日志。
8. **继承代码是噪音也是风险面**：`device-service.mjs`、`state-store.mjs` 里支付/设备/发卡相关字段（`paymentOrders`、`paymentEvents`、`subscriptions`…）网关并不使用，但会被 `StateStore` 一起读写 `admin-sessions.json`；删除前要确认契约测试与反馈站不依赖（`[unknown]`，见下）。
9. **改完必须重启进程**：配置在启动时装配进内存（`index.mjs:19-29`），`gateway.env` 变更需 `systemctl restart calculator-api-gateway`；`Restart=on-failure` 只兜崩溃，不兜配置热更新。

---

## 未确认的问题

- `source-index.json` 的哈希是否有 CI/脚本在导出后校验（`scripts/export-loliapp-gateway.mjs` 在父仓库、本次未读其实现）`[unknown]`。
- `device-service.mjs` / `state-store.mjs` 里未被网关调用的支付、设备、发卡代码，是否被既有反馈站（10004 那个进程）直接复用；能否安全裁剪 `[unknown]`。
- `compat/support/` 到底该怎么部署：`index.mjs` 依赖仓库里不存在的 `payment.mjs`/`service.mjs`，说明它是"放回原工程"的片段；线上 10004 是否真的跑这份代码，从本仓库无法证实 `[unknown]`。
- 反馈站（10004）与网关（10005）是否同机 `[unknown]`；两个 server 段都显式声明了同一张证书 `/etc/letsencrypt/live/luoli.tesbin.top/`（`calculator-support.gateway.conf:10-11`、`:34-35`），故 `:10002` 与 `:10003` 是同一张证书复用 `[observed]`。
- 管理台页面本体 `server/public/gateway/index.html` 与样式未逐个读完，仅核对了 `app.js`（34 行）的调用约定 `[unknown]`。
- `account-auth` 通道的上游 `https://auth.loliyo.cc/` 与客户端 `api.loliyc.com` / `auth.loliyc.com` 的对应关系靠 `rewriteGatewayUrl` 推断（`api-gateway-client.js:22-33`），网关侧无注释 `[inferred]`。
- 登录限流表上限 20,000 条（`http.mjs:28`）：表满后**新 IP 也会被判 429**，直到旧条目过期（60s）；正常运维不会触顶，但这是不是预期的降级行为 `[unknown]`。`X-Real-IP` 只在直连 peer 是本机回环且值合法时才采信（`:24-29`），nginx 侧是否始终传该头未核实 `[unknown]`。
