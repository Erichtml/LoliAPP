# LoliAPP 三平台音视频播放 / 系统音量路径与前后端能力对齐分析

分析对象：`rk`（RK 通用，设备 x7，aarch64/glibc，GStreamer）、
`cvi`（CVITEK，X5/S6/S7p，armv7/glibc，fb0+ffmpeg+aplay）、
`rka`（Rockchip A 系列，A6/A7，armv7/uclibc，fb0/canvas+ffmpeg+ALSA）。

所有结论均给出 `文件:行` 出处。带 **【待实机确认】** 的条目只从代码无法判定，需要设备侧验证。

---

## 0. 结论速览

1. **播放管线三平台是三份互不相同的实现**，只有"入口方法名"看起来统一：
   - rk：GStreamer（`kmssink plane-id=75` 视频 + `alsasink` 音频），纯音频另走 `ffmpeg | aplay` 子进程；
   - cvi：ffmpeg 解 BGRA `rawvideo` → C++ → `/dev/fb0`，音轨经 FIFO → `aplay`；
   - rka：ffmpeg `pipe:1` 视频 + `pipe:3` 音频 → 进程内软件增益 → 第二个 ffmpeg → ALSA `hw:0,0`，并提供 Canvas API。
2. **系统音量是最大的不对齐面**。同一个 JS 名字 `setAudioVolume` / `setVolume` 在三平台落到三件完全不同的事（硬件 mixer / 另一张卡的 mixer / 纯软件增益），而前端只有一份"能力假设"。
3. **rk 完全没有系统音量读/写 API**（`Audio.getSystemVolume` / `setSystemVolume` 不存在），而前端音乐页的音量显示与 ± 就建立在这两个方法上 → rk 上音量显示恒为 100%、± 无效（除非宿主另有 `volume` 模块）。
4. **rka 的 Audio 桥接是 cvi 的逐字节副本**，包含 cvi 专用的声卡拓扑（card1/card3/card4、`sys_config`、gpio463），而 rka 的 Video 侧明确写着"a6 固定 `hw:0,0`、蓝牙/耳机不在支持范围、音量走 `hal-audio-volume`" → 同一台设备上存在**两套互相不认的系统音量真值源**。
5. **cvi/rk 的 `Video.setAudioVolume` 仍在用已被本项目自己判定为"静默失败"的 amixer 形式**（`amixer -q sset Master`，不带 `-c`，落到 card0 的 `snd_aloop`）。
6. **`Audio.play(path, startMs)` 在 rk 上会把第二个参数当成 `durationMs`**（Audio 桥接直接转发给 `Video.playAudio`），前端"从指定位置续播"会变成"总时长 = 起始位置"。
7. `jsapi/produce/*.so` 三个预编译产物**已过期**：不含 `AudioBridge` / `getSystemVolume` / canvas 任何符号；当前有效产物是 `jsapi/dist/libjsapi_bridge.so` 与 `ui/libs/libjsapi_bridge.so`。

---

## 1. 代码布局与平台映射

| 平台 | 前端标志 | 平台源码目录 | 依赖 | 工具链/libc |
|---|---|---|---|---|
| rk | `isCvi=false, isRkA=false` | `jsapi/src_rk`（仅 `Audio/`、`Video/DanmakuOverlay.*`） | `deps/x7` | aarch64 / glibc / GStreamer |
| cvi | `isCvi=true` | `jsapi/src_cvi`（`Audio/`、`Video/`、`Fetch/`） | `deps/s6` | armv7 / glibc |
| rka | `isRkA=true` | `jsapi/src_rka`（`Audio/`、`Video/`、`Fetch/`） | `deps/a6` | armv7 / uclibc（`tools/build.sh:290-296` 强制关闭静态 libstdc++，否则首次网络请求后 SIGABRT） |

- 平台选择：`jsapi/CMakeLists.txt:105-124`（`rk→src_rk`、`cvi→src_cvi`、`rka/cvia→src_rka`）。
- 覆盖规则：`jsapi/CMakeLists.txt:172-184`，平台目录中**同名相对路径文件会从公共 `src/` 列表里移除**并改用平台版本。
- 关键推论：
  - **rk 的 Video 实现其实是公共 `src/Video/Video.cpp`**（`src_rk/Video/` 里只有未被引用的 `DanmakuOverlay.cpp`）；
  - **Audio 桥接没有公共版本**，只存在于各平台目录；
  - **`jsapi/src_s6/` 是孤儿目录**：CMake 只 glob `src_<platform>`，`src_s6` 永远不参与编译；其 `src_s6/bridge.cpp` 的 exportList 刻意不含 `Audio`，容易误导。
- 构建期注入：`tools/build.sh:481-494` 拒绝"多平台 + 打前端"，`ui/src/res/platform.js:29-33,65` 是前端唯一平台判据。

