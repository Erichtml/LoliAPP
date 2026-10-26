# 02 计算器本体

> 这份文档回答一个问题：**「计算器」这个功能到底在哪些文件里、怎么运转、边界在哪、哪些动了会炸。**
>
> 先读 `architecture/00-repo-and-merge.md`。本文只描述 `loli/ui/src` 里**读到的现状**；`loli/ui/src` 里哪些文件是合并产物、改哪里才算改对，以 00 号文档为准，本文第 8 节只补计算器特有的那份名单。
>
> 证据等级：`[observed]` 有代码出处 / `[inferred]` 由多处证据推断（文中给理由）/ `[unknown]` 读不到或无法确认，**不要当事实用**。

---

## 一句话职责

`CalculatorCore` 把按键序列拼成一个表达式字符串并求值（`ui/src/pages/index/calculator/core.js:7`，483 行）——但**这个 App 对外的「计算器」页面同时是整台设备的唯一入口闸门**：算出一个特定数字串才能进入桌面、安全模式或各子应用（`ui/src/pages/index/index.vue:105-145`）。所以「计算器本体」= **算术引擎 + 暗码分发器**两件事，共用同一个 `evaluate()` 出口。

`ui/package.json:2` 的 `name` 就是「计算器」，`appid` 是 `8001687764241342` [observed] —— 这是应用身份，不是某个页面。

---

## 功能边界

### 判定依据（先给方法，再给结论）

四条判据，按可信度排序：

1. **`app.json` 路由注册**（`ui/src/app.json:2-42`）：只有注册过的页面才能在真机上被 `$falcon.navTo` 打开。
2. **import 关系**：谁被 `pages/index/index.vue` 或 `app.js` 直接导入。
3. **命名前缀**：`calculator-*`、`pages/index/calculator/`。
4. **文案与注释自述**：`pages/tools/support.vue:137` 的 `name: 'calculator_support'`、`calculator-support-attachments.js:60` 的诊断首行文案。

> ⚠️ 第 3 条单独用会骗人：`ui/src/res/calculator-update.js` 名字带 calculator，但它**不参与算术**，是自更新链路的策略查询器（见下）。`knowledge/index/files.json:246-250` 也把它归在 `self-update` 而不是计算器。

### 属于计算器本体

| 文件 | 为什么算 | 证据 |
|---|---|---|
| `ui/src/pages/index/index.vue` | 唯一对外页面：显示区 + 键盘 + 求值 + 暗码分发 | `app.json:3` 第一项就是它；`index.vue:31-33` 导入引擎三件套 |
| `ui/src/pages/index/calculator/core.js` | 表达式状态机 + 分词 + RPN 求值 + 格式化 | `index.vue:32` |
| `ui/src/pages/index/calculator/key-map.js` | 三行按键表、反函数表、配色 | `index.vue:33` |
| `ui/src/pages/index/calculator/button.vue` | 单键组件（props `text`/`expr`/`color`） | `index.vue:31`、`index.vue:45-47` |
| `ui/src/pages/index/calculator/expr/*.js`（6 个） | 表达式对象与前后文钩子体系 | `core.js:1-5` 的 import |
| `ui/package.json` | 应用身份（name/appid/version/quickjs/props） | `ui/package.json:2-20` |
| `ui/src/res/version.js` | 版本号唯一事实源，被计算器页与更新链路共同读取 | `index.vue` 不直接用，但 `app.js:3`/`desktop.vue:427` 的更新链路依赖它；`README.md` 明写「版本号只有一个事实源」 |

**灰度成员（算计算器的配套服务，不算算术本体）：**

| 文件 | 归属 | 证据 |
|---|---|---|
| `ui/src/res/calculator-support.js`（91 行） | 捐赠/反馈服务客户端 | `support.vue:132` 全量导入 |
| `ui/src/res/calculator-support-attachments.js`（96 行） | 附件校验、日志脱敏、诊断包 | `support.vue:128` |
| `ui/src/pages/tools/support.vue`（331 行） | 捐赠/反馈页面，`name: 'calculator_support'` | `support.vue:137`、`app.json:40` |
| `ui/src/res/calculator-update.js`（15 行） | **自更新**的策略查询，不参与算术 | `app.js:3`、`desktop.vue:427`、`settings.vue:764` 都只导入 `queryCalculatorUpdatePolicy` / `automaticUpdatesEnabled` |

### 明确不属于计算器（本文件不描述）

| 范围 | 归属子系统 | 依据 |
|---|---|---|
| `ui/src/pages/index/desktop.vue`（2299 行） | 壳/桌面（00 号文档 Layer A）。它包含的「计算器卡片」只是一块版本号 + 检查更新按钮的**图标位**，不承载按键 | `desktop.vue:15-35`；`openApp()` 路由表 `desktop.vue:1068-1075` |
| `ui/src/pages/index/safemod.vue` | 自更新/救砖 | `app.json:37`；`index.vue:112` 用暗码 `985211` 进入 |
| `ui/src/pages/tools/settings.vue`（2679 行） | 系统设置，同时是**当前真实的更新 UI** | `settings.vue:1923-…`、`settings.vue:784`（「捐赠与反馈」入口 id 10） |
| `ui/src/pages/tools/update.vue`（249 行） | **历史遗留更新页，未在 `app.json` 注册**，全仓库无 `tools_update` 路由 | `app.json:2-42` 无此键；全仓库仅 `ui/src/res/base.js:107` 一句注释提到它 |
| `ui/src/app.js`、`ui/src/base-page.js` | 壳/启动/页面基类 | `app.json` 之外的宿主层 |
| `ui/src/pages/apps/*`、`pages/tools/{keyboard,files,shell,camera,gallery,video,reader}.vue` | B站/QQ音乐/抖音/小说/漫画/QQ/键盘/文件等，各自子系统 | 00 号文档 + `core-features.json` |
| `ui/src/res/{qq-*,music,bili-*,douyin-config,timetable,…}.js` | 各子应用模块 | 同上 |

