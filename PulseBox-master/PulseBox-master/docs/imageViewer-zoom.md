# 图片预览缩放功能文档

## 概述

基于 Vue 3 + TypeScript 实现的图片预览组件，支持放大、缩小和重置操作。使用 CSS `transform: scale()` 实现缩放，通过底部工具栏按钮触发。

**无手势缩放（pinch-to-zoom）**，仅支持按钮点击操作。

---

## 文件结构

```
ui/src/pages/
├── imageViewer.vue   # 模板：Header + 图片容器 + 工具栏
├── imageViewer.ts    # 逻辑：缩放状态与方法
└── imageViewer.less  # 样式：布局与主题变量
```

---

## 核心代码

### imageViewer.vue

```vue
<template>
    <div class="image-viewer-page">
        <div class="header">
            <text class="back-btn" @click="closePage">返回</text>
            <text class="header-title">{{ title }}</text>
        </div>
        <div class="image-container">
            <image
                class="preview-img"
                :src="url"
                resize="contain"
                :style="{ transform: 'scale(' + scale + ')' }"
            />
        </div>
        <div class="toolbar">
            <text class="toolbar-btn" @click="zoomOut">-</text>
            <text class="toolbar-btn" @click="resetZoom">重置</text>
            <text class="toolbar-btn" @click="zoomIn">+</text>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('imageViewer.less');
</style>

<script>
import imageViewer from './imageViewer';
export default imageViewer;
</script>
```

### imageViewer.ts

```ts
import { defineComponent } from 'vue';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ url: string; title: string }>,
            url: '',
            title: '',
            scale: 1        // 当前缩放比例，1 = 原始大小
        };
    },

    mounted() {
        this.url = this.$page.options?.url || '';
        this.title = this.$page.options?.title || '图片预览';
    },

    methods: {
        // 放大：每次 +0.25，最大 4 倍
        zoomIn() {
            this.scale = Math.min(4, this.scale + 0.25);
        },

        // 缩小：每次 -0.25，最小 0.5 倍
        zoomOut() {
            this.scale = Math.max(0.5, this.scale - 0.25);
        },

        // 重置为原始大小
        resetZoom() {
            this.scale = 1;
        },

        // 返回上一页
        closePage() {
            $falcon.back();
        }
    }
});
```

### imageViewer.less

```less
@import '../styles/common.less';

.image-viewer-page {
    width: @screen-width;       // 840px
    height: @screen-height;     // 234px
    background-color: @bg-deep;
    display: flex;
    flex-direction: column;
}

.header {
    height: 46px;
    padding: 0 @spacing-md;
    display: flex;
    flex-direction: row;
    align-items: center;
    background-color: @bg-primary;
    border-bottom-width: 1px;
    border-bottom-color: @border-color;
}

.back-btn {
    font-size: @font-md;
    color: @accent-primary;
    margin-right: @spacing-md;
}

.header-title {
    flex: 1;
    font-size: @font-md;
    color: @text-primary;
    font-weight: bold;
    lines: 1;
}

.image-container {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: #000;
}

.preview-img {
    width: 100%;
    height: 100%;
}

.toolbar {
    height: 50px;
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-around;
    background-color: @bg-secondary;
}

.toolbar-btn {
    padding: 8px 16px;
    font-size: @font-md;
    color: @text-primary;
    background-color: @bg-tertiary;
    border-radius: @radius-md;
}
```

---

## 缩放参数说明

| 方法 | 操作 | 步进 | 范围 |
|------|------|------|------|
| `zoomIn()` | 放大 | +0.25 | 最大 4.0 |
| `zoomOut()` | 缩小 | -0.25 | 最小 0.5 |
| `resetZoom()` | 重置 | — | 固定 1.0 |

缩放通过 Vue 响应式变量 `scale` 驱动，绑定为内联样式：

```html
:style="{ transform: 'scale(' + scale + ')' }"
```

---

## 使用方式

从其他页面导航到图片预览：

```ts
$falcon.navTo('imageViewer', {
    url: 'https://example.com/image.jpg',
    title: '图片标题'
});
```

参数：
- `url`（string）：图片地址，支持本地路径和网络 URL
- `title`（string）：标题栏文字，默认为 `'图片预览'`

---

## 设计限制

1. **无手势支持**：仅通过工具栏按钮缩放，不支持双指捏合（pinch-to-zoom）
2. **缩放中心**：默认以元素中心为原点缩放（CSS `transform-origin` 默认值）
3. **无拖拽平移**：放大后无法拖动查看图片局部
4. **步进固定**：每次缩放固定 0.25 倍，不支持连续无级缩放
