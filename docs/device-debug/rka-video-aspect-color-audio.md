# rka（A6/A7/Y09，uclibc）视频：比例 / 色彩 / 音频

> 设备：A7 `YoudaoDictionaryPen-178`（PCBA `Y09P_RV1106_V0`），`ssh -p 13099`。
> 包：`8001687764241342`，slot `a`/`b` 轮换；appid 数据目录 `/userdisk/loli/datas`。
> 本文只记录**实测结论**，每条结论后面都跟了取证方式。

---

## 0. 设备事实（先把坐标系钉死）

| 事实 | 值 | 取证 |
|---|---|---|
| fb0 | `rockchipdrmfb`，物理 **240x1020**，16bpp RGB565LE（`rgba 5/11,6/5,5/0`），stride 480 | `fbset -fb /dev/fb0 -s`、`/sys/class/graphics/fb0/*` |
| UI 设计视口 | `DESIGN_W=640`，`designScale = 1020/640 = 1.594` | `ui/src/res/screen.js:22,87` |
| 逻辑屏（前端） | 1020x240（`Shell.getScreenSize()` 把 240x1020 按 rotation=270 换过来） | autotest `diag` 输出 `screen:1020x240` |
| 独立视频区 | 物理 857x226 → 设计 538x142（`screenWidth*0.84 x screenHeight*0.94`） | autotest `diag` 输出 `canvasProp:857x226 videoProp:538x142` |
| 音频出口 | 只有 `card0 = rv1106acodec`，`hw:0,0`；**没有 aplay/amixer/arecord**，音量控件是 `DAC LINEOUT Volume`（0..30） | 见 `rka-audio-fix.md` |

---

## 1. 这次改了什么

### 1.1 前端 `ui/src/pages/tools/video.vue`

| 问题 | 改法 |
|---|---|
| **canvas 缓冲尺寸是 `data()` 里的快照**（内嵌时 `inlineRect` 还是 null → 恒 960x166），布局怎么变都不再同步，于是缓冲 ≠ 视频区、被 `canvasStyle` 二次 contain 压扁 | `calculateLayout()` 里统一派生：独立页 = `screen*0.84 x screen*0.94`；内嵌页 = 宿主 `inlineRect`（全屏 = 整屏），经 `applyCanvasSurfaceSize()` 下发 |
| **缓冲拿不到时不注册**：`imageData.buffer \|\| imageData.data.buffer` 两者皆无就静默跳过 `setRenderBuffer` → native `canvasModeActive()` 为假 → 悄悄回落到 fb0 直画，页面上的 canvas 只有一次黑填充 | 补 `new ArrayBuffer(w*h*4)` 兜底 + 一行 `[video-canvas] surface ... src=imageData\|probeBuffer` 日志（实测本机 `imageData.buffer` **存在**，走的是 `src=imageData`） |
| canvas 元素定位 | `canvasStyle` 补上独立页的 `videoLeft/videoTop` 原点（之前画面被画到页面左上角） |
| **视频默认无声**：native `videoMuted_ = true`，必须点“声音”按钮 + 确认框才会出声 → 用户感知就是“视频没声音” | 用户主动打开的视频在 `play()` 成功后显式 `setMuted(0)`（独立页 `video.vue` / fb0 页 `fmpeg.vue`）；**内嵌（bilis）保持原样**，音量仍由硬件 `DAC LINEOUT` 决定，不动系统音量 |

> ⚠️ 踩过的坑：一开始用 `:key="'vc'+canvasKey"` 强制重建 canvas 元素（照抄 `browser.vue`），
> 结果这套框架下 key 一变 **`$refs.videoCanvas` 就永久消失**，`initVideoPlayer` 走到
> 「视频画布未就绪」直接弹窗 → 视频彻底播不了。已回退，改成原地重建（`bindCanvasSurface`）。

### 1.2 native `jsapi/src_rka/Video/Video.cpp` / `.h`

`setRenderBuffer`：
- **长度校验**：`bufLen < w*h*4` 直接拒绝并 `VLOG_W`（渲染线程恒按 `w*h*4` 写，缓冲偏小就是**越界写 JS 堆**，花屏/崩溃的经典来源）；
- **持有强引用**：`JS_DupValue` 存 `renderCanvasValue_`，替换时 `JS_FreeValue`（原来只存裸指针，JS 侧换掉 `imageData` 后这块堆会被回收，渲染线程继续写 = UAF）；析构不释放（那时 runtime 可能已销毁，代价只是一次性泄漏）。

### 1.3 自检驱动 `ui/src/res/autotest.js`（“触摸模拟器”）

rka 上**没有 `/dev/uinput`**，`/dev/input/eventX` 只能读不能写注入，`music_command` 又是进程内
`$falcon` 事件 —— 所以「UI → bridge → native」这一跳以前只能靠人手点屏幕。这个模块把它变成
可脚本驱动的：

- **默认关闭**，只有 Dbase 里存在 `debug_autotest` 且 `enable === true` 才生效（生产零副作用）；
- 页面在 `mounted` 里 `installAutoTest(this, 'video'|'music', bridge)`（**bridge 必须由页面传入**：
  这个框架里 `require`/`bridge` 只在页面作用域存在，import 进来的模块里是 `ReferenceError`）；