**一句话边界**：计算器只碰 `pages/index/index.vue` + `pages/index/calculator/**` + `res/{version,calculator-update,calculator-support,calculator-support-attachments}.js` + `pages/tools/support.vue`。除此之外 `pages/index/` 下的东西（desktop、safemod）都属壳。

---

## 主要用户流程

### 流程 1：冷启动 → 计算器页（这是 App 的第一屏）

```
宿主启动 → ui/src/app.js onLaunch（app.js:129-157）
   ├─ setViewPort(936)                        app.js:133   ← 960 设计稿宽度的等比缩放基准
   ├─ 后台查更新策略（不阻塞、不抢页面）      app.js:142-146
   │     queryCalculatorUpdatePolicy → globalThis.calculatorUpdatePolicy
   └─ 首屏仍是 app.json:3 的 index.vue
        ↓
   index.vue mounted → onShow()               index.vue:75-77, 159-176
        ├─ loadDesktopEntrySecret()           index.vue:79-104  读 Dbase 的 sys_adaptation_configs
        ├─ core.clearExprs(); result=null     index.vue:162-163
        └─ 首次：loading=true → setTimeout(100ms) → core.warmUp()   index.vue:170-175
```

- 加载态是**真的异步**：`loading` 为 true 时只渲染「正在准备运算模块...」（`index.vue:3-5`），预热完才挂键盘 [observed]。
- `warmUp()` 只是跑一遍 `_evaluateExprString('1+1')` 并吞掉异常（`core.js:17-19`）[observed]；推测目的是预热 QuickJS 的解析路径、避免首键卡顿 [inferred]。
- 每次页面重新显示（`onShow`）都会**清空当前表达式**（`index.vue:162-163`），但已经预热过就不再显示加载态（`index.vue:165-168`）[observed]。

### 流程 2：按键 → 表达式（核心交互）

```
Button @click="$emit('click', expr)"          calculator/button.vue（props: text/expr/color）
   ↓ index.vue:146-149  click(expr): 文字色复位 normal → core.input(expr)
   ↓ core.js:29-54  input():
        result = null
        Controller 分支：'clear' / 'remove' / 'unit-toggle' / 'inverse'
        ↓（普通键）
        validateExpr(lastExpr, expr)   core.js:60-74   9 条拒绝规则
        ↓
        processExpr(expr)              core.js:76-97    自动负号、隐式括号收尾
        ↓
        addExpr(expr)                  core.js:99-110   aheadHooks → behindHooks → push → addHooks
   ↓ 显示
   computed display → core.getDisplay()   index.vue:71-73 → core.js:472-482
```

显示优先级：有 `result` 显示 `result`；表达式为空显示 `'0'`；否则拼接各 `expr.getDisplay()`（`core.js:472-482`）[observed]。

### 流程 3：按「=」求值 → 分岔到暗码

```
index.vue:150-158  evaluate()
   const ok = core.evaluate()            core.js:134-194
   ok === true  → textColor = suc(#6dd58c) → checkSecret(display)     ← 暗码在这里
   ok === false → textColor = err(#f2b8b5)
   ok === null  → 两者都不是，颜色停在 normal（表达式还没输完）
```

`evaluate()` 三种返回：`null`（末尾还能接输入）、`true`（有结果）、`false`（错误串）[observed，`core.js:134-194`]。

### 流程 4：暗码分发（App 的真实入口）

`checkSecret(val)` 用**计算结果字符串**逐条比对，命中就 `$falcon.navTo`（`index.vue:105-145`）：

| 类型 | 条件 | 目标路由 |
|---|---|---|
| 桌面暗码 | `val === desktopEntrySecret`（默认 `'1999'`，可在设置页改） | `desktop`（`index.vue:107-110`） |
| 安全模式 | 硬编码 `'985211'` | `safemod`（`index.vue:111-114`） |
| 页面测试码 | `pageTestSecretEnabled` 为真时生效（`index.vue:116`） | `1998`→`tools_settings`、`1997`→`tools_files`、`1996`→`tools_video`、`1993`→`tools_camera`、`19950000`/`19910000`→`apps_webui`、`1994`→`tools_keyboard`、`1980`→`apps_bilis`、`1982`→`apps_douyins`、`1981`→`apps_qqbot`、`198315149998`→`apps_comic`、`1985`→`tools_voice`、`114514`→`apps_widthtest`（`index.vue:118-144`） |

三个必须知道的事实：

