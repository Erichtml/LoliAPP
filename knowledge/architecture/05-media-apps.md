# 05 媒体与内容子应用

> 这份文档回答一个问题：**八个「大型功能」子应用（B站/QQ音乐/抖音/小说/漫画/外卖/课表/商店）各自在哪里、吃哪个接口、靠哪些原生能力、改哪里才不会被覆盖、会连带坏掉谁。**
> 只读盘点，未修改任何源码；所有路径相对 `loli/` 根。证据标签：`[observed]` 直接读到 / `[inferred]` 有理由推断 / `[unknown]` 未核实。

---

## 总览表

| 子应用 | 入口页面 | 数据源（URL 形态） | 依赖的原生能力 | 体量（源码 / 编译包） |
|---|---|---|---|---|
| B站 | `ui/src/pages/apps/bilis.vue`（`ui/src/app.json:20`） | 网关 `…/api/gateway/bilibili/*` + 直连 `api.bilibili.com`/`passport` 经 URL 改写 | Fetch、Datas、Shell、bridge `Video`（经 `tools/video.vue`）、`$falcon` | 290,004 B / 5,935 行 / `apps_bilis.js.bin` 157,455 B |
| QQ音乐 | `ui/src/pages/apps/music.vue`（`ui/src/app.json:18`） | 网关 `…/api/gateway/qqmusic/*`（`/music/*`） | Fetch、Datas、Shell（ffmpeg）、`$falcon` 事件 | 101,256 B / 2,522 行 / 62,647 B |
| 抖音 | `ui/src/pages/apps/douyins.vue`（`ui/src/app.json:41`） | 用户自填 `apiBase` + Bearer token，`/api/*`（不走网关） | Fetch、bridge `Video`（经 `tools/video.vue`） | 31,957 B / 617 行 / 22,040 B |
| 番茄小说 | `ui/src/pages/apps/novel.vue`（`ui/src/app.json:15`）+ `pages/apps/novel/api.js` | 网关 `…/api/gateway/novel/*`（`/novel/*` 与 `/api/*` 双路回退） | Fetch、Datas、Shell、`$falcon` 事件 | 75,415 B / 2,180 行 / 46,727 B |
| 漫画 | `ui/src/pages/apps/comic.vue`（`ui/src/app.json:29`） | **裸直连** `http://183.66.27.21:10024/jmcomic/*`（不走网关） | Fetch、Datas、Shell、`$falcon.env` | 32,756 B / 1,207 行 / 35,558 B |
| 外卖 | `ui/src/pages/apps/foods.vue`（`ui/src/app.json:35`）+ `res/mtwaimai.js` | `http://loli.tesbin.top:64/api/*`（自建中转）+ 美团 `i.waimai/maf/mars` 直连 | Fetch、Datas、`$falcon` | 51,769 B / 939 行 / 40,230 B |
| 课表 | `ui/src/pages/apps/timetable.vue`（`ui/src/app.json:36`）+ `res/timetable.js` | **无 HTTP**：本地 Dbase `timetable_data_v1` + AI 识别 | Datas、Shell、`res/other.js` AI | 25,695 B / 559 行 / 18,254 B |
| 商店 | `ui/src/pages/apps/shop.vue`（`ui/src/app.json:30`） | `https://sq.kashic.cn/p/loliapp/files/shops.json` | Fetch、Datas、Shell（文件探测） | 53,138 B / 1,605 行 / 30,567 B |

体量两列分别来自文件字节数/行数统计与 `ui/.falcon_/manifest.json` 的 cert 段（**上一次构建产物**，与当前源码不一定同步）；同文件记录 app version 1.17.10、appid 8001687764241342、quickjs 20200705。八个页面均在 landscape 下运行（`ui/src/app.json:51`）。

---

## 逐个子应用

### B站 · `ui/src/pages/apps/bilis.vue`

**干什么**：站内最完整的第三方客户端——首页推荐/热门、搜索、番剧、UP 主视频、收藏夹、弹幕、本地下载视频库。**入口**：`ui/src/app.json:20` 注册 `apps_bilis`，页面自带启动罩动画（`ui/src/pages/apps/bilis.vue:11` 用 `res/desktop/bili5.png`）。

