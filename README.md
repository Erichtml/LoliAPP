# LoliFrameLab · LoliAPP 原生预览版

LoliFrameLab 面向 ARM64 词典笔，提供独立桌面、多任务、系统工具和内置应用。商店名为「计算器」，AppID 为 `8001687764241362`。仓库记录的最近一次发布是 **0.5.93（3.0 预览版）**，日期为 2026 年 11 月 23 日。原 LoliAPP 使用自己的 AppID `8001687764241341`。版本详情见 [0.5.93 发布记录](docs/releases/0.5.93.md)。

主界面通过自研显示列表、FreeType 和原生绘制显示，支持 GLES 加速。设备画面尺寸来自 `cfg.json`。miniapp/Falcon 继续提供 AMR 安装、入口、JS 宿主和部分系统接口。能力范围见 [独立化计划](docs/independence-plan.md) 和 [依赖审计](docs/independence-audit.md)。

## 开发入口

| 需要了解 | 文档 |
| --- | --- |
| 代码归属、生命周期、验证和发布规则 | [AGENTS.md](AGENTS.md) |
| 项目设计、四层边界和依赖关系 | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 适配新设备、编写内置应用和插件 | [四层结构与插件开发](docs/application-architecture.md) |
| 原生直显、尺寸与方向、系统手势 | [原生直显](docs/direct-display.md) · [桌面与方向](docs/desktop-orientation.md) · [手势审计](docs/gesture-audit-2026-11-21.md) |
| 版本、验收范围和安装包 | [发布记录](docs/releases/) |
| SDL、CSS 和 SVG 原型 | [原型架构](docs/architecture.md) · [早期实验记录](docs/prototype-history.md) |
| 第三方依赖与许可 | [THIRD_PARTY.md](THIRD_PARTY.md) |

## 本地构建与验证

使用 Node 18 运行 JS 回归。可通过 `NODE_BIN` 指定 Node 路径。

```sh
python3 tools/test-all-js.py
```

Linux 原型需要 CMake 3.20+、C/C++20 工具链、Git 和 FreeType 开发包，首次配置会下载构建依赖。

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j4
ctest --test-dir build --output-on-failure
./build/loli-frame-lab --snapshot screen.bmp --width 960 --height 280
```

## 构建 AMR

按构建脚本配置外部 Falcon SDK、ARM64 glibc 和 musl 工具链，以及原生桥的本地依赖。主要变量为 `FALCON_SDK_ROOT`、`FALCON_CXX`、`FALCON_STRIP`、`LOLI_MUSL_PREFIX`、`NATIVE_DEPS_ROOT` 与 `NATIVE_RIME_ROOT`。详见 [AMR 构建脚本](scripts/build-amr.sh) 和 [原生桥构建脚本](scripts/build-native-bridge.sh)。

```sh
npm --prefix ui install
./scripts/build-amr.sh
```

安装包输出到 `out/`，文件名包含 AppID 和版本号。脚本会拒绝覆盖同名文件。设备上可用 `miniapp_cli install <安装包路径>` 安装，使用 `miniapp_cli start 8001687764241362 index` 启动。设备启动日志位于 `/userdisk/loli-frame-lab/amr.log`。
