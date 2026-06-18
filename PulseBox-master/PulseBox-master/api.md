# PulseBox Bilibili API 汇总

> 基于项目源码 `ui/src/utils/bilibiliApi.ts` 整理，所有 API 请求默认走基地址 `https://api.bilibili.com`（可配置，见 `bilibiliConfig.ts`）。
>
> 请求方式：统一通过 `Shell.httpRequest(...)` 发送，携带 User-Agent、Referer、Origin、Cookie 等固定请求头。
> WBI 签名：前端 `signWbiParams()` 实现，无需后端参与。

---

## 一、导航 / 用户信息

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `getBilibiliNavProfile()` | `/x/web-interface/nav` | GET | 获取当前登录用户基本信息（mid、uname、face、level、coins、vip 等） |
| `getBilibiliUserProfile(mid)` | `/x/web-interface/card` + `/x/space/wbi/acc/info` | GET | 获取用户资料（先试 card，失败则查 space） |
| `getBilibiliUserSpaceInfo(mid)` | `/x/web-interface/card` + `/x/space/wbi/acc/info` | GET | 获取用户空间信息（name、sign、face、fans、follow、archiveCount 等） |
| `getBilibiliUserCard(mid)` | `/x/web-interface/card` | GET | 获取用户名片（原始数据） |
| `getBilibiliUserStat(mid)` | `/x/relation/stat` | GET | 获取用户关系统计（follower、following 等） |

---

## 二、视频相关

### 2.1 视频详情与播放

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `getBilibiliVideoDetail(aidOrBvid)` | `/x/web-interface/view` | GET | 获取视频详细信息（aid\bvid\title\cover\desc\stat\pages 等），支持 aid/bvid/ep/ss |
| `getBilibiliPlayInfo(aid, bvid, cid)` | `/x/player/wbi/v2` | GET | 获取播放器信息（WBI 签名） |
| `getBilibiliVideoRelation(bvid)` | `/x/web-interface/archive/relation` | GET | 获取视频关系信息 |
| — | `/x/player/wbi/playurl` | GET | 获取视频流播放地址（WBI 签名，qn=80, fnval=4048） |
| —（番剧） | `/pgc/player/web/v2/playurl` | GET | 获取番剧播放地址 |
| — | `/pgc/view/web/season` | GET | 获取番剧/剧集季信息 |

### 2.2 视频列表

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `getBilibiliPopularVideos(page)` | `/x/web-interface/popular` | GET | 获取热门视频（pn=page, ps=20） |
| `getBilibiliRecommendedVideos(page)` | `/x/web-interface/wbi/index/top/feed/rcmd` | GET | 获取个性推荐视频（WBI 签名，fresh_idx/ps/fresh_type 等参数） |
| — | `/x/web-interface/archive/related` | GET | 获取相关视频推荐 |
| `searchBilibiliVideos(keyword, page)` | `/x/web-interface/wbi/search/type` | GET | 搜索视频（search_type=video, WBI 签名） |

### 2.3 视频交互

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `toggleBilibiliLike(aid, like)` | `/x/web-interface/archive/like` | POST | 点赞/取消点赞视频（like=1 点赞, like=2 取消） |
| `tripleBilibiliVideo(aid, bvid)` | `/x/web-interface/archive/like/triple` | POST | 一键三连（点赞+投币+收藏） |
| `sendBilibiliCoin(aid, multiply, andLike)` | `/x/web-interface/coin/add` | POST | 投币（multiply=1 或 2, select_like 是否同时点赞） |
| — | `/x/web-interface/archive/has/like` | GET | 检查是否已点赞 |
| — | `/x/web-interface/archive/coins` | GET | 获取投币数 |
| `reportBilibiliPlaybackStart(aid, bvid, cid)` | `/x/click-interface/web/heartbeat` | POST | 上报播放心跳（played_time=1, play_type=1） |

---

## 三、搜索

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `searchBilibiliVideos(keyword, page)` | `/x/web-interface/wbi/search/type` | GET | 搜索视频（search_type=video） |
| `searchBilibiliUsers(keyword, page)` | `/x/web-interface/wbi/search/type` | GET | 搜索用户（search_type=bili_user） |
| `searchBilibiliBangumi(keyword, page)` | `/x/web-interface/wbi/search/type` | GET | 搜索番剧（search_type=media_bangumi） |
| `searchBilibiliMovies(keyword, page)` | `/x/web-interface/wbi/search/type` | GET | 搜索电影（search_type=media_ft） |
| `searchBilibiliAll(keyword, page)` | `/x/web-interface/wbi/search/all/v2` | GET | 全站综合搜索 |
| `searchBilibiliSuggest(term)` | `https://s.search.bilibili.com/main/suggest` | GET | 搜索建议/补全 |

> 搜索类 API 均携带 WBI 签名，Referer 指向对应搜索页。

---