**核心接口**（全部走网关基址 `baseUrl = BILI_API_URL`，`ui/src/pages/apps/bilis.vue:667`、`:691`）：`/bili/bangumi/url`（`:2004`、`:4674`）、`/bili/video/url`（`:2030`、`:4774`）、`/bili/video/url/{bvid}`（`:2201`、`:5291`）、`/bili/video/related/{bvid}`（`:2405`、`:4849`）、`/bili/recommend` POST（`:3913`）、`/bili/hot?limit=`（`:3966`）、`/bili/search` POST（`:4082`）、`/bili/up/videos` POST（`:4184`）、`/bili/video/collection`（`:4408`）与 `/bili/video/collection/{bvid}`（`:4330`）、`/bili/bangumi/detail`（`:4562`）、`/bili/video/danmaku/{bvid}`（`:4835`）。另有直连官方域名的调用（`/x/frontend/finger/spi`:1520、`/x/web-interface/nav`:1550、bapis GenWebTicket:1602、`/x/web-interface/archive/relation`:2382、`/x/web-interface/view`:2835、passport 扫码 `:3653`），靠 `rewriteGatewayUrl` 在运行时改写成网关地址 `[observed]`（改写规则见 `ui/src/res/api-gateway-client.js:22-33`）。

**风控在本地做**：WBI 签名、buvid 指纹、UA 全在 `ui/src/res/bili-api.js` 手写实现（`md5`:80-146、`getMixinKey/keyFromUrl/encWbi`:150-199、`hmacSha256Hex`:300-320），因为 QuickJS 里没有 crypto 模块（同文件 `:1-12` 注释）。设备指纹写死为 `SEED_BUVID`（`:26-31`），登录态存 Dbase `bili_buvid`/`bili_credentials`（`bilis.vue:1476`、`:1481`、`:3498-3522`）。

**原生能力**：`bridge` 的 `Fetch`/`Datas`/`Shell`；播放走共享组件 `pages/tools/video.vue`（`bilis.vue:670` import `VideoPlayer`），最终调用原生 `M.Video.play(...)`（`ui/src/pages/tools/video.vue:953`、`:961-963`）与 `M.Video.getProxyUrl`（`:795-814`）。

**耦合点**：①歌单引擎 `playlistMixin`（`bilis.vue:671`），B站下载的视频可直接进歌单；②桌面播放器三键 `desktop_player_state`（`:1720`、`:1798`、`:1803`）、`system_current_song`（`:1807`、`:1950`）；③`bili_player_context` 供播放器恢复上下文（`:4928`、`:5159`）；④本地视频库 `bili_local_videos`（`:5379-5414`）、`bili_auto_next_queue`（`:1244-1288`、`:5211-5270`）、`bili_watch_history`/`bili_fav_videos`/`bili_fav_collections`（`:1149-1211`）、`bili_search_history`（`:4051-4061`）。**只此一页占全项目前端源码约三分之一**，回归面最大。

### QQ音乐 · `ui/src/pages/apps/music.vue`

**干什么**：QQ 音乐客户端——扫码登录、热歌、搜索、排行榜、我的歌单/收藏、播放队列与歌词。**入口**：`ui/src/app.json:18`。

**核心接口**（`baseUrl = MUSIC_API_URL`，`music.vue:457`、`:477`）：`/music/song/url/multi`（`:963`）、`/music/song/url`（`:990`）、`/music/login/qrcode/generate`（`:1342`）、`/music/login/qrcode/poll?qrsig=&ptqrtoken=`（`:1353`）、`/music/hot?limit=30`（`:1390`）、`/music/search` POST（`:1398`）、`/music/toplist?top_id=&num=50`（`:1405`）、`/music/user/playlists` POST（`:1411`）、`/music/user/favorites`（`:1418`，用 `dir_id === 201` 判收藏夹）；cookie 续期写成绝对地址 `https://api.loliyc.com/music/cookie/refresh`（`:1219`），依赖 `rewriteGatewayUrl` 兜回网关 `[observed]`。

