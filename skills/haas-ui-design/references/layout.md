# layout — 间距与 flex 布局（HaaS 子集）

640x260 屏的布局规范。

## 间距节奏

用 4 的倍数：8 / 12 / 16 / 20 / 24

| 场景 | 间距 |
|---|---|
| 卡片内边距 | 16-20px（左右 20-24） |
| 卡片间距 | 12px |
| 按钮间距 | 8-12px |
| 标题与内容 | 12-16px |
| 页面边距 | 16-24px |

## Flex 布局规范

- **显式写 flex-direction**：默认 column，横向必须 `flex-direction: row`
- **flex 只写数字**：`flex: 1`（占满剩余空间）
- 对齐用 `justify-content`（主轴）+ `align-items`（交叉轴）
- 多列用显式宽度（`width: 42%`），不用 grid

## 常见布局模式

### 工具列表（index 页）
```
div.app
├── div.header (70px)
└── scroller.list
    └── div.tool-item (margin: 24, padding: 16, radius: 12)
```

### 双栏工具（files 页）
```
div.app (flex-direction: row)
├── div.left-panel (width: 42%)
└── div.right-panel (flex: 1)
```

### 全屏媒体（video 页）
```
div.page (absolute 全屏)
├── canvas
├── div.top-bar (absolute top)
└── div.bottom-bar (absolute bottom)
```

### 侧栏设置（reader 页）
```
div.app
├── div.reader (flex: 1)
└── div.panel (absolute 侧栏, v-if 显示)
```

## 反模式

- 不写 flex-direction 就当 row 用（默认是 column）
- flex: 1 1 auto 简写
- 用 float/inline-block 布局
- 间距随意（3px、7px、15px 混用）

## 参考

- `platform/haas-styles.md` — Flexbox 布局子集（唯一布局模型）
- `platform/haas-tags.md` — 标签容器约束
- `references/craft-floor.md` — 间距节奏底线