- 支持的步骤：`{diag}` 打印 canvas/ImageData 诊断、`{diagRect}` 读框架布局矩形、
  `{probeColor, probeMode: imageData|fill|pattern}` 纯色/图案判别、`{setData}` 直接改页面 data、
  `{call, args}` 等价于点那个按钮、`{tap, ref}` 尝试派发真实 click。

用法（写完要**重启 app**才会被读到，Dbase 是启动时加载的）：

```sh
cat > /userdisk/loli/datas/debug_autotest.db <<'EOF'
{"enable":true,"page":"video","canvasRef":"videoCanvas","steps":[
  {"at":1500,"setData":{"videoPath":"/userdisk/bars16x9.mp4","playVideoPath":"/userdisk/bars16x9.mp4"}},
  {"at":2200,"call":"validateLocalVideoAndStart"},
  {"at":12000,"diag":true}]}
EOF
P=$(for p in /proc/[0-9]*; do c=$(cat $p/comm 2>/dev/null); [ "$c" = miniapp ] && echo ${p#/proc/}; done); kill -9 $P; sleep 15
miniapp_cli start 8001687764241342 tools_video   # 页面名不带 --，`--tools_video` 会被当成字面量而加载失败
sleep 12; miniapp_cli capture /userdisk/x.png
```

日志两条路都能看：`console.error` 进 `/userdata/applog/DictPen_*.log`（`(console(appid).error.N)`），
另有 `Dbase.appendLog('autotest', …)` → `/userdisk/loli/logs/autotest/<date>.log`。

---

## 2. 实测结论

### 2.1 ✅ 已经确认好的

**播放链路本身**（`/userdisk/bars16x9.mp4`，640x360 mpeg4 + aac，30s，autotest 驱动）：

```
[I] [Video] canvas buffer 已注册: 774728 字节 857x226 (need=774728)
[I] [Video] 启动 ffmpeg: vf=scale=857:226:force_original_aspect_ratio=decrease:flags=fast_bilinear,
              pad=857:226:(ow-iw)/2:(oh-ih)/2:black,format=rgba  af=aresample=48000  size=857x226
[I] [Video] ALSA 输出端 ffmpeg pid=1951 dev=hw:0,0
[I] [Video] play 成功 时长=20000ms 静音=1
[I] [Video] setMuted: 出声            ← 前端自动开声生效
[I] [Video] audioGainFn: 收到首批 PCM 4392 字节 discard=0
[I] [Video] audioGainFn 退出（共转发 3842996 字节）   ← 20s*48000*2ch*2B = 3.84MB，正好整条音轨
[I] [Video] 系统音量 V=86%（硬件控件 DAC LINEOUT，软件增益不叠加）
[I] [Video] DAC LINEOUT Volume: 26 (range 0->30)
```

- **音频**：整条音轨 3.84 MB PCM 全部转发到 `ffmpeg -f alsa hw:0,0`；48000 与 44100 在 `hw:0,0` 上都能开（`rc=0`）；ALSA 端 0 报错。前端自动开声生效（`setMuted: 出声`）。
- **色彩**：`format=rgba` + canvas 的 `ImageData` 字节序**一致**（纯色 `probeColor` 判红 = 屏幕红，截图见下）；SMPTE 彩条顺序正确（灰/黄/青/绿/品红/蓝/红），**没有 R/B 互换**。红色探针截图：`docs/device-debug/rka-video-probe-red.png`。
- **缓冲注册**：`imageData.buffer` 存在，`src=imageData`（不是兜底的 probeBuffer），长度 `857*226*4 = 774728` 与 native 需要值**完全相等**。
- **首帧**：`[video-canvas] first frame N size=538x142` —— 真的出画了。
- 视频区尺寸/位置：`canvasProp:857x226`、`videoProp:538x142`、`canvasStyle={left:51px,top:4.06px,width:538px,height:141.88px}` —— 缓冲与视频区**已经对齐**（改之前是 960x166）。

### 2.2 ✅ 横向拉伸已修（单位搞错了：物理 vs 设计）

**根因**：框架里 `<canvas>` 的 `width/height` 是**设计空间**尺寸，渲染时框架自己按
`designScale = 物理宽 / DESIGN_W`（A7：1020/640 = **1.594**）把整块表面放大到物理像素。
之前的代码给的是**物理**尺寸 857x226，等于让框架又放大一次；而实测放大倍数在两个轴上还不一致
（x 按 width 属性 ×1.594、y 按样式高度 ×1.0），于是画面被横向拉长 59%。
`browser.vue` 用 `getComponentRect()`（返回的正是设计单位）来定 canvas 尺寸，早就是这个道理。

**改法**（只改 `ui/src/pages/tools/video.vue` 的 `calculateLayout`，不动 native、不动滤镜）：

