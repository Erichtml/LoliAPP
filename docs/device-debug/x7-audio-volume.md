# x7 / RK 设备音频链路与系统音量（实机实测）

设备：`adb connect 100.79.182.84`（YoudaoDictionaryPen-185，aarch64，
Buildroot 2018.02，glibc 2.29，libstdc++ 最高 `GLIBCXX_3.4.28`，PCBA `Cherry-3566_V0`）。

## 1. 音频链路

```
App / 系统设置 / 音量键
      │
      ├── /oem/YoudaoDictPen/output/SoundPlayer      ← 厂商播放器守护进程（guardian_run 拉起）
      │      └─ dlopen: libydhal_devices.so / libasound.so.2 / libydhal_{base,comm,logging,ota}.so
      │         日志可见 youdao_hal_audio_set_params / open / close
      │
      └── /usr/bin/hal-audio                         ← 厂商音量 CLI（链接 libydhal_devices.so + libydubus_*）
             -g / --volume_get   → 读 sys_config（不碰 mixer）
             -s / --volume_set N → amixer cset hw:<card> numid=<ctl> <curve[N]> + sys_config <key> N
                                          │
                              /usr/bin/sysconfig-manager（daemon，pid 815）
                                          │
                              /data/cfg/sys_config.conf
                              spk_volume / ahs_volume / dhs_volume / bt_volume （0~100）
                                          │
                                  ALSA mixer（card0 rockchip,rk817-codec） → 硬件
```

- `/proc/asound/cards`：`card0 rockchip,rk817-codec`（真实声卡）、`card7 Loopback`（虚拟卡，无音量控件）。
- `amixer -c 0 controls`：`numid=3 'Master Playback Volume'`（扬声器，0~255）、
  `numid=5 'Master APlayback Volume'`（模拟耳机，0~255）、`numid=1 'Playback Path'`、`numid=2 'Capture MIC Path'`。
- `hal-audio -s` 内部日志实证：
  `(amixer_cset:200)amixer cset hw:0 numid=3 value=176 success.`（N=50 → 176 → 同时落盘 `spk_volume=50`）。

## 2. HAL profile（`/usr/configs/youdao_hal_audio_config.json` → `Cherry-3566_V0`）

| 项 | 值 |
|---|---|
| `speaker_card_id` / `speaker_vol_ctl_numid` | `0` / `3` |
| `analog_type_c_hs_card_id` / `..._vol_ctl_numid` | `0` / `5` |
| `analog_3_5_mm_hs_card_id` / `..._vol_ctl_numid` | `0` / `5` |
| `digital_hs_card_id` | `1` |
| `mic_card_id` / `mic_subdevice_id` | `0` / `1` |
| `cvitek_platform_flag` | `false` |
| 耳机检测命令 | Type-C：`cat /sys/kernel/debug/gpio \| grep gpio-14 \| awk '{print $6}'`（`lo`=插入）；3.5mm：`/sys/class/switch/h2w/state`（本机型不存在）；数字：`/sys/class/sound/card1` + `aplay -l \| grep 'USB Audio'` |

> 这正是 `src_cvi/Audio/Audio.cpp` 里那张表**不适用**于本机的原因：CVI 版写死
> speaker=card1/numid7、analog_hs=card3/numid5、digital_hs=card4；本机是 card0/numid3 与 card0/numid5。

## 3. 音量曲线（实机逐点核对，与 `libydhal_devices.so` 的 101 项表完全一致）

| 百分比 | 0 | 10 | 20 | 37 | 50 | 61 | 80 | 90 | 100 |
|---|---|---|---|---|---|---|---|---|---|
| mixer raw | 0 | 77 | 103 | 146 | 176 | 195 | 225 | 241 | 255 |

`sys_config spk_volume=50` 与 `numid3=176` 一一对应；`ahs_volume=80` 与 `numid5=225` 对应。

## 4. 关键实测结论

1. **`hal-audio -g` 读的是 `sys_config`，不是 mixer**：直接改 `amixer cset numid=3` 后 `-g` 不变；
   改 `sys_config spk_volume` 后 `-g` 立即变。
   ⚠️ 但这不代表 `sys_config` 可以作为 App 的读来源 —— 见第 6 节：只读它会造成单向同步。
2. **`hal-audio` CLI 有 2 秒固定开销**（`youdao_hal_config_init` 每次解析 18KB JSON + 跑探测命令，实测 2017ms），
   不能在 JS 线程里调；而 `sys_config` 约 8ms、`amixer cset` 约 15ms —— 因此桥接层复刻 HAL 的快路径。