---

## 2. 音视频播放路径

### 2.1 rk（GStreamer / kmssink / hole）

**视频管线**：`jsapi/src/Video/Video.cpp:950-1133`，`gst_parse_launch` + `GST_STATE_PLAYING`。

```
video sink : kmssink plane-id=75 driver-name=rockchip sync=true
             force-aspect-ratio=true render-rectangle="<x,y,w,h>"      (Video.cpp:990-992)
audio sink : alsasink device=<default | bluealsa:DEV=..,PROFILE=a2dp>  (Video.cpp:999-1005)
解码       : souphttpsrc/filesrc ! qtdemux ! h264parse ! mppvideodec rotation=270
             ! kmssink                                                (Video.cpp:1068-1082)
             decodebin + videoflip（rotate=false / forceDecodebin）    (Video.cpp:1053-1066)
             playbin3（HLS）                                          (Video.cpp:1107-1123)
```

- 音频输出设备只识别蓝牙 A2DP：`getAudioSinkDevice()` at `Video.cpp:196-229`（`bluealsa-aplay -L | grep PROFILE=a2dp`），否则 `default`；**没有扬声器/3.5mm 耳机检测**，10s 缓存，播放中途路由变化无监听。
- **AVI / DASH-m4s 分支只挂视频、丢音轨**（`buildPipeStr(false,true)`，`Video.cpp:1039-1051,1124-1125`）。
- 渲染靠页面根 `<hole>` 透出：`ui/src/pages/tools/video.vue:4`、`ui/src/pages/apps/bilis.vue:8`，能力位 `platform.js:95 nativeHole: isRk`；坐标按 270° 物理换算 `video.vue:885-928`，最终 `player.play(path, x, y, w, h, rotate)`。
- **纯音频（音乐）不走 GStreamer**：`VideoBridge::playAudio` fork `ffmpeg … -f s16le - | aplay -D '<default|bluealsa>' -`（`Video.cpp:1648-1710`），seek 用 `-ss` 重启（`Video.cpp:1589-1646`）。
- 停止需等状态迁移到 `NULL` 再释放，否则 kmssink 的 DRM 平面残留黑帧（`Video.cpp:688-704`）。
- `src_rk/Video/DanmakuOverlay.cpp` 被编译但**从未被引用**，也没有注册 `configureDanmakuOverlay` → rk 弹幕固定回退 DOM（`video.vue:2244`）。

### 2.2 cvi（fb0 + FIFO + aplay）

- 视频：ffmpeg 解 `rawvideo`（bgra / rgb565le / bgr24）→ C++ → `/dev/fb0` 子区域，`open("/dev/fb0")` at `src_cvi/Video/Video.cpp:356`，mmap/FBIOPAN at `:417,:461`。
- 音频：同一 ffmpeg 进程 `-map 0:a -f s16le /tmp/loli_audio_s6.fifo`，由 `spawnAudioConsumer()` fork `aplay -D <dev>`（或 `bluealsa-aplay`）读取（`src_cvi/Video/Video.cpp:706-741`）。
- 逻辑横屏坐标 → fb0 物理坐标按 `cfg.json` 的 rotation 换算（`src_cvi/Video/Video.cpp:198-220`），能力位 `platform.js:86 coordSpace: 'logical'`。
- 输出设备由 `AudioOutputManager::Scan()` 决定：`tc_digital`(card4) > `tc_analog`(gpio463) > 蓝牙 > `speaker`/`default`（`src_cvi/Video/AudioOutputManager.cpp:70-111,193-213`），`getAlsaDevice()` at `src_cvi/Video/Video.cpp:174-195`。
- `setMuted` 通过替换 FIFO 消费者（真静音进程）实现；`videoMuted_` 默认 `true`（`src_cvi/Video/Video.h:185`）。
- 独立音频页：`CAPS.defaultPlayer==='fmpeg'` 时 `video.vue:422` 跳 `tools_fmpeg`（fb0 专用页）。

### 2.3 rka（fb0 / Canvas + pipe:3 软件增益 + ALSA hw:0,0）

