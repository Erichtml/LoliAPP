# LoliAPP

词典笔（有道 YDPX7-6 / RK 平台）上的多功能小程序：计算器、Bilibili 客户端、键盘、
QQ 机器人、音乐、阅读器等。基于 aiot/falcon（weex 风格 Vue 2）开发，原生能力通过
QuickJS 桥接库 `libjsapi_bridge.so` 提供。

## 目录结构

```
ui/      小程序前端（aiot-vue-cli 构建，页面在 src/pages/）
jsapi/   原生桥接库（QuickJS C++ 扩展：视频/Shell/输入法/Chaty 等）
  src/       X7/RK (aarch64) 源码
  src_s6/    S6/CVI (armv7) 源码（同名文件覆盖 src/）
  produce/   预编译产物 libjsapi_bridge_{x7,s6,cvi}.so
  deps/      各平台依赖（curl/sqlite3/rime 静态库）
rime/    输入法词库资源包
tools/   构建辅助脚本
```

## 构建 UI 包（.amr）

必须先打工具链补丁再构建（把 aiot-vue-cli 的编译器切换到 @vue/compiler-sfc，
并把原生库同步进打包目录）：

```sh
cd ui
npm ci                                   # Node 18（aiot-vue-cli 不兼容 Node 20+）
node ../tools/patch_aiot_toolchain.js    # 必须！不打补丁会产出无法渲染的包
node node_modules/aiot-vue-cli/src/cli.js build -c -q -p -s
# 产物：ui/<appid>.<version>.amr
```

X/S/A 三型号统一通过 `LOLIAPP_DEVICE_TYPE` 选择，值分别为 `rk`、`cvi`、`rka`（默认读取 `ui/src/res/version.js`），原生库与版本号会同步选择。完整映射和发布流程见 [设备型号与版本发布](docs/device-types.md)。旧 `LOLIAPP_NATIVE_TARGET` 值 `x7`、`s6`、`cva` 仍兼容。

## 交叉编译原生库（X7 / aarch64）

设备为 Buildroot glibc 2.36，libstdc++ 最高 GLIBCXX_3.4.29（GCC 11）。
**必须静态链接 libstdc++**，否则 dlopen 报 `GLIBCXX_3.4.30 not found`：

```sh
cd jsapi
cmake -B build_docker \
  -DCROSS_TOOLCHAIN_PREFIX=/usr/bin/aarch64-linux-gnu- \
  -DDEPS_ROOT=$PWD/deps/x7 \
  -DRIME_DEPS_ROOT=$PWD/deps/x7/rime \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_SHARED_LINKER_FLAGS='-static-libstdc++ -static-libgcc'
cmake --build build_docker -j4
cp build_docker/libjsapi_bridge.so produce/libjsapi_bridge_x7.so
```

（Debian bookworm 的 `gcc-aarch64-linux-gnu` 工具链与设备 glibc 2.36 匹配。）

## 部署到设备

```sh
adb push <app>.amr /data/tmp.amr
adb shell miniapp_cli install /data/tmp.amr
adb shell rm -f /data/tmp.amr
adb shell miniapp_cli start <appid> index   # 页面参数不要带 -- 前缀
```

## 已知平台限制（X7）

- `<hole>` 的穿透区域（alpha=0）在元素卸载/缩放后**不会重绘**，页面存续期内
  无法愈合。B 站内嵌播放关闭后通过整体重挂列表子树（`contentEpoch`）以新绘制
  内容覆盖，副作用是列表回到顶部。
- 原生 `Video.cleanup()` 需等待管线迁移到 `GST_STATE_NULL` 再释放，否则
  kmssink 的 DRM 视频平面不会禁用，停止后残留黑帧。
- `video-player` 组件内部子树会被 `.ov` 弹窗遮罩盖住，需要渲染在视频上方的
  UI（弹幕/控制栏）必须放到页面根层（zIndex > hole 的 10000）。

## 配置

`/etc/miniapp/resources/cfg.json` 支持 `width/height/direction/xoffset/yoffset`，
原生侧 `Shell.getScreenSize()` 会全部返回，视频坐标按其旋转/偏移映射。
