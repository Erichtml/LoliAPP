# 文字排版

## 字号梯度

| Token | 值 | 用途 |
|-------|-----|------|
| `@font-xs` | 10px | 标签、时间戳、版本标签、元信息 |
| `@font-sm` | 12px | 设置标签、列表项标题、辅助文字 |
| `@font-md` | 14px | 正文、弹窗描述、区块标题 |
| `@font-lg` | 16px | 顶栏标题、卡片标签、区块标题 |
| `@font-xl` | 19px | 少用 |
| `@font-xxl` | 24px | 少用 |

## 实际使用频率

高频率：10px、11px、12px、13px、14px、15px、16px
低频率：9px、18px、20px、24px

### 按场景分类

| 场景 | 字号 | 字重 |
|------|------|------|
| 顶栏标题 | 16px | bold |
| 区块标题 | 14-16px | bold |
| 列表项标题 | 12-13px | bold |
| 正文/描述 | 13-14px | normal |
| 辅助/提示 | 10-12px | normal |
| 时间戳 | 9-10px | normal |
| 按钮文字 | 12-15px | normal/bold |

## 文字截断

Falcon 专有 `lines` 属性（非标准 CSS）：

```less
// 单行截断
.title { lines: 1; text-overflow: ellipsis; }

// 两行截断
.desc { lines: 2; text-overflow: ellipsis; }

// 三行截断（可折叠）
.reasoning { lines: 3; }

// 不限行数（展开态）
.expanded { lines: 0; }
```

## 字重使用

- **bold**：顶栏标题、卡片文字、区块标题、列表标题、歌曲名、会话标题
- **normal**（默认）：其他所有

## 间距系统

| Token | 值 | 用途 |
|-------|-----|------|
| `@spacing-xs` | 4px | 紧凑内部间距、标签外边距 |
| `@spacing-sm` | 7px | 小间距、区块卡片外边距、行内间距 |
| `@spacing-md` | 10px | 中等内间距、卡片内间距 |
| `@spacing-lg` | 15px | 页面内间距、顶栏内间距、卡片内间距 |
| `@spacing-xl` | 20px | 大内间距 |

## 圆角系统

| Token | 值 | 用途 |
|-------|-----|------|
| `@radius-sm` | 8px | QR 图片、小按钮 |
| `@radius-md` | 11px | 推理框、模型行、菜单项、歌曲卡片 |
| `@radius-lg` | 15px | 设置行、区块卡片、操作表、弹窗 |
| `@radius-xl` | 18px | 菜单卡片、文件条目行、弹窗卡片 |
| `@radius-pill` | 999px | 圆形/全圆角：头像、芯片、Toast、发送按钮、进度条 |

## 常用内联尺寸

非 token 化但频繁出现：

| 值 | 用途 |
|-----|------|
| 2px | 区块标题底部间距、标签 padding-y |
| 6px | 按钮外边距、模型行 margin-bottom |
| 8px | 分隔线间距、margin-bottom |
| 12px | 消息 margin-bottom、进度条间距 |
| 16px | 歌词面板内间距 |
| 20px | 弹窗内间距 |
| 24px | 底部间距 |