- 视频：ffmpeg 解 `pipe:1`；Canvas 模式强制 `rgba`（`src_rka/Video/Video.cpp:562-565`），且 Canvas 模式下禁用旋转（`:570-572`）；fb0 模式走 `renderFrameToRegion()`。
- 音频：同一 ffmpeg 输出 `pipe:3` → **进程内增益线程** `audioGainFn()`（`src_rka/Video/Video.cpp:990-1062`）→ 第二个 ffmpeg `-f alsa hw:0,0`（`:832-837`）。
- 音频输出设备**硬编码**：`A6_ALSA_DEVICE = "hw:0,0"`（`src_rka/Video/Video.cpp:146`），`getAlsaDevice()` 无条件返回它（`:208-214`），注释明确"蓝牙/耳机/LINEOUT 不在 a6 侧载支持范围，用户设备选择仅作记录不生效"。
- Canvas API（能力位 `platform.js:88-90 canvasExperiment/canvasDefault = isRkATarget`）：
  `setUseCanvasPlayer / setRenderBuffer / getFrameCounter / setRenderRect / getRenderGeometry / setRenderViewport / configureDanmakuOverlay / renderDanmakuFrame / clearDanmakuOverlay / setCacheBeforePlay / setAvSyncDelayMs`（注册于 `src_rka/Video/Video.cpp:3125-3135`）。
  前端用法：`video.vue:5` 的 `<canvas>`，`:1320-1336` 建 ImageData 并 `setRenderBuffer`，`:1735-1751` 每 33ms 比对 `getFrameCounter()` 变化后 `putImageData`。
- 注意：`getRenderGeometry` 全是占位值（`valid` 恒 false）、`setRenderViewport` 恒 false、弹幕 overlay 恒 `{ok:false, backend:'unsupported'}` —— 即 rka 的"能力位"里有一半是桩（`src_rka/Video/Video.cpp:2064-2110`）。

### 2.4 播放能力对照（原生 JSAPI 实际注册项）

| 能力 | rk | cvi | rka |
|---|---|---|---|
| 视频渲染 | kmssink + `<hole>` | fb0 子区域 | fb0 / Canvas |
| 坐标系 | native（物理） | logical | logical |
| 音视频同一进程 | 否（GStreamer 内两分支） | 是（同一 ffmpeg） | 是（同一 ffmpeg） |
| 纯音频引擎 | Audio→Video `ffmpeg\|aplay` | 独立 Audio `ffmpeg\|aplay` | 独立 Audio `ffmpeg\|aplay` |
| `setMuted` | ❌ | ✅ | ✅ |
| `setAudioTrack` / `|||` 分轨 | ❌ | ✅ | ✅ |
| `getFrameCounter` | ❌ | ❌ **（前端 caps 却写 true）** | ✅ |
| `getAudioOutput/setAudioOutput/listAudioDevices` | 桩：`"default"` / 空 / 空 | ✅（HAL 探测） | ✅（但设备侧声明不支持） |
| `setRotate/setScaleMode` | ❌ | ✅ | ✅ |
| Canvas 系列 | ❌ | ❌ | ✅（部分为桩） |
| 弹幕 overlay | 编译未接线 | ❌ | ✅（后端 unsupported） |
| `release` | ✅ | ✅ | ✅ |

方法清单出处：`src/Video/Video.cpp:2329-2367`、`src_cvi/Video/Video.cpp:2627 起`、`src_rka/Video/Video.cpp:3088-3136`、`src_rk/Audio/Audio.cpp:60-83`、`src_cvi|src_rka/Audio/Audio.cpp:1392-1413`。

---

## 3. 系统音量调节路径

### 3.1 前端其实有两条**语义完全不同**的"音量"

| # | 前端入口 | 目标方法 | 期望语义 | 值域 |
|---|---|---|---|---|
| A | `ui/src/res/system-volume.js:96-111` `writeSystemVolume()` | `Audio.setSystemVolume(p)`；读用 `Audio.getSystemVolume()` | **真实系统音量**（状态栏/设置页同源） | 0~100 |
| B | `ui/src/res/playbackSettings.js:120-129` `applySoftwareVolume()`；`ui/src/res/music.js:144-147` 适配器 | `Video.setAudioVolume(v)` 或 `Audio.setVolume(v)` | **播放器音量/软件增益** | 0.0~1.0 |

- A 的能力探测很硬：`system-volume.js:31-38` 要求 `Audio.getSystemVolume` 与 `Audio.setSystemVolume` **同时存在**才接受该桥接，否则退回宿主 `require('volume')`（`system-volume.js:40-55`），再不行返回 `{ok:false, volume:-1}`（`:89`）。调用方约定"读不到就不要猜值"（`:4-15`）。
- B 实际上是**死代码**：`applySoftwareVolume` 全仓库无调用点；`music.js` 适配器的 `setAudioVolume` 也无调用点。真正在跑的音量 UI 只有 A（音乐页）。
- 前端音量的三个调用现场：
  - `ui/src/res/music.js:1056-1081`：`refreshSystemVolume()` 读 A；`stepSystemVolume(±10)` 写 A；`volUp/volDown`。
  - `ui/src/pages/apps/music.vue:1798-1815`：同上，并在桌面状态轮询里每次刷新（`:1403`）。
  - `ui/src/pages/apps/wyyyy.vue:880,1292-1293`：**读的是 `desktop_player_state.volume`（App 自己写的副本）**，± 发 `vol_up/vol_down` 命令 → `music.js:431-432` → `stepSystemVolume`。
