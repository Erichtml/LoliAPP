# 笔上 QQ × LoliAPP（计算器）现状与计划

> ⚠️ **时效标注（2026-09-20 补）**：本文是 **2026-09-13 基线稿**，不是当前口径。
> 文中第 1 节第 4 条与 2.3 节的「新用户**第三方扫码登录**」已被 2026-09-20 定案取代——
> 现行为 **QQ 号 + 密码登录**（`/api/v1/auth/qq/password-login`，计算器侧 `login.vue` 走 `qqPasswordLogin`）；
> 另外「会员归属」经 2026-09-20 复核，代码已按 **QQ 号** 结算（`server/src/subscription-service.mjs`），
> 本文 3.2 节未列出该状态。当前权威口径与逐条复核见
> [交接报告-2026-09-20.md](../../docs/交接报告-2026-09-20.md) 第 6、7.7 节。**正文保留历史原貌，不作为当前事实。**

> **资料类型**：项目现状整理 + 对照主人 2026-09-13 给出的计划（桌面「新建文件夹」图文，已由主人转述）。
> **事实来源**：笔上 QQ 工程（`device/`、`server/`、`worker/`、`integrations/loliapp/`）的代码与测试，
> LoliAPP `stable` 检出（`D:\Codex\Projects\LoliAPP`）的源码与 2026-09-13 构建、校验记录。
> **标记口径**：`已实现` = 代码/测试/构建里有直接证据；`部分实现` = 有最小可用实现，但缺计划中的能力；
> `未实现` = 只有计划或口述，仓库里没有对应实现；`真机未验证` = 需要目标词典笔或真实 QQ 号才能确认。

## 0. 一句话结论

计划里的**主流程已经跑通并上线**：笔上 QQ 走「账号 → 会员 → 实例」状态机，
通过自有控制面的 `/i/<instanceId>/ws` 连 NapCat，所有 NapCat 共用同一个公网端口；
购买、部署、扫码、会话收口在控制面与用户网站都已落地，LoliAPP 端侧也已重新打包并校验通过。
**没做完的主要是三块**：真机验证、Web 管理台/用户站的功能补齐、QQ 客户端的消息类 bug 与扩展功能。

## 1. 计划里的目标与范围（原文口径）

1. **总体目标**：完善已批准设备的 Web 管理端，并新建一个用于购买审批的 Web 用户端。
2. **开发规范**：两端都要考虑安全；页面美观易读；功能必须全部实现，不允许「按钮能点但不工作」；
   代码可读并同步写函数文档。
3. **连接机制**：笔上 QQ 通过 `域名/xxx/ws` 连 NapCat，所有 NapCat 用一个统一端口对外。
4. **业务流程**：新用户「第三方扫码登录 → 购买（旁边显示用户网站二维码）→ 部署」；
   老客户「查会员到期 → 过期先购买 → 未过期检查 NapCat 登录态 → 进聊天页」；
   部署时先比对 NapCat 与笔上 QQ 是否同账号，不一致就清登录态重新扫码，账号下没有容器就新建再刷新二维码。
5. **用户端**：看剩余授权天数、在网站上购买授权、管理自己的 NapCat（重置、重新登录）。
6. **管理端**：实时看各设备授权；改用户设置（授权天数、重启 NapCat、重置数据、冻结授权、强制下线）；
   改商品信息（名称、价格、天数）；看服务器数据（各用户与总量的 CPU、内存、硬盘、网络）。
7. **QQ 客户端**：一批消息类 bug（离线消息、遗漏、图片、@ 与引用、长句、撤回、视频预览、转发）
   与一批功能扩展（搜索、群管理、QQ 空间、表情包、加好友、拍一拍、定时消息、自动回复、
   自动签到、自动续火、内存与性能、商店二维码、设置项、长按交互、管控官网）。

## 2. 已经实现

### 2.1 LoliAPP（计算器）端侧

代码在 LoliAPP `stable` 检出（`ui/`），接入包与改动清单见笔上 QQ 工程的
`integrations/loliapp/README.md`。

