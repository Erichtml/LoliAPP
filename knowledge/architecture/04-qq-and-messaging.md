# 04 笔上QQ 与消息链路

> 这份文档回答一个问题：**「笔上QQ」（`qqbot` 子系统）在计算器里是什么、消息从哪来到哪去、账号登录态落在哪、改哪个文件才有效、改哪里最容易连带坏掉。**
> 只读盘点，未修改任何源码、未跑构建、未执行 git；所有路径相对仓库根 `loli/`。证据标签：`[observed]` 直接读到 / `[inferred]` 由多处证据推断 / `[unknown]` 读不到或未核实。
> 涉及凭证时**只写键名与字段名，不抄任何实际值**（本文档不含任何 token / cookie / session 值）。

---

## 1. 一句话职责

**笔上QQ 是一个跑在词典笔上的 OneBot v11 / NapCat QQ 客户端**：设备连自家控制面（默认 `https://qq.tesbin.top:10002`，`ui/src/res/qq-account.js:11`），服务端把 NapCat 的 OneBot 事件以 JSON 帧推下来，前端负责会话列表、消息窗口、图片/视频/文件、群成员、好友申请、QQ 空间发动态、换号与会员购买。它**不含**四则运算，与「计算器」这个产品名无关，是同一 App 里的一个大型子应用 `[observed]`。

与两个易混文件的关系：

| 文件 | 是什么 | 谁在用 | 结论 |
|---|---|---|---|
| `ui/src/pages/apps/qqbot.vue`（4454 行 / 225,097 B） | **笔上QQ 主聊天页**（真身） | `ui/src/app.json:21` 注册为 `apps_qqbot`，由 `ui/src/pages/index/index.vue:135`（代码 `1981`）导航进入 | 当前线上版本 `[observed]` |
| `ui/src/res/qqbot.js`（6824 行 / 319,174 B） | 主聊天页的**逻辑主体**：`qqbotMixin`（`:988`）+ `qqBgMixin`（`:5794`）+ 一组 OneBot 归一化纯函数（`:479-987`） | `qqbot.vue:897-909` 只 import 了 mixin 与 8 个纯函数；`desktop.vue:414`、`safemod.vue:184` import `qqBgMixin` | 与 qqbot.vue 是「页面壳 + mixin」关系，**不是两套实现** `[observed]` |
| `ui/src/pages/apps/qqbot_new.vue`（54,139 B） | 一次**未被接线的重写尝试**：自己写模板、自己带 `chatList`/`wsConnected`/`refreshData`，不 import `qqbot.js` | **`ui/src/app.json` 里没有任何路由指向它**（全文搜 `qqbot_new` 无命中；`:17` 只有 `apps_chaty`） | 死代码（但仍在 overlay 里，见 §6）`[observed]` |
| `ui/src/res/chaty.js`（4508 行 / 183,433 B）+ `ui/src/pages/apps/chaty.vue` | **另一个产品**：「Chaty / 水群」，路由 `apps_chaty`（`ui/src/app.json:17`） | `chaty.js` 里 `chatyMixin`（`:662`）与 `chatyBgMixin`（`:2518`） | 与笔上QQ **同层级并列、互为兄弟**，不是新旧两套 `[observed]` |

**关键分野**：Chaty 走原生 `Chaty` 模块（`ui/src/res/chaty.js:3297` → `actualM.Chaty.start`，底层是 `jsapi/src/Chaty/Chaty.cpp` 的 RC4 加密 transport 引擎），协议与服务器都不同（`CHATY_WS_URL`，`ui/src/res/base.js:125`）；笔上QQ **完全不用** `Chaty` 原生模块，它直接在 JS 里 `new Fetch.WebSocket(...)` 说明文 OneBot JSON（`ui/src/res/qqbot.js:2258`）`[observed]`。两者只共享 `res/base.js` 的通用工具（`openKeyboard`、桌面通知）和桌面后台壳（§4.4）`[inferred]`。

---

## 2. 入口与页面结构

### 2.1 九个注册路由

`ui/src/app.json` 的 `pages` 是「键=路由名，值=相对 `ui/src/` 的路径」对象（共 39 个页面）。qqbot 相关 9 条：

| 路由 | 文件 | 行 | 作用 `[observed]` |
|---|---|---|---|
| `apps_qqbot` | `pages/apps/qqbot.vue` | `app.json:21` | 主聊天页（会话 + 消息 + 全部弹层） |
| `apps_qqbot_entry` | `pages/apps/qqbot/entry.vue`（42,504 B） | `:23` | **准入闸门**：设备登记、账号状态判定、按状态分流到 mode/deploy/shop/signup/主页面（`ENTRY_STATES` 十态，`ui/src/res/qq-account.js:23-34`；标题「笔上 QQ」，`entry.vue:4`） |
| `apps_qqbot_panel` | `pages/apps/qqbot/panel.vue`（18,853 B） | `:22` | 账号与服务器面板（标题「笔上 QQ 账号」，带 tabs；主页面 `openRelayPanel` → `$falcon.navTo('apps_qqbot_panel')`，`qqbot.vue:1989-1994`） |
| `apps_qqbot_shop` | `pages/apps/qqbot/shop.vue`（20,811 B） | `:24` | 购买 / 续费会员（标题原文如此，`shop.vue:4`） |
| `apps_qqbot_deploy` | `pages/apps/qqbot/deploy.vue`（19,630 B） | `:25` | 部署运行环境 + 扫码登录（「准备 QQ 运行环境」，`deploy.vue:4`，含 `qr-card`） |
| `apps_qqbot_mode` | `pages/apps/qqbot/mode.vue`（6,789 B） | `:26` | 选接入方式：官方 / 自有 NapCat（「选择接入方式」，`mode.vue:4`），写 `ob_mode_choice`（`ui/src/res/qq-account.js:339-342`） |
| `apps_qqbot_custom` | `pages/apps/qqbot/custom.vue`（22,240 B） | `:27` | 自有 NapCat 接入配置（「自有 NapCat」，`custom.vue:4`），校验 `ws://`/`wss://` 端点（`ui/src/res/qq-custom-direct.js:4-9`） |
| `apps_qqbot_signup` | `pages/apps/qqbot/signup.vue`（10,479 B） | `:38` | 设置本站账号密码（「设置账号密码」，`signup.vue:4`） |
| `apps_qqbot_switch` | `pages/apps/qqbot/switch.vue`（23,591 B） | `:39` | **换号**（「更换 QQ」，`switch.vue:3`），页首红字明示「不可逆删除」（`switch.vue:5`） |