- `ui/src/pages/tools/video.vue:1165-1178`：确认"开声"时 `player.setMuted(0)` + 宿主 `require('volume').setVolume(80)`（硬编码 80）。

### 3.2 rk

- `VideoBridge::setAudioVolume`（`src/Video/Video.cpp:1775-1792`）：

```cpp
snprintf(cmd, sizeof(cmd), "amixer -c 0 -q sset Master %d%% 2>/dev/null", pct);
if (system(cmd) != 0) fprintf(stderr, "[Audio] amixer failed, volume may not apply\n");
```

  特征：**write-only、硬编码 card0 + `Master`、无返回值、无读回、无持久化**；JS 侧接受 0.0~2.0（截断成 0~200%），前端只传 0~1。
- `AudioBridge`（`src_rk/Audio/Audio.cpp`）：`setVolume` 直接转发 `Video.setAudioVolume`（`:42-44`）；**没有 `getSystemVolume` / `setSystemVolume`**（注册表 `:60-83`）；`setAudioOutput` 空实现、`getAudioOutput` 恒 `"default"`、`listAudioDevices` 恒空数组（`:46-58`）。
- 结论：rk 上 A 路径**必然失败**，B 路径是唯一写口且无读回。**没有 per-stream volume**（管线无 `volume` 元素、`alsasink` 无 volume 属性、ffmpeg 无 `-af volume`）。
- 音频输出设备与音量控件互不相关：播放走 `default`/`bluealsa:...`，音量写 `card0 Master`。
  **【待实机确认】** card0 是否是真声卡（`src_cvi/Audio/Audio.cpp:1242-1243` 的注释指出不带 `-c` 会落到 card0 的 `snd_aloop` 虚拟卡——若 x7 的 card0 同类，则该写口一直静默失败）。

### 3.3 cvi（唯一"完整"的实现，也是 rka 的模板）

`jsapi/src_cvi/Audio/Audio.cpp` 逆向厂商 HAL（`libydhal_devices.so`）后的完整方案：

| 环节 | 实现 | 出处 |
|---|---|---|
| 音量曲线 | `kVolumeCurve[101]`（0,3,12,…,255，0.18dB/step） | `:801-813` |
| 目标设备解析 | `AudioOutputManager::Scan()` → `bt` / `tc_digital` / `tc_analog` / `speaker` | `:969-1027` |
| 蓝牙 | `-D bluealsa`，控件 `A2DP Playback Volum`，`useCurve=false`，按 min+span·p/100 换算；无控件则失败 | `:980-993` |
| Type-C 数字 | `-c 4`，`dhs_volume`，按量程换算 | `:996-1008` |
| Type-C 模拟 | `-c 3`，`numid=5`，`ahs_volume` | `:1010-1018` |
| 扬声器 | `-c 1`，`numid=7`（AW883xx Master Playback Volume），`spk_volume` | `:1020-1026` |
| 命令执行 | fork/exec + poll，**400ms 超时后 SIGKILL**（防 `amixer cget` 挂死 >200s） | `:837-890` |
| 写 | `amixer cset numid=N raw` → 3 次/60ms 回读校验 → `sys_config <key> <pct>` → 回读校验 → 返回 `applied \|\| persisted` | `:1121-1157` |
| 读 | **只在后台线程**跑命令；`getSystemVolume()` 只读缓存（不阻塞 JS） | `:1177-1235, 1257-1291` |
| 监视线程 | 3s 一刷，30s 无人查询自退 | `:1215-1239` |
| 返回对象 | `{ok, volume, device, key, raw, source, reason, ageMs}` | `:1281-1290` |
| JS 入口 | `setVolume(0~1)`→系统的 pct；`setSystemVolume(0~100)`；`setAudioOutput` 落盘 `/userdata/applog/audio_device.cfg` | `:1241-1321` |

- 但 cvi 的 **`Video.setAudioVolume` 用的还是旧写法**：`snprintf(cmd, ..., "amixer -q sset Master %d%% ...", pct)`（`src_cvi/Video/Video.cpp:1966-1977`），**正是同文件 `Audio.cpp:1242-1243` 注释里判定"固定落到 card0（snd_aloop 虚拟卡、没有任何控件）→ 一直静默失败"的那种调用**。也就是说 Video 侧音量与 Audio 侧系统音量在 cvi 上不同源、且 Video 侧大概率无效。
- cvi 的视频音轨是 `aplay` 直出硬件声卡，因此硬件 mixer 对视频音量**是**有效的（前提是写对控件）。

### 3.4 rka（两套真值源冲突）