1. **暗码全部是明文字面量，写在页面源码里** [observed，`index.vue:107-144`]。这里不复制完整清单之外的任何凭据，源码就是唯一事实源。
2. **目标页不复验来源** [observed]：`navTo` 都带 `{ from: 'index' }`，但在 `desktop.vue`、`safemod.vue` 里搜不到任何 `from ===` / `options.from` 判断。所以暗码是**客户端遮蔽，不是权限边界**。
3. `pageTestSecretEnabled` 这个开关只拦住「页面测试码」那一段；桌面暗码与 `985211` **不受开关控制**（`index.vue:116` 的 `return` 在它们之后）[observed]。

> 现状与 `docs/falcon/calculator/暗码入口与权限边界.md:18-28` 的描述**不一致**：那份文档写的「摘要校验 / 一次性上下文令牌 / permission-gate 二次校验」在当前检出里不存在——`ui/src/res/gate.js` 与 `ui/src/res/permission.js` 两个文件都**不存在**（`Test-Path` 均 false）[observed]。以源码为准，那份文档这一段是过期设计。

### 流程 5：更新（计算器身份的另一半，细节归 03 号文档）

四条互不相同的检查路径，容易搞混：

| 触发点 | 代码 | 用的版本源 |
|---|---|---|
| 启动时查策略（仅记录，不弹窗不下载） | `app.js:142-146` | `calculator-update.js:2` 的策略接口 |
| 进入桌面时先查**强制更新**，再查待安装 | `desktop.vue:823-832` → `807-822` → `checkPendingUpdate` `1631-1654` | 策略接口 + `APP_VERSION2_URL` |
| 桌面卡片「检查更新」按钮 | `desktop.vue:22` → `checkUpdate` `1669-1725` → `startDownload` `1727-1784` → `startInstall` `1870-1875` | `APP_VERSION2_URL`（`base.js:159` = `https://sq.kashic.cn/p/loliapp/version4.json`） |
| 设置页 | `settings.vue:1008-1021`（读 `globalThis.calculatorUpdatePolicy`）/ `1923-…` | `APP_VERSION2_URL` |
| 遗留页面 | `update.vue:119-161` | `APP_VERSION_JSON_URL`（`base.js:161` = 静态 `version.json`） |

- 强制更新走 `policy.force === true`（`calculator-update.js:11-13` 校验、`desktop.vue:813-819` 执行）[observed]。
- `desktop.vue:1694-1697` 在发现新版本时会 `miniapp_cli uninstall 800999911110001` / `800999911110002` 两个 appid —— **这两个 id 是什么、为什么要卸**，代码无注释 [unknown]。已做的考古（`git log -S 800999911110001`）：这两个串是随提交 `d1607eb6`（v1.14.1，2026-09-12，「课程表 app + qqbot 滚动重构 + fanqie→novel」）一次性进入 `desktop.vue` 的，同一提交也带上了 `safemod.vue` 的副本（该文件 `:1357-1358`），但 commit message 未提及。上下文弱指向「课程表 / 旧版残留安装包」，**无直接证据**，仍按 [unknown] 处理。
- `update.vue` 只在 `app.json` 外存在，且全仓库无 `miniapp_cli` 之外的引用点，判为**死页** [inferred，理由：无路由注册 + 无 `navTo('tools_update')`]。

### 流程 6：捐赠 / 反馈（计算器配套服务）

```
设置页「捐赠与反馈」(settings.vue:784, id=10) → navTo('tools_support')   settings.vue:1531
   ↓ support.vue mounted → reconnect()                        support.vue:139, 153-174
        loadHostModules → hydrate([SUPPORT_BASE_KEY, SUPPORT_IDENTITY_KEY])
        supportBaseUrl(readStored(Dbase, 'calculator_support_origin') || SUPPORT_SERVER_BASE_URL)
        readHardwareSerial(Shell) → ensureSupportIdentity(...)     support.vue:162-163
        createSupportClient(anonymous).call('/enroll', POST identity)
        → credential = deviceId + '.' + secret                    support.vue:166
        → /status → unlocked；/orders → 历史订单 + pending 单        support.vue:167-171
   ↓ 捐赠：donate(type) → POST /orders {amountCents,type} → 渲染二维码 → 轮询
        schedulePoll: 6s × 最多 40 次（约 4 分钟）                 support.vue:186
        checkPayment → POST /orders/<id>/refresh → /status          support.vue:187-189
   ↓ 解锁后：submitFeedback → POST /feedback → 附件/诊断 → 图片 3 张 / 日志 1 份
```

- 金额：`amounts: [1,5,10,20]` 元，可自定义（`support.vue:138`、`:146`）；服务端契约下限 100 分、上限 1000000 分（`calculator-support.js:9`）[observed]。
- 附件名额硬编码在页面：图片 ≤3、日志 ≤1（`support.vue:214-218`）[observed]。
- 上传是**两段式**：`makeUpload()` 领 `upload-ticket` 二维码（`support.vue:196`），或 `confirmAttachment()` 直接 POST base64（`support.vue:258-267`）[observed]。两条路都在，哪个是真机主路径 [unknown]。

---

## 关键模块表

### 算术引擎