> 注意：任务描述里说「8 个 qqbot 路由」，实际是 **8 个子页面 + 主页面 = 9 条**；`pages/apps/qqbot/` 目录下正好 8 个 `.vue` `[observed]`。

### 2.2 `qqbot.vue` 的分区结构

模板只占 1-894 行（`<script>` 从 `:896` 起），顶层只有两个 `<div>`：`:2` 的 `.app` 与 `:129` 的 `.chat-zone`。实际分区靠注释锚定：

| 区域 | 行 | 说明 `[observed]` |
|---|---|---|
| 启动罩子 | `:3` | 已**永久禁用**（`showCover: false`，`ui/src/res/qqbot.js:1014-1016` 注释：它占一个全屏原生层名额，疑似导致第 3 个悬浮视图不绘制） |
| 左侧竖列导航 rail | `:9` | 常驻；`sideCollapsed` 默认展开（`qqbot.js:1011-1014`，默认收起会因 500 ms 后读存储失败而永远收起） |
| 顶部搜索栏 | `:37-39` | 点击 → `openSearchKeyboard`（`qqbot.vue:1896`）→ 原生键盘页；**不是 `<input>`** |
| 未读全屏进度 | `:130` | 「正在获取未读消息，共 X 条，已获取 Y 条」 |
| 未读分界线 | `:164` | 文案由 `unreadDividerText` 计算（`qqbot.vue:1049-1052`） |
| notice 灰条 | `:171` | 戳一戳 / 撤回 / 进出群 / 禁言（`qqNoticeToTip`，`ui/src/res/qqbot.js:643`） |
| 消息列表 | `:179-283` | 单条消息 `:179` 起；撤回角标 `:204`；图片失败重下按钮 `:218-229`；视频首帧 `:261`；底部 spacer `:278`；锚点 `:282`；`</scroller>` `:283` |
| 底部 fab 区（**发送区**） | `:284-318` | 待发图片 `pendingImages` `:285-295`；会话胶囊 `chat-info-capsule` `:297`；表情 `:306`；相册 `:309`；**发送按钮 `:312` → `handleSendClick`（`qqbot.vue:3485`）** |
| 空态 | `:321-328` | 「OneBot IM / 请先连接 WebSocket 服务」 |
| 消息长按菜单 | `:331-346` | `messageContextMenu` |
| 全局设置弹窗 | `:347-352` | `settingsTab`（`account` 等） |
| QQ 空间发动态 | `:353-432` | 阶段 5，NapCat 侧标 `worker_required` |
| 会话设置 | `:433-530` | |
| 群成员列表 / 成员卡片 / 拍一拍 | `:531` / `:571` / `:583` | |
| 加好友 / 加群 | `:617-638` | |
| 表情选择器 | `:639-688` | `memePickerTab`、`QQ_CLASSIC_FACE_PICKS` |
| 引用全文 / 转发记录 | `:689-703` / `:704-786` | |
| 全屏图片查看器 | `:787-841` | |
| 个人资料 / 好友申请 | `:842-863` / `:864-891` | |

**弹层是单槽位复用**：原生层最多同时渲染约 2 个全屏悬浮视图，所以所有卡片共用 `activeModal`（`qqbot.vue:1031-1041`），优先级 `member > memberList > reply > forward > chatSettings > add > meme > settings`。**新增任何弹层都必须加进这个 computed，否则不会显示** `[observed]`。

**设备没有软键盘**：全模板搜不到 `<input>`/`<textarea>`，一切文本输入走原生键盘页——`callKeyboard`（`ui/src/res/qqbot.js:2118-2119`）→ `openKeyboard()`（`ui/src/res/base.js:203`）返回 Promise。这是「笔」这个形态的硬约束，任何「给输入框加个 v-model」的改法在这台设备上无效 `[observed]`。

### 2.3 生命周期（改初始化必看）

