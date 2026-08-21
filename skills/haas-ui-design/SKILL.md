---
name: haas-ui-design
description: 为 HaaS UI 模板（词典笔 miniapp）设计、新建、审核、打磨界面。覆盖 640x260 竖屏的视觉方向、审美决策、布局、配色、字号、动效、状态覆盖、可访问性与反 AI 模板化。当用户要新增页面、改版、审核、打磨、修复 UI，或询问模板设计规范时使用。
---

# HaaS UI Design Skill

> 为嵌入式竖屏（640x260）HaaS UI 应用提供"有审美、不模板化、符合平台约束"的界面设计与审核。
> 融合 taste-skill 的 anti-slop 纪律、frontend-design 的设计方法论、impeccable 的审核工作流、astryx 的文档驱动理念，全部约束重写为 HaaS UI 平台子集。

## 平台事实速查

在动手前必须记住的平台约束（详见 `platform/` 目录，动手前先读 `platform/haas-platform.md`）：

- **屏幕**：640x260 竖屏（宽 640，高 260），一屏即全部。无滚动页面只有 scroller 容器，无 hover 只有 `:active`
- **标签子集**：`div` / `text` / `image` / `scroller` / `canvas`；`div` 内不能直接放文本必须用 `text`；层级不超过 14 层
- **样式子集**：Flexbox 是唯一布局模型（默认 `flex-direction: column`，flex 仅数字）；单位仅 `px`/`%`/`rpx`/`vw`/`vh`；`transition` 限 9 属性；`transform` 支持 translate/scale/rotate；渐变仅两色；`:active` 做按压态
- **生命周期**：App（onLaunch/onShow/onHide/onDestroy）、Page（onLoad/onShow/onHide/onUnload），事件注册必须成对注销
- **组件库**：falcon-ui（FlButton/FlPopup 等）+ 内置组件（见 `platform/haas-falcon-ui.md`）
- **构建**：`tool/build.sh` 四阶段（jsapi 编译 → 同步 .so → 前端依赖 → 打包 .amr）

## 工作流（所有设计任务先走流程）

### 第 1 步：读房间（Design Read）
动手前先明确：这个页面/组件给谁用、在哪个工具上下文（终端/文件/视频/阅读/图片/键盘）、要解决什么。输出一行设计读，例如：
> "Reading this as: 文件管理的操作面板，给触屏操作的用户，倾向深色工具型 + 单一强调色 + 克制动效。"

### 第 2 步：确认方向与约束
- 改版还是新建？改版保留现有视觉身份，只打磨；新建可定新方向
- 遵守模板现有设计语言：深色底（`#0B0B0E`）、卡片 `#14141A`、12px 圆角、`:active` 按压态、单一强调色（当前 `#00e676` 绿色系，见 `checklists/ai-tells.md`）
- 不在 640x260 里做桌面式布局（多列 dashboard、hover 菜单、长表单）

### 第 3 步：选择命令
| 命令 | 用途 | 参考 |
|---|---|---|
| `shape` | 新建/改版页面的 UX/UI 规划 | `references/shape.md` |
| `audit` | 技术审核（5 维评分） | `references/audit.md` |
| `critique` | 启发式 UX 评审 | `references/critique.md` |
| `polish` | 打磨现有页面 | `references/polish.md` |
| `bolder` | 让页面更有视觉个性 | `references/bolder.md` |
| `quieter` | 收敛过度设计 | `references/quieter.md` |
| `distill` | 单屏信息密度治理 | `references/distill.md` |
| `adapt` | 平台/屏幕适配（reconform） | `references/adapt.md` |
| `clarify` | 文案打磨 | `references/clarify.md` |
| `typeset` | 字号层级 | `references/typeset.md` |
| `colorize` | 配色 | `references/colorize.md` |
| `layout` | 间距与 flex 布局 | `references/layout.md` |
| `animate` | 动效 | `references/animate.md` |
| `safety` | 安全边界（路径/命令注入/文件操作） | `references/safety.md` |
| `error-handling` | 异常处理与降级模式 | `references/error-handling.md` |

### 第 4 步：编辑前读质量底线
编辑任何 UI 前先读 `references/craft-floor.md`（质量底线）。若涉及桥接调用、文件操作、命令执行、网络请求，还必须读 `references/safety.md`（安全边界）和 `references/error-handling.md`（异常降级）。

### 第 5 步：构建并自审
改完用 `references/craft-floor.md` 自审，确认无 AI 味、无平台违规、状态覆盖完整。必要时跑 `tool/build.sh` 验证。

## 平台参考索引

- `platform/haas-platform.md` — $falcon 对象、生命周期、事件、app.json
- `platform/haas-tags.md` — 标签子集约束
- `platform/haas-styles.md` — 样式子集（flex/单位/transition/transform）
- `platform/haas-falcon-ui.md` — falcon-ui 组件与全局注册
- `platform/haas-screen.md` — 640x260 设计准则
- `platform/haas-jsapi.md` — jsapi 桥接能力

## 检查单索引

- `checklists/ai-tells.md` — 防 AI 模板化清单（禁 em-dash、禁假数据、一致性锁）
- `checklists/contrast.md` — 深色主题对比度
- `checklists/a11y.md` — 嵌入式可访问性
- `checklists/preflight.md` — 发货前检查

## 页面模式索引

- `patterns/screen-shell.md` — 单屏骨架
- `patterns/list-item.md` — 列表项/网格项
- `patterns/empty-error.md` — 空态/错误态/加载态
- `patterns/form-control.md` — 表单控件
- `patterns/modal-dialog.md` — 对话框/弹层

## 铁律

1. **brief 优先**：用户钉死的方向优先于任何审美偏好
2. **打磨保留，改版替换**：polish 不换世界；redesign 才换
3. **一致性锁**：全应用单一强调色、单一圆角半径、单一字体族，除非有明确理由
4. **克制**：640x260 屏上动效与装饰越少越好，每屏一个视觉焦点
5. **不伪造**：不用假数据、假图标、无意义装饰撑场面
6. **安全有墙**：任何用户输入/页面参数用于路径或命令前必须校验（见 `references/safety.md`），禁止注入风险
7. **异常有路**：桥接不可用、操作失败、数据缺失必须有降级方案和明确提示（见 `references/error-handling.md`），不允许页面崩溃或静默失败
