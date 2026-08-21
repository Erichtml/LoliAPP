# patterns/list-item — 列表项/网格项

列表与网格中单个项的标准写法。

## 列表项（卡片式）

```vue
<div class="tool-item" @click="openItem(item)">
  <div class="item-left">
    <text class="item-name">{{ item.name }}</text>
    <text class="item-desc">{{ item.desc }}</text>
  </div>
  <text class="item-arrow">›</text>
</div>
```

```css
.tool-item {
  margin-left: 24px; margin-right: 24px; margin-bottom: 12px;
  padding-left: 20px; padding-right: 20px; padding-top: 16px; padding-bottom: 16px;
  background-color: #14141A; border-radius: 12px;
  flex-direction: row; align-items: center;
}
.tool-item:active { background-color: #1c1c26; }
.item-left { flex: 1; flex-direction: column; }
.item-name { color: #ffffff; font-size: 17px; font-weight: 600; }
.item-desc { color: #777777; font-size: 12px; margin-top: 4px; }
.item-arrow { color: #666666; font-size: 20px; }
```

## 网格项（图片）

```vue
<div class="grid-item" :style="gridCellStyle">
  <image class="grid-img" :src="item.path" resize="cover" />
  <text class="grid-label">{{ item.name }}</text>
</div>
```

```css
.grid-item { width: 148px; height: 148px; margin-right: 4px; margin-bottom: 4px; background-color: #14141A; border-radius: 8px; overflow: hidden; }
.grid-img { width: 100%; height: 100%; }
.grid-label { position: absolute; bottom: 4px; left: 4px; color: #ffffff; font-size: 11px; background-color: rgba(0,0,0,0.5); border-radius: 4px; padding-left: 4px; padding-right: 4px; }
```

## 要点

- 列表项高 56-64px（含 16px 内边距）
- 间距 12px（外边距）
- 圆角 12px（列表卡片）/ 8px（小元素）
- 必须有 :active 态（背景变亮）
- 名称 17px 主文字 + 描述 12px 辅助文字