| 钩子 | 行 | 做的事 `[observed]` |
|---|---|---|
| `mounted` | `qqbot.vue:1152-1228` | `require('bridge')` `:1169` → `initQQBridge(M)` `:1171` → **没有 `$qqDbase` 就 `navTo('apps_qqbot_entry')` 并 return** `:1172` → `loadHostModules(self)` `:1174` → 读缓存身份 `:1182` → `applyOwnServerConnection()` `:1196` → 按 `backgroundMode` 二选一：`_startBgSync()`（订后台事件）或 `connectWS()`/`bootstrapOwnConnection()` `:1198-1201` |
| `onShow` | `qqbot.vue:1261-1283` | 兜底拆罩子；**换号回退后 Falcon 复用页面实例不再走 `mounted`，必须在这里 `resumeQQBridgeAfterSwitch()` 重建运行时** `:1269`；桌面往返后补一次回底 `:1279-1282` |
| `onHide` | `qqbot.vue:1256-1260` | `flushPendingChatWrites()` + `flushQQDiag()` |
| `beforeDestroy` | `qqbot.vue:1229-1253` | 停清扫/轮询/录音/保存句柄/转发请求；`releaseChatResources()` `:1250`；诊断落盘 `:1252` |
| `qqbotMixin.beforeDestroy` | `ui/src/res/qqbot.js:1188-1199` | `removeRuntimeLifecycle` + 断连 |
| `qqBgMixin.beforeDestroy` | `ui/src/res/qqbot.js:5824-5831` | `stopQQBackground()` + 解绑 `qqbot_bg_command` |

---

## 3. 账号与登录态

### 3.1 存储键（只列键名，无值）

| 键 | 定义处 | 内容语义 |
|---|---|---|
| `ob_account_session` | `ui/src/res/qq-account.js:17` | 账号会话：`qqUin` / `nickname` / `accountId` / `sessionToken` / `deviceId` / `baseUrl` / `updatedAt`（归一化见 `:191-199`） |
| `ob_device_token` | `:19` | 设备令牌（**凭证，禁止回显**） |
| `ob_qqbot_device_identity` | `:16` | 设备身份：`instanceId`、`mac`、串号来源等（`qqbot.js:2521-2523`、`:1209` hydrate 列表） |
| `ob_ws_config` | `:18` | 连接配置：`baseUrl` / `instanceId` / `deviceToken` / `selfId` / `direct` / `verifiedQq`（写 `writeConnectionConfig` `:553-562`，读 `:563-577`） |
| `ob_qqbot_server_base` | `:15` | 自定义控制面基址覆盖（默认值见 `:11`） |
| `ob_mode_choice` / `ob_custom_channel` | `:339` / `:344` | 接入方式选择（`official` / `custom`）与自有通道配置 |
| `ob_db_init` | `qqbot.js:1404-1406` | 库初始化标记 + `QQBOT_MESSAGE_SCHEMA_VERSION` |
| `ob_qq_runtime_diag` | `qqbot.js:1337`、`:1341` | 运行时绑定/初始化失败码（`QQ_RUNTIME_BINDING_UNAVAILABLE` 等） |

设备身份与令牌**同时写两处**：Falcon KV 与原生 Dbase（`/userdisk/loli/datas`），注释明确写了「清一次 Falcon 存储就变成新设备」的真机事故复盘（`ui/src/res/qq-account.js:1228-1229`）；另有身份文件 `/userdisk/loli/qqbot-identity.json`（`:628`，读写 `:637`/`:646`，备份 `:667`）`[observed]`。

### 3.2 核心 API（`ui/src/res/qq-account.js`，1504 行）

| 函数 | 行 | 用途 |
|---|---|---|
| `readStored` / `writeStored` / `flushStored` | `:104` / `:119` / `:126` | **所有 `ob_*` 读写必须走这三个**——宿主存储对同键有时返回数组对象、有时返回原始 JSON 字符串，读错形态再写回会把整段聊天记录冲掉（`qqbot.js:15-17` 记录了「144 条 → 3 条」事故） |
| `readAccountSession(dbase[, nativeStore])` | `:182-200` | 归一化会话；第二参可传原生 Dbase 给「不能等 hydrate」的入口页 |
| `writeAccountSession(dbase, patch)` | `:207-211` | 合并 patch 并盖 `updatedAt` |
| `clearAccountSession` / `clearLocalQqSession` | `:213` / `:215-217` | 后者一次清 4 个键：`ACCOUNT_SESSION_KEY`、`DEVICE_IDENTITY_KEY`、`DEVICE_TOKEN_KEY`、`WS_CONFIG_KEY` |
| `loadHostModules(externalBridge)` | `:1114-1235` | **原生模块解析中枢**（详见 §5） |
| `resolveDeviceIdentity` / `readHardwareSerial` | `:677` / `:1265` | 稳定设备主键链 |
| `ensureDeviceRegistered` / `healDeviceCredential` | `:440` / `:517` | 设备登记与凭证自愈 |
| `createAccountClient({fetchModule, baseUrl, token, deviceToken, onCredentialStale})` | `:1402` | 控制面 HTTP 客户端；`isCredentialStale` `:1392` 判定 401 类失效 |
| `decideDeviceEntry` / `decideModeRoute` / `decideCustomStep` | `:377` / `:351` / `:359` | 准入状态机纯函数（入口页用） |
| `confirmWith(modal, opts, onConfirm)` | `:222-260` | 二次确认，**失败关闭**：拿不到宿主弹窗就不执行（`opts.fallback:'run'` 才直放行），销毁性操作必须用它 |
| `buildDeviceWsUrl` / `buildInstanceWsUrl` / `toWebSocketOrigin` | `:144` / `:152` / `:139` | WS 地址拼装 |

### 3.3 「多账号」的真相：没有多账号