**关键结构事实**：**这一页不持有播放内核。** 页面只发 `music_command` 事件（`music.vue:1606`）并轮询 `desktop_player_state`/`desktop_play_queue`（`:1297`、`:1317`）当遥控器；真正的播放实现在 `ui/src/res/music.js` 的 `musicMixin`，而 `musicMixin` **只被两个页面挂载**：`pages/index/desktop.vue:436` 与 `pages/index/safemod.vue:204` 的 `mixins` 数组里（对应的 `import` 行分别是 `:413` / `:183`；`music.vue:462` 的 `mixins` 只有 `gatewayWarningMixin, playlistMixin`，**没有** `musicMixin`）。音频引擎是原生 `Video` 模块（`ui/src/res/music.js:96` `this.$videoPlayer = actualM.Video || actualM`、`:133` `isAudioPlaying()`）。**只改 music.vue 不会改变播放行为。**

**原生能力**：Fetch/Datas；`Shell.execAsync/exec` 跑 ffmpeg/ffprobe 探测时长（`music.vue:701-761`）——依赖设备侧有 ffmpeg。

**耦合点**：`qqmusic_credentials`（`:1169-1370`，明文存本地）、`qqmusic_listen_history`（`:1682`）、`qqmusic_last_refresh_v2`（`:1141-1151`）；`playlistMixin`（`:459`）。

### 抖音 · `ui/src/pages/apps/douyins.vue`

**干什么**：短视频信息流 + 搜索 + 点赞/收藏/评论。**入口**：`ui/src/app.json:41`。**不走网关**——`apiBase` 与 token 由用户在设置页自填并存设备库（`ui/src/res/douyin-config.js:1-2` 键名 `douyin_api_base_url`/token 键；`douyins.vue:137`、`:293-303` 读取），请求统一走 `request()`（`douyins.vue:309` `self.Fetch.fetch(self.apiBase + path, opts)`），头由 `buildDouyinHeaders` 加 `Authorization: Bearer <token>`。

**核心接口**：`/api/feed/recommend/batch?want=12&rounds=4&count=10`（`:365`、`:394`）、`/api/search?keyword=&count=12&cursor=0`（`:419`）、`/api/video/{id}/stream-ticket` POST（`:426`）、`/api/video/{id}/stream?ticket=`（`:430`）、`/api/video/{id}`（`:524`）、`/api/video/{id}/like`（`:496`）、`/api/video/{id}/favorite`（`:514`）、`/api/video/{id}/comments`（`:529`）。

**原生能力**：Fetch、共享播放器 `VideoPlayer`（`douyins.vue:126-129`）。**耦合点**：`douyin-config.js`（在 overlay 里，改要走上游）；调试键 `douyin_layout_probe`（`:209`）、`douyin_fill_debug`（`:380-388`）会持续写库。

### 番茄小说 · `ui/src/pages/apps/novel.vue` + `pages/apps/novel/api.js`

**干什么**：搜书、榜单、书架、目录、正文阅读、听书。**入口**：`ui/src/app.json:15`；子目录 `pages/apps/novel/` 只有图标（`novel.vue:340-347` 引 `./novel/icons/*.png`）与一个 260 行的纯函数模块 `pages/apps/novel/api.js`（`buildQuery`/`apiUrl`/`parseApiJson`/`fetchCandidates`/`normalizeSearchResults`/`normalizeRecommendSections`/`extractCatalogRows`/`mergeCatalogs`/`extractDirectoryRows`/`extractChapterContentText`/`formatChapterContent`/`formatMs`）。

**核心接口**（`apiBase = FANQIE_API_URL`，`novel.vue:369`；`apiGet` 在 `:684-687`）：**多路径回退**是这一页的标志——`fetchCandidates`（`novel/api.js:61`）按顺序试。搜索先 `/api/search` 再 `/novel/search`（`novel.vue:901-902`）；目录 `/api/catalog?book_id=&source=mcp` → `source=orz` → `/novel/directory/{id}`（`:1180-1192`）；正文 `/api/content?item_id=` → `/novel/chapter/{id}` → `/novel/content?tab=小说&item_id=`（`:1205-1207`）；推荐 `/novel/recommend?count=10&wts=true`（`:700`）。网关侧对这些旧路径做了兼容重写（`services/api-gateway/server/src/gateway/providers.mjs:27-32`），所以前端保留旧路径也能通 `[observed]`。

