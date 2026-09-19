# Falcon API 到计算器

| Falcon 能力 | 计算器实现 | 说明 |
|---|---|---|
| `<div>` / `<text>` | `index.vue`、`button.vue` | 显示区、键盘和状态文本 |
| 组件 `click` 事件 | `Button` → `click(expr)` | 输入表达式对象 |
| 页面显示生命周期 | `mounted()`、`onShow()` | 清空状态并预热计算核心 |
| `$falcon.navTo` | `desktop.vue`、`index.vue` | 桌面进入计算器及结果路由 |
| Native 数据模块 | `index.vue` 的配置读取 | 获取入口配置；不参与纯数学求值 |
| 全局权限事件/令牌 | `gate.js`、`permission.js` | 隐藏页面的作用域校验 |

## 当前集成结论

计算器使用了 Falcon UI 和导航能力，但源码位于独立的 `ui` 应用。当前笔上 QQ 的 `device/src/app.json` 没有直接声明这组计算器页面，因此文档将“使用 Falcon API”和“已集成到笔上 QQ”明确区分。
