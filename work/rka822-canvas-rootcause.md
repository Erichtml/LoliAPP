# rka 822（`YoudaoDictionaryPen-822`）canvas 视频：色彩 / 比例异常根因定位

> 只读分析，未改任何代码、未提交。设备侧只做了文件读取与 `framebuffer`/`proc` 查询，未播放任何视频、未触碰音频。
> 证据目录：`tmp/rka-822/`（用户采集）、`tmp/rka822.tgz`；本文所有 `文件:行号` 指向当前工作区 HEAD。

---

## 0. 设备事实（先把坐标系钉死）

| 事实 | 值 | 证据 |
|---|---|---|
| cfg.json | `screen{width:640,height:172,direction:270,bpp:16,dbuffer:true,fps_max:45}` | `tmp/rka-822/cfg.json`；设备 `cat /etc/miniapp/resources/cfg.json` |
| 真实 fb0 | **172x640**，**16bpp**，stride **344**（=172*2），`rgba 5/11,6/5,5/0` → RGB565LE，`rockchipdrmfb` | `/sys/class/graphics/fb0/{virtual_size=172,640;bits_per_pixel=16;stride=344;modes=U:172x640p-0}`；`fbset -fb /dev/fb0 -s` → `geometry 172 640 172 640 16` |
| `Shell.getScreenSize()` 返回 | **{width:172,height:640,rotation:270,xoffset:0,yoffset:0}** —— `parseConfig` 在 `rotation∈{90,270} && w>h` 时把 cfg 的 640x172 **交换成竖屏** | `jsapi/src_cvia/Shell/Shell.cpp:798-805`、`:817-819` |
| 前端归一化后 | 横屏物理 **640x172**（`screen.js` 再换回来） | `ui/src/res/screen.js:60-62` |
| 设计↔物理 | `designScale = 640/640 = 1.0`，`designHeight() = 172` | `ui/src/res/screen.js:87-99` |
| 内嵌视频区（bilis） | `embeddedVideoRect = {0,0,360,172}`（`leftW = 640-280 = 360`，`h = screenHeight = 172`） | `ui/src/pages/apps/bilis.vue:872-887`、`:3211` |
| 因此 canvas 缓冲 | **360x172（AR 2.093）**，而 16:9 视频 AR=1.778 → 横向多拉 **17.7%** | 见根因 R2 |
| fb 路径像素格式 | `fbBytesPerPixel_==2 → rgb565le`（本机走这条），历史日志佐证：`No accelerated colorspace conversion found from yuv420p to rgb565le` | `Video.cpp:564`；`tmp/rka-822/tail_loli_s6_dev.txt:88` |
| 现存 native 日志 | `loli_cvia_dev.txt` 只有 25 行「启动头」，**没有任何 Video/canvas 行**；`loglevel` 文件内容为 **3**，而解析器只接受 0..2 → 回退 `LOG_FATAL=2` → `VLOG_I/VLOG_W` **全部被丢弃** | `jsapi/src_cvia/loli_log.cpp:47-57`、`:68-69`；`/userdata/applog/loglevel` |

> 结论：这台机器的 bb0 物理是 **172x640@16bpp**，逻辑 UI 是 **640x172**，`direction=270` 与 `Shell.cpp` 的交换逻辑一致，**没有发现设备侧分辨率/旋转配置错误**。canvas 模式完全不碰 fb0（`Video.cpp:1870-1881` 不 `openFb`），所以 bpp=16 本身不是 canvas 色彩问题的直接原因；但它解释了为什么 canvas 的 RGBA8888 缓冲是原生屏的 4 倍字节，也说明「fb 路径的像素格式常量」不能拿来解释 canvas。

---

## 1. 根因排序

### R1（比例，确定性、全设备）canvas 缓冲尺寸是「创建时的快照」，之后永不跟随实际视频区

**现象**
- `tools_video` 独立页（非内嵌）在 822 上：缓冲恒 **960x166（AR 5.78）**，被 CSS 等比缩到 **538x93**，放在 640x172 屏上 → 画面被极端压扁 + 上下大黑边；并且 canvas 定位用的是页面左上角，**忽略了 `videoLeft=51 / videoTop=5`**，画面还会整体左移/下移约 51/29px。
- bilis 内嵌全屏：视频区变成 640x172，但缓冲仍是 360x172 → 画面只占中间 360px，左右各 140px 黑边。