- `src_rka/Audio/Audio.cpp` 与 `src_cvi/Audio/Audio.cpp` **逐字节相同**（`diff` 为空），因此 rka 也写着 `-c 1 numid=7` / `-c 3 numid=5` / `-c 4` / `-D bluealsa` + `/usr/bin/sys_config` + `/etc/asound.conf` symbolic names —— 全是 cvi/youdao 的声卡拓扑。
- 但 rka 的 Video 侧是另一套事实：
  - 输出固定 `hw:0,0`（`:146,208-214`），注释明确蓝牙/耳机不支持；
  - 音量来自 **`hal-audio-volume volum|volume`**，200ms 轮询，`halGain_=(V/100)²`（`:941-948, 1064-1116`）；
  - `Video.setAudioVolume` 只改 `jsGain_`，`targetGain_ = mute ? 0 : jsGain_*halGain_`，注释"软件增益，不碰硬件 mixer"（`:2470-2485, 981-985`）。
- 后果（代码层可确定的部分）：
  - rka 上 **Video 播放音量跟随 HAL（`hal-audio-volume`），Audio 桥接却从来不读 HAL**，只写 `sys_config`/`amixer card1`；
  - 音乐页 ± 写的是 `spk_volume` + `amixer -c 1 numid=7`，而音乐引擎实际输出设备由 `AudioOutputManager` 选出的符号名（`speaker`/`tc_*`/`bluealsa`）经 `/etc/asound.conf` 解析——**与 Video 的 `hw:0,0` 不是同一条链路**；
  - 如果 A6 上不存在 card1/numid7 或 `/usr/bin/sys_config`，`SetSystemVolumePercent` 会返回 `false`（硬件与落盘都失败），音乐页 ± 完全无效，但**界面不会报错**，因为此时又落回"读不到就不改显示"的约定。
  **【待实机确认】** A6 的 card 编号、`sys_config` / `hal-audio-volume` 是否存在。

### 3.5 三平台音量对照

| 维度 | rk | cvi | rka |
|---|---|---|---|
| `Video.setAudioVolume(v)` 实际作用 | 硬件 mixer `amixer -c0 Master` | 硬件 mixer `amixer sset Master`（**已知失效写法**） | 纯软件增益（不碰 mixer） |
| `Audio.setVolume(v)` 实际作用 | 转发到上面那行 | 系统音量（HAL 曲线） | 系统音量（**cvi 拓扑**，见 3.4） |
| `Audio.getSystemVolume()` | ❌ 不存在 | ✅ `{ok,volume,device,key,raw,source,reason,ageMs}` | ✅（同 cvi 代码） |
| `Audio.setSystemVolume(0~100)` | ❌ 不存在 | ✅ 回读校验 | ✅（但目标卡大概率不对） |
| 音量读回/监视/持久化 | 无 | 有（缓存+线程+sys_config） | 有（但写的是 cvi 键/card） |
| 静音 API | ❌ | `setMuted`（换消费者，真静音） | `setMuted`（软件增益 0） |
| 默认是否静音 | 无此状态 | **是**（`Video.h:185 videoMuted_=true`） | **是**（`Video.h:223`） |
| per-stream 音量 | ❌ | ❌ | ✅ 仅合流视频（`jsGain_`），且**不影响 `playAudio()` 独立音频** |
| 前端 `system-volume.js` 能否工作 | ❌（除非宿主 `volume` 模块存在） | ✅ | ⚠️ 语法上可用，语义上存疑 |

---

## 4. 端到端调用链速查

**播放（视频）**

| 平台 | 前端 | JSAPI | 原生 |
|---|---|---|---|
| rk | `video.vue:1286 player=vm.Video` → `:1347 player.play(path,x,y,w,h,rotate)`，画面靠根层 `<hole>` 透出 | `Video.play` | `gst_parse_launch("… mppvideodec ! kmssink plane-id=75 …")` + `GST_STATE_PLAYING` |
| cvi | `video.vue:422` 跳 `tools_fmpeg` → `fmpeg.vue` | `Video.play(path,lx,ly,lw,lh,rotate)` | ffmpeg `rawvideo` → `/dev/fb0`；音轨 → FIFO → `aplay` |
| rka | `video.vue` 默认 Canvas（`resolveCanvasPlayerPref`），`setRenderBuffer` + 33ms `getFrameCounter` + `putImageData` | `Video.play` / `setUseCanvasPlayer` / `setRenderBuffer` / `getFrameCounter` | ffmpeg `pipe:1` 视频 + `pipe:3` 音频 → 软件增益 → ffmpeg `-f alsa hw:0,0` |

**播放（音乐）**

