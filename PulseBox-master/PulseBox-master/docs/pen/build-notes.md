# 构建系统与开发注意事项

PenClaw UI 使用 `aiot-vue-cli` (v1.0.32) 构建，基于 Rollup + 自定义 Falcon Vue SFC 插件。

## 页面文件结构

每个页面由三个文件组成：

| 文件 | 用途 | 示例 |
|------|------|------|
| `xxx.vue` | 模板 + 样式引用 + 脚本引用 | `pages/aiChat/aiChat.vue` |
| `xxx.ts` | 组件逻辑（data/methods/lifecycle） | `pages/aiChat/aiChat.ts` |
| `xxx.less` | 页面样式 | `pages/aiChat/aiChat.less` |

### 正确写法

`.vue` 文件通过 `<script src>` 引用 `.ts` 文件：

```vue
<!-- pages/xxx/xxx.vue -->
<template>
<div @click="doAction"><text>{{ title }}</text></div>
</template>

<script lang="ts" src="./xxx.ts"></script>

<style lang="less" scoped>
@import './xxx.less';
</style>
```

`.ts` 文件使用**纯 JavaScript**（不能有 TypeScript 语法）：

```js
// pages/xxx/xxx.ts
export default {
    data() { return { title: 'Hello' }; },
    methods: {
        doAction() { $falcon.navTo('otherPage'); },
    },
};
```

---

## 关键陷阱：`<script>` 与 TypeScript

### 陷阱 1：`.vue` 文件缺少 `<script>` 块

如果 `.vue` 文件只有 `<template>` 和 `<style>`，没有 `<script>`，构建插件会输出：

```js
const script = {};  // 所有方法丢失！
```

**症状**：页面能正常渲染，但所有按钮点击、生命周期钩子、计算属性全部无效，没有任何报错。

**原因**：`aiot-vue-cli` 的 `falcon-vue.js` 插件在 `_createScriptString()` 中，当检测不到 `<script>` 块时直接返回 `const script = {}`，不会自动关联同名 `.ts` 文件。

### 陷阱 2：内联 `<script lang="ts">` 包含 TypeScript 语法

如果在 `.vue` 文件内直接写 TypeScript 代码：

```vue
<script lang="ts">
interface Cfg { apiKey: string; }  // ← 构建报错！
export default { ... }
</script>
```

**报错**：

```
构建失败: The keyword 'interface' is reserved (N:0) in xxx.vue?scopeId=...&aiot-vue-cli=script.js
```

**原因**：

1. `falcon-vue` 插件将 `<script>` 内容通过 `load()` 钩子返回为虚拟模块，ID 格式为 `xxx.vue?scopeId=data-v-xxx&aiot-vue-cli=script.js`
2. `@rollup/plugin-typescript` 的 filter 默认匹配 `{,**/}*.{cts,mts,ts,tsx}`，不匹配上述虚拟模块 ID
3. TypeScript 未被转译，原样传给 `@rollup/plugin-commonjs` 的 acorn 解析器
4. acorn 不认识 `interface`、`: string`、`as Foo` 等 TypeScript 语法，抛出 `SyntaxError`

### 陷阱 3：`.ts` 文件中使用 TypeScript 语法

由于 `.ts` 文件通过 `<script src>` 加载后，内容经由 `falcon-vue` 插件的 `load()` 钩子返回（与陷阱 2 相同路径），同样不会被 TypeScript 插件处理。

**以下语法全部不能使用**：

| 语法 | 示例 | 替代方案 |
|------|------|----------|
| `interface` | `interface Cfg { ... }` | 删除，或用注释 `/** @type {{ apiKey: string }} */` |
| 类型标注 | `data(): Conv[]` | 删除冒号及类型：`data()` |
| `as` 断言 | `x as Conv` | 直接删除：`x` |
| 泛型 | `readJSON<Cfg>(...)` | 删除泛型：`readJSON(...)` |
| `enum` | `enum Role { ... }` | 用对象常量替代：`const Role = { ... }` |

### 可正常使用 TypeScript 的文件

独立的 `.ts` 文件（不通过 `<script src>` 加载，而是被其他 `.ts` 文件 `import`）可以正常使用 TypeScript 语法。这些文件由 Rollup 直接处理，`@rollup/plugin-typescript` 的 `resolveId` 钩子会正确匹配 `.ts` 扩展名并进行转译。

例如 `services/ai.ts`、`services/db.ts`、`utils/keyboard.ts` 这些被 import 的服务/工具文件可以保留 TypeScript。

---

## 构建命令与输出格式

```bash
# 开发构建（输出 .js 纯文本，用于调试，不能部署到设备）
pnpm -C ui build              # aiot-cli -p

# 生产打包（输出 .js.bin QuickJS 字节码 + .amr 部署包）
pnpm -C ui package            # aiot-cli -c -q -p

# 完整构建（原生模块 + UI + 打包到 dist/）
./tools/build.sh
```