**原生能力**：Fetch/Datas/Shell（`initScreenSize` 用 `Shell.getSystemStatus`，`novel.vue:657-672`）。

**耦合点**：书架与进度 `fq_shelf`、`fq_progress_{bookId}`、`fq_book_catalogs_{bookId}`、`fq_chap_{bookId}_{idx}`、`fq_last_read`、`fq_fontSize`、`fq_tone_id`、`fq_reader_auto_settings_v1`（`:716-1383` 一带）；**听书走全局播放器**——`$falcon.trigger('music_command', payload)`（`:1390`）并读 `desktop_player_state`/`desktop_play_queue`（`:1496-1497`），而番茄音频的取流分支在 `ui/src/res/music.js:456-459`（`isFanqieAudioSong` → `fetchFanqieAudioAndPlay`，同文件 `:3` 引 `FANQIE_API_URL`）。两端字段必须一一对齐。

### 漫画 · `ui/src/pages/apps/comic.vue`

**干什么**：禁漫（jmcomic）搜索、相册、章节图流阅读、收藏与历史。**入口**：`ui/src/app.json:29`。

**核心接口**：`baseUrl = API_BASE_URL`（`comic.vue:174`、`:195`）——即重庆线路裸地址 `http://183.66.27.21:10024`（`ui/src/res/base.js:56-75`、`:163-181`），**明文 HTTP、绕过 api-gateway**。端点：`/jmcomic/search?keyword=&page=1`（`:574`）、`/jmcomic/album/{albumId}`（`:603`）、`/jmcomic/chapter/{photoId}`（`:648`）、封面 `/jmcomic/cover/{album_id}`（`:332`）、图片 `/jmcomic/image?url=`（`:357`），相对地址按 `/jmcomic/` 前缀拼回基址（`:341`）。

**原生能力**：模块级直接读全局 `$falcon.env` 取 `deviceWidth/deviceHeight` 定图片尺寸（`comic.vue:176-178`）；`Shell`（`:521-529`）。

**耦合点**：`comic_favorite_v2`/`comic_history_v2`，并主动清理旧键 `jm_favorite`/`jm_history`（`:179-186`、`:508-513`）。

### 外卖 · `ui/src/pages/apps/foods.vue` + `res/mtwaimai.js` + `res/mtshim.js`

**干什么**：定位 → 附近美团店铺 → 菜单 → 加购 → 算价/预览 → 提交；另有直接搜索（maf）。**入口**：`ui/src/app.json:35`；子目录 `pages/apps/foods/` 只有 5 个 png 图标（back/cart/gear/pin/refresh）。**API_BASE 是硬编码明文地址**：`'http://loli.tesbin.top:64'`（`foods.vue:241`，且 `:143` 在设置页把这个地址直接显示给用户）。

**核心接口**：`/api/locate`（`:464`）、`/api/shops?lat=&lng=&page=1`（`:516`，超时 95s）、`/api/menu?poi_id_str=`（`:558`）、`/api/menu_products?poi_id_str=&tag=`（`:574`）、`/api/calc` POST（`:713`）、`/api/preview` POST（`:726`）、`/api/addresses`（`:746`）、`/api/suggest`（`:781`）、`/api/search`（`:787`）；统一走 `this.fetch()`（`:399-413`），默认 55s 超时并注释说明"老固件 CA 库缺失 → https 校验必失败"，因此按明文链路设计。

**请求头与跨应用耦合（重要）**：`X-MT-Cookie` 带外卖 cookie，`X-Device-Id` 取 `chaty_ws_config` 里的 `wsToken`（`ck-…`）或 `transportMac`（`foods.vue:380-398`）——注释写明"中转据此把上游请求经本设备出口执行（流量代理）"。即**外卖依赖 Chaty 的设备身份**，每次请求前重读该配置（`:403`）。