| 平台 | 前端 | JSAPI | 原生 |
|---|---|---|---|
| rk | `music.js:231 createMusicAudioAdapter(Audio, Video)` → 优先 `Audio`；`Audio.play` 在 rk 就是 `Video.playAudio` | `Audio.play(path,startMs)` → `Video.playAudio(path,durationMs)` | `ffmpeg … \| aplay -D <default\|bluealsa>` fork |
| cvi | 同上，`Audio` 是独立引擎 | `Audio.play(path,startMs)` | ffmpeg → 管道 → `aplay -D <tc_digital\|tc_analog\|speaker\|bluealsa>` |
| rka | 同上 | `Audio.play(path,startMs)` | 同上（与 cvi 同一份代码） |

**音量**

| 平台 | 音乐页 ± / 显示 | JSAPI | 原生落点 |
|---|---|---|---|
| rk | `music.vue:1803 writeSystemVolume` → `system-volume.js:96-111` | 需要 `Audio.setSystemVolume` / `getSystemVolume` —— **不存在** | 退回宿主 `require('volume')`，仍无则失败；真正能写的只有 `Video.setAudioVolume` → `amixer -c 0 Master` |
| cvi | 同上 | `Audio.setSystemVolume(0~100)` / `getSystemVolume()` | `SetSystemVolumePercent` → HAL 曲线 → `amixer -c1/-c3/-c4/-D bluealsa cset` + `sys_config` |
| rka | 同上 | 同上（代码同 cvi） | 同上；但视频侧的响度实际由 `hal-audio-volume` → 软件增益控制，两套不互通 |

---

## 5. 前后端能力不对齐问题清单

### P0（功能直接不可用 / 静默错误）

**P0-1 rk 缺少系统音量读写，前端音乐页音量是"假 100%"**
- 前端前提：`ui/src/res/system-volume.js:35` 要求 `getSystemVolume` 与 `setSystemVolume` 同时存在。
- 原生事实：`jsapi/src_rk/Audio/Audio.cpp:60-83` 两者都没有。
- 结果：`readSystemVolume()` 只能落到 `source:'none'`（`:89`），`music.js:11,1056-1071` 保持初始值 `audioVolume: 1.0` → 永远显示 100%；`music.vue:1803` 的 `if (!writeSystemVolume(...)) return false;` 直接吞掉 ± 操作。
- 这正是 `system-volume.js:1-15` 记录过的历史 bug（"界面永远 100%、与实际音量无关"）——**在 rk 上仍未修复**。

**P0-2 rka 系统音量存在两套互不认账的真值源**
- Audio 桥：`sys_config spk_volume` + `amixer -c 1 numid=7`（`src_rka/Audio/Audio.cpp:1020-1026,1121-1157`，与 cvi 逐字节相同）。
- Video/HAL：`hal-audio-volume` → 软件增益，输出固定 `hw:0,0`，且声明蓝牙/耳机不支持（`src_rka/Video/Video.cpp:146,208-214,941-948,1064-1116`）。
- 前端只用 Audio 那套（`system-volume.js:71,101`），因此"设置里调音量能改变视频响度，但音乐页 ± 未必改变音乐响度"这种不一致在代码层面是成立的。

**P0-3 `Audio.play(path, startMs)` 在 rk 上第二参被当成 `durationMs`**
- `jsapi/src_rk/Audio/Audio.cpp:12-14` `play → video->playAudio(info)`；`jsapi/src/Video/Video.cpp:1665-1670` 把 `info[1]` 读作 `durationMs`。
- 对照 rka：`src_rka/Audio/Audio.cpp:538-556` 明确把第二参读作 `startMs`。
- 前端适配器注释已写明两个后端第二参含义不同（`music.js:98-113`），但它假设的是"Audio = startMs / Video.playAudio = duration"；在 rk 上 **Audio 本身就是 Video**，于是 `playAudioAt(url, pos)` → `audio.play(url, pos)` → `duration = pos`，表现为**一起播就 EOF / 秒切下一首**（注释里记录过同类故障）。
  rk 上 `music.js:880-882` 的 `playAudioAt` 与 `playWithCache` 的续播路径都会命中。

**P0-4 cvi/rk 的 `Video.setAudioVolume` 使用项目自己判定为失效的 amixer 形式**
- 判定注释：`src_cvi/Audio/Audio.cpp:1242-1243`（不带 `-c` → card0 snd_aloop → 静默失败）。
- 仍在用：`src_cvi/Video/Video.cpp:1966-1977`（`amixer -q sset Master`）、`src/Video/Video.cpp:1775-1792`（`amixer -c 0 -q sset Master`）。
- 失败对 JS **不可见**（无返回值，只 fprintf/VLOG），前端 `applySoftwareVolume` 恒返回 true（`playbackSettings.js:120-129`）。

