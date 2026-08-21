# adapt — 平台/屏幕适配（reconform 而非缩放）

把 Web/桌面设计移植到 HaaS UI，或反向。原则是 **reconform（重构到目标平台约束）而非直接缩放**。

## Web → HaaS 移植步骤

1. **标签替换**：`div/p/span/button/input/select/a` → `div/text/image/scroller/canvas`
2. **样式替换**：
   - hover → `:active`
   - `@media` → 固定 640x260
   - `em/rem` → `px`/`rpx`
   - 多色渐变 → 两色渐变
   - `grid` → flex（显式写 `flex-direction: row/column`）
   - `letter-spacing` → 移除（不支持）
3. **布局重构**：
   - 桌面多列 → 640 屏单列或双栏
   - 长滚动页面 → scroller 容器
   - 大间距 → 紧凑间距（桌面 24px → 移动端 12-16px）
4. **交互替换**：
   - 鼠标悬停菜单 → 点击弹出（popup）
   - 右键菜单 → 长按菜单
   - 键盘导航 → 触屏/方向键
5. **数据替换**：fetch/axios → bridge.Fetch；localStorage → bridge.Datas

## 反向（HaaS → Web）参考

若要参考桌面版，注意 HaaS 的 640x260 约束是单屏布局，不要直接照搬桌面多栏。

## 关键约束提醒

适配前重读 `platform/haas-styles.md` 和 `platform/haas-tags.md`。
