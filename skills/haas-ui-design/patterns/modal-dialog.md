# patterns/modal-dialog — 对话框/弹层

模态对话框和弹出层的写法。

## 确认对话框

```vue
<div v-if="visible" class="dialog-mask" @click="onMaskClick">
  <div class="dialog-card" @click.stop>
    <text class="dialog-title">{{ title }}</text>
    <text class="dialog-message">{{ message }}</text>
    <div class="dialog-actions">
      <div class="dialog-btn dialog-cancel" @click="onCancel"><text class="dialog-btn-t">取消</text></div>
      <div class="dialog-btn dialog-ok" @click="onOk"><text class="dialog-btn-t dialog-ok-t">确定</text></div>
    </div>
  </div>
</div>
```

```css
.dialog-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.6); z-index: 100; justify-content: center; align-items: center; }
.dialog-card { width: 80%; background-color: #1c1c26; border-radius: 12px; padding-left: 20px; padding-right: 20px; padding-top: 20px; padding-bottom: 20px; }
.dialog-title { color: #ffffff; font-size: 16px; font-weight: 600; margin-bottom: 8px; }
.dialog-message { color: #aaddff; font-size: 13px; margin-bottom: 20px; lines: 0; }
.dialog-actions { flex-direction: row; justify-content: flex-end; }
.dialog-btn { height: 36px; padding-left: 20px; padding-right: 20px; border-radius: 8px; justify-content: center; margin-left: 12px; }
.dialog-cancel { background-color: #262626; }
.dialog-cancel:active { background-color: #2a2a2a; }
.dialog-ok { background-color: #1a3a2a; }
.dialog-ok:active { background-color: #1c4a3a; }
.dialog-btn-t { color: #ffffff; font-size: 14px; }
.dialog-ok-t { color: #00e676; }
```

## 底部弹出层（Popup）

用 falcon-ui 的 `fl-popup` 组件：

```vue
<fl-popup :visible="showPopup" @close="showPopup = false">
  <div class="popup-content">
    <text class="popup-title">选择操作</text>
    <div class="popup-item" @click="onItem1"><text class="popup-item-t">操作1</text></div>
    <div class="popup-item" @click="onItem2"><text class="popup-item-t">操作2</text></div>
  </div>
</fl-popup>
```

## 要点

- 对话框遮罩用 `rgba(0,0,0,0.6)`，点击遮罩关闭
- 卡片圆角 12px，宽度 80%
- 确认按钮用强调色（绿），取消用灰
- 弹出层用于多选/操作菜单