**P0-5 预编译产物 `jsapi/produce/*.so` 已过期**
- `strings` 验证：`libjsapi_bridge_{cva,cvi,s6,x7}.so` 中 `AudioBridge` = 0、`setSystemVolume` = 0、`setUseCanvasPlayer` = 0。
- 有效产物是 `jsapi/dist/libjsapi_bridge.so`（含 `AudioBridge`、`setSystemVolume`、Canvas）与 `ui/libs/libjsapi_bridge.so`；`tools/build.sh:315,338` 只走这两条路。
- 风险：任何按 `README.md:13,17` 或目录直觉去取 `produce/libjsapi_bridge_cva.so`（rka）的流程，都会得到一个**没有 Audio 模块、没有系统音量、没有 Canvas 的库** → rka 会同时退化成 P0-1（音量假 100%）+ 无 Canvas（退回 fb0）。

### P1（能力位与实现不符 / 语义错位）

**P1-1 `caps.frameCounter` 在 cvi 上不实**
- `ui/src/res/platform.js:94` `frameCounter: !isRk` → cvi 为 `true`；但 `src_cvi/Video/Video.cpp` 中 `getFrameCounter` 出现 0 次。
- `video.vue:1431` 的写法恰好容错（`CAPS.frameCounter && self.player.getFrameCounter ? … : info.position > 0`），所以表现为"首帧判定静默降级"，而非崩溃。

**P1-2 `caps.nativeAudioEgress` 在 rka 上标错（且该键无人读）**
- `platform.js:92`：`rk→'gst'`、`rka→'alsa-ffmpeg'`、`cvi→'aplay'`。
- 实际 `src_rka/Audio/Audio.cpp:503-507` 用的是 `aplay`（与 cvi 完全相同），ffmpeg 只负责解码到 stdout。全仓库无任何代码读取该键。

**P1-3 rka 的 `setAudioVolume` / `setMuted` 管不到独立音频播放**
- 合流视频走 `jsGain_`（`:990-1062`）；但 `Video.playAudio()` 是另一条 `sh -c "ffmpeg … -f s16le … | aplay -q -D 'hw:0,0' -"`（`src_rka/Video/Video.cpp:2370-2413`，命令在 `:2390-2405`），没有任何地方把 `jsGain_` 应用上去。
- 因此"视频页调过音量/静音"不会影响 `playAudio` 的响度；而 cvi/rka 的 `Audio` 桥又把 `play` 委托到引擎、`setVolume` 委托到系统 mixer，三条音频出口的增益互不相通。

**P1-4 `setMuted` 的可移植性假设不一致**
- cvi/rka Video 默认**静音**（`Video.h:185` / `src_rka/Video/Video.h:223` `videoMuted_ = true`），需要前端"点击开声"。
- rk 完全没有 `setMuted`（`src/Video/Video.cpp:2329-2367` 无该注册项）。
- `video.vue:1165-1170` 的 `setMuted(0)` 在 rk 上是空操作（有 `typeof` 保护），"Native video starts muted" 的假设在 rk 不成立 → 同一交互在三平台行为不同。

**P1-5 设备/输出选择能力"前向未接线"**
- cvi/rka 的 Audio 桥提供 `setAudioOutput` / `getAudioOutput` / `listAudioDevices`；rk 全是桩。
- 全前端 **无任何** `setAudioOutput` / `listAudioDevices` 调用点（`grep` 无结果）→ 原生能力被暴露但从未使用；同时 rka 的设备选择在原生侧又被声明为"仅作记录不生效"（`src_rka/Video/Video.cpp:208-213`）。能力在两个方向上都不对齐。

**P1-6 `getSystemVolume()` 首次读取竞态**
- 该函数**只读缓存**、不跑命令（`src_cvi|src_rka/Audio/Audio.cpp:1257-1291`），而 `ensureVolumeMonitor()` 是"拉起线程后立即返回"（`:1229-1239`）；线程首次要跑 `amixer controls/cget` + `sys_config`（各自 400ms 上限）。
- 因此第一次调用常见 `ok:false, volume:-1` → `system-volume.js:72` 判为无效。
- `music.js:241` 只在 `initBridge` 里刷一次且不重试；只有 `music.vue:1403` 的桌面状态轮询会再刷。桌面引擎（`music.js`）自身持有的音量显示可能长期停在初值。

### P2（一致性 / 工程风险）