- 产品已回到**「一台设备 = 一个 QQ」**：账号命名空间（`ob_accounts` / `ob_account_current`、`acct_<qq>_` 前缀隔离、按账号切换）**已整个删除**；现存带前缀的历史键靠**读时回迁**合并回裸键（`ui/src/res/qq-legacy-merge.js:3-11`，`LEGACY_ACCOUNT_KEY_PREFIX='acct_'` `:38`，`readStoreWithLegacy` `:137`）。原因写得很清楚：宿主 Dbase 没有 `keys()`，枚举不出前缀键，无法在启动时一次性遍历搬迁（`:10-11`）`[observed]`。
- 「切换账号」= **换号**（`apps_qqbot_switch`），而且是**不可逆**的：页面红字写明会删除旧 QQ 的登录数据、消息、归档、缓存与独占媒体，只保留设备身份/会员/订单（`ui/src/pages/apps/qqbot/switch.vue:5`）。流程由服务端 `POST /api/v1/account/qq-switch`（`ui/src/res/qq-switch.js:3`，`QqSwitchClient` `:20`）+ 本地清理 `prepareQqLocalCleanup`（`ui/src/res/qq-switch-storage.js:174`）两段组成 `[observed]`。
- 但**存储层仍是分 scope 的**：`makeQqScopeId({accountId, qqUin, instanceId})`（`ui/src/res/qq-storage-scope.js:16`）→ 物理键前缀 `qq_scope_`（`:37`）+ FNV-1a 16 位摘要，且**物理键长上限 180 字节**（`MAX_QQ_PHYSICAL_KEY`，`:39`；`:28` 记录了「一个逻辑键 = 一个文件名，文件系统拒绝 > 255 字节」的真机事故）。哪些键进 scope 由 `CHAT_KEYS` 白名单 + 正则决定（`:2-13`：`ob_msg_*`、`ob_msgarc_*`、`ob_read_*`、`ob_group_members_*`），**设置与设备凭证不进 scope** `[observed]`。

### 3.4 登录凭证怎么走的（只讲链路）

`readAccountSession` 取出 `sessionToken` → `resolveWsCredential`（`qq-account.js:546`）→ 拼进 WS URL 的 `access_token=` 查询参数（`qqbot.js:2248`）→ 原生 `Fetch.WebSocket`。凭证失效由 `isCredentialStale`（`:1392`）+ `createAccountClient(..., onCredentialStale)` 回调处置。**文档/日志/报错一律不得打印这些值**；诊断走 `sanitizeDiagValue`（`ui/src/res/qq-diag.js:64`）脱敏 `[inferred]`。

---

## 4. 消息链路

### 4.1 传输层：原生 WebSocket，不是浏览器 WebSocket

- 连接创建：`this.ws = new this.$qqFetch.WebSocket(url, [], { verifySSL: Boolean(this._directGate) })`（`ui/src/res/qqbot.js:2258`）。`$qqFetch.WebSocket` 由 `loadHostModules` 从原生 `Fetch` 模块上取出（`qq-account.js:1167-1184`，构造函数**必须能 `new`**，所以要 `pickRaw` 拿原引用而不能把函数模块实例化）。
- URL 三个必带参数：`access_token=`（`:2248`）、`sync=1`（告诉服务端本设备用 messageLog 游标补拉，`:2249-2250`）、`ack=1`（`ensureRelayAckParam`，`:2247`）。
- 10 秒连接超时（`:2264-2272`），超时后 `disconnectWS(false)` + `scheduleWSReconnect()`。
- **事件接收双通道**：新固件用推送 `socket.setEventCallback(fn)`（`:2284-2289`）；旧版 `libjsapi_bridge.so` 没有该方法就退回 80 ms 轮询 `_resetWsLoop(80)`（`:2283`、`:2292`、`:2308-2316`）。轮询里靠 `getReadyState()` 判连通（`:2302-2304`），不依赖 open/close 事件顺序 `[observed]`。

### 4.2 协议与分发

一帧 JSON = 一条 OneBot v11 事件或一条 `_relay_*` 回执。分发点 `ui/src/res/qqbot.js:2797-2810`：

| `post_type` / `type` | 处理函数 | 行 |
|---|---|---|
| `message_sync_batch` | `handleMessageSyncBatch`（游标批量补拉） | `:2722` |
| `message_batch` | `handleMessageBatch`（内部 `appendNewMessages` `:2765`） | `:2819` |
| `relay` | `handleRelayMessage`（`login_info` / 历史 / `http_proxy` …） | `:2905` |
| `meta_event` | 心跳/生命周期 | `:2800` |
| `message` | `handleIncomingMsg` | `:3917` |
| `notice` | `handleQQNotice` → `qqNoticeToTip`（`:643`） | `:2809` |
| `request` | `handleQQRequest`（好友/入群申请） | `:2810` |

发送侧只有两个口：`wsSend(obj)`（受 `wsConnected` 约束，`:2483-2491`）与 `wsSendRaw(obj)`（不受约束，`device_ready` 帧到达时本地可能还没标记已连接但链路已可用，`:2495-2499`）。连上后 `onConnected`（`:2501-2529`）依次发 `get_login_info`（echo `e_login`）、`get_friend_list`（`e_friends`）、`get_group_list`（`e_groups`）、`_relay_push op:list`、`message_sync_request`。**请求-响应靠 `echo` 字符串匹配** `[observed]`。

### 4.3 落库与渲染

单条消息入口 `handleIncomingMsg`（`:3917-3984`）：

