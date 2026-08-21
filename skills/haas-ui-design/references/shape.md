# shape — 新建/改版页面的 UX/UI 规划

新建页面或大改版前的完整设计流程。**两遍工作流**：先计划，自审通过后再编码。

## 第一遍：设计计划

### 1. 读房间（Design Read）
输出一行设计读：
> "Reading this as: {页面类型} for {用户场景}，倾向 {视觉方向}，强调色 {色值}。"

### 2. 定 token 计划
- **4-6 个命名字色**：背景、卡片、正文、辅助文字、强调色、错误色
- **字体角色**：标题/正文/辅助/代码的字号与字重
- **布局概念**：ASCII 草图（用字符画出 640x260 的结构）
- **signature 元素**：这个页面最有代表性的一个视觉元素（如 reader 的分页文本排版、video 的全屏画布）

### 3. 状态与数据规划
- 数据来源：哪些用 bridge 读（Datas/Files/Shell/Video/Fetch/RimeIme）
- 状态覆盖：空/加载/错误/按压/选中各态怎么表示
- 存储键：用哪个模块前缀

### 4. 交互规划
- 核心操作路径（用户进来点哪里）
- 手势（触屏/方向键/键盘快捷键）
- 跳转（navTo 哪里、返回怎么退）

### 5. 自审（对照 brief 重审）
- 这个设计是否还像模板？是否有独特视觉语言？
- 640x260 内是否塞太多？
- 是否违反 craft-floor 任何一条？

## 第二遍：编码

通过自审后才开始写代码。按 plan 实现，写的过程不偏离 token 计划。

## 参考现有页面

| 类型 | 参考 |
|---|---|
| 列表/入口页 | pages/index/index.vue |
| 双栏工具页 | pages/tools/files.vue |
| 全屏媒体页 | pages/tools/video.vue |
| 分页阅读页 | pages/tools/reader.vue |
| 键盘输入页 | pages/tools/keyboard.vue |
| 命令行页 | pages/tools/shell.vue |
