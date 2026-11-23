# 字体渲染研究（2026-11-17）

## 结论

现有 FreeType NORMAL 输出已经是8位覆盖率抗锯齿。没有证据说明缺少 GPU 加速导致锯齿。主要需要联合评估字号/字距整数化、强制中文 auto-hint、覆盖率混合和动画截图缩放。低分辨率下不能保证任意小字号同时柔和且完全保留密集汉字细节。

## 源码发现

- canvas_scene.cpp：中文强制 FORCE_AUTOHINT + TARGET_NORMAL；FT_Set_Pixel_Sizes 整数字号，advance.x >> 6 整数字距。
- text() 把含中文字符串整体字号至少设为14，与 metrics() 的8..64范围不一致；JS primeTextMetrics 又对所有字符设至少14。纯英文小字及原生直接请求的度量可能与实际绘制不同。
- scene.js 对适配后的字号取整；文字落点 floor，布局和栅格化没有保留分数字号/字距。
- 字形纹理已有缓存。GPU使用线性纹理采样，但线性采样不等于在线性光空间做混合。当前没有文字专用gamma/对比度策略。
- 静态页面重新栅格化文字；退出动画缩放整屏截图，不能恢复快照未包含的文字细节。

## 其他引擎经验

FreeType LIGHT 主要垂直对齐，保留水平形状；官方建议通过lsb_delta/rsb_delta实现分数字距。NORMAL灰度渲染不是MONO。NO_HINTING也不是天然更清晰，官方明确可能更模糊。

Skia把hinting、gamma、optical sizing和contrast作为相互关联的折中；其文档特别说明混合取决于目标颜色空间，不能简化成“Skia总在线性光空间混合”。中文细笔画和深浅背景应分别比较，不能盲目对alpha统一开方。

RGB子像素抗锯齿依赖屏幕像素排列和方向；本项目支持90度旋转、透明层和截图变换，优先灰度覆盖率，避免彩边。分数像素定位与RGB子像素抗锯齿是两件事。

SDF/MSDF适合大幅缩放和轮廓效果，不是密集小字号汉字的通用替代。超采样应为首次字形缓存生成的可选策略，不应每帧整屏高分辨率重绘。

## 本地实验

font-raster-comparison.cpp使用同一NotoSansSC字体，在14/20/26/32px比较强制auto-hint、LIGHT和2x无hinting面积缩小，结果见PNG。仅比较覆盖率栅格化，未引入分数定位、不同gamma、真实设备屏幕或整条GPU链路，不能当作真机清晰度验收。强制对齐偏硬，LIGHT形状更自然；2x并非所有字号更清晰。

复现：`g++ -std=c++17 docs/research/font-raster-comparison.cpp $(pkg-config --cflags --libs freetype2) -o /tmp/lfl-font-study`，运行参数为字体路径与PPM输出路径。

## 建议实施顺序

1. 统一测量与绘制使用的字号规则，先消除小于14px时的不一致；明确允许的中文最小字号属于布局政策。
2. 使用26.6精度字号/字距和分数定位；缓存按实际字号、字重和有限位置相位区分，避免滚动时无限增长。
3. 对比NORMAL/LIGHT/无hinting在真实设备上12..32px、936x280/966x260、横竖屏、深浅背景的表现，决定阈值，不先假定LIGHT全局最优。
4. 建立文字专用覆盖率/混合对照，避免改全局gamma影响图片和UI。
5. 动画期间复用纹理，结束时按最终像素尺寸重新绘字；用帧耗时和首次栅格化耗时验证性能。

## 来源

- https://skia.org/docs/dev/design/raster_tragedy/ （已读取）
- https://raw.githubusercontent.com/freetype/freetype/master/include/freetype/freetype.h （已读取上游API注释：FT_LOAD_TARGET_LIGHT、FT_RENDER_MODE_NORMAL、FT_LOAD_NO_HINTING）
- FreeType网站参考页本次返回403，未将未读取页面作为证据。

本次仅研究和离线对比，未修改生产渲染参数或发布版本。


## 0.5.78 实施结果

现代字体改为LIGHT + NO_BITMAP灰度覆盖率；经典保留强对齐。FreeType字号使用26.6精度，布局保留经lsb_delta/rsb_delta校正的小数字距，绘制每字落点时才取整；尚未实现位置相位缓存或连续子像素定位。移除含中文字符串隐式14px放大规则，JS测量和场景缩放共用1/64px字号。未添加gamma滤镜、全屏超采样或SDF。

全部JS与GLES回归通过；新增原生深浅背景、10/12/13.5/14/16/20/24/32px、两种分辨率/方向、缓存一致性及12px中文不被暗中放大测试。检查真实渲染PNG。未进行设备屏幕清晰度或帧率实测。


## 2026-11-22 小字号中文调研

现在的 `src/canvas_scene.cpp` 已为 14px 及以下的现代中文启用双轴像素对齐，并把字形放在整数像素上。字号仍按实际屏幕缩放，例如 966×260 上逻辑 12px 约为 11.14 个物理像素。真实 GPU 回归覆盖 936×280、966×260、横竖屏及缓存一致性。