**原生能力**：Fetch/Datas；`nearbyShops`/`ipLocate` 直连美团（`ui/src/res/mtwaimai.js:62-105`、`:110-128`），签名依赖 `mtshim.js` 造的假 DOM 环境（`ui/src/res/mtshim.js` 全文，注释要求必须在 `./h5guard.js` 之前引入）。`h5guard.js` 345KB 且 import 即执行，顶层 import 曾把整页 bundle 炸掉导致黑屏，因此改成首次签名时才 `require()`（`mtwaimai.js:10-15`、`:20-29`）——**这条经验不要回退**。

**耦合点**：`foods_cookie`（`foods.vue:349-377`）。

### 课表 · `ui/src/pages/apps/timetable.vue` + `res/timetable.js`

**干什么**：课程表编辑、当前/下一节课状态、桌面显示文案、AI 拍照导入。**入口**：`ui/src/app.json:36`。**没有任何 HTTP 接口**：数据存 Dbase 键 `timetable_data_v1`（`ui/src/res/timetable.js:5`），模型与工具函数在 `res/timetable.js`（`ttNormalize`:52、`ttComputeStatus`:86、`ttDesktopText`:113、`ttParseAiJson`:127）。

**原生能力**：Datas、Shell（`:136-138`、`:182-191`、`:254`）、AI 走 `res/other.js` 的 `aiAssisOneShot`（`timetable.vue:113`）。

**耦合点**：`desktop.vue:428` 与 `safemod.vue:197` 同样 import `TT_DB_KEY, ttNormalize, ttDesktopText` 来画桌面课表——**改数据结构必须三处同步**。

### 商店 · `ui/src/pages/apps/shop.vue`

**干什么**：外部应用商店——拉列表、显示已装、下载安装。**入口**：`ui/src/app.json:30`。**唯一数据源**：`SHOP_LIST_URL`（`shop.vue:214`、`:705`）→ `https://sq.kashic.cn/p/loliapp/files/shops.json`（`ui/src/res/base.js:158`；分发站基址 `:105-108`）。**注意路径层次**：商店列表在 `https://sq.kashic.cn/p/loliapp/files/shops.json`（静态件区，`base.js:158`）；客户端更新契约在 `https://sq.kashic.cn/p/loliapp/version4.json`（契约区，`base.js:159`）；网关版本闸门读的是**另一个路径** `https://sq.kashic.cn/loliapp/latest.json`（`services/api-gateway/server/src/gateway/version.mjs:11`）。三者同域名但**不同路径根**，拼错即 404 `[observed]`。

**原生能力**：Fetch、Datas、Shell——用 `shell.exec('sh -c "test -f …"')` 判断本地是否已安装（`shop.vue:519`）。**耦合点**：`apps_shop_installed`（`:659-667`）。

---

## 共享模块