### 开发构建 vs 生产构建

| 命令 | 输出格式 | 用途 |
|------|----------|------|
| `pnpm -C ui build` | `.js`（纯文本 JS） | 快速调试构建流程，**不能部署到设备** |
| `pnpm -C ui package` | `.js.bin`（QuickJS 字节码） | 部署到设备 |
| `./tools/build.sh` | `.js.bin` + `.amr` 包 | 完整构建（含原生模块编译） |

**关键区别**：设备的 QuickJS 运行时只加载 `.js.bin`（字节码），不加载 `.js`（纯文本）。使用 `build` 命令的输出部署到设备会出现：

```
ERROR fpath(...a//app.js.bin) open failed, errno 2.
ERROR fpath(...a//index.js.bin) open failed, errno 2.
```

**解决**：始终使用 `pnpm -C ui package` 或 `./tools/build.sh` 生成部署产物。

### 产物目录

- `ui/.falcon_/` — 构建中间产物（`.js.bin` 文件、`manifest.json`、`libs/`）
- `ui/8000000564648384.0_1_0.amr` — 部署包（zip 格式，包含 `.falcon_/` 全部内容）
- `dist/` — `build.sh` 复制的 `.amr` 副本

### `.amr` 包内容

```
8000000564648384.0_1_0.amr (zip)
├── manifest.json            # 应用元数据 + 文件校验
├── app.js.bin               # 应用入口（QuickJS 字节码）
├── index.js.bin             # 首页
├── aiChat.js.bin            # AI 对话页
├── aiSettings.js.bin        # AI 设置页
├── keyboard-65ea77e5.js.bin # 键盘工具模块（chunk）
├── app_icon.png             # 应用图标
└── libs/
    └── jsapi_penclaw        # 原生 C++ 模块 (.so)
```

---

## 原生模块 (`sixi`)

`sixi` 是 C++ 原生模块，在 `jsapi/` 目录中编译为 `jsapi_penclaw.so`。它通过 `registerCModuleLoader("sixi", ...)` 注册到 QuickJS 引擎的原生模块加载器中，导出 `Shell` 和 `AudioBridge`。

### `sixi` 加载失败

设备日志中出现以下错误是**已知问题**，说明原生模块未正确部署或注册：

```
ERROR fpath(/etc/miniapp/resources/framework/js_modules/sixi.js.bin) open failed, errno 2.
ERROR ReferenceError: could not load module filename 'sixi'
```

**原因分析**：

设备先尝试从 Falcon 框架的 JS 模块目录 (`/etc/miniapp/resources/framework/js_modules/`) 加载 `sixi`，找不到后报错。`sixi` 应该由 `jsapi_penclaw.so` 中的 `custom_init_jsapis()` 函数通过 C 模块加载器注册，但如果 `.so` 未被 Falcon 运行时正确加载，注册就不会发生。

**排查步骤**：

1. 确认 `jsapi_penclaw.so` 已编译为 aarch64 架构：`file ui/libs/jsapi_penclaw`
2. 确认 `.amr` 包中包含 `libs/jsapi_penclaw`
3. 确认设备上 `/userdisk/miniapp/data/mini_app/pkg/8000000564648384/a/libs/` 目录下有 `jsapi_penclaw` 文件
4. 检查 Falcon 运行时是否自动加载 app 包内的 `libs/` 下的 `.so` 文件

### `global` 模块

`global` 是 Falcon 内置的原生模块，提供键盘输入 API（`startTextEdit`、`textEditFinished`）。设备上应已预装，如果同样加载失败则可能是固件版本问题。

---

## 已知构建警告

以下警告是预期行为，可安全忽略：

| 警告 | 原因 |
|------|------|
| `未找到以下模块: sixi,global` | 运行时原生模块，不是 npm 包 |
| `border-bottom is not a standard property` | Falcon 不支持 `border` / `border-bottom` CSS 属性 |
| `TS5107: Option 'moduleResolution=node10' is deprecated` | TypeScript 版本兼容性警告 |
| `Non-existent export 'X' is imported from src/services/ai.ts` | 类型导出（`interface`）被 TS 编译器擦除但仍被引用，不影响运行 |

---

## 部署

1. 运行 `./tools/build.sh` 完整构建
2. 将 `dist/8000000564648384.0_1_0.amr` 传输到词典笔
3. 设备上的部署路径：`/userdisk/miniapp/data/mini_app/pkg/8000000564648384/a/`
4. 应用 App ID：`8000000564648384`

### `onHomeButtonRelese` 错误

设备日志中反复出现的 `JSButtonEventModuleProxy::onHomeButtonRelese` 是 Falcon 运行时对物理 Home 键的日志，与 PenClaw 应用无关。