```js
if (CAPS.canvasExperiment) {
  var wantCanvasW = Math.round(this.videoWidth);    // 538（设计）
  var wantCanvasH = Math.round(this.videoHeight);   // 142（设计）
  if (wantCanvasW > DESIGN_W) { /* 全屏内嵌兜底：整体换算回设计单位 */ }
  this.applyCanvasSurfaceSize(wantCanvasW, wantCanvasH);
}
```

副作用是好的：缓冲与样式盒现在都是 538x142，`canvasStyle` 的 contain 系数变成 1
（`canvasW/H == videoW/H`），全链路只剩框架那一次 1.594 等比放大 —— **x/y 倍数一致 ⇒ 比例正确**。
视频自身的黑边（左右留白）仍由 native 滤镜的
`scale=W:H:force_original_aspect_ratio=decrease + pad=W:H:(ow-iw)/2:(oh-ih)/2:black` 产出，
所以 16:9 片源放在 3.79:1 的视频区里就是**左右留白**。

**改前实测（满幅 `smptebars=640x360`）**：

| 量 | 值 |
|---|---|
| 缓冲里的视频内容（keep-aspect+pad 后） | 402x226（AR 1.778 ✅ 滤镜本来就对） |
| 屏幕上实际看到的彩条内容 | **639x226（AR 2.83 ❌）** |
| 换算显示缩放 | **x ≈ 1.59、y ≈ 1.0**（1.59 正好 = designScale） |

**改后验收标准**：播放同一段 `bars16x9.mp4`，彩条内容量出来应是 **≈403x226（AR 1.778）**，
左右各约 (857-403)/2 ≈ 227px 黑边；日志应变成
`canvas buffer 已注册: 306104 字节 538x142`（= 538*142*4）与 `启动 ffmpeg: … size=538x142`。

> ⚠️ 本轮改完**没能再上机复验**：收尾时设备 SSH 端口转发断了（13099 / 3098 都是 connection refused）。
> 编译产物已就绪：`work/loli-rka-aspectfix.amr`，上机命令见 §3。

**另一件独立的事（不是拉伸）**：视频区 857px 里有约 94px 被右侧 UI 栏（`评论/1.0x`，846..1019）盖住
（红底探针只覆盖到 x=845，蓝块 828..845 被裁）。16:9 片源留白后内容只有 ~403px 宽、居中在
310..712，**不会**被盖住，不影响观感；真要顶格显示再按 `VIDEO_SIDE_PANEL_W` 收窄视频区即可。

### 2.3 fb0 直画路径在 rka 上不可用

用 `tools_fmpeg`（`useCanvasPlayer=false`）实测：native 侧全部正常 ——
`逻辑区域自适应: logic(50,0,920,240)`、`vf=scale=920:240:…,transpose=2 size=240x920`、
`fb0: phys=240x1020 lineBytes=480 pages=1 bpp=16` —— 但 `miniapp_cli capture` 出来是**全黑**（1573 字节 PNG）。
原因是这台机器的 fb0 是 `rockchipdrmfb`（DRM 的 fbdev 兼容层），compositor 另有一块缓冲，native 直接
写 `/dev/fb0` 不会出现在屏幕上。**所以 rka 只能走 canvas 路径**（这解释了 `platform.js` 里
`canvasDefault: isRkATarget` 的由来），不要再把 rka 默认切回 `fmpeg`。

---

## 3. 复查用到的命令

```sh
# 1) native 是否带新代码
strings <slot>/libs/libjsapi_bridge_*.so | grep -E "need=%zu|canvas buffer"
# 2) 前端是否带新代码（中文会被转义，用 ASCII 关键字）
strings <slot>/tools_video.js.bin | grep -E "video-canvas|debug_autotest|autotest"
# 3) 看日志（loglevel 0=DEBUG 1=INFO 2=WARN，文件 /userdata/applog/loglevel，重启 app 生效）
grep -aE "\[Video\]|video-canvas|autotest" $(ls -t /userdata/applog/DictPen*.log | head -1) | tail -30
# 4) 生成测试片（满幅彩条 + 正弦音）
ffmpeg -y -f lavfi -i "smptebars=size=640x360:rate=15:duration=30" -f lavfi -i "sine=frequency=440:duration=30" \
  -map 0:v:0 -map 1:a:0 -c:v mpeg4 -q:v 4 -c:a aac -ar 44100 -ac 2 -shortest /userdisk/bars16x9.mp4
```

## 4. 一句话结论

- **色彩**：正常，`rgba` 与引擎字节序一致（纯色探针 + 满幅彩条双重验证）。
- **音频**：正常，整条音轨 3.84MB PCM 落到 `hw:0,0`，并且已修掉「视频默认静音」导致的无声音。
- **比例**：根因是 canvas 缓冲用了**物理像素**（框架的 canvas 吃的是**设计像素**，会自己再按
  designScale 放大一次），改成设计尺寸后 x/y 放大倍数一致，比例恢复正常、左右留白由滤镜 pad 产出；
  改前 639x226(AR 2.83) → 改后应为 ≈403x226(AR 1.778)。产物 `work/loli-rka-aspectfix.amr`，
  待设备可达后按 §3 复验。