1. `processedMsgIds` 去重，超 1000 条裁到 500（`:3921-3926`）。
2. 归一化成 `msgObj`：`{schemaVersion, msgId, senderName, senderId, text, parts, time, isSelf, senderRole, senderTitle, rawMessage, seq, fingerprint}`，其中 `seq = Number(data.bixia_instance_seq)||0`（`:3952`）、`fingerprint = oneBotMessageFingerprint(rawMsg)`（`:3953`）。
3. push 进 `getMessagesArray(chatType, chatId)` → `saveChatMessagesToDB`（`:1904`，内部 `qqPersistChatMessages` `:2017`）→ `touchChat`（`:4175`，更新会话列表最后一条）。
4. 若正是当前会话：刷新 `messages`、`clearUnread`（`:4191`）、`scrollToBottom`。

**存储分三层**（`ui/src/res/qq-message-archive.js:1-12` 顶部注释即规格）：

| 键形态 | 内容 | 上限 |
|---|---|---|
| `ob_msg_<type>_<id>` | **热窗口**，打开会话立刻能渲染 | 最近 200 条（`QQBOT_MSG_HOT_SIZE`，`:12`） |
| `ob_msgarc_<type>_<id>_<page>` | **归档分页**，只追加不丢弃 | 每页 400 条 |
| `ob_msgarc_meta_<type>_<id>` | 归档元数据（已封页数 / 开口页条数） | — |

旧实现每次落盘 `slice(-500)` 会丢历史，三层结构就是为修这个 `[observed]`。

其余相关键：`ob_msg_cursor`（同步游标）、`ob_chat_list`（会话表）、`ob_hidden_chats`、`ob_add_requests`、`ob_read_<type>_<id>`（已读游标，`ui/src/res/qq-unread.js:7-9`）、`ob_group_members_<gid>`、`ob_relay_push_rule`、`ob_bg_state`/`ob_bg_friends`/`ob_bg_groups`（后台壳落盘）、`ob_media_index`/`ob_media_cache`/`ob_media_junk_last`、`ob_sync_diag`/`ob_store_diag`（诊断）、`ob_desktop_messages`（桌面消息卡）、`ob_background_mode`、`qq_scope_manifest_*` / `qq_switch_fence` / `qq_legacy_owner_v2`。

**渲染入口**：模板 `qqbot.vue:179-283` 的消息列表，数据来自 `qqbotMixin.data` 的 `messages` / `messageStore` / `messageWindowSnapshot`（`ui/src/res/qqbot.js:1029-1033`），有界窗口逻辑在 `createMessageWindow`（`ui/src/res/qq-message-window.js:9`），快照复用 `reuseMessageWindowSnapshot`（`:153`）。

### 4.4 后台壳：页面前台不是唯一连接持有者

`qqBgMixin`（`ui/src/res/qqbot.js:5794-6824`）被 **`ui/src/pages/index/desktop.vue:414,436`** 与 **`ui/src/pages/index/safemod.vue:184,204`** 使用：桌面页自己开一条 QQ 连接，前台聊天页则通过 `$falcon` 事件当「遥控器」。开关是 `ob_background_mode`（`qqbot.js:1413-1423`、`:5852`）。

| 事件 | 方向 | 位置 |
|---|---|---|
| `qqbot_bg_command` | 前台 → 后台（`fg_opened` / `fg_closed` / `ws_send` / `disconnect` / `refresh`） | `qqbot.js:1504-1511`（发）、`:5875-5878`（后台收） |
| `qqbot_bg_msg` | 后台 → 前台（推消息） | `qqbot.js:1479`（前台订）、`:1466-1470` |
| `qqbot_bg_state` | 后台 → 前台（连接状态） | `qqbot.js:1480`、`:1472-1476` |

前台 `backgroundMode` 为真时**不开第二条 WS**（否则同 MAC 双会话互相踢，注释见 `jsapi/src/Chaty/Chaty.h:144-148`）；`_startBgSync` 先 `_fullSyncFromDB()` 从 `ob_bg_state` 恢复状态（`:1513-1527`），再订阅事件，再发 `fg_opened` `[observed]`。

### 4.5 各模块职责一览（`ui/src/res/qq-*.js`，21 个文件）