| 能力 | 实现位置 | 证据 |
|---|---|---|
| 桌面入口先走状态机 | `ui/src/pages/index/desktop.vue` | 入口映射为 `'qq': 'apps_qqbot_entry'` |
| 账号 → 会员 → 实例分流 | `ui/src/pages/apps/qqbot/entry.vue` | `decideEntryStep()`；命中本地快照时先进聊天页、后台再校验 |
| 设备登记 + QQ 登录 | `ui/src/pages/apps/qqbot/login.vue` | `qqPasswordLogin`、`QQ_PASSWORD_MISMATCH`、密码掩码、单飞提交、不再依赖第三方二维码 |
| 购买 / 续费 | `ui/src/pages/apps/qqbot/shop.vue` | 套餐列表、下单、付款码轮询、用户网站二维码、订单过期（`ORDER_EXPIRED`）后停止轮询 |
| 部署 / 刷新二维码 | `ui/src/pages/apps/qqbot/deploy.vue` | 无实例则建、有实例刷新二维码、QQ 不一致拒绝进入、`reset_login` 提示重新扫码 |
| 账号面板 | `ui/src/pages/apps/qqbot/panel.vue` | 账号、会员、实例、订单、发票；原有卡密/中转管理已移除 |
| 连接层改为自有实例通道 | `ui/src/pages/apps/qqbot.vue` | `isRelayWsUrl()` 只认自有控制面；连接参数由账号会话派生 `/i/<instanceId>/ws` |
| 消息归档与分页 | `ui/src/res/qq-message-archive.js`、`ui/src/res/qqbot.js`、`qqbot.vue` | 热区截断 + 归档分页回读、批量历史合并、`loadMoreMessages()` 从归档翻页 |
| 存储读写的健壮性 | `ui/src/res/qq-account.js`、`ui/src/res/qqbot.js` | `readStored()` 统一解析对象/字符串与错误信封；写放大诊断 `ob_store_diag` |
| 首屏体验 | `ui/src/res/qqbot.js` | 侧栏默认展开、历史批量合并、缓存优先进入聊天页 |
| 对接层（唯一服务地址/登记/会话/REST） | `ui/src/res/qq-account.js` | `https://qq.tesbin.top:10002`；旧的无端口地址自动迁移；非 2xx 保留结构化错误 |

### 2.2 控制面（服务端）

代码在 `server/src/`（`http-server.mjs`、`ws-gateway.mjs`、`device-service.mjs` 等）。

| 能力 | 路由 / 位置 | 说明 |
|---|---|---|
| 设备登记与令牌 | `/api/v1/device/{identity,register,token,authorize,purchase-token,status,heartbeat}` | 设备不持有 Admin/Worker/NapCat 凭据 |
| 匿名扫码登录 | `/api/v1/auth/qq/start`、`/api/v1/auth/qq/poll` | `serial + connectionId` 收口只留最新请求；`poll` 需 `X-QQ-Poll-Token`；旧码返回 `QQ_LOGIN_REQUEST_SUPERSEDED` / `state=expired`；控制面上限 10 分钟 |
| 账号与订阅 | `/api/v1/account/me`、`/account/subscription`、`/account/orders`、`/account/invoices` | 订单、发票、会员状态 |
| 实例与通道 | `/api/v1/instances/status`、`/instances/deploy`、`/i/<instanceId>/ws` | 部署时比对 QQ，必要时 `reset_napcat` 清登录态；通道统一走控制面端口 |
| Worker 控制 | `/api/v1/workers/:id/(status|start|stop|restart|login/qr|login/status|login/qr/refresh)` | 部署/启动/重启前校验订阅有效性 |
| 支付 | `/api/v1/payment/products`、`/payment/orders`、`/payment/return`、`/payment/notify` | 下单、回调、过期订单不再反复查单 |
| 管理 API | `/api/v1/admin/{overview,devices,users,payment/products,payment/orders,subscriptions}`、`/releases(+upload)` | 用户状态、订阅授予/撤销、商品、发布包 |
| 通道可达性 | `/ws/device`、`/i/<instanceId>/ws` | 经 nginx 升级返回 101（2026-09-12 复核） |

