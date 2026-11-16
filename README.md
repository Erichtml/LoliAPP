# LoliAPP native

当前源码 **0.5.70**（已发布版本为 0.5.69），源码来自 LoliFrameLab 原生框架项目，已发布为「计算器」，AppID `8001687764241362`。此分支保留 LoliAPP 的 Git 历史，源码根目录采用原生框架结构。

AMR 安装、JS 宿主与部分系统接口仍依赖 miniapp/Falcon；主 UI 使用自研原生显示列表、FreeType 与 GLES 加速，不通过 Vue 组件或 Canvas 绘制。画面尺寸仅从 cfg.json 获取。

## 构建与验证

- Linux 原型：`cmake -S . -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build -j4`。
- AMR：安装 ui 依赖，按 `scripts/build-amr.sh` 配置 Falcon SDK、ARM64 glibc 和 musl 编译工具链。还需提供 `QQ_NATIVE_LIBRARY` 原生桥，仓库不含预编译桥或外部 SDK。
- JS 测试：Node 18，逐个执行 tools/test-*.mjs，参数为 `--experimental-default-type=module --experimental-specifier-resolution=node`。
- 发布记录见 [docs/direct-display.md](docs/direct-display.md)，QQ 完成情况见 [功能报告](docs/reviews/qq-feature-gap-2026-11-16.md)。36 套 JS 测试与 64 项包内校验通过；媒体真实收发仍待真机验收。

本分支不含 node_modules、安装包、构建产物、设备缓存和私有凭证。

---

以下为早期原型说明，当前发布状态以版本记录为准。

# LoliFrameLab

独立原生 UI 实验应用，验证词典笔尺寸下的 CSS 子集与 SVG。原生布局和绘制不依赖 Falcon；AMR 安装、触摸与生命周期使用现有 Falcon，最终画面由原生 DRM overlay 显示，不加载 LoliAPP，不修改设备运行时。

项目包含 Linux 桌面原型、ARM64 原生 DRM 叠加层后端，以及独立 AMR 安装包。AppID 为 `8001687764241362`，带独立图标，未发布商店或注册系统启动项。首次 CMake 配置需要网络获取固定版本依赖。

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j4
./build/loli-frame-lab
ctest --test-dir build --output-on-failure
# 完整构建、测试与截图矩阵
./scripts/verify.sh
# 不需要图形桌面
./build/loli-frame-lab --snapshot screen.bmp --width 960 --height 280
```

依赖：CMake 3.20+、C/C++20 编译器、Git、FreeType 开发包。SDL2、Yoga、LunaSVG 由 CMake 构建。

点击 `Play` / `Next track` 测试交互与进度动画（仅模拟，无音频播放），`Light theme` 切换 CSS 变量，`SVG` 切换矢量渲染尺寸。默认 960×280，命令行可测试不同尺寸。Escape 退出。

## 已实现的实验范围

- SDL2 独立窗口、鼠标/触摸输入、离屏截图。
- Yoga 原生 Flex 布局：row/column、flex-grow、gap、padding、align-items、justify-content、像素/百分比宽高。
- 简单 CSS 解析：`.class` 与 `:root`，整值 `var(--name)` 替换。
- 自绘背景、抗锯齿圆角、双色竖向渐变、FreeType 文字。
- LunaSVG 渲染外部 SVG，测试 path、stroke、gradient、viewBox，按目标分辨率缓存纹理。

这不是完整 CSS 引擎。没有选择器优先级/继承/媒体查询/Grid/transform/CSS 动画；颜色目前只收 `#RRGGBB`，长度按像素或百分比，渐变仅示例使用的双色形式。通用 Canvas 显示列表已支持 UTF-8 中文与字体回退；尚无复杂文字 shaping、双向排版。原生渲染器尚无独立 QuickJS/Vue 运行时，也不兼容直接加载旧 AMR 应用。

## 与主项目隔离

全部源码与构建产物留在本目录。打包时只读取外部 Falcon SDK 和构建工具；不修改 LoliAPP 源码、图标、系统服务或启动项。设备测试只安装本项目 AppID。

## 下一步

1. 验证笔端 framebuffer/DRM/输入驱动与现有桌面共存；先做手动启动和退出恢复。
2. 支持中文字体与 shaping、滚动与裁剪、布局重排、更多 CSS 校验。
3. 增加独立 QuickJS 生命周期与事件循环，再考虑 Vue 适配；不直接加载不可信字节码。
4. 用真实页面测量内存、CPU 与绘制耗时后，决定是否继续轻量渲染路线。

