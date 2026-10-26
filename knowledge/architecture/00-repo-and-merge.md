# 00 仓库拓扑与合并规则（改代码前必读）

> 这份文档回答一个问题：**要改的东西，实际该改哪个文件才不会在构建时被覆盖或被闸门拦住。**
> 这是本知识库里最容易让人犯错的一份。先读它，再读其它。

---

## 1. 两个仓库、三层文件

```
D:\DSH\工作区\笔上QQ\                    ← 父仓库（工程侧）
├── scripts\                             ← 构建/合并/校验脚本（apply-loliapp-*.mjs, verify-*.mjs）
├── test\                                ← 100 个 loliapp-*.test.mjs 契约测试
├── integrations\loliapp\
│   ├── overlay\ui\src\                  ← ★ 笔上QQ 接入包「事实源」（60 个文件）
│   ├── desktop-upgrade\                 ← ★ 桌面集成「事实源」（17 个文件）
│   ├── native-qq-cleanup\                ← 原生清理（6 个文件）
│   └── build-loliapp-amr.ps1            ← 唯一构建入口
├── docs\falcon\                         ← Falcon 文档包「事实源」（127 份）
└── loli\                                ← LoliAPP 检出（独立 git 仓库，上游 Loliyer520）
    └── ui\src\                          ← ★ 合并产物（不是事实源！）
```

三层含义：

| 层 | 位置 | 性质 |
|---|---|---|
| 事实源 | `integrations/loliapp/overlay/`、`desktop-upgrade/`、父仓库 `docs/falcon/` | **改这里** |
| 产物 | `loli/ui/src/`、`loli/docs/falcon/` | **会被覆盖/校验**，改了可能丢失或导致构建失败 |
| 后端 | `loli/tools/`、`loli/rime/`、`loli/jsapi/`（**jsapi 只有一部分**：`apply-loliapp-desktop-upgrade.mjs:6-12` 清单里的 6 个 jsapi 文件属 Layer A，其余直接改） | 未被 overlay 覆盖的部分直接改 |
| 生成物 | `loli/services/api-gateway/` | **禁止手改**（每个文件首行 `GENERATED FILE: DO NOT EDIT MANUALLY`）。改父仓库 `scripts/export-loliapp-gateway.mjs` 的输入白名单后重新导出，详见 `06-api-gateway.md` |

`loli/docs/falcon/` 是父仓库 `docs/falcon/` 的**镜像**，同步规则见 `docs/falcon/README.md:283-310`：改事实源后跑 `node scripts/check-falcon-docs-sync.mjs --sync`，`npm run check:docs` 校准（退出码 0=同步，1=漂移）。只改镜像会被判为漂移。

---

## 2. 两层 overlay（必须改事实源）

有**两个** overlay 层，各管一批文件，**应用顺序固定：先 desktop-upgrade（公共快照），再 overlay（QQ 接入包），最后两个 `--check`**（`integrations/loliapp/desktop-upgrade/README.md:11`）。

### Layer A：`integrations/loliapp/desktop-upgrade/overlay/`（15 个文件）

清单硬编码在 `scripts/apply-loliapp-desktop-upgrade.mjs:6-12`：

```
ui/src/app.js
ui/src/pages/index/desktop.vue          ← ★ 更新检查/下载/安装逻辑全在这里
ui/src/pages/tools/{keyboard,shell,files,camera}.vue
ui/src/res/rime_keyboard_core.js
jsapi/src/bridge.cpp
jsapi/src_s6/bridge.cpp
jsapi/src/Datas/{Datas.cpp,Datas.h,SharedClipboardFile.h}
jsapi/src/Spell/Spell.cpp
jsapi/src/HttpServer/{HttpServer.cpp,HttpServer.h}
```

它自称「计算器的公共 UI/原生改动快照」——桌面、键盘、文件管理、相机、app 启动、Rime、原生 HTTP 及 TXT 剪切板。`--check` 失败信息：`Desktop集成源码漂移：<relative>` 或 `缺少：<relative>`（`apply-loliapp-desktop-upgrade.mjs:21`）。**check 失败不会覆盖工作副本**（README:7）。

README 明确边界（`desktop-upgrade/README.md:6`）：

> QQ、版本、反馈及外部键盘服务模块仍在上级 `integrations/loliapp/overlay/`，**禁止在这里复制第二份**。

