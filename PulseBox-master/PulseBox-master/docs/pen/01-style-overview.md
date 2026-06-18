# 界面设计规范

PulseBox / Falcon miniapp 视觉设计系统。

## 设计参数

| 参数 | 值 | 说明 |
|------|-----|------|
| 设计宽度 | 840px | `App.setViewPort(840)` 运行时缩放 |
| 屏幕高度 | 234px | 宽窄横屏（车载/嵌入式显示设备） |
| 主题 | 纯深色 | 无浅色主题，MD3 风格 |
| 预处理器 | LESS | 每个 `.vue` 文件独立引入 |
| Token 文件 | `ui/src/styles/common.less` | 全局设计变量 |

## 布局规则

- **仅使用 flexbox**，无 CSS Grid
- 页面根容器：`840×234px`，`flex-direction: column`
- 内容区：`flex: 1` 填充剩余空间
- 滚动容器：Falcon 原生 `<scroller scroll-direction="vertical">`
- 水平滚动：`<scroller scroll-direction="horizontal" :show-scrollbar="false">`

## 原生元素

Falcon 运行时仅支持四种原生元素：

| 元素 | 用途 |
|------|------|
| `<div>` | 通用容器，flex 布局 |
| `<text>` | 文本渲染，支持 `lines` 属性截断 |
| `<image>` | 图片，`resize="contain"` 或 `"cover"` |
| `<scroller>` | 滚动容器 |

**无** `<input>`、`<button>`、`<a>`、`<video>` 等标准 HTML 元素。文本输入通过原生键盘 API 实现。

## 交互反馈

- **按下状态**：`:active` 伪类，背景切换为 `@bg-elevated`，边框切换为 `@accent-primary`
- **无过渡动画**：仅进度条 `width 120ms` 和歌词滚动 `transform 260ms`
- **Toast 提示**：底部居中胶囊，浅色背景 `#e6e0e9` + 深色文字 `#1d1b20`

## 状态模式

### 加载态
```
<view class="empty-block">
    <text class="empty-text">加载中...</text>
</view>
```

### 空态
```
<view class="empty-block">
    <text class="empty-text">暂无数据</text>
</view>
```
文字颜色 `@text-muted`，居中显示。

### 错误态
```
<text class="error-text"> → font-size: 10px; color: #ff8f8f
```
仅在全屏播放器中使用，未 token 化。

## 文件组织

每个页面三件套：
```
pages/xxx/
├── xxx.vue     模板（<template> + <style lang="less" scoped>）
├── xxx.ts      逻辑（export default { data(), onShow(), ... }）
└── xxx.less    样式（@import '../../styles/common.less'）
```

部分页面只有 `.vue` + `.ts`（无独立 `.less`），样式写在 `.vue` 的 `<style>` 块内。
