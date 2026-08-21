# HaaS 样式子集（640x260 竖屏）

样式系统是 W3C 的子集，必须在这个子集内设计。**超出子集的写法直接不生效或编译失败。**

## 布局：Flexbox 是唯一模型

- **无需写 `display: flex`**，所有元素默认 flex 容器
- `flex-direction` **默认 `column`**（纵向），要横向必须显式 `row`
- `flex` 仅支持**数字**（如 `flex: 1`），不支持简写（`flex: 1 1 auto` 不行）
- `justify-content` / `align-items` / `flex-wrap` 可用
- 盒模型 `border-box`，默认 `overflow: hidden`

## 单位

| 单位 | 可用 |
|---|---|
| `px` | ✓ |
| `%` | ✓ |
| `rpx` | ✓（以 750px 为参考，1rpx = 750 屏宽时的 1px） |
| `vw` / `vh` | ✓ |
| `em` / `rem` / `pt` | ✗ |

## position

- `relative` / `absolute` / `fixed` 可用
- `absolute` 相对最近的定位祖先

## 动效（克制使用）

- `transition` 仅支持 9 个属性：`opacity`、`transform`、`background-color`、`color`、`border-color`、`width`、`height`、`top`、`left`
- `transform` 支持 `translate` / `scale` / `rotate`
- 动画用 `@keyframes`（模板 video.vue 有示例）
- 640x260 屏上动效要克制，一屏最多一处有意义动效

## 渐变与阴影

- `linear-gradient` 仅支持**两色**渐变（`linear-gradient(to right, #a, #b)`）
- `box-shadow` 支持（模板 var.less 有 shadow 变量）
- 无 `backdrop-filter`、无多层阴影特效

## 伪类

- `:active` 可用（按压态）——替代 hover 的交互反馈
- **无 `:hover`、无 `@media` 媒体查询、无 `:focus`**

## 字体

- `font-size` / `line-height` / `font-weight` / `font-family` 可用
- 640 宽屏建议字号阶梯：标题 22、正文 14-17、辅助 11-12（见 `references/typeset.md`）
- 无 `letter-spacing` 精细控制（部分设备不支持）

## 模板现有设计语言（新页面应遵循）

```
背景:      #0B0B0E（深色）
卡片:      #14141A（略亮）
按压态:    :active → 亮一级（如 #1c1c26）
圆角:      12px（工具项）/ 8px（小元素）
强调色:    单一 accent（当前 index 页未定义主色，工具页用 #00e676 绿系）
正文:      #ffffff 主文字 / #666-#777 次要文字
```

## less

- 支持 less，可用变量/mixin（`styles/var.less`、`styles/mixin.less`）
- scoped style 内 `@import "base.less"` 引入基础类

## 反模式（在 HaaS 上不生效的 Web 写法）

- `display: flex` / `flex: 1 1 auto` 简写
- `em`/`rem`/`pt` 单位
- `:hover`、`@media`、`:focus`
- 多色渐变（>2 色）
- `backdrop-filter`、`box-shadow` 多层、`filter`
- grid 布局、浮动布局
- `letter-spacing`（部分设备）
- 负 margin 依赖（flex 下可用但易错）
