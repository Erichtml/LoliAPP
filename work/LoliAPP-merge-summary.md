# LoliAPP 合并总结

## 目录与平台

合并以 stable 提交 `a5fcbe8862e266c04320c9206d2685b1355fd388` 为基线。公共 native 代码位于 `jsapi/src`，平台差异位于 `jsapi/src_rk`、`jsapi/src_cvi`、`jsapi/src_rka`。CMake 只会编译公共目录和一个平台目录：`rk -> deps/x7`、`cvi -> deps/s6`、`rka -> deps/a6`。

## 取舍

- 日志统一为 stable 五级体系，路径为 `/userdata/applog/LoliAPP.log`，保留等级持久化、互斥保护、2 MB 轮转和子进程 stderr 接口。
- Rime 使用 stable 的公共 Spell 实现，旧 RimeIme 不参与编译；三平台通过 `tools/rime/build_rime_deps.sh` 生成各自 ABI 的 librime 前缀。
- Fetch 使用 stable 公共实现。CVI/RKA 仅保留视频本地代理所需的 `CurlRuntime`，避免两套 Fetch 类型同时进入同一编译单元。
- Audio、视频后端和音频输出探测按平台拆分；公共 bridge 统一导出 `Audio`。
- 前端以 stable 为基准，合入多分辨率适配、QQ 音乐真实音频播放/音量、QQ/QQBot、本地 Markdown/LaTeX 渲染及 Chaty 导航、消息、通知和头像设计。
- `isCvi`、`isRkA` 由 `tools/build.sh` 构建期注入，页面通过 `res/platform.js` 的能力集合分流，不探测设备型号。

## 构建与验证

统一入口：

```sh
./tools/build.sh -p rk
./tools/build.sh -p cvi
./tools/build.sh -p rka
./tools/build.sh --frontend
```

前端 `npm run build:prod` 与 `./tools/build.sh --frontend` 均成功生成 AMR。`ui/tests/video-embedding.test.cjs` 的 RK/CVI/RKA 场景均通过。三平台 CMake 均已编译到链接阶段；当前主机使用 x86_64 编译器，链接 ARM 依赖时会报告 `libcurl.so: file in wrong format`，需在对应 ARM 交叉工具链环境完成最终链接。

## 提交说明

本 staging checkout 可写，原 `/home/skysight/LoliAPP` 目录属于 `root` 且当前用户无写权限，因此合并 commit 位于 staging checkout；目标仓库需要由有权限的用户将该 commit 应用到 `stable`。
