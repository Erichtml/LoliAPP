# 03 更新与发布链（端到端）

> 一句话职责：**版本号怎么定 → 包怎么构建 → 发到哪里 → 客户端怎么发现新版并装上去。**
> 这是「自动发布」要碰的整条链路。改这里任何一环都会让线上的更新提示失效或反复重装。

---

## 1. 版本号：一个事实源，两个消费者

`ui/src/res/version.js`（**事实源在 overlay**：`integrations/loliapp/overlay/ui/src/res/version.js`）：

```js
export const nowVersion = '1.17.10';
export const buildCode = '202610181415';
export const clib = 'glibc';
export const updateDir = 'toolchains/glibc';
export const appid = '8001687764241342';
export const pstoreBaseUrl = 'https://store.posc.net';
export const isCvi = false;
```

两个消费者：

| 消费者 | 用的字段 | 决定什么 |
|---|---|---|
| 客户端界面 | `nowVersion` | 桌面/设置里**显示的版本号、更新比较的基准** |
| 构建产物 | `ui/package.json.version` | **AMR 文件名**（`{appid}.{version 中 . 换 _}.amr`）与 manifest |

`build-loliapp-amr.ps1:68-79` 强制两者一致，不一致直接 throw。注释记录了 2026-10-03 真机事故：不一致会「装完界面还是旧版 → 客户端又提示更新 → 反复安装」。

**改版本的唯一正确姿势**：改 `overlay/ui/src/res/version.js` 的 `nowVersion` → 跑 `apply-loliapp-merge.mjs` 回灌 `ui/package.json` → 再构建。

---

## 2. 构建（详见 `00-repo-and-merge.md` 第 4 节）

`integrations/loliapp/build-loliapp-amr.ps1`：Node 18 → desktop-upgrade `--check` → merge `--check` → 原生桥校验 → 版本一致性 → `patch_aiot_toolchain.js` → `aiot-vue-cli build` → 产物 SHA256 → `verify-loliapp-amr.mjs`。

产物：`ui/8001687764241342.1_17_10.amr`（约 6.2MB，实测 `loli_v1.17.10.amr` 为 6,467,791 字节）。

---

## 3. 发布契约：两个站，同一套接口形态

| 用途 | 站 | 版本契约 | 静态件 |
|---|---|---|---|
| 正式版 | `https://sq.kashic.cn`（slug `loliapp`） | `/p/loliapp/version4.json` | `/p/loliapp/files/<name>` |
| 测试版 | `https://luoliceshi.xiaoya.xyz` | `/p/loliapp/version4.json` | `/p/loliapp/files/<name>` |

测试站是我们自建的（部署在 bixia，podman 容器 `luoliceshi`，`127.0.0.1:11015→8090`，代码 `D:\DSH\工作区\蒸馏\deploy\luoliceshi\server.js`），**接口形状照抄 kashic**，所以客户端换基址就能用。

`version4.json` 真实字段（注意第三个键名里带点）：

```json
{
  "version": "1.17.10",
  "version_loli": "1.17.10",
  "version_versionInfo.txt": "1.17.10",
  "force": false,
  "notes": "…",
  "updated_at": "…"
}
```

kashic 上传（必须 curl，`Invoke-RestMethod` 会报 transport stream EOF）：

```powershell
curl.exe --http1.1 -H 'Expect:' -X POST https://sq.kashic.cn/api/projects/loliapp/releases `
  -H "Authorization: Bearer <key>" -F version=1.17.10 -F notes="…" -F channel=stable -F file=@<amr>