3. 设备上 `amixer` 访问声卡控件偶发挂死，必须带超时（本项目 cvi 实现注释也记录过 >200s 不返回）。
4. `/usr/bin/hal-audio` 的 `TEST type=%d, volume=%d` 打在 **stderr**，stdout 只有 `check [true]!`。
5. **音量双向同步必须以 mixer 回读为准**。`sys_config` 只是落盘副本：
   App 侧写音量会同时写 mixer + sys_config（所以系统看得到），但系统侧（音量键走 HAL）
   改完之后，只要读的是 `sys_config` 这一路，就可能读到滞后/未更新的值 ——
   表现就是「Loli 改音量系统能看到，系统改音量 Loli 看不到」。
   `ReadCurrentPercent()` 因此改为**先回读 mixer 控件并反查曲线**，`sys_config` 仅作兜底，
   两者不一致时记 `LOG_W` 并以 mixer 为准（mixer 才是真正发声的值）。
   读操作在后台线程且带 500ms 超时，不会阻塞 JS。

## 5. 本次实现的验证结果

`jsapi/tests/voltest.cpp` 与桥接共用 `jsapi/src_rk/Audio/SysVolume.hpp`，交叉编译后在设备上运行：

```
detected output : speaker
target          : device=speaker key=spk_volume card='-c 0' numid=3 useCurve=1
before          : sysconf=50 mixerRaw=176 hal-audio=50
set  42%        : applied=1 mixerRaw=159(expected 159) sysconf=42
set  73%        : applied=1 mixerRaw=215(expected 215) sysconf=73
hal-audio -g    : 73          ← 与厂商 CLI 同源同值
restored        : sysconf=50 mixerRaw=176
=== PASS (failures=0) ===
```

即：设备探测、曲线换算、mixer 写入回读、`sys_config` 落盘回读、与厂商 CLI 一致性全部通过，
且测试结束已把音量恢复到运行前的值。

### 5.1 双向同步专项验证（第二次运行，含 mixer-only 反向用例）

```
before          : sysconf=0 mixerRaw=0 hal-audio=0
set  42%        : applied=1 mixerRaw=159(expected 159) sysconf=42
set  73%        : applied=1 mixerRaw=215(expected 215) sysconf=73
hal-audio -g    : 73
sys-side only   : mixerRaw=117(expect 117) sysconf=73 -> read=25% (mixer)
[ OK ] 系统侧只改 mixer 时读回跟随 mixer（不再依赖 sys_config）
[ OK ] source 标记为 mixer
=== PASS (failures=0) ===
```

第三段就是用户报的「系统改音量同步不回来」的复现与修复验证：
**直接改 mixer、故意不动 `sys_config`**，`ReadCurrentPercent()` 仍然读到 25%（source=mixer），
而不是停留在 `sys_config` 的 73%。

### 5.2 端到端验证（真机，装包后从页面观察）

把 1.14.27 前端 + 新 native 打成 amr 安装到设备（appid `8001687764241342`），
`miniapp_cli start 8001687764241342 apps_music` 打开音乐页，然后**在 Loli 之外**用厂商 CLI 改系统音量：

```
$ /usr/bin/hal-audio -s 30      # 模拟系统侧（音量键/设置页）改音量
$ tail /userdata/applog/LoliAPP.log
=== LoliAPP 启动 2026-09-14 17:05:54 日志等级=2 (I) ===
[I] [Audio] 音量监视线程启动
[I] [Audio] 系统音量: device=speaker key=spk_volume percent=0  raw=0   source=mixer
[I] [Audio] 系统音量: device=speaker key=spk_volume percent=30 raw=128 source=mixer
```

同时用 `miniapp_cli capture` 截图确认页面底部音量条已经变成 **30%**
（见 `x7-volume-sync-30pct.png`）。

这条链路完整打通：**系统改音量 → mixer 控件 → 后台线程回读（≤3s）→ `Audio.getSystemVolume()`
→ 页面轮询 → UI 显示**。修复前只读 `sys_config`，这一步读不到，页面停在旧值。

> 说明：本次为了能看见 native 日志，给 rk 的 `AudioBridge` 构造函数补了 `loli_log_init()`
> （cvi/rka 的 AudioBridge 一直都有，rk 漏了）。没有这一步 `g_logLevel` 恒为 `LOG_ERROR`、
> `LoliAPP.log` 永不创建，`/userdata/applog/loglevel` 也是死配置。

复现：

```sh
TC=toolchains/rk/aarch64--glibc--stable-2018.11-1/bin/aarch64-buildroot-linux-gnu-
${TC}g++ -std=c++17 -O2 -static-libstdc++ -static-libgcc \
    -I jsapi/src -I jsapi/src_rk \
    -o voltest jsapi/tests/voltest.cpp jsapi/src/Log/Log.cpp -lpthread
${TC}strip voltest
adb push voltest /data/voltest && adb shell chmod 755 /data/voltest && adb shell /data/voltest
```