### 2.3 Web 用户中心（`server/public/site/index.html`，线上 `/site/`）

`已实现`：扫码登录（并行轮询保护、失效自动换码）、购买/续费、部署（自动建实例或刷新二维码）、
订单、发票申请、会员到期时间展示；入口参数兼容 `?token=`（手机扫码）与 `?device=&t=`（笔端二维码）。

线上地址：`https://qq.tesbin.top:10002/site/`（2026-09-12 复核 HTTP 200）。

### 2.4 Web 管理控制台（`server/public/admin/index.html`，线上 `/admin`）

`已实现`：管理员登录（HttpOnly Cookie + CSRF）、概览统计（设备总数 / 在线设备 / 有效订阅 /
在线 Worker）、设备表（搜索、状态筛选、状态变更）、Worker 与实例列表、AMR 发布包上传与列表、
最近审计事件。

### 2.5 构建、测试与上线证据（2026-09-13）

| 项目 | 结果 |
|---|---|
| LoliAPP 整包构建 | `ui/8001687764241342.1_14_27.amr`（LoliAPP v1.14.27 基线），6 279 024 字节 |
| 产物 SHA-256 | `0595f083db24532a0b34aafa1157fedc941e5c63bca74e3c7fe5487666453347` |
| 产物校验 | `scripts/verify-loliapp-amr.mjs` → `ok: true`（`accountEntry = qq-account-0c5971f1.js.bin`，`baseUrl = https://qq.tesbin.top:10002`） |
| 接入包校验 | `node scripts/apply-loliapp-merge.mjs --target <LoliAPP> --check` 通过；LoliAPP 内 `relay.loliyo.cc` / `relay.loliyc.com` 归零 |
| 语法检查 | `node scripts/check-syntax.mjs`（139 个文件）通过 |
| 全量测试 | `npm test`：153 个测试文件全部通过（其中 `test/loliapp-*.test.mjs` 64 个用例） |
| 生产环境 | `https://qq.tesbin.top:10002` 只读复核通过（2026-09-13）：`/api/health` 返回 `ok:true`、`version=0.2.3`；`/site/`、`/admin` 均 HTTP 200；服务与回滚点见笔上 QQ 工程 `docs/releases/0.2.3-account-flow-deployment.md` |

## 3. 目前暂未实现（逐条对照主人计划）

### 3.1 用户端（Web 用户站）

| 计划项 | 状态 | 现状与差距 |
|---|---|---|
| 直观看到剩余授权天数 | `部分实现` | 现在显示「会员有效期至 <日期>」，没有「剩余 N 天」的直观倒计时 |
| 在网站上购买授权 | `已实现` | 套餐、下单、付款码、订单查询都在 |
| 网站管理自己的 NapCat（重置、重新登录） | `部分实现` | 只有「部署 / 刷新二维码」，QQ 不一致时服务端会自动 `reset_napcat`；没有用户可点的「重置 / 重启 / 重新登录」按钮 |
| 购买审批型用户端 | `待确认` | 当前是「支付成功后服务端自动激活」或「管理员 `BIXIA_AUTO_APPROVE` / 后台审批」；没有单独的审批工作台 |

### 3.2 管理端（Web 管理台）

| 计划项 | 状态 | 现状与差距 |
|---|---|---|
| 实时查看各设备授权情况 | `部分实现` | 有设备表、状态筛选、订阅统计；缺「剩余天数」列与自动刷新 |
| 修改授权天数 | `部分实现` | 服务端有 `admin/subscriptions/grant|revoke`，界面上没有改天数/改到期的入口 |
| 重启 NapCat / 重置数据 | `部分实现` | 服务端有 `workers/.../restart`、`stop` 与 `reset_napcat`；管理台没有对应按钮 |
| 冻结授权 / 强制下线 | `部分实现` | 设备表可改状态（`users/:id/status`），没有「强制下线 + 断开实例通道」的一键操作 |
| 修改商品（名称、价格、天数） | `部分实现` | 服务端有 `admin/payment/products`（GET/POST），管理台没有商品维护界面 |
| 查看服务器数据（CPU/内存/硬盘/网络） | `未实现` | 服务端没有任何资源采集代码（无 `os.cpus` / `memoryUsage` 等），管理台也没有图表 |

