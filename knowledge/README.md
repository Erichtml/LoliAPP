# 计算器项目知识库

这个目录是「计算器 App」的**机器可读知识库**，供两个消费者使用：

| 消费者 | 用途 | 读什么 |
|---|---|---|
| AstrBot 插件（QQ 侧） | 判断消息是否与项目相关、是否有害、怎么澄清需求 | `guardrails/*.json`、`project.json` |
| DSH（执行侧） | 改代码、构建、发版、排查 | `architecture/*.md`、`index/*.json`、`project.json` |

同一份源，两种投影：JSON 给模型直接塞进提示词（短、结构固定），Markdown 给执行侧按需检索（长、有行号证据）。

---

## 目录

```
knowledge/
├── project.json                  项目总览（身份、版本事实源、构建链、发布通道、硬约束）
├── README.md                     本文件
├── guardrails/
│   ├── intent-rules.json         相关性判定：什么算「跟这个 App 有关」
│   ├── harmful-rules.json        有害判定：三条规则 + 二次判定策略 + 固定拒绝话术
│   └── core-features.json        受保护功能清单（protected 硬禁删 / major 需二次判定）
├── architecture/
│   ├── 00-repo-and-merge.md      仓库拓扑与合并规则（改代码前必读）
│   ├── 01-shell-and-boot.md      壳、启动、路由、jsapi 原生桥
│   ├── 02-calculator-core.md     计算器本体（功能边界、主要流程）
│   ├── 03-update-and-release.md  更新与发布（构建 → 上传 → 客户端升级）
│   ├── 04-qq-and-messaging.md    笔上QQ（账号、登录态、消息链路）
│   ├── 05-media-apps.md          B站 / QQ音乐 / 抖音 / 小说 / 漫画 / 外卖 / 课表 / 商店
│   └── 06-api-gateway.md         后端网关服务
└── index/
    ├── files.json                文件清单（路径 → 角色 → 所属子系统）
    ├── keywords.json             关键词 → 子系统 的检索映射
    └── routes.json               39 个路由 → 页面文件 → 归属层（A/B/C）与应改路径，自动生成
```

### 自检

改完知识库或源代码后跑：

```bash
node knowledge/tools/verify.mjs          # 检查
node knowledge/tools/verify.mjs --strict # 未解析路径也算失败
```

它做三件事：核对每处 `路径:行号` 引用的文件是否存在、行号是否越界（源代码改过行号就会失配）、所有 JSON 是否语法有效。**行号过期会被判失败**，这是防止知识库悄悄烂掉的主要手段。

---

## 证据等级（读 architecture/ 时必须注意）

每一条重要结论都带标签：

- `[observed]` — 有代码出处，引用形如 `ui/src/res/base.js:105`
- `[inferred]` — 由多处证据推断而来，文中写明推断理由
- `[unknown]` — 读不到、不存在或无法确认，**不要当作事实使用**

看到 `[unknown]` 就去代码里重新确认，不要顺着猜。

---

## 已知缺口（截至 2026-10-26，改代码前必看）

### 1. `services/api-gateway/compat/support/` 缺 3 个被 import 的文件

目录里实际只有两个文件：

- `http.mjs`（13.4KB）
- `index.mjs`（5.1KB）

但它们 import 了**不存在的模块**：

- `index.mjs` → `./payment.mjs`、`./service.mjs`
- `http.mjs` → `./attachments.mjs`

已核实：`.gitignore` 没有排除它们，`git ls-files` 也只跟踪那两个。也就是说**按本仓库当前状态直接部署 api-gateway，会在 ESM import 阶段直接失败**。

`[unknown]` — `06-api-gateway.md` 的推断：这说明它更像「放回原工程才能用」的片段，而不是缺提交。线上 10004 那个进程到底跑的是不是这份代码，从本仓库无法证实。**在弄清之前不要「顺手补写」这三个文件**，补错会掩盖真实原因。

### 1b. `services/api-gateway/**` 整体是生成物，不要手改

文件头写着 `GENERATED FILE: DO NOT EDIT MANUALLY`，配合 `source-index.json` 哈希清单。正确改法是改父仓库的 `scripts/export-loliapp-gateway.mjs` 及其输入白名单，再重新导出；直接改会被下次导出覆盖，且哈希校验失配。

### 2. `docs/falcon/calculator/*` 有 5 份文档已过期

这些文档描述了「摘要校验 + 一次性令牌 + `res/gate.js` + `res/permission.js` 二次校验」，但**这些文件在当前检出中不存在**，计算器页也没有这套机制。以源码为准，不要照 doc 实现。

### 3. `pages/tools/update.vue` 是未注册的死页

它不在 `app.json` 的 39 个路由里，且仍走遗留的 `version.json` 口径。当前生效的更新逻辑在 `desktop.vue`。

---

## 绝对不写进这个目录的东西

1. **管理员 QQ 号** —— 硬编码在插件侧，进知识库就等于把权限判定交给提示词，可被注入伪造。
2. **任何密钥、token、cookie、密码** —— 上传令牌、推送 key、SSH 私钥、API key 一律不进。
3. **服务器登录方式** —— 地址可以写（发布域名必须写），账号密码不行。
4. **聊天记录原文、用户数据** —— 审计日志单独走 JSONL/SQLite，不进知识库。

---

## 维护规则

| 时机 | 动作 |
|---|---|
| 改了更新/发布链 | 必须同步 `project.json` 的 `release` / `update_client` 段与 `03-update-and-release.md` |
| 新增或删除子应用 | 必须同步 `core-features.json` 与 `05-media-apps.md` |
| 版本号规则变化 | 必须同步 `project.json` 的 `version` 段 |
| 每完成一个自动化任务 | 由 DSH 侧把新踩的坑补进对应 architecture 文件 |

知识库过期比没有知识库更危险——过期的路径和行号会把改代码的 AI 引到错误位置。**改动核心链路后不更新知识库，视为任务未完成。**

---

## 失败时的兜底

如果判定模型拿不准、或知识库里查不到：

1. 判不准 → 回固定拒绝话术，记审计日志，转人工。
2. 查不到 → `[unknown]`，由 DSH 现读代码，**不要凭印象编**。