- **P2-1 两个音乐页读取不同的音量真值**：`wyyyy.vue:880` 读 `desktop_player_state.volume`（App 自己写的副本），`music.vue:1809-1815` 读真实系统音量；同一设备两页可能显示不同值。wyyy 的 ± 又通过 `vol_up/vol_down` 走 `music.js:431-432`，而 `stepSystemVolume` 用 `this.audioVolume`（来自那份副本）作为当前值 → 容易累积漂移。
- **P2-2 宿主 volume 模块被硬编码使用**：`video.vue:1171-1176` 在确认开声时 `mgr.setVolume(80)`，把系统音量直接拍到 80%，与 `system-volume.js` 的"读不到就不猜"原则冲突。
- **P2-3 打包单槽位**：`jsapi/dist/libjsapi_bridge.so` 与 `ui/libs/libjsapi_bridge.so` 各只有一份；`tools/build.sh:481-494` 只拦"多平台 + 打前端"，`--skip-frontend` 多平台 native 构建会让 dist 保留最后一个平台，而前端 `version.js` 标志另行注入。历史上由此产生过"CVI 设备按 RK 坐标传参 → 画面被夹成 254x90"的实测事故（`ui/src/res/platform.js:4-8`）。
- **P2-4 过期目录/文档**：`jsapi/src_s6/`（含一个不含 Audio 导出的旧 `bridge.cpp`）永远不参与编译；`README.md:13,17,63-71` 仍把 `src_s6/`、`produce/libjsapi_bridge_{x7,s6,cvi}.so` 当现役描述；`src_rka/Video/Video.h:2,6` 头注释仍写"S6 版本…aplay/bluealsa"，与实现（hw:0,0 + ALSA pipe + 软件增益）不符，`src_rka/Video/Video.cpp:2320,1931-1938` 也有注释腐烂（写着 FFmpeg→ALSA 实为 shell+aplay；写着 FIFO 实则已废弃）。

---

## 6. 建议（按性价比排序）

1. **统一"系统音量"契约**：把 `getSystemVolume/setSystemVolume` 提升为三平台**必须实现**的最小接口（rk 至少用 `amixer` 回读 card0/或探测真实卡实现只读+写），并在 `platform.js` 增加 `caps.systemVolume: {read, write}`，让前端不再靠"方法是否存在"隐式探测 `system-volume.js:35`。
2. **拆掉 rka 的 cvi 音量拓扑**：`src_rka/Audio/Audio.cpp` 不应继续做 cvi 的逐字节副本。rka 的系统音量应接到与 Video 一致的 `hal-audio-volume`（或确认 A6 真实 card/控件后重新给 `SysVolTarget` 表），否则至少要把 `sys_config`/card 索引做成平台可配置。
3. **修 `Audio.play` 第二参语义**：在 rk 的 `AudioBridge::play` 里把 `startMs` 翻译成"续播"语义（转发到 `restartStandaloneAudio` 或新增 `playAt`），或让 `VideoBridge::playAudio` 增加可选第三参区分 duration/startMs，避免 `music.js` 的 `playAudioAt` 在 rk 上把位置当时长。
4. **`Video.setAudioVolume` 三平台语义收敛**：明确它到底是"软件增益"还是"系统音量"。目前 rk/cvi 是系统 mixer、rka 是软件增益，同名不同义；建议 rk/cvi 改走与 Audio 桥相同的 `SetSystemVolumePercent`，或统一改为软件增益（并在前端 `playbackSettings` 里把 `absoluteVolume` 的语义落实）。
5. **让失败可见**：`setAudioVolume` / `setMuted` / `setSystemVolume` 都应返回布尔或对象（现状 rk/cvi 的 `setAudioVolume` 返回 `undefined`，前端无法区分成功与静默失败）。
6. **纠正能力位**：`caps.frameCounter` 在 cvi 应为 false（或给 cvi 补 `getFrameCounter`）；`caps.nativeAudioEgress` 在 rka 应为 `'aplay'`，若无人读取则直接删除该键。
7. **清理产物与文档**：删除或重新生成 `jsapi/produce/*.so`（至少加一个"与源码不同步"的显式标记），删除 `jsapi/src_s6/`，更新 `README.md` 与 rka `Video.h` 头注释；把"每个平台产出的 .so 与前端标志必须同批"写进 `tools/build.sh` 的校验（例如校验 .so 内 `AudioBridge`/canvas 符号与 `isCvi/isRkA` 是否匹配）。

---

## 7. 需要实机确认的开放项

1. x7 的 card0 是否为真实声卡（决定 rk 唯一音量写口是否一直静默失败）。
2. A6/A7 的 `/proc/asound/cards` 拓扑、`/usr/bin/sys_config` 与 `hal-audio-volume`/`hal-audio-state` 是否存在（决定 rka 系统音量到底走哪套、是否会 `false`）。
3. 宿主 JSAPI 是否真的提供 `require('volume')` 模块（若有，rk 的音量 UI 会走宿主而非 native，P0-1 的症状会被掩盖但来源仍不对齐）。
4. 是否有任何 OTA/出包流程仍在使用 `jsapi/produce/libjsapi_bridge_cva.so`（决定 P0-5 的实际影响面）。
5. `getSystemVolume()` 首次竞态在设备上的实际复发率（取决于 `amixer cget` 的耗时分布）。