| 模块 | 体量 | 职责（一句话） | 关键导出 |
|---|---|---|---|
| `qq-message-archive.js` | 13,311 B | 热窗口 + 归档分页三层落盘 | `appendNewMessages:194`、`loadConversationWindow:227`、`appendMessagesSafely:247` |
| `qq-message-window.js` | 7,513 B | 有界渲染窗口（纯逻辑，无 DOM） | `createMessageWindow:9`、`messageWindowSnapshotKey:129` |
| `qq-seq.js` | 1,620 B | 序号连续性判定。**不变量：游标只能停在最后一个连续序号**，跳号时把游标推到新序号会让丢的那条永远补不回来 | `seqGapInfo:7`、`resyncAfterSeq:19`、`SEQ_GAP_WARN_THRESHOLD=3:24` |
| `qq-unread.js` | 4,172 B | 未读游标键、已读回执、未读定位与进度文案 | `readCursorKey:7`、`buildMarkReadRequest:13`（`mark_group_msg_as_read`/`mark_private_msg_as_read`）、`locateUnreadStart:26` |
| `qq-media.js` | 22,478 B | 图片/视频/文件容错：重试退避、缓存目录 `/userdisk/loli/qqbot-media`、缩略图、ffmpeg 降采样、容器内文件 URL | `MEDIA_CACHE_DIR:46`、`INSTANCE_FILE_PREFIX='/app/.config/QQ/':119`、`mediaInstanceFileUrl:143`、`createMediaJobRegistry:198` |
| `qq-parts.js` | 3,503 B | parts 派生缓存（2026-09-24 卡顿修复：300 行渲染曾触发约 3000 次数组分配） | `cachedReplyParts:27`、`cachedBodyParts:32`、`buildMessageViewModel:38` |
| `qq-text.js` | 2,789 B | @ / 引用 / 长句 / 撤回的纯展示规则 | `LONG_TEXT_LIMIT=300:6`、`RECALL_TEXT='已撤回':50`、`applyRecallMark:52` |
| `qq-storage-scope.js` | 11,738 B | 账号/实例级存储命名空间与物理键压缩 | `makeQqScopeId:16`、`scopeStorageKey:40`、`createScopedQqStore:58`、`purgeQqScope:148` |
| `qq-switch-storage.js` | 13,825 B | scope 绑定的可枚举存储 + 换号前本地清理准备 | `attachQqScopedStore:45`、`scanConfirmedQqLegacyKeys:129`、`prepareQqLocalCleanup:174` |
| `qq-native-cleanup.js` | 9,193 B | 原生清理能力探测与运行时注册（换号时停掉所有活着的 QQ 运行时） | `registerQqRuntime:10`、`stopQqRuntime:11`、`configureQqChatStore:29` |
| `qq-switch.js` | 5,362 B | 换号 HTTP 客户端（`/api/v1/account/qq-switch`），不落任何凭证 | `DecideQqSwitchStep:4`、`QqSwitchClient:20` |
| `qq-deploy-state.js` | 2,930 B | 部署错误码 → 状态/标题/动作映射 | `mapDeployError:10`、`createDeployStateMachine:16` |
| `qq-account.js` | 82,668 B | 见 §3.2：控制面、设备身份、宿主模块解析 | 见 §3.2 表 |
| `qq-custom-direct.js` | 6,324 B | 自有 NapCat 直连：端点校验、探测、身份闸门 | `normalizeDirectEndpoint:4`、`probeDirectNapCat:10`、`createDirectIdentityGate:51` |
| `qq-device-id.js` | 3,598 B | 稳定设备 ID 来源链 | `DEVICE_ID_SOURCES:14`、`resolveDeviceId:53` |
| `qq-diag.js` | 8,151 B | 诊断环形缓冲：内存优先 + 60 s 节流落盘（写放大归零） | `DIAG_FLUSH_MS=60000:14`、`STORE_DIAG_KEY:15`、`createDiagBuffer:140` |
| `qq-startup.js` | 2,016 B | 启动时间线（13 个白名单阶段） | `STARTUP_STAGES:2`、`createStartupTimeline:24`、`resolveQQConnectionOwner:50` |
| `qq-follow.js` | 2,121 B | 跟随滚动合并器（150 ms 内多次回底合并成一次） | `FOLLOW_COALESCE_MS=150:12`、`createFollowCoalescer:14` |
| `qq-qzone.js` | 4,876 B | QQ 空间发动态 / 群相册（NapCat `worker_required`） | `UGC_RIGHTS=[1,4,16,64,128]:13`、`buildQzonePost:41` |
| `qq-legacy-merge.js` | 11,588 B | 一次性回迁：`acct_<qq>_` 前缀键 → 裸键（读时合并） | `LEGACY_ACCOUNT_KEY_PREFIX='acct_':38`、`readStoreWithLegacy:137` |
| `qqbot.js` | 319,174 B | 两个 mixin + OneBot 归一化纯函数 | `qqbotMixin:988`、`qqBgMixin:5794`、`normalizeOneBotMessage:515`、`qqFaceEmoji` |

`[observed]` 除最后一行外全部来自各文件 `export` 行与文件头注释。

---

## 5. 原生依赖

### 5.1 原生模块清单（`jsapi/` = C++ 侧）

`jsapi/src/bridge.cpp:18-26` 的 `exportList` 是权威导出表：`Shell`、`Video`、`Files`、`Fetch`、`Spell`、`Dbase`、`Chaty`；`:74-81` 另外还 `setModuleExport` 了 `HttpServer`。源码目录 `jsapi/src/{Chaty,Datas,Fetch,Files,HttpServer,Shell,Spell,Video}`。

**宿主模块解析是「多来源合并」而不是单一来源**（`ui/src/res/qq-account.js:1114-1235`）：依次探测 ①调用方传入的 bridge/页面实例 ②`require('bridge')` ③全局 `bridge` ④`$falcon.jsapi` ⑤`globalThis.bridge`，然后按字段 `pick(name)` 取第一个有该字段的来源。注释（`:1138-1141`）记录了「只把 `$falcon` 传进来会短路，页面实例 `this` 从来没被检查过 → 诊断里 native:false / shell:false」的真机取证 `[observed]`。

### 5.2 笔上QQ 实际用到的能力