**机制**
- `canvasWidth/canvasHeight` 只在 `data()` 里按 `inlineRect` 算一次（内嵌）或落回 **960/166**（独立页，`inlineRect=null`）：`ui/src/pages/tools/video.vue:185-186`。
- 全文件只在初始化时写入一次 `canvas.width/height` + `getImageData` + `setRenderBuffer`：`video.vue:1266-1275`；没有任何 watcher/computed 再更新这两个值（`grep canvasWidth` 仅命中 5/185/186/304/305/1266/1267/1269/1270/1275）。
- 布局改变时只改 `videoWidth/videoHeight`：内嵌分支 `video.vue:752-757`、独立分支 `video.vue:759-768`（0.84/0.94 系数）、全屏 `video.vue:1829-1835` → `applyEmbeddedRenderRect → calculateLayout`（`:1784-1787`）。
- 原生只在「启动链路时」读一次缓冲尺寸：`Video.cpp:554-557`（ffmpeg 输出尺寸）与 `:1130-1131`（渲染线程 frameBytes）；`setRenderBuffer` 之后再改尺寸必须重启播放链才生效。
- `canvasStyle` 做的是「把缓冲 contain 进 videoWidth×videoHeight 再居中」：`video.vue:303-311`。缓冲尺寸一旦 ≠ 视频区尺寸，它就用缩小+黑边把错误「藏」起来；独立页下父容器是整页（`:2329`），所以 left/top 从页面原点算，`videoLeft/videoTop` 被丢弃。

**期望值（测试断言）**
- `ui/tests/video-embedding.test.cjs:174-178`：给定 `inlineRect{360,203} + videoWidth/Height{640,203}` 时断言 `canvasWidth=360, canvasHeight=203, canvasStyle.width='360px', left='140px'` —— 即**缓冲必须等于视频区**（该不变式正是被违反的东西）。测试只覆盖了「内嵌且 inlineRect 恰等于 video 区」这一种组合。

**最小修法**
1. 把 `canvasWidth/canvasHeight` 变成随布局派生：`calculateLayout()` 末尾（`video.vue:781` 前）按 `videoWidth/videoHeight` 重算；**变化时**重建 canvas 上下文（`canvas.width/height` → `getImageData` → `setRenderBuffer`），参照同仓库已经踩过坑的写法 `ui/src/pages/apps/browser.vue:363-399`、`:465-482`（它在尺寸变化时 `canvasKey += 1` 重建）。
2. 独立页把 canvas 放进与视频区同尺寸的定位盒子里，或直接在 `canvasStyle` 的 `left/top` 上加 `videoLeft/videoTop`（内嵌模式 `playerPageStyle` 已经承担了定位，`video.vue:312-323`，注意别重复加）。

---

### R2（比例，rka 特有 17.7%）canvas 滤镜无条件拉伸，原生 `keepAspect` 默认值在 canvas 分支被丢弃

**现象**
- 内嵌（非全屏）在 822 上：16:9 视频被拉成 360x172（AR 2.093）→ 横向多 17.7%（人脸变宽）；按等比应当显示 **306x172**、左右各 27px 黑边。
- 同一台机器上 fb0 路径（`fmpeg.vue`/默认播放器）是**等比+补黑边**的（`videoKeepAspect_ = true`），同一份视频在两条路径下比例不一致。

**机制**
- canvas 滤镜固定 `scale=pw:ph`（纯拉伸），4 个分支都不看 `videoKeepAspect_`：`Video.cpp:575-582`。
- fb0 分支才有 `force_original_aspect_ratio=decrease + pad=...:black`：`Video.cpp:588-597`、`:599-608`、`:620-628`、`:630-638`。
- 原生默认就是等比：`Video.h:225` `bool videoKeepAspect_ = true;`。
- 前端从不调用 `setScaleMode`（`ui/src` 只在 `tools/fmpeg.vue:413` 调用），所以「等比」这个默认语义在 rka 默认路径（canvas）上从未生效。
- 缓冲 AR 由前端决定（`canvasWidth/canvasHeight`），原生只是照着拉伸；两端都在「铺满」，没有任何一处做 letterbox。