### 3.3 QQ 客户端消息类问题

| 计划项 | 状态 | 说明 |
|---|---|---|
| 消息本地归档、分页回看 | `已实现` | `qq-message-archive.js` + `qqbot.js` 归档分页与批量合并 |
| 修复存储把聊天记录冲掉 | `已实现` | `readStored()` 统一解析，历史里出现过「144 条 → 3 条」的写坏问题 |
| 离线后再上线收不到消息 | `部分实现` | 已有归档、批量合并、缓存优先进入；未做「进消息页标已读 + 只加载未读 + 加载进度提示」 |
| 消息遗漏 | `待复现` | 需要真机 + 连续收发的复现脚本 |
| 图片概率不显示 | `未实现` | 没有对齐「重试 / 回源 / 占位图」逻辑 |
| @ 与引用消息显示不完整 | `未实现` | 需要真机样本确认渲染缺口 |
| 长句显示不完整 | `未实现` | 布局未按长文本重排 |
| 撤回显示「原消息 + 已撤回」 | `未实现` | 目前只有「已撤回」类文案 |
| 视频无预览 | `未实现` | 只有视频消息的下载/播放基础能力 |
| 转发消息图片视频显示不全 | `未实现` | 转发结构解析不完整 |

### 3.4 功能扩展与性能

以下条目在仓库里**没有实现证据**（计划项，按原文保留）：

搜索联系人与群聊、关闭会话、查看群公告 / 精华、发送语音、签到、群管理、QQ 空间、表情包、
加好友同意、拍一拍、QQ 内存泄漏与性能、QQ 商店二维码第一次必出错、设置项（选择登录账号 /
降低内存占用 / 提高进程优先级 / 修复磁盘安装位置）、消息「更多选项」改长按、UI 优化、
定时消息、特定消息自动回复、自动签到、自动续火、登录流程优化、管控官网。

### 3.5 真机验证缺口（必须写「未验证」的部分）

> 2026-09-20 更新：AMR 已装 4 次，**存储层与同步链路已在真机验证**（见 `docs/device-hardware-test-matrix.md`
> 的装机记录与诊断环证据）；下面剩下的是**画面观感**与**设备原生能力**两类，前者需要有人看屏幕。

- **界面观感未验证**：离线未读进度与手机红点消失（C1）、图片失败占位与点击重试（C2）、@群名片/引用摘要/
  长句展开（C3）、撤回角标（C4）、视频首帧（C5）、多账号切换手感；逐项步骤见真机矩阵的复测清单；
- **群公告与 QQ 空间发说说**：客户端已实现，但本环境 NapCat 实测 20 秒无响应（已给明确结论，不是客户端 bug）；
- **真发一条语音**：`can_send_record` 能力已确认，发送通道已实现，但真机从未真正发出过；
- **有内容的群相册**：列表接口可用，但尚未在有相册内容的群里验证过；
- **设备原生能力未做**：提升进程优先级、修复磁盘安装位置（需主人确认是否用 Native 实现）；
- **设备原生 AMR 未在本工作区构建**：`device/dist/` 不存在，`npm run verify:amr` 当前无法运行；
- 消息归档在真实设备长期使用（低容量、长时间）下的表现**未验证**。

## 4. 未来怎么做（路线图）

### 阶段 0：固化现状 + 真机验证（现在就能做）

- 目标：把已经跑通的主流程在真机上走完一遍，把 `未验证` 变成 `已验证`。
- 动作：安装 `8001687764241342.1_14_25.amr` → 彻底退出旧 LoliAPP → 只开一个登录页 →
  扫新二维码 → 验证会员、部署、进聊天页、收发消息、断网重连。
- 验收：真机矩阵逐项打勾（扫码登录、QQ 号落盘、会员跳转、部署二维码、消息收发、断线重连），
  失败项带日志与时间点。

### 阶段 1：用户端补齐

