# falcon-ui 组件参考

falcon-ui 是 HaaS UI 的官方组件库（npm 包 `falcon-ui`），模板已安装并在 `base-page.js` 全局注册。

## 全局引用

`base-page.js` 的 `beforeVueInstantiate(Vue)` 把 falcon-ui 组件挂到全局，页面内直接用标签即可，无需 import 注册：

```vue
<template>
  <div class="wrapper">
    <fl-button type="primary" @click="onClick">确定</fl-button>
    <fl-popup :visible="showPopup">...</fl-popup>
  </div>
</template>
```

若页面需要显式引用：`import { FlButton } from "falcon-ui";` + `components: { FlButton }`。

## 组件清单

### 基础/布局
| 组件 | 说明 |
|---|---|
| `fl-row` / `fl-col` | 24 列栅格布局，`col` 用 `span` 属性设列数 |
| `fl-icon` | 字体图标，`name` 属性指定 |

### 表单
| 组件 | 说明 |
|---|---|
| `fl-button` | 按钮。`type`: default/primary/success/warning/danger；`size`: medium/small/mini/large；`round` 圆角；`plain` 朴素；`disabled` 禁用 |
| `fl-checkbox` | 复选框，`items` 数组 |
| `fl-radio` | 单选框，`items` 数组 |
| `fl-switch` | 开关，`v-model` |
| `fl-seekbar` | 滑块（整数取值），`v-model` + `min/max`。模板 video.vue/reader.vue 大量使用 |

### 反馈
| 组件 | 说明 |
|---|---|
| `fl-toast` | 轻提示（仅文本，支持 text 样式） |
| `fl-dialog` | 模态对话框（消息/确认/交互） |
| `fl-popup` | 弹出层（顶部/底部浮出，点蒙层关闭） |
| `fl-progress` | 进度条，`percent` |

### 展示
| 组件 | 说明 |
|---|---|
| `fl-qrcode` | 二维码，`text` |
| `fl-richtext` | 富文本 |

## 模板用法示例

video.vue 的进度条：
```vue
<seekbar class="video-seekbar" :min="0" :max="totalDuration" :value="currentDisplayTime"
  active-color="#FF6699" background-color="rgba(255,255,255,0.3)"
  :track-size="4" :handle-size="18" handle-color="#ffffff"
  @changing="onSeekChanging" @change="onSeekChange" />
```

reader.vue 的开关行：
```vue
<div class="toggle-row">
  <div class="toggle-copy">
    <text class="toggle-title">自动翻页</text>
    <text class="toggle-desc">按设定速度自动切换到下一页</text>
  </div>
  <div class="toggle-switch" :class="[autoPageEnabled ? 'toggle-switch-on' : '']" @click="toggleAutoPage">
    <div class="toggle-thumb" :class="[autoPageEnabled ? 'toggle-thumb-on' : '']"></div>
  </div>
</div>
```

## 设计建议

- 按钮/开关优先用组件，图标/装饰优先 `fl-icon`
- `fl-popup` 适合设置面板（模板 reader.vue 的侧栏面板是自定义实现，可对比）
- 组件样式可通过 `class` / `style` 覆盖，保持主题一致