| 能力 | 取用点 | 硬依赖？ | 说明 |
|---|---|---|---|
| `Fetch`（`fetch`） | `qq-account.js:1187`；`qqbot.js:1326`、`qqbot.vue:1178` | **是** | 控制面 HTTP |
| `Fetch.WebSocket`（构造函数） | `qq-account.js:1167-1184`、`:1219-1222`；`qqbot.js:2258` | **是** | 没有它 → `wsStatusMessage='WebSocket 组件不可用'`（`qqbot.js:2240`），整个聊天页不可用 |
| `Datas` → 暴露为 `Dbase` | `qq-account.js:1185-1186`、`:1227`；`qqbot.js:1327-1328` | **是** | 原生库 `/userdisk/loli/datas`，身份/令牌双写对象 |
| `storage`（Falcon KV） | `qq-account.js:1193-1199`、`:839` | **是**（组合存储的主份） | 需要 `getStorageKeys/getStorage/setStorage` 才能枚举；缺 `getStorageKeys` 时用 `createFalconKeyEnumerator`（`:818`）走 `Shell.execAsync` |
| `Shell`（`exec` / `execAsync`） | `qq-account.js:1232`、`:1244-1263`；`qqbot.vue` 缩略图/清理 | **是** | ffmpeg 生成视频首帧、大图降采样、垃圾扫描、读 machine-id / cpuinfo |
| `Modal` | `qq-account.js:1233`、`:222-260`；`qqbot.vue:1162` | 软（失败关闭） | 拿不到就**不执行**销毁性操作 |
| `net` / `http` | `qq-account.js:1188-1190` | 否（回退链） | `Fetch` → `net` → `http` → `globalThis.fetch` |
| `Video` | `qqbot.js` / `qqbot.vue` 视频播放 | 软 | 走共享播放器 |
| **`Chaty`** | **笔上QQ 不用**；只有 `ui/src/res/chaty.js:3297` 用 | — | 别把 `Chaty` 引擎误当成 QQ 消息来源 |

判定依据：`qqbot.vue:1172`——`initQQBridge` 后若 `$qqDbase` 为空直接 `navTo('apps_qqbot_entry')` 并 `return`；`configureRuntimeStore`（`qqbot.js:123-145`）在 `readStored(nativeStore, 'ob_account_session')` 缺 `accountId`/`qqUin` 或 `ob_ws_config` 缺 `instanceId` 时**静默返回 null**（`qq-account.js` 同逻辑，`qqbot.js:126-134`）`[observed]`。

### 5.3 专用原生辅助

`jsapi/src/Datas/qq_cleanup_posix.h`（5,705 B）—— 换号本地清理的原生侧帮手；`qq-native-cleanup.js:12` 的 `nativeReady()` 要求 `native` 同时具备 `qqCleanupCapabilities`/`removeDurable`/`readFresh`/`listFresh`/`flush`/`mediaList`/`mediaInspect`/`mediaRemove` 八个方法才算「原生可用」，否则降级 `[observed]`。

---

## 6. overlay 归属：改哪一份才是真改

**结论：笔上QQ 的 31 个 UI 文件，全部 31 个都在接入包 overlay 里，一份不落。要改的必须是 overlay 那份。** `[observed]`

验证方法：对 `integrations/loliapp/overlay/ui/src/` 与 `loli/ui/src/` 的同名文件做「去 EOL 后全文比对」。

| 相对路径 | overlay 有？ | 与 loli 的关系 |
|---|---|---|
| `res/qqbot.js`（319,174 B） | ✅ | **字节完全一致**（两侧都 319,174 B） |
| `res/qq-account.js`（82,668 B） | ✅ | 内容一致，仅换行不同：loli CRLF 82,668 B / overlay LF 81,164 B，差值 1,504 B = 1,504 行 |
| `res/qq-{media,message-archive,message-window,parts,text,seq,unread,diag,startup,follow,qzone,switch,switch-storage,storage-scope,native-cleanup,legacy-merge,device-id,deploy-state,custom-direct}.js` | ✅ 全部 | 同上：去 EOL 后全文一致 |
| `res/chaty.js`（183,433 B） | ✅ | 内容一致（同属接入包，但属另一个产品） |
| `pages/apps/qqbot.vue`（225,097 B） | ✅ | 字节完全一致 |
| `pages/apps/qqbot_new.vue`（54,139 B） | ✅ | 字节完全一致（死代码也在 overlay 里） |
| `pages/apps/qqbot/{entry,deploy,panel,shop,signup,switch,mode,custom}.vue` | ✅ 8/8 | 内容一致，EOL 不同（如 `custom.vue` loli 22,240 B / overlay 21,837 B） |
| `jsapi/src/Chaty/*`、`jsapi/src/Datas/qq_cleanup_posix.h` | ❌ | **只在 loli**（原生后端，属 `00-repo-and-merge.md:30` 的「后端：直接改」） |

**只在 loli 的 UI 文件：0 个。** 也就是说，qqbot 子系统整体 100% 归 overlay 管。

**改错地方的后果**：跑 `apply-loliapp-merge.mjs` 会把 overlay 覆盖回 `loli/ui/src/`，`--check` 会报漂移并拦住构建（机制见 `knowledge/architecture/00-repo-and-merge.md:64-69`、`:119-122`）。**因此：任何针对笔上QQ 的 AI 改代码任务，写入目标必须是 `integrations/loliapp/overlay/ui/src/...`，改完不要手抄回 loli（merge 脚本负责）。**

---

## 7. 修改风险点

按「改完最容易连带坏掉」排序：