| 路径 | 职责 | 关键导出 / 函数（行号） |
|---|---|---|
| `ui/src/pages/index/calculator/core.js` | 表达式状态机 + 求值 | `class CalculatorCore`（`:7`）<br>`input(expr)` `:29-54` · `validateExpr` `:60-74` · `processExpr` `:76-97` · `addExpr` `:99-110` · `rmExpr` `:113-121` · `clearExprs` `:123-127` · `getExprs()` `:129-132`<br>`evaluate()` `:134-194` · `_factorial` `:204-214` · `_callFunc` `:216-259`<br>`_tokenize` `:261-320` · `_evaluateExprString` `:322-470` · `getDisplay()` `:472-482`<br>开关：`warmUp` `:17-19` · `inv()` `:21-23` · `toggleUnit()` `:25-27` |
| `ui/src/pages/index/calculator/expr/expr.js` | 表达式基类：4 个前后文标志位 + 4 个空钩子 | `Expr`：`willLookAhead`/`willLookBehind`/`canProvideBehind`/`canProvideAhead` 全默认 false；`behindHooks`/`addHooks`/`aheadHooks`/`removeHooks` 空实现；`getExpr()`/`getDisplay()` 返回 `sign`（`:1-40`） |
| `ui/src/pages/index/calculator/expr/struct.js` | 括号栈、小数点态、控制对象 | `Dot` `:3-17`（lookAhead+lookBehind，addHooks 置 `isDotActive`）· `LeftParen` `:21-35`（push `'('`）· `RightParen` `:37-51`（pop）· `ImplicitRightParen` `:54-72`（removeHooks **push `'{'`**、display 空）· `Controller` `:74` · `Start` `:76-84` |
| `ui/src/pages/index/calculator/expr/op.js` | 运算符对象 | `Binary` `:5-22`（display ×/÷）· `Prefix` `:24-30` · `Postfix` `:32-38` · `AutoMinus` `:40-46`（sign `'-'`） |
| `ui/src/pages/index/calculator/expr/func.js` | 函数对象与隐式括号 | `Func` `:3-9` · `NormalFunc` `:11-22`（push `'('`）· `Log` `:24-43`（`e`→`log(`/`ln(`；`10`→`log10(`/`log(`）· `Trig` `:45` · `Root` `:47-73`（push `'{'`；2→sqrt/√，3→cbrt/∛） |
| `ui/src/pages/index/calculator/expr/real.js` | 数字与常量、隐式乘法 | `Real` `:4-10`（双 canProvide 为 true）· `Num` `:12` · `Const` `:14-25`（`aheadHooks` 遇 Real 补 `Binary('*')`；`pi`→π） |
| `ui/src/pages/index/calculator/expr/macro.js` | 幂与指数宏 | `Power` `:7-34`（`getExpr()`=`'^'+sign`，display 2→²/3→³，aheadHooks 遇 Real 补乘号）· `Exp` `:36-56`（`getExpr()`=`sign+'^'`，behindHooks 遇 Real/Power 补乘号） |
| `ui/src/pages/index/calculator/key-map.js` | 三行按键表 + 反函数表 + 配色 | `c`（4 组配色）`:7-12` · `defaultKeyMap` `:14-52` · `invKeyMap` `:54-92` · `export { c, defaultKeyMap, invKeyMap }` `:94` |
| `ui/src/pages/index/calculator/button.vue` | 单键组件 | props `text`/`expr`/`color`；`@click="$emit('click', expr)"`；圆角 5vh、`:active` opacity .6、字 9vh（40 行） |
| `ui/src/pages/index/index.vue` | 页面 + 暗码分发 | `name: 'calculator'` `:44` · `keyMap` 计算属性 `:62-70` · `display` `:71-73` · `loadDesktopEntrySecret` `:79-104` · `checkSecret` `:105-145` · `click` `:146-149` · `evaluate` `:150-158` · `onShow` `:159-176` |

### 配套服务与版本

| 路径 | 职责 | 关键导出（行号） |
|---|---|---|
| `ui/src/res/version.js` | 版本唯一事实源（7 行） | `nowVersion='1.17.10'` · `buildCode='202610181415'` · `clib='glibc'` · `updateDir='toolchains/glibc'` · `appid='8001687764241342'` · `pstoreBaseUrl='https://store.posc.net'` · `isCvi=false`（`:1-7`） |
| `ui/src/res/calculator-update.js` | 更新策略查询（15 行） | `CALCULATOR_UPDATE_POLICY_URL` `:2` · `automaticUpdatesEnabled(store)` `:3-5` · `queryCalculatorUpdatePolicy(Fetch)` `:6-14` |
| `ui/src/res/calculator-support.js` | 捐赠/反馈客户端（91 行） | `SUPPORT_SERVER_BASE_URL` `:2` · `SUPPORT_IDENTITY_KEY` `:3` · `SUPPORT_BASE_KEY` `:4` · `SUPPORT_BACKUP_PATH` `:5` · `parseDonationAmount` `:7-13` · `supportBaseUrl` `:14-21` · `ensureSupportIdentity` `:23-50` · `supportIdentityOptions` `:51-68` · `createSupportClient` `:69-90` |
| `ui/src/res/calculator-support-attachments.js` | 附件校验 / 脱敏 / 诊断（96 行） | `IMAGE_LIMIT`/`LOG_LIMIT` `:3-4` · `statusPresentation` `:12-15` · `encodeTextBase64` `:16-25` · `redactSupportLog` `:40-47` · `CODES`+`buildSupportDiagnostics` `:48-60` · `allowedPath` `:69-73` · `readLocalSupportAttachment` `:75-88` · `listSupportFiles` `:89-96` |
| `ui/src/pages/tools/support.vue` | 捐赠/反馈页（331 行，`name: 'calculator_support'` `:137`） | `reconnect` `:153-174` · `donate` `:178-180` · `startPoll`/`schedulePoll` `:185-186` · `checkPayment` `:187-189` · `submitFeedback` `:191` · `requireUploadRoom` `:214-218` · `generateDiagnostic` `:254-256` · `goBack` `:272` |

