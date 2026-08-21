# patterns/empty-error — 空态/错误态/加载态

三种关键状态的写法。

## 空态

```vue
<div v-if="list.length === 0" class="empty-state">
  <text class="empty-icon">📁</text>
  <text class="empty-text">暂无文件</text>
  <text class="empty-desc">在此目录创建第一个文件</text>
</div>
```

```css
.empty-state { flex: 1; justify-content: center; align-items: center; }
.empty-icon { font-size: 32px; margin-bottom: 12px; }
.empty-text { color: #ffffff; font-size: 16px; margin-bottom: 4px; }
.empty-desc { color: #666666; font-size: 12px; }
```

## 加载态

```vue
<div v-if="loading" class="loading-state">
  <div class="loading-spinner"></div>
  <text class="loading-text">{{ loadingText }}</text>
</div>
```

```css
.loading-state { flex: 1; justify-content: center; align-items: center; }
.loading-spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #ffffff; border-top-color: transparent; border-radius: 12px; animation: spin 0.8s linear infinite; }
.loading-text { color: #ffffff; font-size: 14px; margin-top: 12px; }
@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
```

## 错误态

```vue
<div v-if="error" class="error-state">
  <text class="error-icon">⚠</text>
  <text class="error-title">{{ errorTitle }}</text>
  <text class="error-desc">{{ errorDesc }}</text>
  <div class="error-btn" @click="retry"><text class="error-btn-t">重试</text></div>
</div>
```

```css
.error-state { flex: 1; justify-content: center; align-items: center; padding-left: 24px; padding-right: 24px; }
.error-icon { font-size: 32px; color: #ff5252; margin-bottom: 12px; }
.error-title { color: #ffffff; font-size: 16px; font-weight: 600; margin-bottom: 4px; }
.error-desc { color: #777777; font-size: 12px; text-align: center; margin-bottom: 16px; }
.error-btn { height: 36px; padding-left: 20px; padding-right: 20px; background-color: #14141A; border-radius: 8px; justify-content: center; }
.error-btn:active { background-color: #1c1c26; }
.error-btn-t { color: #00e676; font-size: 14px; }
```

## 要点

- 空态给指引（"创建第一个文件"）
- 加载态给进度（"正在分页..."）而非静态文字
- 错误态给原因和重试按钮
- 三者都居中显示，占满内容区
