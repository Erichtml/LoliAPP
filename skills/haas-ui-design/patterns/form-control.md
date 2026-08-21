# patterns/form-control — 表单控件

开关、输入框、按钮等表单控件的标准写法。

## 开关行（Toggle）

```vue
<div class="toggle-row" @click="toggle">
  <div class="toggle-copy">
    <text class="toggle-title">{{ title }}</text>
    <text class="toggle-desc">{{ desc }}</text>
  </div>
  <div class="toggle-switch" :class="[value ? 'toggle-switch-on' : '']">
    <div class="toggle-thumb" :class="[value ? 'toggle-thumb-on' : '']"></div>
  </div>
</div>
```

```css
.toggle-row { flex-direction: row; align-items: center; justify-content: space-between; padding-left: 20px; padding-right: 20px; padding-top: 12px; padding-bottom: 12px; }
.toggle-copy { flex-direction: column; flex: 1; }
.toggle-title { color: #ffffff; font-size: 15px; }
.toggle-desc { color: #666666; font-size: 11px; margin-top: 2px; }
.toggle-switch { width: 44px; height: 24px; background-color: #262626; border-radius: 12px; padding: 2px; transition: background-color 300ms; }
.toggle-switch-on { background-color: #00e676; }
.toggle-thumb { width: 20px; height: 20px; background-color: #ffffff; border-radius: 10px; transition: transform 300ms; }
.toggle-thumb-on { transform: translateX(20px); }
```

## 输入触发（调用键盘页）

```js
import { openKeyboard } from '../../res/base.js';
const input = await openKeyboard(defaultText);
if (input !== null) { /* 处理输入 */ }
```

## 确认弹窗

```js
if (this.modal && this.modal.confirm) {
  this.modal.confirm({ message: '确定删除？', okTitle: '删除', cancelTitle: '取消' }, (res) => {
    if (res === 'OK' || res === 'ok' || res === true) { /* 执行 */ }
  });
}
```

## 要点

- 开关用 `:active` 或 `toggle-switch-on` 表示选中
- 输入用 `openKeyboard` 调起键盘页（Promise）
- 删除等危险操作用 `modal.confirm` 确认
- 控件行高 44px，标题 15px + 描述 11px