### 后端（配套服务所在进程）

| 路径 | 职责 | 证据 |
|---|---|---|
| `services/api-gateway/compat/support/http.mjs`（13.7KB） | 客户端调用的那些路由的服务端实现 | `/api/support/enroll` `:93` · `/status` `:141` · `/orders` GET/POST `:142-143` · `/orders/<id>/refresh` `:144-145` · `/feedback` GET/POST `:146-150` · `/feedback/<id>/attachments` `:151-154` · `/feedback/<id>/upload-ticket` `:158-161` · `/attachments/<id>(/preview)` `:164-167`；另有 `/api/support/admin/*` 管理路由 `:110-125` |
| `services/api-gateway/compat/support/index.mjs`（5.2KB） | 装配 SupportService + 30s 对账定时器 | `:44`、`:47` |
| `services/api-gateway/deploy/calculator-support.gateway.conf`（101 行） | nginx 反代：10002/10003 双端口 | `:2-3` 注释、`:6-29`（10002→10004）、`:30-101`（10003：`/admin/`→10005、`/api/gateway/`→10005 且 `error_log /dev/null crit`） |

---

## 数据与状态

### 本地存储键（走 Bridge 的 `Datas`/`Dbase`）

| 键 | 写入方 | 读取方 | 内容 |
|---|---|---|---|
| `sys_adaptation_configs` | `settings.vue:2417-2423`（改暗码）、`:1633-1636`（规范化） | `index.vue:91-99`、`other.js:1745` | `desktopEntrySecret`（默认 `'1999'`）、`pageTestSecretEnabled`（默认 `true`）、`enableShell`、`hidePasswordChangeEntry`、`adbSkipPassword` 等适配开关 |
| `auto_update_enabled` | `settings.vue:1024` | `calculator-update.js:4` | 布尔；`=== false` 才关；**读失败视为开** |
| `desktop_pending_update` | `desktop.vue:1643`（读完即置 null） | `desktop.vue:1640` | `{ path }`，上次下载好待安装的 AMR 路径 |
| `ob_boot_trace` | `desktop.vue:1067` | — | 启动阶段打点 `{stage:'tap_<app>', at}` |
| `ob_desktop_messages` | `desktop.vue:1626` | — | 桌面消息红点（不属于计算器，列此备查） |
| `calculator_support_origin` | 未见写入点 [unknown] | `support.vue:160`、`calculator-support.js:4` | 反馈服务基址覆盖值（默认用 `SUPPORT_SERVER_BASE_URL`） |
| `calculator_support_identity_v1` | `calculator-support.js:23-50` | 同左 | `{ secret: 64 hex, fingerprint }` 设备凭证 |

### 文件系统状态

| 路径 | 用途 | 证据 |
|---|---|---|
| `/data/userdata/.calculator-support/identity.json` | 设备凭证文件备份（与 Dbase 双写，两份不一致即拒绝捐赠） | `calculator-support.js:5`、`:23-50` |
| `/userdisk/loli/spell_dict.txt`（+`.tmp`） | 拼音词库，与计算器无关但同属启动后台任务 | `app.js:9-12` |
| `/userdisk/Favorite/loli_v<version>.amr` | 更新包下载落点 | `desktop.vue:1739`、`update.vue:138` |

### 内存态 / 全局

| 名称 | 位置 | 说明 |
|---|---|---|
| `globalThis.calculatorUpdatePolicy` | `app.js:144`、`desktop.vue:812`、`:1700`、`settings.vue:1009`、`:1988`(置 null) | 跨页传递的更新策略 `{version, force}`；`desktop.vue:1700` 会让 force 单调变真（`json.force === true \|\| 已有 force`） |
| `CalculatorCore` 实例 | `index.vue:55`（每个页面实例一个） | 状态：`exprs`、`unit`、`isInv`、`result`、`parensStack`、`isDotActive`（`core.js:8-15`） |
| `keyMap` 按键对象 | `key-map.js` 模块级 | `new Const('e')`、`new Binary('*')` 等**只创建一次，跨页面实例共享** [inferred，理由：模块顶层常量 + `index.vue:65-69` 只做浅展开 `{...base.line2[0]}` 改了 `text` 没换 `expr`] |

### 网络接口