- 剩余授权天数（在「会员有效期至」旁加「剩余 N 天」）；
- 用户自助 NapCat 管理（重置登录态 / 重启 / 重新登录，均落在已有 `workers` 与 `reset_napcat` 接口上）；
- 明确「购买审批」的定义：是「支付后自动激活」还是「人工审批工作台」——两种实现的页面与权限不同。
- 验收：每个按钮都有真实接口、失败有结构化提示，不允许出现「点了没反应」。

### 阶段 2：管理端补齐

- 设备维度：授权剩余天数、改到期时间、冻结/解冻、强制下线（含断开实例通道）；
- 实例维度：重启 NapCat、重置数据（需二次确认 + 审计）；
- 商品维度：名称、价格、天数的增改；
- 服务器维度：新增资源采集接口（CPU / 内存 / 磁盘 / 网络，按用户与总量）与管理台图表；
- 安全：管理端保持 Cookie + CSRF + 审计；敏感操作全部写审计事件。
- 验收：管理台每一项操作都有对应的服务端接口、审计记录与回滚说明。

### 阶段 3：消息体验批量修复

按「影响面 × 复现难度」排序做：

1. 离线未读（进页面标已读 + 只拉未读 + 加载进度提示）；
2. 图片概率不显示、@ 与引用、长句截断（同一批渲染改动）；
3. 撤回显示「原消息 + 已撤回」、视频预览、转发消息媒体补全；
4. 消息遗漏的复现脚本与回归用例（真机 + 服务端日志对齐）。
- 验收：每条问题都有「复现步骤 → 修复点 → 回归用例」，真机复测通过才改状态。

### 阶段 4：扩展功能与性能

- 搜索联系人与群聊、关闭会话、长按「更多选项」；
- 群公告 / 精华 / 群管理 / 签到 / 发语音 / 表情包 / 加好友同意 / 拍一拍 / QQ 空间；
- 定时消息、特定消息自动回复、自动签到、自动续火；
- QQ 内存泄漏与进程优先级、磁盘安装位置、设置项与登录流程优化、管控官网。
- 验收：每项功能先写清「入口 → 触发 → 状态 → 失败提示」，再实现；不做「点了没反应」的按钮。

### 阶段 5：发布与运维

- 每次改动走同一套闭环：`--check` 接入校验 → 语法检查 → 相关测试 → AMR 构建 + 产物校验 →
  真机矩阵 → 上线记录（release 路径、文件 SHA-256、回滚点）。
- 上游升级：LoliAPP 一旦更新 `stable`，必须重审 `integrations/loliapp/overlay` 冲突后重新构建，
  不允许在旧 overlay 上直接叠新包。

## 5. 关键边界与风险

- NapCat / QQNT 只运行在 Worker；设备不持有 Admin Token、Worker Token、NapCat WebUI Token 或 QQ 密码。
- 每台设备只能访问绑定 Worker；一个 QQ 不能同时登录两个实例。
- 接口盒子的公共凭据长期超频（实测 634 次/分钟 vs 上限 329 次/分钟），**正式运营前必须换成自有 ID/KEY**。
- 公网入口是 `https://qq.tesbin.top:10002`（带端口），旧的无端口地址会被自动迁移。
- 计划里未验证的项禁止用 Mock、编译通过或桌面预览代替真机结论。

## 6. 参考索引

- [Falcon / WalOS HaaS UI 文档与项目实现索引](falcon/README.md)
  （官方 112 页快照 + 笔上 QQ 与计算器实现导读；LoliAPP 仓库里也有一份副本）
- 笔上 QQ 工程 `integrations/loliapp/README.md`：LoliAPP 合并集成包（overlay + 合并脚本 + 验证记录）
- 笔上 QQ 工程 `docs/superpowers/specs/2026-09-12-account-instance-flow-design.md`：账号 · 会员 · 实例统一流程设计
- 笔上 QQ 工程 `docs/releases/0.2.3-account-flow-deployment.md`：0.2.3 账号流程上线记录（含回滚点）
- 笔上 QQ 工程 `docs/development-handoff.md`：开发交接说明