## 四、用户 / UP 主

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `followBilibiliUser(mid, action)` | `/x/relation/modify` | POST | 关注/取关用户（act=1 关注, act=2 取关） |
| `getBilibiliUserVideos(mid, page)` | 多路径兜底 | GET | 获取 UP 主视频列表（优先 app 端 API `x/v2/space/archive/cursor`，降级到 `x/space/wbi/arc/search`、`x/space/arc/search`、`x/space/top/arc`） |
| `getBilibiliUserProfile(mid)` | `/x/web-interface/card` + `/x/space/wbi/acc/info` | GET | 获取用户资料 |
| `getBilibiliUserSpaceInfo(mid)` | 同上 | GET | 获取用户空间信息 |
| `getBilibiliUserCard(mid)` | `/x/web-interface/card` | GET | 获取用户名片 |
| `getBilibiliUserStat(mid)` | `/x/relation/stat` | GET | 获取用户关系统计 |

---

## 五、评论

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `getBilibiliReplyList(oid, page, sort)` | `/x/v2/reply` | GET | 获取视频评论列表（type=1, 降级到 `/x/v2/reply/main`） |
| `getBilibiliCommentReplies(oid, root, page)` | `/x/v2/reply/reply` | GET | 获取评论的回复列表 |
| `likeBilibiliReply(oid, rpid, action)` | `/x/v2/reply/action` | POST | 点赞/取消点赞评论（action=1 点赞, action=0 取消） |
| `addBilibiliReply(oid, message, root?, parent?)` | `/x/v2/reply/add` | POST | 发表评论或回复 |

---

## 六、收藏夹

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `getBilibiliFavoriteFolders(mid, aid?)` | `/x/v3/fav/folder/created/list-all` | GET | 获取用户收藏夹列表 |
| `getBilibiliFavoriteDetail(mediaId, page)` | `/x/v3/fav/resource/list` | GET | 获取收藏夹内容（media_id, pn, ps） |
| `getBilibiliFavoriteFolderInfo(mediaId)` | `/x/v3/fav/folder/info` | GET | 获取收藏夹元信息 |
| `createBilibiliFavoriteFolder(title, intro, privacy)` | `/x/v3/fav/folder/add` | POST | 创建收藏夹 |
| `deleteBilibiliFavoriteFolders(mediaIds)` | `/x/v3/fav/folder/del` | POST | 删除收藏夹 |
| `updateBilibiliFavorite(aid, addMediaIds, delMediaIds)` | `/x/v3/fav/resource/batch-deal` | POST | 添加/移出收藏夹视频 |
| — | `/x/v2/fav/video/favoured` | GET | 检查视频是否已收藏 |

---

## 七、历史记录

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `getBilibiliHistory(cursor?)` | `/x/web-interface/history/cursor` | GET | 获取观看历史（支持分页游标：max/viewAt/business/ps） |

---

## 八、登录 / 认证

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `createBilibiliQrLogin()` | `https://passport.bilibili.com/x/passport-login/web/qrcode/generate` | GET | 生成二维码登录（返回 qrcodeKey + qrUrl） |
| `pollBilibiliQrLogin(qrcodeKey)` | `https://passport.bilibili.com/x/passport-login/web/qrcode/poll` | GET | 轮询扫码登录状态（code: 0=成功, 86038=失效, 86090=已扫码, 86101=等待中） |
| `logoutBilibili()` | — | — | 清除本地 Cookie 退出登录 |
| — | WBI 签名机制 | — | `signWbiParams()` 基于 `/x/web-interface/nav` 返回的 `wbi_img` 计算 mixin key 后签名 |

> Cookie 持久化存储于 `bilibiliConfig.ts`，key 为 `bilibili_config`。

---

## 九、私信（IM）

基地址：`https://api.vc.bilibili.com`

| 函数 | API 路径 | 方法 | 说明 |
|------|----------|------|------|
| `getBilibiliDmSessions(offset?)` | `/session_svr/v1/session_svr/get_sessions` | GET | 获取私信会话列表（WBI 签名） |
| `getBilibiliDmMessages(talkerId, endSeqno?)` | `/svr_sync/v1/svr_sync/fetch_session_msgs` | GET | 获取与某人的私信消息（WBI 签名，size=20） |
| `sendBilibiliDmMessage(receiverId, text)` | `/web_im/v1/web_im/send_msg` | POST | 发送私信消息 |
| `markBilibiliDmRead(talkerId, ackSeqno)` | `/session_svr/v1/session_svr/update_ack` | GET | 标记私信已读 |
| `getBilibiliUnreadCount()` | `/session_svr/v1/session_svr/single_unread` | GET | 获取未读私信数 |

---

## 十、视频缓存管理