```

静态件必须放 `/p/loliapp/files/` 下，拼到 `/p/loliapp/` 会 404。

---

## 4. 客户端更新逻辑（核心：`desktop.vue`）

**注意：事实源在 `integrations/loliapp/desktop-upgrade/overlay/ui/src/pages/index/desktop.vue`（2299 行）**，不是 `loli/ui/src/` 下那份。下面行号均指 overlay 那份。

### 4.1 常量来源

`desktop.vue:425-426`：

```js
import { APP_VERSION2_URL, AUTH_GET_URL, AUTH_LOGIN_URL, createAppDownloadUrl, openKeyboard } from '../../res/base.js';
import { nowVersion, isCvi } from '../../res/version.js';
```

`ui/src/res/base.js`（同在 overlay）：

```js
APP_UPDATE_BASE_URL      = 'https://sq.kashic.cn/p/loliapp'          // :105
APP_UPDATE_FILES_BASE_URL= 'https://sq.kashic.cn/p/loliapp/files'    // :106
APP_VERSION2_URL         = joinUrl(APP_UPDATE_BASE_URL, '/version4.json')  // :159
createAppDownloadUrl(f)  = joinUrl(APP_UPDATE_FILES_BASE_URL, '/' + f)     // :191-193
```

`ui/src/pages/apps/onion/base.js:62,63,91,96` 有一份镜像副本（洋葱浏览器用）。

### 4.2 三处 `checkUpdate` 副本

| 位置 | 角色 |
|---|---|
| `pages/index/desktop.vue:1669` | **主实现**，桌面进入时触发 |
| `pages/index/safemod.vue:1331` | 安全模式页 fallback |
| `pages/tools/settings.vue:1923` | 设置页手动检查「检查更新」 |

> 另有一个 `pages/tools/update.vue:119` 也写着 `checkUpdate`，但该页面**没有在 `ui/src/app.json` 注册**（39 个路由里没有），且走的是遗留的 `version.json` 口径 —— 它是死页，**不要把它算进「现役三处」**。真要动更新逻辑时，只需处理上表三处。

改更新逻辑时三处必须一起看，否则会出现「桌面提示有新版、设置页说已最新」。

### 4.3 完整流程（desktop.vue）

**① 启动时检查未完成安装**（`:1640-1654`）

读 `$Dbase.read('desktop_pending_update')`，若有 `path` 就直接 `startInstall()`（断点续装），否则 `checkUpdate(true, hooks)`。

**② `checkUpdate(isSilent, hooks)`**（`:1669-1725`）

```
$Fetch.fetch(APP_VERSION2_URL, { method:'GET', timeout:5000 })
  → 解析 JSON（json.body / json.data / res.text()）
  → latestVer = isCvi ? json.version_cvi : json.version
  → isNewerVersion(latestVer, appVersion)
