# patterns/screen-shell — 单屏骨架

640x260 单屏页面的标准骨架。

## 基础骨架

```vue
<template>
  <div class="app">
    <!-- 顶部状态栏 -->
    <div class="status-bar">
      <text class="status-text">{{ statusText }}</text>
    </div>

    <!-- 内容区 -->
    <scroller class="content" show-scrollbar="false">
      <!-- 页面内容 -->
    </scroller>

    <!-- 底部操作栏（可选） -->
    <div class="action-bar">
      <div class="action-btn" @click="onAction"><text class="btn-text">操作</text></div>
    </div>
  </div>
</template>

<style scoped>
.app { width: 100%; height: 100%; background-color: #0B0B0E; flex-direction: column; }
.status-bar { height: 32px; padding-left: 20px; padding-right: 20px; flex-direction: row; align-items: center; }
.status-text { color: #ffffff; font-size: 16px; }
.content { flex: 1; }
.action-bar { height: 56px; flex-direction: row; justify-content: flex-end; align-items: center; padding-left: 20px; padding-right: 20px; }
.action-btn { height: 40px; padding-left: 20px; padding-right: 20px; background-color: #14141A; border-radius: 8px; justify-content: center; }
.action-btn:active { background-color: #1c1c26; }
.btn-text { color: #ffffff; font-size: 14px; }
</style>
```

## 要点

- 顶部状态栏 28-32px 高（显示标题/状态）
- 内容区 flex: 1，超内容用 scroller
- 底部操作栏 48-56px 高（主要操作）
- 背景统一 `#0B0B0E`，卡片/操作区 `#14141A`
