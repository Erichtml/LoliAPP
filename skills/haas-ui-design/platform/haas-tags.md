# HaaS 标签子集

设计页面时只能用以下标签，其余 HTML 标签（p/span/a/button/input 等）不存在。

## 可用标签

| 标签 | 用途 | 约束 |
|---|---|---|
| `div` | 基础容器 | **不能直接放文本**，文本必须用 `text`；层级建议 < 14 层 |
| `text` | 文本渲染 | 不支持子组件；头尾空白会被过滤（保留空白用数据绑定） |
| `image` | 图片 | 必须指定宽高；`resize` 属性：contain/cover/stretch；支持本地 `file://` 与网络 URL |
| `scroller` | 滚动容器 | 唯一可滚动的容器，横/竖向都行（`scroll-direction` 属性）；页面内容超过一屏才用 |
| `canvas` | 画布 | 通过 `createCanvasContext` 或 `getContext('2d')` 绘制 |
| `slider` | 轮播图 | 默认 3 秒间隔 |
| `seekbar` | 滑块 | falcon-ui 组件（FlSeekbar），模板 video.vue 已用 |

## falcon-ui 组件（经全局注册）

模板 `base-page.js` 的 `beforeVueInstantiate(Vue)` 注册 falcon-ui 组件，页面内直接使用：

| 组件 | 用途 |
|---|---|
| `FlButton` | 按钮（type: primary/success/warning/danger） |
| `FlPopup` | 弹出层 |
| `FlProgress` | 进度条 |
| `FlIcon` | 图标（字体图标） |
| `FlCheckbox` / `FlRadio` / `FlSwitch` / `FlSeekbar` | 表单控件 |
| `FlLayout`（fl-row/fl-col） | 24 列栅格布局 |

## 交互与事件

- 点击：`@click`；按压反馈用 `:active` 样式
- 触屏事件：`@touchstart` / `@touchmove` / `@touchend`（模板 reader.vue 有手势翻页示例）
- 组件事件：`@load`（image）、`@changing`/`@change`（seekbar/slider）
- 自定义事件：`$falcon.on/off/trigger`（注册注销成对）
- 跨页面传值：`$falcon.navTo(route, { path, title })` + `this.$page.loadOptions` 读取

## 反模式

- 在 `div` 里直接写文本（必须包 `text`）
- 用 `p` / `span` / `a` / `button` / `input` / `select` 标签
- `v-html` 渲染任意 HTML（用 RichText 组件）
- 超过 14 层的嵌套
- 页面主体用 `scroller` 但没有滚动手势/边界处理