| 模块 | 行数 | 作用 | 谁在用（带行号） |
|---|---|---|---|
| `ui/src/res/base.js` | 388 | 全站对外 URL 唯一出口：三条线路表 `:56-75`、线路锁死重庆 `:83-90`、`gatewayBase` 派生 BILI/FANQIE/MUSIC/CHATY 基址 `:163-181`、分发站与 `SHOP_LIST_URL` `:105-108`/`:158`、`openKeyboard` 借原生键盘 `:203-259`、桌面通知 `:265-388` | 八个页面 + `res/music.js:3` + `res/api-gateway-client.js` |
| `ui/src/res/api-gateway-client.js` | 107 | 网关寻址与协议：`API_GATEWAY_ORIGIN` `:2`、`providers` 白名单 `:3`、`gatewayBase/gatewayWsUrl` `:5-20`、`rewriteGatewayUrl` `:22-33`、426 版本拦截 `:37-50`、`wrapGatewayFetch` 注入 `x-loli-version` `:58-69`、`gatewayWarningMixin` `:84-94` | `bilis.vue:666`、`music.vue:456`、`novel.vue:330`、`music.js:1`、`tools/video.vue:159`、`chaty.vue:483`、`desktop.vue:410`、`safemod.vue:182`、`pages/apps/wyyyy/netease.js:1` 等 12 处 |
| `ui/src/res/music.js` | 845 | **全局音频播放内核** `musicMixin`：队列/播放模式/歌词/倍速，原生 `Video` 当音频引擎 `:96`、`:133`；多音源分发 `fetchUrlAndPlay` `:446-465`（本地/直链/番茄/网易云/QQ音乐）；状态落 `desktop_player_state` `:175`、`desktop_play_queue` `:182`、`system_current_song` `:297` | `desktop.vue:436`、`safemod.vue:204`（`mixins` 挂载处；`import` 在 `:413`/`:183`；**不是** `music.vue`） |
| `ui/src/res/playlist.js` | 353 | 本地歌单引擎 `playlistMixin`：在线/本地/B站视频混编，`desktop_playlists`/`desktop_music_folders` 两个键 `:4-11`，播放走 `music_command` 协议 `:133-147` | `bilis.vue:671`、`music.vue:459`、`desktop.vue:418`、`safemod.vue:188` |
| `ui/src/res/playbackSettings.js` | 219 | 亮度/音量全局设置：`sys_app_playback_settings` `:1`、软件音量 `applySoftwareVolume` `:120`、亮度覆盖层 `:91`、绝对音量提示 `:17`/`:152` | `tools/reader.vue:405`、`tools/reader2.vue:398`（媒体页是否复用见"未确认"） |
| `ui/src/res/bili-api.js` | 320 | B站风控四件套（UA、buvid 指纹、WBI、HMAC），手写 MD5/SHA-256 | `bilis.vue:669`（**唯一消费者**） |
| `ui/src/res/douyin-config.js` | 50 | 抖音基址/token 的读写与 `Bearer` 头 | `douyins.vue:129`、`tools/settings.vue:765`（设置页提供录入入口） |
| `ui/src/res/mtwaimai.js` + `mtshim.js` | 147 + 176 | 美团直连（shopList 签名、`ipLocate`、maf 搜索）+ 无 DOM 环境垫片 | `foods.vue:234` |
| `ui/src/res/timetable.js` | 186 | 课表模型与格式化、AI JSON 解析 | `timetable.vue:117`、`desktop.vue:428`、`safemod.vue:197` |
| `ui/src/res/other.js` | 2,233 | AI 助手大杂烩（含 `aiAssisOneShot`），不是媒体专用 | `timetable.vue:113`、`assis.vue:384`、`desktop.vue:417` |
| `ui/src/pages/tools/video.vue` | 1,666 | **共享播放器**：原生 `M.Video.play(path,x,y,w,h,rotate)` `:953`、`:961-963`，`getProxyUrl` `:795-814`，`Shell.getFileSizeAsync/openSystemVideo/getScreenSize` `:560`/`:595`/`:656`；`:249-250` 记录被宿主页以 zIndex 11000 抬到 root hole 之上的内嵌约定 | `bilis.vue:670`、`douyins.vue:126-129` |
| `ui/src/pages/apps/novel/api.js` | 260 | 小说响应归一化 + 多路径候选回退 | `novel.vue:338` |

**最重要的隐式契约：播放总线。** 事件 `$falcon` `music_command` + 三个 Dbase 键 `desktop_player_state` / `desktop_play_queue` / `system_current_song`，跨页共享：

- 生产者：`playlist.js:133-147`（emit）、`music.vue:1606`、`pages/apps/wyyyy.vue:1258`、`novel.vue:1390`；`bilis.vue:1798`/`:1950` 直写状态键。
- 消费者/执行者：`desktop.vue:1378`（`$falcon.on('music_command')`）、`safemod.vue:1082`、`music.js:55`/`:111-182`、`chaty.js:255`（读 `desktop_player_state`）。
- 结论：改 `music_command` 的字段名、或三个键的结构，**会同时坏掉桌面播放中心、安全模式、QQ音乐页、网易云页、B站页、小说听书** `[inferred]`（依据上列读写点位）。

---

## 修改风险点