| 接口 | 基址 | 调用点 |
|---|---|---|
| 更新策略 | `https://qq.tesbin.top:10002/api/v1/calculator/update-policy?current_version=…`（调用传 `timeout: 5000`，但主桥把该值原样交给 `CURLOPT_TIMEOUT`，**语义是 5000 秒不是 5 秒**；真机实际行为未验证） | `calculator-update.js:2`、`:6-14`；`jsapi/src/Fetch/Fetch.cpp:1641-1646`、`:195` |
| 版本清单 | `https://sq.kashic.cn/p/loliapp/version4.json` | `base.js:159` → `desktop.vue:1681`、`settings.vue:1933` |
| 版本清单（遗留） | `https://sq.kashic.cn/p/loliapp/files/version.json` | `base.js:161` → `update.vue:123` |
| 更新包 | `createAppDownloadUrl(file)`（`base.js:191-193`）/ `createLegacyAppDownloadUrl`（`base.js:195`） | `desktop.vue:1738`、`update.vue:137` |
| 反馈服务 | `https://luoli.tesbin.top:10003` + `/api/support` + route（timeout 30s，`Authorization: Bearer <deviceId>.<secret>`） | `calculator-support.js:2`、`:69-90` → `support.vue:164-168` |

### 版本字段

- `version.js` 的 `nowVersion`（`1.17.10`）是**界面显示**的唯一事实源；`ui/package.json:4` 的 `version` 决定 **AMR 文件名与 manifest**。两者必须一致，否则出现「装完还提示更新」的反复安装（`00-repo-and-merge.md:116-118` 记录了 2026-10-03 真机事故）[observed]。
- `calculator-update.js:12` 强制校验 `policy.appid === '8001687764241342'`。**只影响「强制更新策略」这条支路**：校验失败时 `desktop.vue:820` 返回 false，但 `:823-831` 仍会继续走 `checkPendingUpdate`，`:1651-1652` 照常查 `version4.json` 普通更新，`settings.vue:1923-1933` 也是独立检查。所以换 appid 表现为「强制更新失效」，不是「全部更新失效」[observed]。

---

## 配置项

| 类别 | 开关 / 常量 | 位置 | 默认 |
|---|---|---|---|
| 计算精度 | `const EPS = 1e-12`（归零/取整阈值） | `core.js:140` | 1e-12 |
| 结果格式 | `.toPrecision(12)` + 去尾零正则 | `core.js:180-182` | 12 位有效数字 |
| 阶乘上限 | `n > 170` 抛错 | `core.js:204-214` | 170 |
| 三角单位 | `unit`：`'rad'` / `'deg'` | `core.js:10`、`toggleUnit` `:25-27` | `'rad'`（按钮文字显示的是**将要切到**的单位，`index.vue:64`） |
| 反函数模式 | `isInv` | `core.js:11`、`:21-23` | `false` |
| 运算优先级 | `!`=5、`^`=4、`u-`=3、`*/`=2、`+-`=1；`^`/`u-` 右结合 | `core.js:322-470` | — |
| 可识别标识符 | 仅 `pi`、`e` | `core.js` `_evaluateExprString` 末段 | 其它报 `'unknown id'` |
| 暗码 | `desktopEntrySecret` | `sys_adaptation_configs`，设置页可改（`settings.vue:444-450`、`:2364-2423`） | `'1999'` |
| 暗码 | `pageTestSecretEnabled` | 同上（`settings.vue:455-461`） | `true` |
| 自动更新 | `auto_update_enabled` | `settings.vue:1022-1026` 切换 | 开 |
| 更新策略 | `CALCULATOR_UPDATE_POLICY_URL` | `calculator-update.js:2` | `qq.tesbin.top:10002` |
| 更新包基址 | `APP_UPDATE_BASE_URL` / `APP_UPDATE_FILES_BASE_URL` | `base.js:105-106` | `sq.kashic.cn/p/loliapp` |
| 视口基准 | `setViewPort(936)` | `app.js:133` | 936（注释称按 960 设计稿） |
| 布局比例 | 显示区 30vh / 键盘 70vh；结果字 15vh；按键字 9vh | `index.vue:209-231`、`button.vue` | — |
| 反馈服务 | `SUPPORT_SERVER_BASE_URL` | `calculator-support.js:2` | `luoli.tesbin.top:10003` |
| 反馈服务域名校验 | 必须 HTTPS、无路径、端口 1-65535 | `calculator-support.js:14-21` | — |
| 捐赠额度 | 100 分 ≤ cents ≤ 1000000 分（1~10000 元） | `calculator-support.js:9` | 预设 1/5/10/20 元 |
| 附件上限 | 图片 5MB、日志 2MB；文件名 ≤120；图片 3 张、日志 1 份 | `calculator-support-attachments.js:3-4`、`:75-88`；`support.vue:214-218` | — |
| 附件可选目录 | 仅 `/userdisk`、`/data/userdata`，禁 `..` 与点开头 | `calculator-support-attachments.js:69-73` | — |
| 轮询 | 6s × 40 次 | `support.vue:186` | ≈4 分钟 |
| 词库自更新 | `SPELL_DICT_URL`、延迟 3s、最小 1024B | `app.js:9-12`、`:98` | — |

---

## 修改风险点

按「改错了会炸什么」排序。**每条都给了理由，别只看结论。**

### P0（改错等于全 App 打不开或全量用户失联）

