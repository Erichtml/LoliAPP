# checklists/preflight — 发货前检查

页面/功能开发完成后的发货前检查清单。

## 平台合规

- [ ] 所有标签在子集内（div/text/image/scroller/canvas/slider/seekbar）
- [ ] 所有样式在子集内（flex 数字、合法单位、≤2 色渐变、transition 9 属性）
- [ ] 嵌套层级 ≤ 14
- [ ] 事件 `$falcon.on` 与 `$falcon.off` 成对
- [ ] 定时器在 onUnload 前清理
- [ ] 新页面已注册 `ui/src/app.json`

## 功能

- [ ] 核心流程可走通（进入 → 操作 → 退出）
- [ ] 桥接调用有异常处理（try/catch）
- [ ] 空/加载/错误态覆盖
- [ ] 存储键有模块前缀
- [ ] 无 console.log 残留

## 视觉

- [ ] 对比度达标（正文 ≥4.5:1，辅助 ≥3:1）
- [ ] 触控目标 ≥44px
- [ ] :active 按压态存在
- [ ] 圆角/颜色/字号与模板一致
- [ ] 间距用统一节奏（8/12/16/20/24）
- [ ] 无 AI 味（ai-tells.md 检查项全过）

## 构建

- [ ] `tool/build.sh` 全量构建通过（jsapi + 前端）
- [ ] 产物 `ui/*.amr` 生成
- [ ] `jsapi/dist/libjsapi_bridge.so` 生成（若改了 native）

## 文档

- [ ] 新页面/新能力在 skill 文档中登记（如需）
- [ ] 存储键/事件名在代码注释中说明