1. **overlay 双源：改之前先确认改哪个仓库。** 实测 `D:\DSH\工作区\笔上QQ\integrations\loliapp\overlay\ui\src\` 下存在这些文件的副本：`pages/apps/{bilis,music,douyins,novel}.vue` 与 `res/{base,music,api-gateway-client}.js` 与 `loli/` 里的同名文件**字节数完全一致**，`res/douyin-config.js` 内容一致但换行不同（loli 侧 50 处 CRLF，overlay 侧 LF）`[observed]`。也就是说 `loli/ui/src` 这几份是合并产物：改本地会在下次 merge 时被覆盖、`--check` 会报漂移（机制见 `knowledge/architecture/00-repo-and-merge.md:64-69`；merge 脚本自称会按原样还原 EOL，见同文档 `:61-64`）。**不在 overlay 的**：`comic.vue`、`foods.vue`、`timetable.vue`、`shop.vue`、`res/{bili-api,playlist,playbackSettings,mtwaimai,mtshim,timetable}.js` → 可直接在 `loli/` 改。
2. **播放总线是全局耦合**：见上节。任何"只改一个页面"的设想，都要先核这三个键与 `music_command`。
3. **网关契约是双向的**：前端的 `/bili/*`、`/music/*`、`/novel/*` 路径必须同时存在于 `services/api-gateway/server/src/gateway/providers.mjs:13-21` 的白名单里（路径或方法不匹配 → 404，provider 停用 → 503），而网关是生成物（禁止手改，见 `06-api-gateway.md`）。
4. **明文链路**：漫画 `http://183.66.27.21:10024`（`comic.vue:195`）、外卖 `http://loli.tesbin.top:64`（`foods.vue:241`）、外卖链路（`http://loli.tesbin.top:64`）与外卖把 `X-MT-Cookie` 明文放头里（`foods.vue:393-398`）都是明文——中间人可读可改。**聊天 WS 要分两段看**：客户端到网关是 WSS（`api-gateway-client.js:20`、`base.js:180`），只有网关到上游 `chaty.ws` 才是 `ws://`（`providers.mjs:9`）。
5. **`h5guard` 的顶层 import 会炸构建产物**（`mtwaimai.js:10-15` 记录了黑屏事故）。任何"整理 import"的改动都必须保持懒加载。
6. **凭据明文落设备库**：`douyin-config.js`（token）、`qqmusic_credentials`（`music.vue:1169-1370`）、`bili_credentials`（`bilis.vue:3498-3522`）、`foods_cookie`（`foods.vue:349-377`）。**文档、日志、报错信息都不得回显这些值**（本文档已按"已排除（密钥）"处理）。
7. **体量与启动成本集中在 B站**：290KB 源码 / 157KB 编译包；`playlist.js`+`music.js` 又被打进 `other-*`(39KB) 等共享 chunk，改共享模块等于全站重新分发。
8. **版本闸门**：所有走网关的页面都会因 `_loli_version` 低于 `latest.json` 被 426 拦下（`api-gateway-client.js:37-50`），改版本号要按 `00-repo-and-merge.md:116-118` 的双源规则来。

---

## 未确认的问题

- `playbackSettings.js` 到底被哪些媒体页使用：只在 `tools/reader.vue:405`、`tools/reader2.vue:398` 读到引用；`tools/video.vue` 是否读亮度/音量设置未核实 `[unknown]`。
- 漫画的服务端其实已经在网关白名单里（`providers.mjs:13-21` 有 `/jmcomic/(search|album|chapter|cover|image)`，但 `comic` provider 默认 `enabled:false`，见 `providers.mjs:11`），客户端却直连明文地址——是刻意暂缓还是待迁移，仓库内无说明 `[unknown]`。
- 外卖中转 `loli.tesbin.top:64` 的实现不在本仓库；它是否与 api-gateway 同一台机器、是否同样只监听本地端口 `[unknown]`。
- 抖音 `apiBase` 指向的上游服务归属与鉴权模型（谁签发 token）不在本仓库 `[unknown]`。
- `music.js` 把网易云（`pages/apps/wyyyy/netease.js`）与 QQ 音乐队列混排时，歌曲对象字段并非完全同构（`media_mid` 只出现在 QQ 音乐侧，`music.vue:880`/`:969`），跨源整单播放是否所有分支都正确未逐一验证 `[unknown]`。
- 体量数字取自 `ui/.falcon_/manifest.json` 的上次构建产物，与当前源码的对应关系未校验 `[unknown]`。
- `res/douyin-config.js` 两侧仅 EOL 不同（loli CRLF / overlay LF），`apply-loliapp-merge.mjs --check` 是否会把它判成漂移、构建闸门是否会因此拦下，未实际运行脚本验证 `[unknown]`。