1. **`app.json:3` 的 `index` 路由** — 它是 App 唯一首屏。改 key 名（如 `home`）会让 `app.js` 的启动页找不到；改文件路径会让整个壳白屏。从**本仓库代码**看，除计算器外没有第二个可达入口（`app.json:4-42` 的其它页面全部要么由暗码、要么由桌面 `openApp` 进入，而桌面本身又只能从计算器进）[inferred，理由：`index.vue:108` 是仓库内通往 `desktop` 的唯一 navTo 之一]。**但宿主 `$falcon` 是否有仓库外的默认路由或外部拉起方式，属 `[unknown]`** —— 见 `01-shell-and-boot.md:24`、`:143`。
2. **`calculator/core.js` 的 4 个标志位语义**（`expr/expr.js:1-40`）— `validateExpr` 的 9 条规则全部读这 4 个布尔（`core.js:60-74`）。把某个对象的 `canProvideBehind` 从 true 改 false，直接后果是**对应按键永久按不下去**（每按一次都被 validate 拒绝且无提示）。这类改动没有测试兜底，只有真机点得出来。
3. **`parensStack` 里 `'{'` 这个哨兵值** — `Root.getExpr()` 推的是 `'{'` 而不是 `'('`（`func.js:47-73`），`ImplicitRightParen.removeHooks` 也推 `'{'`（`struct.js:54-72`），`processExpr` 用 `parensStack[last] !== '{'` 判断（`core.js:76-97`），`getExprs()` 又按 `parensStack.length` 无条件补 `')'`（`core.js:131`）。三处强耦合：**把 `'{'` 统一成 `'('` 会让「√ 后自动闭合」失效，并把补全的右括号数量算错**。
4. **`calculator-update.js:12` 的 appid 白名单** — 写死 `'8001687764241342'`。换 appid（做白标/分立渠道）会让**强制更新策略查询**抛 `'更新策略无效'`（该错误被 `.catch(()=>{})` 吞掉，`app.js:146`），表现为「强制更新不再生效」。**普通更新不受影响**：`version4.json` 检查、设置页手动检查、`checkPendingUpdate` 各自独立，见上一条。
5. **`version.js` 的 `nowVersion` 与 `ui/package.json` 的 `version`** — 双源必须同步。只改一个：装完仍显示旧版、更新提示永远消不掉（00 号文档 `:116-118` 记过真机事故）。

### P1（改错等于某个功能静默失效）

6. **`index.vue:116` 的 `pageTestSecretEnabled` 判断位置** — 它在桌面暗码和 `985211` **之后**。想让「关掉测试入口」变成「关掉全部暗码」，得把它提到最前面；反过来，若把它上移，**设备会变成进不去桌面**（桌面暗码也被拦）[inferred，理由：仓库内无任何页面可从外部跳过计算器页]。是否「只能重装 AMR 救援」取决于宿主有无外部入口，属 `[unknown]`。
7. **`index.vue:159-176` 的 `onShow` 清空逻辑** — 它每次显示都 `clearExprs()`。若为「保留上次输入」去掉它，暗码输入会残留上次结果，`evaluate()` 后 `checkSecret(display)` 比对的是新结果，逻辑上还行，但用户在桌面返回时会看到上次的算式；更危险的是**若同时去掉 `result=null`**（`index.vue:163`），`getDisplay()` 会一直返回旧 `result`（`core.js:472-482`），`checkSecret` 就会重复命中同一个暗码。
8. **`key-map.js` 的模块级单例按键对象** — `new Const('e')`、`new ImplicitRightParen()` 等只在模块加载时构造一次，`index.vue:65-69` 的 `{...base.line2[0], text: unitText}` 只浅拷贝不改 `expr`。若有人给 `Expr` 子类加**实例字段**（比如记住自己属于哪次输入），两个页面实例（计算器 → 桌面 → 返回会新建实例）会共享同一份状态 [inferred，理由：模块级 `const` 无每次工厂调用]。
9. **`calculator-support.js:23-50` 的双写校验** — store 与文件备份不一致时**直接抛错拒绝捐赠**。改 `Datas` 接口签名、改备份路径、或让 `store.flush()` 返回非 `false` 的假值，都会表现为「用户突然不能捐赠」；错误文案 `'设备凭证两份记录不一致…'` 会让用户以为账号被封。
10. **`calculator-support-attachments.js:69-73` 的 `allowedPath`** — 只放行 `/userdisk` 与 `/data/userdata` 前缀。放宽（比如允许 `/tmp`、`/data`）等于让反馈附件读取任意可读文件；收紧（去掉 `/data/userdata`）会让凭证备份目录也进不去。**这是唯一一道本地文件读取白名单**，页面层没有第二道。
11. **`support.vue:214-218` 与 `:261` 的图片预检** — 必须先 `imageReady === true` 才允许上传（`:261`）。去掉这条会把手滑选中的坏图传上去并**占掉 3 张名额之一**（`:217`），用户无法自行删除（未见删除附件的方法 [unknown]）。

### P2（改了不明显坏，但会误导后来人）

12. **`ui/src/pages/tools/update.vue`** — 未注册路由的死页。有人按它改「更新逻辑」会白改；反过来，若把它注册进 `app.json` 当第二个更新入口，它会走**遗留静态 `version.json`** 口径（`base.js:161`），与当前 `version4.json` + 策略接口不一致，出现「两个页面报不同最新版本」。
13. **`ui/src/res/calculator-update.js` 的命名** — 带 calculator 前缀但属 `self-update` 子系统（`files.json:246-250`）。按名字找计算器逻辑的人会误以为算术精度/单位在这里。
14. **`docs/falcon/calculator/*.md`（5 份）** — 其中「摘要校验 + 一次性令牌 + `res/gate.js` / `res/permission.js` 二次校验」在当前检出**不存在**（两文件均无）。照它去改会找不到文件；照它去「补回闸门」则可能把本来能用的暗码链改坏。

