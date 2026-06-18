# 构建兼容问题记录

记录时间：2026-06-14

## 背景

执行 `tools/updata.sh`，选择 `1. x7 - aarch64` 后，打包与安装成功，但 `aiot-cli` 输出了一批 Weex/Falcon 样式兼容报错与警告。

本次修复策略：

- 只优先处理 `ERROR` 级别问题
- 以最小影响修复，不改业务逻辑
- 尽量保留原有视觉意图
- 避免影响其他页面和组件

## ERROR 清单

### `ui/src/pages/tools/gallery.vue`

- `display: none` 不支持，共 2 处

### `ui/src/pages/tools/settings.vue`

- `box-shadow: 0px 4px 10px rgba(...)` 写法不兼容，共 1 处

### `ui/src/pages/tools/keyboard.vue`

- `justify-content: stretch` 不支持，共 1 处
- 复合选择器 `.key.space` 不支持，共 1 处
- 复合选择器 `.action-btn.cancel` 不支持，共 1 处
- 复合选择器 `.action-btn.confirm` 不支持，共 1 处

### `ui/src/pages/tools/files.vue`

- `align-items: baseline` 不支持，共 1 处
- 后代选择器 `.btn-green .act-text` 不支持，共 1 处

### `ui/src/pages/tools/reader.vue`

- 复合选择器 `.p-btn.sq` 不支持，共 1 处
- 复合选择器 `.p-btn.primary` 不支持，共 1 处

### `ui/src/pages/tools/camera.vue`

- 后代选择器 `.btn-disabled .btn-shutter-outer` 不支持
- 后代选择器 `.btn-disabled .btn-shutter-inner` 不支持
- 后代选择器 `.btn-disabled .btn-record-outer` 不支持
- 后代选择器 `.btn-disabled .btn-record-inner` 不支持
- 后代选择器 `.btn-disabled .btn-record-stop` 不支持

### `ui/src/pages/apps/bilis.vue`

- `animation: ... forwards` 被解析到 `animation-iteration-count: forwards`，不兼容，共 1 处

### `ui/src/pages/apps/xvids.vue`

- `border-color` 使用 8 位十六进制颜色值，共 4 处

### `ui/src/pages/apps/fanqie.vue`

- 后代选择器 `.shelf-card-btn--delete .shelf-card-btn-txt` 不支持，共 1 处

### `ui/src/pages/apps/assis.vue`

- 后代选择器 `.side-header .hdr-btn` 不支持
- 后代选择器 `.side-header .hdr-btn-t` 不支持
- 后代选择器 `.msg-line-heading1~6 .msg-seg/.msg-prefix` 不支持，共 12 处
- 后代选择器 `.history-header-actions .hdr-btn` 不支持，共 1 处

### `ui/src/pages/apps/comic.vue`

- 复合选择器 `.icon-btn.active` 不支持
- 后代选择器 `.icon-btn.active .icon-label` 不支持
- `display: block` 不支持，共 1 处
- 相邻兄弟选择器 `.settings-action + .settings-action` 不支持，共 1 处

### `ui/src/pages/game/wuziq.vue`

- 复合选择器 `.action-btn.primary` 不支持
- 复合选择器 `.action-btn.danger` 不支持
- 复合选择器 `.action-btn.back` 不支持
- 复合选择器 `.empty.small` 不支持
- 后代选择器 `.ctrl-col .action-btn` 不支持
- `display: flex` 不支持，共 1 处

### `ui/src/pages/game/gamer.vue`

- 复合选择器 `.bar-track.thin` 不支持
- 复合选择器 `.bar-fill.hp` / `.mana` / `.ally` / `.enemy` 不支持，共 4 处
- 复合选择器 `.skill-btn.selected` / `.cooling` 不支持，共 2 处
- 复合选择器 `.action-btn.start` / `.pause` / `.home` 不支持，共 3 处
- 复合选择器 `.action-btn.big` 不支持，共 1 处
- `display: flex` 共 5 处
- `border: ...` 简写共 4 处

## WARNING 清单

以下为构建时出现但本轮不优先处理的问题：

- `object-fit`
- `border` 简写
- `text-shadow`
- `pointer-events`
- `resize-mode`
- `theme-default` 缺失提示
- `bridge,global` 模块提示

这些大多不会阻塞打包，但可能导致局部显示与预期略有差异。

## 回归结果

再次执行 `tools/updata.sh`，选择 `1. x7 - aarch64`：

- 构建成功
- 安装成功
- 本轮已清空上述 `ERROR` 级别问题
- 当前剩余为 `WARNING` 级别兼容提示，不影响本次打包与安装

当前仍存在的主要 warning：

- `ui/src/pages/apps/xvids.vue`
  - `resize-mode`
  - `object-fit`
- `ui/src/pages/tools/settings.vue`
  - `object-fit`
  - `border` 简写
- `ui/src/pages/index/desktop.vue`
  - `object-fit`
  - `text-shadow`
  - `border` 简写
- `ui/src/pages/game/gamer.vue`
  - `pointer-events`
  - `border` 简写
- 全局提示
  - `theme-default` 未找到
  - `bridge,global` 模块提示

## 处理结论

本轮遵循“最小影响修复”原则，只处理会触发构建 `ERROR` 的样式问题；剩余 warning 保持不动，避免为消除提示而扩大改动范围。