### Layer B：`integrations/loliapp/overlay/ui/src/`（60 个文件）

**在 `loli/ui/src/` 里的同名文件是合并产物**：

- 页面：`pages/apps/{assis,bilis,chats,chaty,douyins,music,novel,qqbot,qqbot_new,rccws,wyYYY}.vue`、`pages/apps/qqbot/*.vue`（8 个）、`pages/index/{index,safemod}.vue`、`pages/tools/{gallery,keyboard,settings,shell,support,video}.vue`、`pages/apps/wyyyyv/netEase.js`
- 模块：`res/` 下 `qq-*.js`（20 个）、`qqbot.js`、`chaty.js`、`base.js`、`version.js`、`calculator-support.js`、`calculator-support-attachments.js`、`music.js`、`douyin-config.js`、`api-gateway-client.js`、`keyboard-external-service.js`、`keyboard-external-session.js`、`video-layout.js`

**结论**：想改 `qqbot.vue`、`qq-account.js`、`base.js`、`version.js`、`calculator-support.js`、`desktop.vue`、`app.js` 这些，改 `loli/ui/src/` 里那份是**错的**——下次跑 overlay 脚本会把事实源覆盖回去，`--check` 也会报不一致。

**特别注意**：`desktop.vue` 属 Layer A。所有更新检查、下载、安装逻辑（`checkUpdate:1669-1725`、`startDownload:1727-1783`）改的都是 `integrations/loliapp/desktop-upgrade/overlay/ui/src/pages/index/desktop.vue`，不是 `loli/ui/src/pages/index/desktop.vue`。两份看似一样，但只有前者会被保留。

---

### Layer C：不在任何 overlay 里的文件（直接改 loli）

不是所有 UI 文件都被 overlay 管。已核实**不受两层 overlay 管理**的：

- `ui/src/pages/index/calculator/`（整个算术引擎：`core.js` 483 行、`key-map.js`、`button.vue`、`expr/` 6 个模块）
- `ui/src/res/calculator-update.js`（强制更新策略查询）
- `ui/src/rccws.js`（桌面消息渲染，55.7KB）
- `ui/src/pages/apps/` 下不在 Layer B 清单里的页面（如 `timetable.vue`、`webui.vue`、`comic.vue`、`shop.vue`、`foods.vue`、`onion.vue`、`tools/index.vue`、`widthtest.vue`、`assisMd.vue`）
- `loli/rime/`、`loli/tools/`（例外：`loli/services/api-gateway/` 是生成物，见上表）

**判定方法**：把目标相对路径拿去和 `integrations/loliapp/desktop-upgrade/overlay/`（15 个）与 `integrations/loliapp/overlay/`（60 个）比一遍。两层都没有 = 直接改。

**注意易错点**：同一功能会横跨三层。比如「计算器」——
`index.vue`（Layer B）、`desktop.vue`（Layer A）、`calculator/core.js`（Layer C）。
不能用一条规则套所有文件。

---

## 3. 合并脚本做了什么（`scripts/apply-loliapp-merge.mjs`，344 行）

三件事（脚本头注释 `:1-17`）：

1. **用 overlay 覆盖/新增**目标文件。
2. **定点文本改写**（锚点替换）四个文件：`ui/src/pages/apps/qqbot.vue`、`ui/src/app.json`、`ui/src/pages/index/desktop.vue`、`ui/src/pages/tools/settings.vue`、`ui/src/pages/tools/gallery.vue`。
3. **校验**：overlay 每个文件与目标一致 + `ui/src` 里不出现任何第三方中转域名。

关键行为：

- **幂等**：重复执行不会重复插入；`--check` 只校验不写文件（`:13`）。
- **锚点必须命中**：`replaceAll()` 找不到锚点直接 `throw new Error('合并规则未命中：' + label)`（`:52`）。**这是硬失败，不是跳过。**
- **规则自身含锚点时**用出现次数判断是否已应用（`:46-55`），否则会误判。
- **overlay 删除必须显式登记**在 `REMOVED_OVERLAY_FILES`（`:101`），否则目标仓库留下无 import 的死文件。
- **`app.json` 用结构化修补**（JSON.parse → 增删 → stringify，`:103-110`），因为文本插入对"已合并态"不幂等，真机曾出现 `entry/shop/deploy/mode/custom` 各重复注册 2~3 次。
- **EOL 处理**：仓库可能是 CRLF，规则文本用 LF 写、再按原样还原（`:61-64`）。

