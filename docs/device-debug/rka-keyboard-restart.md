# rka「键盘导致框架重启」定位报告

设备：`YoudaoDictionaryPen-822`（RV1106 / PCBA `Y09_RV1106_V0`），
`ssh -p 3098 root@70.39.204.74`，宿主 `/usr/bin/miniapp`。

## 1. 现象与稳定复现

打开键盘页 → 约 5~6 秒后宿主进程消失并被守护脚本拉起（用户看到的"框架重启"）。

```
before=814
>>> 打开键盘页
t=5s  pid=(空)          ← 宿主已退出
t=10s pid=3155          ← 新实例
```
连续复现 3 次，PID 序列 `814→3155→3202→358`。

**触发条件**：rime 资源可用（包槽里有 `rime/package.json` 清单 + 词库 zip）。
包槽缺清单时引擎会立刻 `package_manifest_invalid` 失败，**不会**重启（这也解释了
为什么"有时崩有时不崩"：取决于资源是否就绪）。

## 2. 死前现场（决定性证据）

宿主 stdout 会被下次启动的 `runDictPen` 删除（`rm -rf /data/applog/DictPen*`），
所以用 `tail -f` 把当前实例的日志截到 `/userdisk`，抓到最后三行：

```
[Spell/Rime] source=bundled state=validating progress=100 reason=corrupt error=none
[Spell/Rime] source=bundled state=ready progress=100 reason=none error=none
Segmentation fault (core dumped)
```

排除项：
- **不是 OOM**：`dmesg` 无 `Out of memory: Killed process`；崩溃前后内存稳定在 ~30MB 可用。
- **不是 watchdog/ANR**：JS 线程直到最后一刻仍在以 ~8 条/秒输出状态日志（说明没被卡住）；
  `libfalcon.so` 里确实有 `JQuick-Watchdog`（`Blocked in handler` / `Kill self after 1 second
  due to ANR`），但日志里没有对应的 ANR 记录。
- **不是日志风暴**：风暴是真的（见 §5），但它不是本次重启的原因。

**是段错误**。`runDictPen` 检测到宿主退出就重新拉起 → 表现为"框架重启"。

## 3. 根因：librime 与 bridge 的 `std::filesystem` ABI 不一致

用设备自带的 gdb 分析 core（`save_core=1` 后复现，得到
`/userdisk/corefile/core-miniapp-3202-1789658468`）：

```
Program terminated with signal SIGSEGV, Segmentation fault.
#0  ~vector<std::filesystem::__cxx11::path::_Cmpt>            in libjsapi_bridge_807870610.so
#1  rime::SetupDeployer(rime_traits_t*)                       in libjsapi_bridge_807870610.so
#2  RimeSetup(rime_traits_t*)                                 in libjsapi_bridge_807870610.so
#3  ??（我们的 Initialize() 里 api->setup(&traits)）           in libjsapi_bridge_807870610.so
#4  libstdc++.so.6 / #5 libc.so.0
```

即：`api->setup()` → `RimeSetup` → `rime::SetupDeployer`，在析构一个
`std::filesystem::path` 时踩了野指针。**内联析构函数的实现来自我们的 .so，而对象是
librime 造的** —— 两边的 `path` 布局不一致。

原因在构建脚本 `tools/rime/build_rime_deps.sh`：

```bash
s6|rka)     # ← rka 和 s6 共用同一个工具链变量
    cross_prefix="${S6_CROSS_PREFIX:-.../armv7/bin/arm-unknown-linux-gnueabihf-}"   # glibc
```

- `rka` 是 **uclibc**（`arm-buildroot-linux-uclibcgnueabihf-`，仓库内 `toolchains/rka/`）；
- 但 `jsapi/deps/a6/rime/lib/librime.a` 是用 **s6 的 glibc 工具链**编的；
- 两边 libstdc++ 头/ABI 不同 → `std::filesystem::path` 的内联析构错读对象 → SIGSEGV。

符号佐证：

| 目标 | `std::filesystem` | `std::experimental::filesystem` |
|---|---|---|
| `deps/a6/rime/lib/librime.a` | 468 | 0 |
| `build_a6/libjsapi_bridge.so` | 632 | 612 |