```

`isNewerVersion(latest, current)`（`:1656-1667`）：去掉非数字点号后按段 `parseInt` 逐段比较。

发现新版时（`:1690-1702`）依次做四件事：

1. **卸掉两个历史 appid**：`Shell.exec('miniapp_cli uninstall 800999911110001')`、`…800999911110002`（`try/catch` 包裹）
2. `globalThis.calculatorUpdatePolicy = { version: latestVer, force: json.force === true || 已存在的force }`
3. `force === true` → 立刻 `startDownload(hooks)` **静默强更**
4. 否则 `$falcon.navTo('tools_settings', { updateVersion: latestVer })` 跳设置页让用户手动点

**③ `startDownload(hooks)`**（`:1727-1783`）两条路径

| 条件 | 实现 |
|---|---|
| 有 `$Fetch.downloadFile` | `downloadFile(url, '/userdisk/Favorite/' + fileName, {timeout:600})` + `startDlPoll()` 每 200ms `poll()` 取 `progress`/`done`/`error` 事件（`:1785-1821`） |
| 没有 downloadFile、有 `Shell` | `curl -k -L "url" -o "path"`；有 `execAsync` 就同步等，否则后台起 curl 拿 PID，用 `kill -0 <pid>` 探活（`:1742-1767`、`:1827-1868`） |

文件名固定规则（`:1737`、`:1777`）：`(isCvi ? 'cvi_v' : 'loli_v') + latestVersion + '.amr'` → 例 `loli_v1.17.10.amr`，**必须与发布站上的文件名逐字一致**。
落盘目录固定 `/userdisk/Favorite/`。

**④ 下载完成的判定**（`:1749-1756`、`:1851-1857`）

两条支路判定方式不同：

- **Fetch 主支路**（`:1785-1821`）：订阅下载进度事件并轮询 `poll()`，看到 `isFinished`/落地事件即算完成（`:1791-1810`），**不看文件系统**。
- **Shell/curl 兜底支路**（`:1749-1756`、`:1851-1857`）：`ls -l "<path>"` 输出里**包含文件名**就算成功。

两支路共同的结论：**没有 MD5/SHA256 校验**（对比：平台 `updater` 模块内置 MD5 校验，见第 6 节）。

**⑤ `startInstall()`**（`:1871-1879`）

```js
var command = 'miniapp_cli install "' + this.downloadSavedPath + '" && rm -f "' + this.downloadSavedPath + '"';
if (typeof this.Shell.execAsync === 'function') this.Shell.execAsync(command);
else this.Shell.exec(command);
```

**⑥ 状态机**：`updateStep` = `idle` → `checking` → `downloading` → `ready`（→ 安装）。
`force` 模式下每到 `ready` 就自动 `startInstall()`（`:1753`、`:1811`、`:1855`）。

---

## 5. PRD 第六节「测试版自动安装正式版」的真实可行性

PRD 原话是「自动安装相关能力先留占位，由另一个 AI 解决，包括：正式版检测接口 / 下载地址 / 安装器调用 / 平台权限申请 / 签名哈希校验 / 安装失败提示与重试 / 安装完成后启动正式版」。

**结论：7 项里 4 项已有现成实现**（检测接口 / 下载地址 / 安装器调用 / 平台权限确认无需申请），**2 项完全没有**（哈希校验、安装完成后启动正式版），**1 项只有一半**（失败提示与重试：有下载 `onError` 回调，但没有安装失败的处理，也没有安装结果等待）。具体见下表。测试版要做的不是「从零占位」，而是把 `desktop.vue` 这套逻辑的参数换成正式版 appid，再补这三处。

对照表：

| PRD 要求的能力 | 现有实现 | 位置 |
|---|---|---|
| 正式版检测接口 | `$Fetch.fetch(version4.json)` + `isNewerVersion` | `desktop.vue:1681-1690` |
| 正式版下载地址 | `createAppDownloadUrl('loli_v<ver>.amr')` | `base.js:191-193` |
| 安装器调用接口 | `miniapp_cli install <path>` | `desktop.vue:1875` |
| 平台权限申请 | 无需（Shell 已可用） | — |
| 安装包签名/哈希校验 | **缺失**（只有 `ls -l` 存在性判断） | `desktop.vue:1749` |
| 安装失败提示与重试 | **部分**：`:818` 那处重试是**下载失败**的 `onError` 重试（在 `checkForcedUpdateOnEntry`（`:807`）里，不是安装失败）；安装失败没有任何处理 | `desktop.vue:807-820` |
| 安装完成后启动正式版 | **缺失**（`miniapp_cli install` 后没有 `miniapp_cli start`） | — |

**待补的三件事**：
1. 哈希校验（发布站有 `asset.digest`，客户端应校验后再装）
2. 安装失败的重试与用户提示（现在 `try/catch` 全部吞掉）
3. 安装完成后 `miniapp_cli start <正式版 appid>`（或 `$falcon` 的应用栈接口）

---

## 6. 平台其实自带 updater / pm 模块（当前完全没用）

`docs/falcon/official/jsapi/system/falcon/updater.md`（254 行，官方文档 2026-09-13 提取）：

```js
updater.isReady()
updater.getUpdateInfo(appid, ({ status, checkResult }) => {})   // ST_UP_TO_DATE / ST_HAS_NEW_VERSION / ST_DOWNLOADING / ST_DOWNLOAD_DONE / ST_INSTALLING / ST_DOWNLOAD_PAUSED
updater.startDownload(appid, ({ result, reason }) => {})        // DL_REASON_ABORT_MD5_MISMATCH 等
updater.installUpdate(appid, ({ result }) => {})                // INS_SUCCESS / INS_ERROR_NO_INSTALL_PACKAGE / …
updater.on('ready', …)
updater.on('updateInfo', ({ event, info }) => {})               // EVT_DOWNLOAD_PERCENT_CHANGE 带 info.downloadPercent
```

`docs/falcon/official/jsapi/system/falcon/pm.md`（194 行）：

```js
pm.installPackage(absPath, r => {})   // SUCCESS=0 / INS_ERROR_FILE_NOT_EXIST=2 / INS_ERROR_FAILED_INVALID_AMR=3
pm.removePackage(appId, r => {})      // RM_ERROR_NOT_EXIST=50 / RM_ERROR_NOT_ALLOWED=51
pm.getPackageInfo(appId)              // {appid,name,version,icon,installPath,flag}
pm.getInstalledPackages()             // 同上数组
pm.on('package', ({type}) => {})      // installed / removed / updated
```

**关键未知**：`updater.getUpdateInfo(appid)` 的版本从哪查——平台自建更新服务器？项目为什么绕开它自己实现了整条链（`pstoreBaseUrl` 指向 `https://store.posc.net`，说明平台市场是存在的）？这可能是历史原因，也可能是平台接口在当前固件上不可用。**这是能否大幅简化自升级实现的关键，值得实测一次。**