| 函数/模块 | 说明 |
|-----------|------|
| `cleanupBilibiliVideoCache()` | 清理 `/userdisk/Video` 下的缓存视频，超过 1GB 时按时间顺序删除旧文件 |
| `startBilibiliVideoCacheCleanup()` | 启动定时清理（每 100 秒检查一次） |
| `stopBilibiliVideoCacheCleanup()` | 停止定时清理 |

---

## 十一、日志

| 函数 | 日志文件 | 说明 |
|------|----------|------|
| `logApi(tag, data)` | `/userdisk/Favorite/logs/bilibili-api.log` | 记录 API 请求/响应日志 |
| `logBilibiliPlayAttempt(data)` | `/userdisk/Favorite/logs/bilibili-play.log` | 记录播放尝试日志 |

---

## 十二、工具函数

| 函数 | 说明 |
|------|------|
| `bv2av(bvid)` | BV 号转 AV 号 |
| `formatBilibiliCount(value)` | 格式化计数（万/亿） |
| `formatBilibiliDate(timestamp)` | 格式化时间戳为 YYYY-MM-DD |
| `getBilibiliStreamProxyURL(bvid, cid, quality?)` | 构造视频流代理 URL |
| `getBilibiliStreamProxyURLWithCookie(bvid, cid, quality?)` | 构造带 Cookie 的视频流代理 URL |
| `signWbiParams(params, cookie)` | WBI 签名 |
| `signAppParams(params, appKey, appSec)` | APP 端签名（用于 APP 端 API） |

---

## 十三、配置管理

| 配置项 | 说明 |
|--------|------|
| `apiBase` | Bilibili API 基地址，默认 `https://api.bilibili.com` |
| `cookie` | 登录 Cookie（持久化存储） |
| `preloadSeconds` | 预加载秒数，默认 5 |

> 配置文件：`ui/src/utils/bilibiliConfig.ts`，存储 key 为 `bilibili_config`。

---

## 十四、对应页面文件

| 页面 | 文件 | 主要功能 |
|------|------|----------|
| B 站首页 | `ui/src/pages/bilibiliHome.{vue,ts}` | 热门视频、个性推荐、导航 |
| B 站搜索 | `ui/src/pages/bilibiliSearch.{vue,ts}` | 搜索视频/用户/番剧/电影 |
| 视频详情 | `ui/src/pages/bilibiliVideoDetail.{vue,ts}` | 视频详情、播放、点赞/投币/收藏/三连 |
| 评论 | `ui/src/pages/bilibiliComments.{vue,ts}` | 评论列表、发表评论、点赞评论 |
| 收藏夹 | `ui/src/pages/bilibiliFavorites.{vue,ts}` | 收藏夹列表及内容 |
| 历史记录 | `ui/src/pages/bilibiliHistory.{vue,ts}` | 观看历史 |
| UP 主视频 | `ui/src/pages/bilibiliUpVideos.{vue,ts}` | UP 主主页及视频列表 |
| 私信 | `ui/src/pages/bilibiliDm.{vue,ts}` | 私信会话列表及聊天 |
| 登录 | `ui/src/pages/bilibiliLogin.{vue,ts}` | 扫码登录 |
| 首页入口 | `ui/src/pages/index/index.{vue,ts}` | 主菜单（含 B 站入口） |
| 设置 | `ui/src/pages/settingsPage.{vue,ts}` | B 站 API 基地址配置 |

---

## 十五、请求签名机制

### WBI 签名（Web 端）
1. 调 `/x/web-interface/nav` 获取 `wbi_img.img_url` + `wbi_img.sub_url`
2. 取两个文件名（不含扩展名）拼接
3. 按固定 mixin table 取 32 位字符作为 mixin key
4. 参数排序 + 拼接 + 追加 mixin key → MD5 得到 `w_rid`
5. 添加 `wts`（当前时间戳秒级）

### APP 签名
1. 使用固定 `appKey` + `appSec`
2. 参数排序 + 拼接 + 追加 appSec → MD5 得到 `sign`

---

## 十六、数据接口类型定义

所有 Bilibili 数据模型定义在 `bilibiliApi.ts` 中，包括：
- `BilibiliNavProfile` - 导航用户信息
- `BilibiliUserSpaceInfo` - 用户空间信息
- `BilibiliVideoItem` - 视频条目
- `BilibiliVideoPage` - 视频分 P
- `BilibiliVideoDetail` - 视频详情（含 owner、related、comments、streamUrl）
- `BilibiliCommentItem` / `BilibiliCommentReplyItem` - 评论
- `BilibiliFavoriteFolder` / `BilibiliFavoriteDetail` - 收藏夹
- `BilibiliHistoryItem` / `BilibiliHistoryCursor` - 历史记录
- `BilibiliSearchUser` / `BilibiliSearchBangumi` - 搜索结果
- `BilibiliRecommendedAccount` - 推荐 UP 主
- `BilibiliQrLoginState` - 二维码登录状态
- `BilibiliDmSession` / `BilibiliDmMessage` - 私信
