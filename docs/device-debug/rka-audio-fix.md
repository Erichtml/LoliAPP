# rka (RV1106 / Y09) 音频死代码修复记录

依据：`work/rka-822/AUDIO_REVERSE_Y09_RV1106.md`（离线逆向）+ `work/rka-822/` 的证据文件。
本次只做「文档已经证实的部分」——把在 rka 上必然失败的代码换成本机真实可用的路径。

## 1. 修之前：rka 上音频是"死的"

| 位置 | 原状 | 为什么必挂 |
|---|---|---|
| `src_rka/Audio/Audio.cpp` | 与 `src_cvi/Audio/Audio.cpp` **逐字节相同** | 整套是 cvi 拓扑 |
| 同上 `startProcesses()` | `execlp("aplay", …)` | **rka 没有 aplay**（只有 ffmpeg/tinyplay/tinymix） |
| 同上 `getAlsaDevice()` | 返回 `/etc/asound.conf` 的 `speaker/tc_analog/tc_digital` | 该文件指向 card1/3/4，**本机只有 card0** |
| 同上音量实现 | `amixer -c1/-c3/-c4 cset` + `sys_config` | **rka 没有 amixer** ⇒ `applied` 永远 false |
| `src_rka/Video/Video.cpp` `readHalVolumeOnce()` | `hal-audio-volume volum` / `volume` | 两个都是**非法选项**（真身是 `-D/-g/-s`）；且 `-g` 实测 `is_okay=0/ERANGE` |
| 同上增益 | `halGain_ = (V/100)²` | 硬件 `DAC LINEOUT` 已是 dB 线性音量，再乘一次是**二次衰减** |
| 同上诊断 | `amixer -M sget …` | rka 没有 amixer |
| 录音路径 | `arecord` + `amixer sset 'Mic'` | rka 没有 arecord/amixer（只有 tinycap） |

## 2. 修之后：改了什么

### `jsapi/src_rka/Audio/SysVolume.hpp`（新增）
rka 专用的音量实现，全部走本机真实通路：

- 路由：`hal-audio-state` 是唯一真相源（`is_speaker_on/is_digital_on/is_type_c_analog_on/
  is_3_5_mm_analog_on/is_bluetooth_on/a2dp_dev_addr`）。
- 控件：`tinymix -D 0 get/set "DAC LINEOUT Volume"`（0..30）。
- 换算：`hw = clamp((int)(pct*30/100), 1, 30)`；只有显式 0 才写 0（= TLV mute）；
  `pct = (int)(hw*100/30)`。
- 读：**以 mixer 为准**（`spk_volume=0` 而硬件 >0 时以硬件为准 —— 那份 sysconfig 根本没被推下去）。
- 写：tinymix（真生效）+ `sys_config <key> <pct>`（落盘，与系统 UI 同源）。
- 蓝牙：`AudioOutputManager::BluetoothAvailable()` 判断；无蓝牙机型**完全不碰 bluealsa**。

### `jsapi/src_rka/Audio/Audio.cpp`
- `getAlsaDevice()` → 固定 `hw:0,0`（并忽略旧版本持久化的 asound.conf 名字）。
- `startProcesses()` → 输出端从 `aplay` 改为 **`ffmpeg -f alsa hw:0,0`**（与 Video 同款链路）。
- `aplay_pid_` → `sink_pid_`，相关注释改为"ALSA 输出端"。
- 残留清理 `isStaleLoliAudioProcess`：匹配新的 `-f alsa` 输出端；
  **刻意不匹配 `SoundPlayer`**（厂商守护进程，杀了会影响整机提示音）。
- `listAudioDevices()` → 只报真实的 `hw:0,0`（+ 有蓝牙时才列 A2DP），不再跑 `aplay -l`。
- `getSystemVolume().key` 现在返回真实键名（原来恒为空串）。

### `jsapi/src_rka/Video/Video.cpp`
- `readHalVolumeOnce()` → `tinymix -D 0 get "DAC LINEOUT Volume"`，失败退回
  `sys_config spk_volume`；彻底不再依赖 `hal-audio-volume`。