## 本次验证

Linux x86_64 Release 编译成功；800×240、960×280、1024×320 三组原生渲染/交互测试通过，Xvfb 下真实 SDL 窗口创建与帧显示测试通过。截图位于 `out/dark-960x280.png` 与 `out/light-960x280.png`。ARM64 交叉编译和洛洛设备的原生运行、退出恢复测试已通过，详见 `docs/device-9377641.md`。

## ARM64 笔端实验后端

```sh
export LOLI_MUSL_PREFIX=/path/to/aarch64-linux-musl-cross/bin/aarch64-linux-musl-
./scripts/build-pen.sh
```

静态链接 musl / SDL2 / Yoga / LunaSVG / FreeType，避免替换设备系统库。通过 `--pen-owner <显示宿主PID>` 借用内核已有 DRM 主控描述符，只使用空闲且高于当前画面的 overlay plane；不切模式、不停止宿主。像素缓冲由实验程序自己的 DRM 文件描述符持有。

默认 60 秒自动退出；可传 `--seconds 15` 指定调试时长。右上角 Exit 或 SIGTERM 均触发资源释放。触摸只独占 sitronix 设备，退出解除；发现图层被别的应用占用立即退出。没有适合的图层/触摸设备就报错，不接管主桌面。

`tools/chaty_ssh.py` 通过 Chaty 的设备终端执行脚本，需要另行安装 Python websockets，并在运行时从 token 文件读取凭据。只连接明确在线设备，离线回落服务器终端时会拒绝继续。

## AMR 打包

`ui/` 负责系统入口、触摸和原生程序生命周期，实际绘制在 `assets/runtime/loli-frame-lab` 中。0.5.39 起主页面和 lab 页面使用原生 DRM 直显，移除 miniapp Canvas 与整帧像素回传；字体、SVG、快照仍由原生软件渲染器处理。显示层双缓冲提交，不进行系统 modeset，不独占输入。详情与验证见 [原生直显](docs/direct-display.md)。旧 `--canvas` 协议仅保留用于离线像素测试。

设置 `FALCON_SDK_ROOT`、`FALCON_CXX`、`FALCON_STRIP` 和 `LOLI_MUSL_PREFIX`，使用兼容的 Node 18 与 aiot-vue-cli，然后执行：

```sh
./scripts/build-amr.sh
```

AMR 产物位于 `out/`。安装和打开：

```sh
miniapp_cli install /path/to/8001687764241362.0_1_2.amr
miniapp_cli start 8001687764241362 index
```

启动日志：`/userdisk/loli-frame-lab/amr.log`。直显版已在 Chaty 9377641 的 ARM64 设备验证。其他型号需分别验证空闲 DRM overlay、显示宿主描述符权限、逻辑方向和原生执行能力。

Canvas 协议测试：

```sh
cmake --build build -j4
python3 scripts/test-canvas.py
ctest --test-dir build --output-on-failure
```

AMR 入口和事件分发仍依赖宿主，不等于直接兼容任意原版 AMR 的字节码或私有 JSAPI。普通页面仍为 CPU 软件绘制；0.5.42 起退出快照动画试用 GLES2 缩放、圆角和透明度合成，失败自动软件回退；DRM 负责直显，实际帧率、功耗和长时间运行仍需测量。

## 笔上 QQ 实验（0.2.x）

默认 `index` 页面现在是自研原生渲染的 LoliAPP/QQ 试验界面，旧 Flex/SVG 演示保留在 `lab` 页面。通用绘制能力、业务复用、数据隔离和未完成范围见 [QQ 移植说明](docs/qq-port.md)。干净打包还需 `QQ_NATIVE_LIBRARY` 指向独立 LoliQQ 的 ARM64 `libjsapi_bridge.so`。实验不覆盖原 QQ；需要自行配置在线 NapCat 才能实际聊天。

## LoliAPP 桌面复刻（0.4.0）

默认进入主界面；QQ 保留为内部应用。当前可独立使用科学计算器、文件浏览/小文件预览和备忘录，其余原版工具通过明确的外部入口调用。完整范围和未迁移功能见 [docs/loli-port.md](docs/loli-port.md)。