| GitHub 实现 | 可借鉴的做法 | 适用范围 |
| --- | --- | --- |
| [Skia 字形覆盖率校正](https://github.com/google/skia/blob/main/src/core/SkMaskGamma.cpp) | 在缓存生成阶段用查表调整文字边缘的覆盖率。上游还考虑前景亮度与目标色彩空间。 | 优先试在小字号中文灰度字形上，适合保留现有 FreeType 和 GPU 路径。 |
| [Skia 的 FreeType 后端](https://github.com/google/skia/blob/main/src/ports/SkFontHost_FreeType.cpp) | 按抗锯齿模式和 hinting 策略选择 FreeType 的加载参数，支持字体自带的位图字形。 | 可为固定物理字号选用单独的字体路径。 |
| [缝合像素字体](https://github.com/TakWolf/fusion-pixel-font) | 提供 8、10、12px 的像素字形，SIL OFL 1.1。 | 可用来对照极小标签的可读性。需要按物理像素对齐，并比较像素字形与现有字体的风格差异。 |
| [msdfgen](https://github.com/Chlumsky/msdfgen) | 用多通道距离场保存轮廓，便于重复缩放。 | 更适合大字和缩放特效。项目当前要解决的是固定尺寸小汉字的像素分配与笔画对比度，应优先评估像素对齐和覆盖率。 |

这次从实际 GPU 渲染的白字黑底图提取字形灰度，在深浅背景上离线比较原始覆盖率、轻度增强和较强增强。两张对照图位于 `out/font-review/small-cjk-coverage-936x280.png` 和 `out/font-review/small-cjk-coverage-966x260.png`，按最近邻放大两倍，便于看单个像素。实验只使用了对比度曲线，没有复现 Skia 的完整 gamma 和亮度校正。轻度增强只改变已有笔画的覆盖率，密集字在实际约 9–11px 时仍受像素数限制。需要真机上的 1:1 对照才能选择实际参数。

## 2026-11-23 现有渲染链路复查

使用项目的原生渲染器，把安装包内的 Droid Sans Fallback 和现代模式下载的 Noto Sans SC 分别作为中文字形来源。样本包含「设置、词典器官、国图蓝牙、最近任务」，字高为 10、11.125、12、14 个物理像素，分别绘制在深色和浅色底。11.125 像素接近 966×260 设备上逻辑 12px 的实际大小。

- 相同字体下，本地软件路径与 GLES 输出在样本裁剪区域的平均每通道差异约为 0.1，最大差异为 2（8 位通道）。切换字体会明显改变字形，小字号台阶在两种字体上都能看到。这组测试只覆盖本地静态渲染，不涵盖词典笔显示驱动、面板以及动画采样。
- 当前生产路径在 14 个物理像素及以下对中文强制使用 FreeType 的双轴自动对齐，固定整数像素落点，再用同一张覆盖率表加深边缘。Noto Sans SC 从下载缓存载入。缓存缺失时，安装包里的 Droid Sans Fallback 参与绘制。
- Skia 保留灰度覆盖率，用按前景亮度和目标 gamma 生成的查找表修正文字边缘。LoliFrameLab 可在已有的文字纹理生成阶段加入同类校正，按深浅主题分别比较 11–14 物理像素的边缘、内白和细横线。灰度字形缓存可供两个主题继续共用。[Skia 实现](https://github.com/google/skia/blob/main/src/core/SkMaskGamma.cpp)
- 调整笔画位置和调整像素覆盖率是两个独立变量。后续对照应同时记录所用字体、hinting 和覆盖率曲线，避免更换字体时误判渲染算法。[FreeType 的中文自动对齐](https://github.com/freetype/freetype/blob/master/src/autofit/afcjk.c) · [Skia 的 FreeType 后端](https://github.com/google/skia/blob/main/src/ports/SkFontHost_FreeType.cpp)
- 固定字号的 8/10/12 像素字体可作极小标签的清晰度参照。MSDF 更适合反复缩放的字形，其上游也明确提示距离场映射到过少输出像素时会影响抗锯齿。[缝合像素字体](https://github.com/TakWolf/fusion-pixel-font) · [msdfgen](https://github.com/Chlumsky/msdfgen)

对照图保存在 `out/font-review/droid-vs-noto-small.png`，包含 1:1 截图和 2 倍像素放大。本次为源码调研和本地对照，生产渲染参数未改动。

## 2026-11-24 小字号覆盖率校正

现代字体模式下，14 个物理像素及以下的 CJK 字形使用按文字亮度分级的覆盖率表。FreeType 的原始灰度字形供各主题共用。生成文字纹理时，用前景亮度估计背景亮度，并对混合结果做有限的线性光校正。深字在浅底上保留较强的细笔画，浅字在深底上减弱边缘的亮度。CPU 与 GLES 使用同一份文字纹理。

`out/font-review/small-cjk-theme-before-after.png` 对比了 Droid Sans Fallback 与 Noto Sans SC 在两个主题下的改动前后效果，包含原尺寸和 11.125、12 物理像素的两倍放大图。桌面测试在 936×280 与 966×260 的横竖屏比较了 CPU 和 GLES 输出，并检查了字形边界、整像素笔画和缓存一致性。ARM64 构建通过，词典笔屏幕效果待验证。