1. **overlay 双源**（§6）。改 `loli/ui/src/` 下这 31 个文件里的任何一个都等于白改——下次 merge 被覆盖、`--check` 报漂移。
2. **`qqbot_bg_*` 三个 `$falcon` 事件是跨页契约**：`qqbot_bg_command` / `qqbot_bg_msg` / `qqbot_bg_state` 连接 `qqbot.vue`（前台遥控）与 `desktop.vue` / `safemod.vue`（后台持有连接）。改 payload 形状/动作名会让**桌面壳的后台 QQ 静默失效**——聊天页看起来正常，回到桌面就不收消息。注意 `desktop.vue` 属 **Layer A（desktop-upgrade overlay）**，不在 `integrations/loliapp/overlay/` 里（`00-repo-and-merge.md:71` 有同类先例）。
3. **换号四事件**：`qqbot_switch_prepare` / `_completed` / `_released` / `_stopped`（`ui/src/res/qqbot.js:175-185`）。`_qqSwitchStopped` 一旦置位而 `onShow` 的重建路径被改坏，页面会永远停在「请先连接 WebSocket 服务」且按钮点不动——这是 2026-10-01 真机事故（`qqbot.vue:1264-1269` 注释）。
4. **`ob_*` 必须走 `readStored`/`writeStored`**。宿主同键可能返回数组对象或原始 JSON 字符串，直接 `JSON.parse` 或直接写回会**冲掉整段聊天记录**（`qqbot.js:15-17` 记录了 144 条 → 3 条）。
5. **物理键长上限 180 字节**（`qq-storage-scope.js:39`）+ 文件系统 255 字节文件名限制（`:28`）。新增任何「键名里带 QQ 号/实例 ID」的存储键都要过 `scopeStorageKey`/`encodeQqPhysicalId`，否则换号后写库直接抛错。
6. **诊断不能按事件落盘**。宿主存储是「写一个键 = 整份 `preferences.json` 重写一次」，实测 2.19 MB 每分钟被整份重写 54 次（≈118 MB/分钟）（`qq-diag.js:3-9`）。新增诊断一律进 `createDiagBuffer`，不要 `dbase.write` 直写。
7. **消息对象不要留 `rawMessage` / `rawPacket`**（`qqbot.js:3950-3951` 注释）。逐条深观察会让补拉与切会话变慢、内存涨。
8. **弹层必须进 `activeModal`**（`qqbot.vue:1031-1041`），否则新增卡片不渲染。
9. **输入不能用 `<input>`**（§2.2）：设备无软键盘，必须 `callKeyboard` / `openKeyboard`。
10. **`qq-seq.js` 的游标不变量**：跳号时**不能**把游标推到收到的最大序号，只能停在最后一个连续序号（`qq-seq.js:3-5`、`resyncAfterSeq:19`），否则丢掉的消息永远补不回来。
11. **`qqbot_new.vue` 是死代码**。它有 54 KB、在 overlay 里、长得像主页面，但 `app.json` 没有路由。改它等于改空气。
12. **不要混淆 `chaty.js` 与 `qqbot.js`**：前者用原生 `Chaty` 引擎 + 另一套服务器，后者用 `Fetch.WebSocket` + OneBot。两者共享 `res/base.js`，改 `base.js` 会同时影响两个产品（以及桌面壳）。

---

## 8. 未确认的问题

- **`entry.vue` 的状态机全貌未读透**（只读了模板头与 `data`/`methods` 起始行）：`ENTRY_STATES` 十态如何映射到 8 个子页面的跳转，未逐分支核对 `[unknown]`。
- **`deploy.vue` / `shop.vue` / `panel.vue` / `signup.vue` 的内部逻辑只扫了头部**（标题、`name`、`data`、`methods` 起始行），二维码轮询、订单支付载荷（`paymentPayloadOf`，`qq-account.js:286`）、会员到期判断均未细读 `[unknown]`。
- **`ob_account_snapshot` 的写入点没找到**：键名在 `ui/src/res/*` 里出现，但 grep 未定位到 `write` 调用方 `[unknown]`。
- **服务端协议不在本仓库**：`message_sync_batch` 帧的具体分片规则、`bixia_instance_seq` 的生成与补齐语义、`_relay_push` 的 `mode/push_list` 语义，只能从客户端反推，无法证实 `[unknown]`。
- **`qqbot_new.vue` 的来历与弃用原因**仓库内无说明（无注释、无提交记录线索）；它与现版本是不是同一次重写、是否需要删除，未核实 `[unknown]`。
- **`apply-loliapp-merge.mjs --check` 对 CRLF/LF 差异是否判为漂移未实测**（按任务约束未跑任何脚本）。`00-repo-and-merge.md` 称 merge 会按原样还原 EOL，但当前 loli 侧是 CRLF、overlay 侧是 LF，两者字节数差恰好等于行数——`--check` 到底比对字节还是比对规范化文本，未验证 `[inferred]`。
- **`resolveQQConnectionOwner` / `startupEligibility`（`qq-startup.js:15`、`:50`）的实际调用方**只看到导出，未追到使用点 `[unknown]`。
- **`jsapi/src/Chaty/Chaty.cpp`（80 KB）只读了头文件**：`http_proxy` 原生代理、远程 PTY、`message_batch ACK` 等能力属 Chaty 产品，与笔上QQ 是否共用同一服务器未核实 `[unknown]`。
- **前台与后台同时持有连接时的 4001/1012 互踢退避细节**只在 `Chaty.h:144-148` 读到原生意图的注释，JS 侧 `scheduleWSReconnect` 的实测退避曲线未逐一验证 `[unknown]`。