`settings.vue` 的锚点规则里带着**贡献者名单**（`:83-94`，含 QQ 号）。自动改这个文件时最容易被锚点失配拦住。

---

## 4. 构建闸门（`integrations/loliapp/build-loliapp-amr.ps1`，110 行）

顺序与失败后果：

| # | 步骤 | 失败信息 |
|---|---|---|
| 1 | `Resolve-Node18` | 必须 **Node 18**。`$env:BIXIA_NODE_BIN` 可指定；否则当前 node 是 18 就用它，不然 `npm exec --yes --package=node@18` 拉一份（`:40-57`） |
| 2 | `apply-loliapp-desktop-upgrade.mjs --check` | `Desktop集成源码未同步，先校对desktop-upgrade/overlay，禁止静默覆盖本地改动。` |
| 3 | `apply-loliapp-merge.mjs --check` | `笔上QQ overlay未同步，禁止构建漂移产物。` |
| 4 | `verify-loliapp-desktop-native.mjs` | `原生桥缺少跨应用键盘或QQ清理能力…`（查 `jsapi/produce/libjsapi_bridge_x7.so`） |
| 5 | 版本一致性 | `版本号不一致：ui/package.json=…，version.js nowVersion=…`（`:68-79`） |
| 6 | `npm install`（缺 aiot-vue-cli 时） | — |
| 7 | `tools/patch_aiot_toolchain.js`（需 `LOLIAPP_NATIVE_TARGET=x7`） | — |
| 8 | `aiot-vue-cli build -c -q -p -s` | — |
| 9 | 产物存在性 + SHA256 + `verify-loliapp-amr.mjs` | `构建结束但没有产物` / `产物校验失败` |

产物名规则（`:99`）：`{appid}.{version 中 . 换 _}.amr`，例如 `8001687764241342.1_17_10.amr`。

### 两个必须记住的坑

**坑 1：版本号双源**（`:68-79` 注释记录了 2026-10-03 真机事故）
`ui/src/res/version.js` 的 `nowVersion` 决定**界面显示的版本**；`ui/package.json` 的 `version` 决定 **AMR 文件名与 manifest**。不一致会导致「装完界面还是旧版 → 客户端又提示更新」的反复安装。
正确做法（脚本抛错信息里写明的）：**改 `integrations/loliapp/overlay/ui/src/res/version.js` → 跑 `apply-loliapp-merge.mjs` 回灌 `package.json` → 再构建。**

**坑 2：ES module 作用域污染**（`:17-21` 注释）
当 LoliAPP 检出放在带 `"type": "module"` 的父目录下时，`loli/tools/*.js`（CommonJS，用 `require`）会报 `require is not defined in ES module scope`。靠 `loli/tools/package.json`（`{"type":"commonjs"}`）隔离，**该文件必须随检出一起存在，缺失则第一步就失败**。

---

## 5. 改代码决策树

```
目标文件在 Layer A（desktop-upgrade，15 个）里？
├─ 是 → 改 integrations/loliapp/desktop-upgrade/overlay/<相对路径>
│        └ 改完 node scripts/apply-loliapp-desktop-upgrade.mjs --target <loli>（应用）
└─ 否 → 在 Layer B（60 个）里？
         ├─ 是 → 改 integrations/loliapp/overlay/<相对路径>
         │        └ 改完 node scripts/apply-loliapp-merge.mjs --target <loli>（应用）
         └─ 否 → 改 loli/<相对路径>（不受 overlay 管理：tools/、rime/、部分 jsapi/、ui/src 里没被两层覆盖的文件；⚠ services/api-gateway 是生成物例外，见上表）
                  └ 例外：app.json / settings.vue / gallery.vue / qqbot.vue / desktop.vue 属「定点改写」目标，
                     即使不在 overlay 文件清单里，也要确认 merge 的锚点仍能命中（跑 --check）

要改版本号？
└─ 改 integrations/loliapp/overlay/ui/src/res/version.js 的 nowVersion → merge 回灌 ui/package.json

改完必须按顺序跑：
  1) node scripts/apply-loliapp-desktop-upgrade.mjs --target <loli>
  2) node scripts/apply-loliapp-merge.mjs --target <loli>
  3) 两个 --check 都过（构建脚本也会自动再查一遍）
  4) node --test test/                                            （100 个契约测试）
  5) pwsh -File integrations/loliapp/build-loliapp-amr.ps1 -Target <loli> -NativeTarget x7
```