（bridge 里两套 filesystem 都有，链接时弱符号只能留一份，必然有一边的调用者被坑。）

## 4. 修复

### 4.1 `tools/rime/build_rime_deps.sh`（根因）
把 `s6|rka)` 拆成两个分支：`s6` 保持 glibc，`rka` 改用仓库内的 uclibc 工具链
（可用 `RKA_CROSS_PREFIX` 覆盖）；并在安装前缀写 `RIME_TOOLCHAIN` 标记（记录
`$CXX -dumpmachine`）。

### 4.2 `jsapi/CMakeLists.txt`（防复发）
`PLATFORM=rka` 时断言 `${RIME_DEPS_ROOT}/RIME_TOOLCHAIN` 必须含 `uclibc`，否则
`FATAL_ERROR` 并给出重新生成的命令；缺标记则 `WARNING`。这样"用错 librime"会在
配置阶段就挡住，而不是装到机器上让键盘页崩。

> 当前 `deps/a6/rime/RIME_TOOLCHAIN` 已按实情写成 `arm-unknown-linux-gnueabihf`
> （即"这份是错的"），所以现在 rka 构建会**故意失败**，直到重新生成 librime。

### 4.3 `jsapi/src/Spell/Spell.cpp`（另一条会卡死 JS 线程的路径）
`ReleaseAll()` / `Start()` 原来会对**正在做 73MB 解包 / librime 建表**的 worker 执行
`join()`，而 `ReleaseAll()` 是从 JS 线程调的（`Spell.reload()` ← 词库下载完成后
`keyboard.vue`）。分钟级的 join 会把 JS 线程卡到看门狗超时。
改为：**detach + per-run 取消 token + epoch 校验**，worker 被取消/被取代时自己
`finalize` 且不发布状态。`-fsyntax-only` 已用 rka 工具链校验通过。

### 4.4 `ui/src/pages/tools/keyboard.vue`（日志风暴与无限轮询）
- `[RimeDBG] apply state=…` 原来是**每次应用状态都 `console.error`**，而
  `scheduleRimeStatusPoll()` 每 120ms 轮询一次 + 原生推送 ⇒ ~8 条/秒的 error 级
  日志刷宿主 syslog（实测 validating 期间刷屏）。改为**只在状态/阶段/进度变化时记**，
  且降为 `console.warn`。
- 轮询从固定 120ms 改为**指数退避**（200→400→800→1600→2000ms 封顶）+ 90s 总超时。
- 状态文案补进度与可操作提示（`validating` 也显示百分比；超时/资源损坏提示"点重试"）。

## 5. 验证状态

| 项 | 状态 |
|---|---|
| 复现 | ✅ 稳定复现（3 次），死前现场与 core 栈均已取得 |
| 根因 | ✅ 定位到 librime/bridge 的 `std::filesystem` ABI 不一致 |
| 脚本修复 | ✅ 已改；CMake 守卫实测会拦下错误的 librime |
| Spell.cpp 改动 | ✅ rka 工具链 `-fsyntax-only` 通过 |
| keyboard.vue 改动 | ✅ 语法校验通过 |
| **librime 重编** | ⏳ 进行中：`bash tools/rime/build_rime_deps.sh rka work/rime-rka-work work/rime-rka-prefix`（boost 181MB 下载中，链路较慢） |
| **装包端到端复验** | ⏳ 待 librime 重编完成 |

重编完成后的验证步骤：

```sh
# 1) 用新前缀替换（或先确认 RIME_TOOLCHAIN 变成 *uclibc*）
tools/rime/build_rime_deps.sh rka <work> jsapi/deps/a6/rime
cat jsapi/deps/a6/rime/RIME_TOOLCHAIN        # 期望 arm-buildroot-linux-uclibcgnueabihf

# 2) 重编 bridge 并装包
./tools/build.sh -p rka --skip-frontend
# （前端需用 aiot-vue-cli 打包，见 README）

# 3) 复现/验证：把清单+词库放回包槽再开键盘页
scp -P 3098 -i <key> work/amrbuild/rime/package.json \
    root@<dev>:/userdisk/secondary/miniapp/data/mini_app/pkg/8001687764241342/a/rime/
scp -P 3098 -i <key> work/rimepkg/wanxiang-pure-17.2.5+loli.1.zip \
    root@<dev>:/userdisk/loliapp/rime/packages/
# 记录 PID → 打开键盘页 → PID 不应变化，且日志出现 state=ready
```