**最小修法**
在 canvas 的 4 个 `snprintf` 分支（`Video.cpp:577/580`，变速时同理）里把 `scale=W:H:flags=fast_bilinear` 改为
`scale=W:H:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=W:H:(ow-iw)/2:(oh-ih)/2:black`，
并保持 `format=rgba` 仍为滤镜链最后一环（`pad=black` 出来的黑边本身就是不透明黑，配合 `:1236-1238` 的 alpha 强制即可）。这是最小、与 fb0 语义对齐的改法。
（备选：让前端把缓冲按视频 AR 建、用 `canvasStyle` 居中，但原生在 `play()` 时不 probe 视频分辨率 —— `probeVideoResolution` 是死代码 `Video.cpp:374-392` —— 改原生滤镜更小。）

---

### R3（色彩/稳定性）传给原生的 ArrayBuffer 既没被 GC 持有，也没有长度校验

**现象**
- 花屏/颜色随机不对/撕裂（渲染线程往已释放的 JS 堆写）、偶发崩溃；也可能表现为画面卡住/黑屏。这类异常会被误读成「偏色」。

**机制**
- `setRenderBuffer` 用 `JS_GetArrayBuffer` 取**裸指针**后直接存进成员，**没有 `JS_DupValue`**：`Video.cpp:1982`、`:2001`；渲染线程此后一直往这个地址写：`:1139`、`:1228`、`:1237`。JS 侧 `this.imageData` 被替换/GC 后即 UAF。
- `renderCanvasBufLen_` 存了却从不使用（`:2002`）；写入长度恒为 `frameBytes = w*h*4`（`:1132`），只判断 `w>0 && h>0`（`canvasModeActive()` `:320-322`）→ 前端一旦传入「小 buffer + 大 w/h」就**越界写 JS 堆**。
- 前端注册路径没有任何兜底：`var buffer = this.imageData.buffer || this.imageData.data.buffer;`（`video.vue:1273`）。同仓库 `browser.vue:376/392` 明确加了 `|| probeBuffer` 兜底，并在尺寸变化时重建；说明这套框架的 `ImageData` **可能没有 `.buffer`**。若两台都取不到，`if (buffer && …)`（`:1274`）直接跳过 → `canvasModeActive()` 假 → 原生**回落到 fb0 直接画**（`:1870-1881`），UI 层的 canvas 只有一次黑填充（`:1268-1269`）→ 表现为「黑屏/花屏」而非正常画面。
- 旧 CVI 日志证明 `.buffer` 至少在某些固件上存在且是 4B/px：`tmp/loli_cvia_dev.txt:769` `canvas buffer 已注册: 637440 字节 960x166`（=960*166*4）。

**最小修法**
1. native：为 canvas 缓冲持有一个 `JSValue`（`JS_DupValue`），在 `setRenderBuffer` 替换时先 `JS_FreeValue`，`release()`/析构时释放；并在 `setRenderBuffer` 里用 `bufLen >= (size_t)w*h*4` 做校验，不满足就拒绝注册并记 `VLOG_W`。
2. 前端：补 `|| new ArrayBuffer(this.canvasWidth*this.canvasHeight*4)` 兜底，并把 `typeof imageData.buffer`、`data.byteLength` 打一条日志（这正是目前唯一能区分「native 没注册缓冲」和「引擎色彩错」的信息）。

---

### R4（色彩，需实测判定）RGBA/BGRA 字节序：代码是自洽的，但「引擎期望哪种」没有任何仓库内证据

**现状（不是 bug 的部分）**
- canvas 下 ffmpeg 输出 `-pix_fmt rgba`（`Video.cpp:560-563`、`:771`），滤镜链末尾 `format=rgba`（`:577/580`），渲染线程把每像素第 4 字节 OR 成 `0xFF`（`:1185-1188`、`:1236-1238`）。
- 这个 **OR 写的是 byte3**，在 RGBA 和 BGRA 里 byte3 都是 A → **它本身不可能造成 R/B 互换、发灰或过曝**，也不是「透明通道不对」的来源（何况 16bpp 合成面基本不吃 alpha）。
- 因此「R/B 互换」若真实存在，只能是**引擎的 `ImageData` 字节序不是 RGBA**，而不是 alpha/强制位的问题。

