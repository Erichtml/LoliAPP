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