## 6. 本次对设备的改动（已还原）

- 复现用的 `save_core=1` / `core_pattern` / core 文件（384MB）**已还原/删除**；
- `loglevel` 从 3 改成 **2**（保留，便于继续观察；`rm /userdata/applog/loglevel` 可恢复）；
- 临时文件（probe 脚本、`kbd_last.log`、`bt.txt`、测试包）已删除；
- 我为了复现加进包槽的 `rime/package.json` **已移除** —— 所以设备当前打开键盘页
  **不会重启**，而是快速报 `package_manifest_invalid`（词库 zip 仍在
  `/userdisk/loliapp/rime/packages/`，是 App 正常下载位置，保留）。

---

## 7. 【最终结论 · 2026-09-19 更新】真正的根因：符号插桩（symbol interposition）

§3 的"librime 与 bridge 的 std::filesystem ABI 不一致"**是错的方向**。在 Y09P（`YoudaoDictionaryPen-178`,
port 13099）上做完整 A/B 后，真正的根因是：

> **bridge 是 dlopen 的共享库，librime 的 `std::filesystem` 符号被导出；宿主进程的全局符号作用域里
> 还有设备自带的 libstdc++（GCC 9 / 6.0.28）的同名符号。动态链接器默认让 librime/bridge 内部的
> 调用命中"全局第一个"定义 —— 也就是设备那份 GCC 9 的实现；而 path 对象是按我们工具链
> （GCC 8.2）的布局构造的。布局不一致 → 析构时读到野指针（实测 `r0/r8 = 0x1b`）→ SIGSEGV。**

### 决定性证据：同一份 librime，可执行文件能跑、共享库崩

`jsapi/tests/rimelink_test.cpp`（最小直调 librime，**链接方式与 bridge 相同**）在设备上：

```
=== 线程栈 = 默认 ===
  >>> setup()
  setup OK
  >>> initialize()
  initialize OK
  create_session -> 2667709980
  select_schema(full) -> 1
  === ALL OK ===
```

可执行程序自带一份实现、不受插桩影响 → 通过；bridge 是共享库 → 崩。

### 排除掉的假设（别再走一遍）

| 假设 | 反证 |
|---|---|
| librime 用 s6 的 glibc 工具链编的 | 换 uclibc 重编后**同样崩** |
| 设备 libstdc++(GCC 9) 与工具链(GCC 8.2) 布局不兼容 | ①静态链 libstdc++ 仍崩；②最小可执行程序用动态 libstdc++ 正常 |
| 线程栈太小（uClibc 默认 2MB vs glibc 8MB） | 默认 2MB 栈的最小程序跑到 `select_schema` 全通过 |
| 静态库模块注册被链接器丢弃 | `--whole-archive` 链接 librime 后仍崩；最小程序未用 whole-archive 也正常 |
| 根文件系统/内存不足 | 崩前崩后内存稳定，dmesg 无 OOM |

### 修复（一行链接选项）

`jsapi/CMakeLists.txt` 的 `target_link_libraries` 里加：

```cmake
-Wl,-Bsymbolic-functions
```

让本 .so 内部的函数调用绑定到**自己的**定义，禁止被宿主全局作用域里的同名符号插桩。

### 修复后验证（Y09P 实机）

```
[Spell/Rime] source=bundled state=validating progress=100 reason=corrupt error=none
[Spell/Rime] source=bundled state=ready progress=100 reason=none error=none
（无 Segmentation fault）
宿主 PID 3336 连续 180s 不变
```
即：**打开键盘页不再重启框架，rime 引擎正常进入 ready。**

### 设备状态

- `save_core=0`、`core_pattern=core`、core 文件与临时文件已清理；
- `loglevel` 留成 2（不需要就 `rm /userdata/applog/loglevel`）；
- LoliAPP（appid 8001687764241342，装在 `secondary` 根）留着可复测；词库 zip 在
  `/userdisk/loliapp/rime/packages/`，包槽里的 `rime/package.json` 是复现/验证用的清单
  （正式包会自带）。