**为什么不能直接下结论**
- `rgba` 这个选择来自提交 `368bba1dd0`「canvas 黑边修复」，提交信息只写了「避免 R/B 互换」，**没有任何实机比色记录**；随后 canvas 在 CVI 上于 2026-09-09 被判定「性能收益不足、暂时废弃」（`work/CVI默认全屏与Canvas实验开关-20260909.md:21`），再也没有做过颜色复验。X5 验证记录（`work/LoliAPP-x5-validation-20260913.md`）只验证了 fb0 路径出帧，canvas 是 opt-in 且未测。
- 设备上的引擎是闭源的：`/usr/bin/miniapp` 仅 5.5KB，2D canvas 实现不在我们有的 SDK 头（`jsapi/iot-miniapp-sdk/include` 无 canvas）、也不在 `libjsapi_export_core.so`（其中 `ImageData` 全是摄像头 `JSHeadCameraProxy` 符号）里；`/etc/miniapp/resources/framework/js-framework.min.bin` 里搜不到 `putImageData`。**无法从二进制/仓库静态判定通道序**。

**判别实验（5 分钟，完全不出声，不启动视频链路）**
在页面里不 `play()`，直接对 canvas 做：
```js
var d = imageData.data;                 // getImageData 的同一块缓冲
for (var i=0;i<d.length;i+=4){ d[i]=255; d[i+1]=0; d[i+2]=0; d[i+3]=255; }  // 纯红 RGBA
ctx.putImageData(imageData, 0, 0);
```
`miniapp_cli captureFB` 截图：**红 → RGBA 正确（R4 不成立，色彩问题回到 R3/引擎）**；**蓝 → 引擎要 BGRA**，则最小修法是把 canvas 的 `rawPixFmt`（`Video.cpp:563`）与 4 处 `format=rgba`（`:577/580`，变速分支同理）改成 `bgra`。
再用 `ctx.fillStyle='#ff0000'; ctx.fillRect(...)` 做一次对照：若矢量填充红正、而 `putImageData` 红错，则问题锁定在 `ImageData` 字节序而非引擎整体色彩。

---

### R5（潜在，先记一笔）canvas 分支把 `physW_/physH_/logicW_/logicH_` 覆写成 canvas 尺寸

`Video.cpp:1872-1875`：`physW_=renderCanvasW_`、`physH_=renderCanvasH_`、`logicW_=renderCanvasH_`、`logicH_=renderCanvasW_`（逻辑空间还被**转置**）。
今天不出事，是因为 canvas 模式下 `updateRenderRectLocked` 提前 return（`:324-332`）、`recalcVideoRectLocked/logicToPhys/clearRegionOnAllPages/renderFrameToRegion` 要么不被调用、要么被 `fbBuf_==nullptr` 挡住（`:485`、`:1133`）。
但这是颗雷：任何将来在 canvas 模式下走几何计算的路径都会拿到「物理=360x172、逻辑=172x360」的错值。最小修法：canvas 分支不再覆写 `physW_/physH_`，需要「canvas 逻辑空间」就单独开字段。

### 顺带澄清（父 agent 点名核查的组合，结论：不是异常来源）
- `-s WxH` 与 `-vf scale` 的组合：canvas 下 `sizeStr` 与 `scale` 都是同一对 `renderCanvasW_/H_`（`:556-557`、`:568`、`:771-772`）；fb0 下带旋转时 `scale=ph:pw → transpose=2`，转置后输出恰好是 `pw x ph`，仍与 `-s` 相同（`:588-597`、`:771-772`）。**三台设备都不存在 `-s` 与滤镜输出尺寸打架的情况。**
- `transpose=2`：canvas 模式已被显式禁用（`:572`），且 822 的 UI 层本身就是 640x172 横屏（方向由框架旋转整场景），canvas 里再转一次才会错位——现在的写法正确。
- `screen.js`：`normalizeScreen` 的交换（`:60-62`）与 `Shell.cpp:798-805` 的交换互相抵消，落到 640x172；但 **`video.vue` 根本没 import `screen.js`**（只 import 了 `platform.js` 的 `getDevice/resolveCanvasPlayerPref`，`video.vue:160-162`），它自己的一套 `getScreenSize`（`:720-747`）+ 0.84/0.94 布局（`:759-768`）+ 960/166 旧常量，就是 R1 的来源。`designHeight()` 会给出正确的 172 预算，但 video.vue 没用它。

---

## 2. 需要补测的点（按顺序，越靠前越关键）

