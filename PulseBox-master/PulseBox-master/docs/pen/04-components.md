# 组件模式

常见 UI 组件的 LESS 样式规范。

## 按钮

### 主操作按钮（强调色填充）
```less
.btn-primary {
    background-color: @accent-primary;
    color: #381e72;
    border-radius: @radius-pill;
    padding: 10px 20px;
    font-size: 15px;
}
```

### 顶栏小按钮
```less
.top-btn {
    font-size: 12px;
    color: @text-primary;
    background-color: @bg-tertiary;
    border-radius: @radius-lg;
    padding: 7px 10px;
}
.top-btn-primary {
    .top-btn;
    color: #381e72;
    background-color: @accent-primary;
}
```

### 图标按钮（顶栏）
```less
.icon-btn {
    width: 40px; height: 40px;
    padding: 8px;
    border-radius: @radius-pill;
    background-color: @bg-tertiary;
}
.icon-btn-main {
    width: 54px; height: 54px;
    border-radius: 27px;
    background-color: rgba(255,255,255,0.16);
}
```

### 快捷操作芯片
```less
.chip {
    flex-direction: row;
    align-items: center;
    padding: 10px 18px;
    border-radius: @radius-pill;
    background-color: @bg-tertiary;
}
```

## 卡片

### 菜单卡片（首页）
```less
.menu-card {
    width: 180px; height: 156px;
    background-color: @bg-card;
    border-radius: @radius-xl;
    border: 1px solid @border-light;
    padding: @spacing-lg;
    flex-direction: column;
    align-items: center;
    justify-content: center;
}
```

### 区块卡片（设置/B站）
```less
.section-card {
    background-color: @bg-card;
    border-radius: @radius-xl;
    border: 1px @border-light;
    padding: @spacing-md;
    margin-bottom: @spacing-sm;
}
```

### 文件条目行
```less
.file-entry {
    height: 62px;
    padding: 0 @spacing-md;
    border: 1px solid @border-light;
    border-radius: @radius-xl;
    background-color: @bg-card;
    flex-direction: row;
    align-items: center;
}
```

## 列表

### 设置行
```less
.setting-row {
    height: 52px;
    border-radius: @radius-lg;
    background-color: @bg-tertiary;
    padding: 0 14px;
    margin-bottom: @spacing-sm;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
}
```

### 媒体行（B站视频）
```less
.media-row {
    min-height: 64px;
    padding: 10px 0;
    border-top: 1px @border-color;
    flex-direction: row;
    align-items: center;
}
.media-row:first-of-type { border-top: 0; }
```

### 歌曲卡片（播放器）
```less
.song-card {
    height: 48px;
    margin-bottom: 6px;
    border-radius: @radius-md;
    background-color: @bg-tertiary;
    padding: 0 10px;
    flex-direction: row;
    align-items: center;
}
```

### 会话条目（AI 聊天）
```less
.conversation-item {
    flex-direction: row;
    align-items: center;
    background-color: @bg-secondary;
    border-radius: @radius-md;
    padding: 10px 12px;
    margin-bottom: 8px;
}
```

## 输入

### 聊天输入框
```less
.chat-input {
    flex: 1;
    font-size: 13px;
    color: @text-primary;
    background-color: @bg-tertiary;
    padding: 10px 12px;
    border-radius: @radius-pill;
}
```

> 注意：Falcon 无原生 `<input>` 元素。文本输入通过原生键盘 API（`startTextEdit` / `textEditFinished`）实现。

## 聊天气泡

```less
.bubble-assistant {
    background-color: @bg-tertiary;
    border-radius: @radius-lg;
    padding: 10px 12px;
}
.bubble-user {
    background-color: @accent-primary;
    color: #381e72;
    border-radius: @radius-lg;
    padding: 10px 12px;
}
```

## 弹窗

### 遮罩
```less
.modal-mask {
    position: absolute;
    top: 0; left: 0; right: 0; bottom: 0;
    background-color: rgba(0,0,0,0.7);
    z-index: 999;
    display: flex;
    align-items: center;
    justify-content: center;
}
```

### 弹窗卡片
```less
.modal-card {
    width: 320px;
    background-color: @bg-card;
    border-radius: @radius-xl;
    padding: @spacing-lg;
}
```

### 操作表
```less
.action-sheet {
    width: 320px;
    background-color: @bg-card;
    border-radius: @radius-lg;
    overflow: hidden;
}
.action-item {
    height: 46px;
    border-bottom: 1px @border-color;
}
.action-cancel {
    border-top: 4px @bg-deep;
}
```

## Toast 提示

```less
.toast {
    position: absolute;
    bottom: 10px;
    left: 40px; right: 40px;
    background-color: #e6e0e9;  // 浅色！
    border-radius: @radius-pill;
    // 内部 text:
    // font-size: 11px; color: #1d1b20; text-align: center;
}
```

## 顶栏

```less
.header {
    height: 39px;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    background-color: @bg-primary;
    border-bottom: 1px @border-color;
    padding: 0 @spacing-lg;
}
```

## 全屏播放器双栏

```less
.ultra-shell {
    width: 100%; height: 100%;
    flex-direction: row;
}
.left-panel {
    width: 304px;   // 封面、控制、进度
}
.right-panel {
    flex: 1;        // 歌词、播放列表
}
```
