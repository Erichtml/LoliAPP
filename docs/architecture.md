# 实验架构与边界

```
assets/theme.css -> Styles -> Yoga -> layout rectangles
assets/orbit.svg -> LunaSVG -> RGBA bitmap -> cached SDL texture
bundled font -> FreeType -> glyph coverage
layout + paint + text -> SDL software renderer -> window / BMP
SDL mouse / touch -> hit testing -> demo state -> redraw
```

这是独立进程里的真实原生 UI，未使用浏览器、Falcon 或主应用原生库。默认屏幕 960×280；示例数据和播放进度仅用于交互实验，不播放音频、不读取用户数据、不联网请求内容。

CSS 是有限解析器：样式类映射、变量替换，布局交给 Yoga，绘制字段交给 SDL/FreeType；完整 CSS parser/cascade 不在本原型范围。SVG 交给专用库而非自行解释 path。新尺寸首次渲染，后续复用纹理；主题变化不重新栅格化固定色 SVG。

CMake 依赖标签：SDL release-2.30.11 / Yoga v3.2.1 / LunaSVG v3.2.1。当前可执行文件为构建机 x86_64，不是笔端可安装包。下一个硬件实验应另增 ARM64 toolchain 与输出目录，先确认显示和输入后端；不得把该二进制当作 AMR 交给主应用安装器。

验收：原生布局不越界；模拟点击命中正确按钮；主题切换；SVG 改变尺寸后生成新分辨率纹理；原生窗口创建与显示。后续再加滑动、中文文本、滚动、组件生命周期和业务桥接。