`pm.installPackage` 相对 `miniapp_cli install` 的优势：能拿到结构化错误码、且有 `pm.on('package')` 事件可感知安装结果；`miniapp_cli` 只有命令输出。

---

## 7. 风险清单（自动发布必须处理）

1. **版本双源不一致** → 装完显示旧版、反复提示更新（已有闸门拦截，但 AI 改代码时最容易踩）
2. **文件名不一致** → 客户端按 `loli_v<ver>.amr` 拼 URL，发布站上叫别的名字就 404
3. **静态件放错目录** → 必须在 `/p/loliapp/files/`，放 `/p/loliapp/` 直接 404
4. **下载无哈希校验** → 半包/损坏包会被 `miniapp_cli install` 接受或产生难排查的失败
5. **`try/catch` 吞异常** → 所有网络/下载失败只写 `logDesktopTrace`，用户看不到原因
6. **三处 `checkUpdate` 副本** → 改一处不改其余，行为不一致
7. **`miniapp_cli uninstall 800999911110001/2` 是硬编码历史遗留** → 每次发现新版都会执行，若将来这两个 appid 有意义需重新评估

---

## 8. 未确认的问题

- 平台 `updater.getUpdateInfo` 的版本源与可用性（未实测）。间接证据已确认：在 `loli/jsapi/` 全目录搜 `updater` / `installPackage` / `getPackageInfo` **零命中**，说明它们不是项目自建的原生桥，而是平台内置的 JS 模块；`updater.md:168` 与 `updater.md:228` 两处都写了「升级模块就绪前，调用 getUpdateInfo 会直接回调失败」，即存在 ready 前置条件。真正的可用性只能在真机上验。
- ~~`ui/src/pages/tools/update.vue:119` 与 `safemod.vue:1331` 的 `checkUpdate` 是否仍被入口调用（可能已是死代码）~~ → **已确认**：`update.vue` 未在 `ui/src/app.json` 注册（39 个路由里查无此页），是死页；`safemod.vue` 由 `ui/src/pages/index/index.vue:112` 的 `$falcon.navTo('safemod', { from: 'index' })` 进入（暗码/兜底分支），是现役页面。
- `isCvi` 恒为 `false`，`version_cvi` 分支实际不走——是否为其它产品线预留。
- `desktop_pending_update` 的写入点在哪（`checkPendingUpdate` 只读+清空），未定位写入方。
- 强制更新策略 `calculatorUpdatePolicy.force` 除了 `version4.json` 的 `force` 字段外还有哪些设置入口（`:818` 附近疑似有本地模拟开关）。