**原生桥的特殊约束**（`desktop-upgrade/README.md:20-24`）：x7 原生库必须用本地工具链重编（Bootlin GCC7.3，Release，静态 libstdc++/libgcc），**不要把上游预编译的 `.so` 直接换入**；S6 已补源但本轮未重编未验收，**不能把 x7 包当 S6 包发布**，构建守卫会拒绝。改 `jsapi/src/**` 后必须重编对应平台的 `.so`。**注意：`verify-loliapp-desktop-native.mjs:5-11` 只检查二进制兼容性与固定能力字串，没有「源码改了却没重编」的一致性校验** —— 漏编不会被这个闸门拦住（旧库已含这些字串时尤其查不出），只能靠人审或真机验证。

---

## 6. 现有质量资产（不要绕过它们）

父仓库 `test/` 下有 **100 个 `loliapp-*.test.mjs`** 契约测试，覆盖账号、消息窗口、媒体、键盘、版本单一事实源、桌面保留、合并、AMR 校验等。其中与自动化最相关的：

- `test/loliapp-merge.test.mjs`（11.2KB）— overlay 合并与幂等
- `test/loliapp-version-single-source.test.mjs`（4.4KB）— 版本双源一致性
- `test/loliapp-amr-verify.test.mjs`（6.4KB）— 产物校验
- `test/loliapp-desktop-preservation.test.mjs`（3.8KB）— 桌面改动保留
- `test/loliapp-desktop-upgrade.test.mjs`（1.3KB）— desktop-upgrade 同步

`PRD` 要求「测试/构建/打包脚本沿用项目已有方案」，指的就是这套：**合并 check + 契约测试 + 构建 + AMR 校验**，不要另起炉灶。

---

## 7. 上游升级时（同步 Loliyer520/LoliAPP 新版本）

脚本头注释明确写了（`:9-11`）：

> `qqbot.vue` / `qqbot.js` 从 2026-09-13 起整体进入 overlay，不再靠锚点逐处改写——这两份文件相对上游改动过大，逐处锚点在后续维护里已经无法可靠复现产物。**上游升级时必须重新审计 overlay 冲突，再重新跑构建与校验。**

所以上游快进后，第一件事是：`apply-loliapp-desktop-upgrade.mjs --check` 与 `apply-loliapp-merge.mjs --check`，把锚点失配逐条修掉，再构建。**不要在上游快进后直接构建**——闸门会拦住，但修起来比重来更贵。

---

## 8. 未确认的问题

- `ui/src/app.json` 属 merge 的结构化修补目标，但不在任何 overlay 文件清单里——它是「宿主页面注册表」。merge 对它的处理**只做两件事**（`scripts/apply-loliapp-merge.mjs:125-144`）：① 按 `REQUIRED_PAGE_PATHS`（`:106-119`，11 个键）补齐或修正路径；② 按 `FORBIDDEN_PAGE_KEYS`（`:123`，目前只有 `apps_qqbot_login`）删除。
  - **它不会删除其他未登记的页面键**（早前版本这里写过「否则页面键会被删」，是错的）。
  - 但如果你新加的页面需要 merge 每次都保证它存在（例如未来在上游换基后仍要保留），仍应登记进 `REQUIRED_PAGE_PATHS`；否则「存在」这件事只由当前检出维持，不受脚本保护。
- `loli/services/` 下只有 `api-gateway/` 一个子系统，而它是**生成物**，不能直接改（见上表与 `06-api-gateway.md`）。
- `loli/rime/` 未见 overlay 管理，暂判「直接改」，但 `verify-loliapp-amr.mjs`（9.4KB）是否对这些路径有额外约束尚未逐一读过。（`loli/services/` 已确认只有 `api-gateway`，且是生成物，见上。）
- `verify-loliapp-amr.mjs` 具体校验哪些项（流程页、控制面域名、原生库一致性）只从注释得知，未读实现。