- `halGain_` **恒为 1.0**（响度全交硬件），删掉 `(V/100)²`；轮询线程降为 2s 且仅用于日志。
- 播放后的音量自检、以及录音前的 `amixer` 解静音调用 → 换成 tinymix / 删除。

### `jsapi/src_rka/Video/AudioOutputManager.{h,cpp}`
- 新增 `BluetoothAvailable()`（`/sys/class/bluetooth/hci0` + `bluealsa(-aplay)` 都存在，缓存 60s）。
- `DetectBluetoothOutputs()` 在无蓝牙时**直接返回**，连 `bluealsa-aplay` 都不执行。
- `RunCommand`/`Scan` 的每轮 INFO 日志降为 DEBUG，`Scan` 只在输出集合变化时打一行
  —— 配合 `AudioOutputManager` 每 5s 一轮的轮询，不再刷屏。

`jsapi/tests/voltest_rka.cpp`（新增）是真机验证程序；打包产物在
`jsapi/build_a6/libjsapi_bridge.so`（armv7，6.1M）。

## 3. 验证状态

- ✅ **交叉编译通过**（`tools/build.sh -p rka --skip-frontend`）。
- ✅ 符号核对：产物内含 `DAC LINEOUT Volume` / `tinymix` / `getSystemVolume` / `setSystemVolume`
  / `BluetoothAvailable`；`aplay` 只剩 `bluealsa-aplay` 与旧版本清理匹配；`amixer` **0 处**。
- ✅ **真机端到端验证通过**（2026-09-17，`ssh -p 3098 root@70.39.204.74`，
  `YoudaoDictionaryPen-822` / kernel 5.10.160 / PCBA `Y09_RV1106_V0`）。

### 3.1 真机实测结果

设备实测与逆向报告完全一致：`card0=rv1106acodec`、只有 `controlC0/pcmC0D0c/pcmC0D0p`、
**无 amixer / 无 aplay / 无 arecord**、`tinymix=26 (0..30)`、`spk_volume=0`。

**(a) 音量只读**（`/data/voltest_rka`）：

```
route      : speaker=1 digital=0 type_c=0 3.5mm=0 bt=0 a2dp=''
蓝牙能力   : 有                      ← hci0 + bluealsa 都在，本机确实有蓝牙
target     : device=speaker key=spk_volume hwControllable=1
sysconfig  : spk=0 ahs=80 dhs=80 bt=100
tinymix    : DAC LINEOUT = 26 (0..30)
读回       : percent=86 raw=26 source=mixer      ← 关键：读硬件而不是 sysconf 的 0
⚠ 注意     : spk_volume=0（<=3 视为静音）但硬件 DAC LINEOUT=26 正在响
=== PASS (failures=0) ===
```

**(b) 音量写入**（`/data/voltest_rka --write 50`）：

```
原值       : spk_volume=0 DAC LINEOUT=26
写入  50%  : applied=1 raw=15(期望 15) 读回=50% (mixer)
[ OK ] 写入被确认 / 读回等于 50 / 硬件控件 raw 与公式一致
已恢复     : spk_volume=0 DAC LINEOUT=26(原 26)   ← 按硬件原值回写，没把机器弄哑
=== PASS (failures=0) ===
```

`raw=15` 正好等于 HAL 公式 `(int)(50 * 30 / 100)`。

**(c) 出声链路**：用 Audio 模块的新命令形状实跑

```
ffmpeg -i tone.wav -vn -af aresample=44100 -c:a pcm_s16le -f s16le -ar 44100 -ac 2 - \
  | ffmpeg -nostdin -v warning -f s16le -ar 44100 -ac 2 -i pipe:0 -f alsa hw:0,0
→ pipeline_rc=0，ALSA 端无报错
```

**(d) 装包端到端**（把新 bridge 打进 1.14.27 前端包，`miniapp_cli install`）：