1. **先把日志等级打开**：设备上 `/userdata/applog/loglevel` 现在是 `3`，被 `loli_log.cpp:50` 的范围检查（只收 0..2）拒绝 → 当前等级 `2(F)`，`VLOG_I/VLOG_W` 全部不落盘。执行 `echo 0 > /userdata/applog/loglevel` 后重启 LoliAPP，再复现一次。
2. **抓一次 canvas 启动日志**，逐条比对（`/userdata/applog/loli_cvia_dev.txt`）：
   `setUseCanvasPlayer: canvas` → `canvas buffer 已注册: N 字节 WxH`（`Video.cpp:2007`）→ `Canvas模式` / `Canvas帧尺寸` / `物理坐标`（`:1878/1891/1893`）→ `启动 ffmpeg … pixfmt=… vf=…`（`:840`）→ `Canvas渲染线程启动 WxH frame=N`（`:1146`）。
   要确认两件事：**N == W*H*4**（现在只存不校验，见 R3）；**WxH 是否等于当前视频区**（R1：独立页应当是 538x162 而不是 960x166；内嵌全屏应当是 640x172 而不是 360x172）。
3. **抓前端 console**：`[video-canvas] first frame N size=WxH`（`video.vue:1686`）和 `video canvas buffer init failed`（`:1278`）。该框架把 `console.*` 写进 syslog（形态见 `tmp/rka-822/tail_DictPen_*.log:150-151` 的 `console(appid).warn.*`）。这条能直接区分「缓冲没注册」与「注册了但颜色错」。
4. **确认引擎是否给 `.buffer`**：打印 `typeof imageData.buffer`、`!!(imageData.data && imageData.data.buffer)`、`imageData.data.length`、`byteLength`。若前两个都是 undefined，`video.vue:1274` 会跳过 `setRenderBuffer`，canvas 路径静默失效（对照 `browser.vue:376/392` 的兜底）。
5. **R4 判别实验**（见上，纯画布、不 play、不出声）：纯红/纯绿/纯蓝 pattern 写进 `imageData.data` + `putImageData`，`miniapp_cli captureFB` 截图判色序；再用 `ctx.fillStyle` 做对照。
6. **比例量化**：用同一段 16:9 测试片，分别测 (a) bilis 内嵌、(b) 内嵌全屏、(c) `tools_video` 独立页，量出画面矩形。修 R1+R2 后内嵌应为 **306x172（左右各 27px 黑边）**，独立页应铺满其 538x162 视频区并按 AR 补边。
7. **确认设备上跑的 native 与仓库一致**：安装后再 `strings <装出来的 libjsapi_bridge.so> | grep force_original_aspect_ratio` / `grep "format=rgba"`，确保 canvas 分支就是 `Video.cpp:575-582` 这一版（当前设备未安装本 app，`/userdata/miniapp/data/mini_app/pkg/` 里没有 `8001687764241342`）。
8. **复核编译期常量**：确认 a6/uclibc 包注入 `isRkA=true`（`ui/src/res/version.js` 由 `tool/build.sh` 重写），否则 `resolveCanvasPlayerPref`（`platform.js:110-121`）不会默认开 canvas；测试断言在 `ui/tests/video-embedding.test.cjs:154-169`。

> 声音约束提醒：**不要为了测色而去 `play()` 一段视频**。`startCombinedProcess` 无条件 fork ALSA 输出端（`Video.cpp:797-828`，`hw:0,0`），`setMuted` 只是把软件增益置 0（`:2454-2470`），链路仍会占用/打开声卡。上面 1–5、8 全部只读文件或只画 canvas，完全不出声。

---

## 3. 一句话结论

- **比例异常**：主因是 `video.vue:185-186` 的 canvas 缓冲尺寸快照（独立页恒 960x166、全屏不跟随）＋ `canvasStyle:303-311` 在错误原点上按错误比例做 contain（R1）；rka 内嵌另有 17.7% 的横向拉伸，因为 canvas 滤镜 `Video.cpp:575-582` 把默认「等比」语义（`Video.h:225`）整个丢掉了（R2）。
- **色彩异常**：alpha 强制与 `format=rgba` 本身自洽，不是 R/B 互换或发灰的来源；最可疑的是 R3 的裸指针/无长度校验（UAF、越界、静默不注册），以及尚未实测的引擎字节序（R4，用纯色 pattern 一测即知）。