### 关于 overlay（改对文件才算改）

计算器相关文件的**事实源分布不统一**，这是最容易被 00 号文档那个决策树坑到的地方：

| 文件 | 属于 | 改哪里 |
|---|---|---|
| `ui/src/pages/index/index.vue` | Layer B overlay（`integrations/loliapp/overlay/ui/src/pages/index/index.vue` 存在） | 改 overlay，再跑 `apply-loliapp-merge.mjs` |
| `ui/src/pages/index/safemod.vue` | Layer B | 同上 |
| `ui/src/res/version.js` | Layer B | 同上（改完 merge 会回灌 `ui/package.json`） |
| `ui/src/res/calculator-support.js`、`calculator-support-attachments.js` | Layer B | 同上 |
| `ui/src/pages/tools/support.vue` | Layer B（`overlay/ui/src/pages/tools/support.vue`） | 同上 |
| `ui/src/pages/index/calculator/**`（core.js、key-map.js、expr/*.js、button.vue） | **不在任何 overlay 里**（`overlay/ui/src/pages/index/` 下只有 `index.vue` 与 `safemod.vue`） | **直接改 `loli/ui/src/…`** |
| `ui/src/res/calculator-update.js` | **不在任何 overlay 里**（overlay 的 `res/calculator*` 只有两个 support 文件） | 直接改 |
| `ui/src/pages/index/desktop.vue`、`ui/src/app.js` | Layer A（desktop-upgrade） | 改 `integrations/loliapp/desktop-upgrade/overlay/…` |

> 结论：**改算术引擎不用走 overlay，改页面和 support 层必须走**。同一个功能横跨三层，别用一条规则套。

---

## 未确认的问题

1. **`services/api-gateway/compat/support/` 在当前检出里是不完整的**：`index.mjs:7-9` 导入 `./payment.mjs`、`./service.mjs`，`http.mjs:6` 导入 `./attachments.mjs`，但该目录下**只有 `http.mjs` 与 `index.mjs` 两个文件**（递归列目录确认）。这三份是被 `.gitignore` 排除、还是尚未提交、还是部署时另有来源 —— [unknown]。如果按本仓库直接部署，`node` 会在 import 阶段就失败 [inferred，理由：ESM 静态 import 缺失即抛错]。
2. **`services/api-gateway/deploy/calculator-support.gateway.conf:1` 自称 `GENERATED FILE: DO NOT EDIT MANUALLY`**，但生成它的脚本未见（`services/api-gateway/` 下无 generator 入口）——改这个文件会不会被覆盖 [unknown]。
3. **域名与端口的对不上**：`.conf` 里 10002 与 10003 都是 `server_name luoli.tesbin.top`（`:9`、`:33`），但客户端把更新策略发到 `qq.tesbin.top:10002`（`calculator-update.js:2`）、把反馈发到 `luoli.tesbin.top:10003`（`calculator-support.js:2`）。`qq.tesbin.top:10002` 的 vhost 不在本文件里（`:3` 注释自述「remains in its existing separate virtual host」），所以 10002 上到底是哪个服务在答更新策略 [unknown]。
4. **`desktop.vue:1694-1697` 主动 `miniapp_cli uninstall 800999911110001` / `800999911110002`** —— 这两个 appid 的来历与卸载必要性无注释 [unknown]。若是误删用户的其它小程序，属严重副作用。
5. **`tools_voice` 路由缺失**：`index.vue:138-139` 用暗码 `1985` 跳 `tools_voice`，但 `app.json:2-42` 没有这个键。是漏注册还是页面已删 [unknown]。
6. **`calculator_support_origin` 由谁写入**：`support.vue:160` 会优先读它，但全仓库搜不到写入点（可能由管理员在设备上手工写）[unknown]。这决定了「能不能把反馈服务指到自建域名」是否真的可用。
7. **附件上传的两条路径哪条生效**：`makeUpload()`（`support.vue:196`，领 ticket 二维码，扫码在外部上传）与 `confirmAttachment()`（`:258-267`，直接 POST base64）同时存在。服务端 `http.mjs:151-154` 有直接上传路由、`:158-161` 有 ticket 路由，两条都实现了 [observed]，但**产品上以哪条为准**没有文档 [unknown]。
8. **`_factorial` 之外是否还有溢出路径**：`core.js:204-214` 只挡 `n>170`；`^` 运算走 `Math.pow`，`9^9^9` 会得到 `Infinity` 并被 `evaluate()` 判成 `'定义域错误'`（`core.js:134-194`）——行为上没问题，但**未在真机验证过大数输入导致的卡顿**[unknown]。
9. ~~`core-features.json` 缺「计算器算术本体」这一条~~ —— **已修复**（2026-10-26）：`knowledge/guardrails/core-features.json:12-19` 现已有 `calculator-core`，`tier: "protected"`（`:15`）。本条留作历史记录：早期版本确实漏了这条，会导致「删掉计算器/重写引擎」不命中硬禁删。
10. **`docs/falcon/calculator/源码映射.md:13` 提到的 `reference-LoliAPP/` 目录在本检出不存在**（`Test-Path` false）——那份「上游固定参考」已失效 [observed]。