```
=== LoliAPP 启动 2026-09-17 22:53:29 日志等级=2 (I) ===
[I] [AudioOutputManager] 蓝牙能力: adapter=1 tool=1 → 可用
[I] [Video] VideoBridge 构造完成，音频设备=hw:0,0
[I] [Audio] 音量监视线程启动
[W] [Audio] 音量不一致: mixer=86% sysconf(spk_volume)=0% → 以 mixer 为准
[I] [Audio] 系统音量: device=speaker key=spk_volume percent=86 raw=26 source=mixer
```

外部把硬件改成 9（=30%）后，6 秒内应用侧跟随：

```
[W] [Audio] 音量不一致: mixer=30% sysconf(spk_volume)=0% → 以 mixer 为准
[I] [Audio] 系统音量: device=speaker key=spk_volume percent=30 raw=9 source=mixer
```

截图确认页面音量条同步显示 **30%**（`rka-volume-sync-30pct.png`）。
⇒ **系统改音量 → Loli 跟随** 这条链路在 rka 上打通（这正是 x7 上用户报的那个 bug）。

> 测试结束已把设备恢复到原状：`DAC LINEOUT=26`、`spk_volume=0`（未静音）。
> 仅 `loglevel` 留成 2（INFO），需要关掉就 `rm /userdata/applog/loglevel`。
>
> ⚠️ 给验证装的那个包（appid `8001687764241342`，装在 `/userdisk/secondary/miniapp/...`）
> 是**去掉了 rime 资源**的精简包（为了把 41MB 压到 5.3MB 好传），所以**输入法不可用**，
> 只适合验音频。不需要了就 `miniapp_cli uninstall 8001687764241342`。
> 正式包请用 `tools/build.sh -p rka` 重新打（会带上 rime）。

真机验证步骤（默认只读，写入需显式）：

```sh
TC=toolchains/rka/armv7-eabihf--uclibc--bleeding-edge-2018.11-1/bin/arm-linux-
${TC}g++ -std=c++17 -O2 -I jsapi/src -I jsapi/src_rka \
    -o voltest_rka jsapi/tests/voltest_rka.cpp jsapi/src/Log/Log.cpp \
       jsapi/src_rka/Video/AudioOutputManager.cpp -lpthread
${TC}strip voltest_rka
adb push voltest_rka /data/ && adb shell chmod 755 /data/voltest_rka
adb shell /data/voltest_rka                 # 只读：路由/sysconfig/tinymix/读回
adb shell /data/voltest_rka --write 50      # 写入并回读校验，结束后自动恢复原值
```

然后听一次音乐/视频，确认「能响 + 调音量有反应」。

## 4. 仍未解决（需要设备或更多逆向）

1. **蓝牙 A2DP 音量**：`bluealsa` 侧走 D-Bus（`--a2dp-volume`），接口未逆；
   现在 BT 路由只持久化 `bt_volume`，**不改实际响度**。
2. **耳机（Type-C 模拟 / 3.5mm / 数字）音量**：逆向只完整给出 type0（扬声器）；
   type2/3 映射到 `ahs_volume` 但控件未逆出，现在也只持久化。
3. **录音**：本机没有 `arecord`（只有 `tinycap`），录音链路仍是死的（本次未改）。
4. **`spk_volume=0` 地雷**：本次**没有**改设备上的值。任何一次走 HAL 的 volume_set
   都会把 `DAC LINEOUT Volume` 写成 0 = 硬静音。建议先把 `spk_volume` 提到安全值。
5. **与 SoundPlayer 抢 card0（EBUSY）**：card0 只有一个 playback subdevice 且无 dmix；
   现在起播前不会停 SoundPlayer（刻意不 kill），撞车时表现为本次播放失败。
   正确做法是发 ydubus stop，待实现。
6. **`rka` 是多机型平台**（Y02/Y03/Y05/Y07/Y08/Y09/RK3326S…），且固件里**没有** rk 那种
   `youdao_hal_audio_config.json`。当前实现对控件名 `DAC LINEOUT Volume` 是硬编码，
   只对 RV1106/Y09 成立；换机型需要改成运行时探测。
