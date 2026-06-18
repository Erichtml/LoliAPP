from fastapi.responses import JSONResponse, StreamingResponse
from fastapi import APIRouter, Request
from fastapi.middleware.cors import CORSMiddleware
# 核心修改：引入了 user, danmaku 模块
from bilibili_api import video, search, hot, Credential, user
from typing import Optional, List, Dict, Any
from urllib.parse import urlparse, parse_qs
import aiohttp
import random

# ================================================================
#  CORS 配置
# ================================================================

def setup_cors(app):
    """配置 CORS，允许前端页面访问 API"""
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],  # 允许所有来源，生产环境建议指定具体域名
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


# ================================================================
#  核心客户端
# ================================================================

class BiliClient:
    """Bilibili API 客户端（支持带凭据 / 匿名两种模式）"""

    _UA = (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    )
    _HEADERS = {
        "User-Agent": _UA,
        "Referer": "https://www.bilibili.com",
    }

    def __init__(
        self,
        sessdata: str = "",
        bili_jct: str = "",
        buvid3: str = "",
        dedeuserid: str = "",
    ):
        self.sessdata = sessdata
        self.bili_jct = bili_jct
        self.buvid3 = buvid3
        self.dedeuserid = dedeuserid

        if sessdata:
            try:
                self.credential = Credential(
                    sessdata=sessdata,
                    bili_jct=bili_jct,
                    buvid3=buvid3,
                    dedeuserid=dedeuserid,
                )
            except TypeError:
                self.credential = Credential(
                    sessdata=sessdata,
                    bili_jct=bili_jct,
                    buvid3=buvid3,
                )
        else:
            self.credential = None

    # ---------- 内部工具 ----------

    def _cookies(self) -> Dict[str, str]:
        c: Dict[str, str] = {}
        if self.sessdata:
            c["SESSDATA"] = self.sessdata
        if self.bili_jct:
            c["bili_jct"] = self.bili_jct
        if self.buvid3:
            c["buvid3"] = self.buvid3
        if self.dedeuserid:
            c["DedeUserID"] = self.dedeuserid
        return c

    def _require_login(self):
        if not self.sessdata:
            raise PermissionError("此操作需要登录凭据，请先完成二维码登录")

    def _cookie_header(self) -> str:
        parts = []
        if self.sessdata:
            parts.append("SESSDATA=" + self.sessdata)
        if self.bili_jct:
            parts.append("bili_jct=" + self.bili_jct)
        if self.dedeuserid:
            parts.append("DedeUserID=" + self.dedeuserid)
        if self.buvid3:
            parts.append("buvid3=" + self.buvid3)
        return "; ".join(parts)

    def _full_headers(self) -> Dict[str, str]:
        h = dict(self._HEADERS)
        ck = self._cookie_header()
        if ck:
            h["Cookie"] = ck
        return h

    def _csrf_token(self) -> str:
        return self.bili_jct or ""

    @staticmethod
    def _normalize_cover(url: str) -> str:
        if isinstance(url, str) and url.startswith("//"):
            return "https:" + url
        return url

    async def _resolve_video_basic(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        page_index: int = 0,
        cid: Optional[int] = None,
    ) -> Dict[str, Any]:
        """统一解析视频基础信息，避免多个接口重复获取 bvid/cid。"""
        if cid is not None and (bvid or aid):
            return {"bvid": bvid, "aid": aid, "cid": cid}

        if bvid:
            v = video.Video(bvid=bvid, credential=self.credential)
        elif aid:
            v = video.Video(aid=aid, credential=self.credential)
        else:
            raise ValueError("必须提供 bvid 或 aid")

        info = await v.get_info()
        pages = info.get("pages", [])
        if not pages:
            raise ValueError("视频没有分P信息")
        if page_index >= len(pages):
            raise ValueError("分P索引超出范围")

        return {
            "bvid": info.get("bvid") or bvid,
            "aid": info.get("aid") or aid,
            "cid": pages[page_index].get("cid"),
            "title": info.get("title"),
            "pages": pages,
        }

    # ---------- 公开接口（无需登录） ----------

    async def get_hot_videos(self, limit: int = 20) -> List[Dict[str, Any]]:
        try:
            result = await hot.get_hot_videos()
            items = (
                result.get("list", [])
                if isinstance(result, dict)
                else result if isinstance(result, list) else []
            )

            videos = []
            for item in items:
                if not isinstance(item, dict):
                    continue
                owner = item.get("owner", {})
                stat = item.get("stat", {})
                videos.append(
                    {
                        "bvid": item.get("bvid"),
                        "aid": item.get("aid"),
                        "title": item.get("title"),
                        "author": owner.get("name") if isinstance(owner, dict) else None,
                        "author_mid": owner.get("mid") if isinstance(owner, dict) else None,
                        "cover": item.get("pic"),
                        "duration": item.get("duration"),
                        "play": stat.get("view") if isinstance(stat, dict) else None,
                        "danmaku": stat.get("danmaku") if isinstance(stat, dict) else None,
                        "like": stat.get("like") if isinstance(stat, dict) else None,
                    }
                )
            random.shuffle(videos)
            return videos[:limit]
        except Exception as e:
            raise Exception(f"获取热门视频失败: {e}")

    async def search_videos(self, keyword: str, page: int = 1, page_size: int = 20):
        # bilibili_api 的视频搜索在当前环境总是被风控，直接走 fallback
        return await self._search_videos_fallback(keyword, page, page_size)


    async def _search_videos_fallback(self, keyword, page, page_size):
        async with aiohttp.ClientSession() as s:
            try:
                async with s.get("https://www.bilibili.com/",
                                headers={"User-Agent": self._UA},
                                timeout=aiohttp.ClientTimeout(total=10)) as r0:
                    await r0.read()
            except Exception:
                pass

            headers = {
                "User-Agent": self._UA,
                "Referer": "https://search.bilibili.com/",
                "Origin": "https://search.bilibili.com",
            }
            ck = self._cookie_header()
            if ck: headers["Cookie"] = ck

            async with s.get(
                "https://api.bilibili.com/x/web-interface/search/type",
                params={"keyword": keyword, "search_type": "video",
                        "page": page, "page_size": page_size},
                headers=headers,
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"视频搜索失败: {data.get('message')}")
                return self._parse_video_search_result(
                    keyword, page, page_size, data.get("data", {}))


    @staticmethod
    def _parse_video_search_result(keyword, page, page_size, result):
        videos = []
        for item in (result.get("result") or []):
            if not isinstance(item, dict): continue
            pic = item.get("pic", "")
            if isinstance(pic, str) and pic.startswith("//"): pic = "https:" + pic
            title = (item.get("title") or "").replace('<em class="keyword">', '').replace("</em>", "")
            videos.append({
                "bvid": item.get("bvid"), "aid": item.get("aid"),
                "title": title, "author": item.get("author"),
                "author_mid": item.get("mid"), "cover": pic,
                "duration": item.get("duration"),
                "play": item.get("play"), "danmaku": item.get("danmaku"),
                "description": item.get("description"),
                "pubdate": item.get("pubdate"),
            })
        return {
            "keyword": keyword, "page": page,
            "page_size": result.get("pagesize", page_size),
            "total": result.get("numResults", 0),
            "videos": videos,
        }


    async def search_users(self, keyword: str, page: int = 1, page_size: int = 20) -> Dict[str, Any]:
        # bilibili_api 库的用户搜索同样被风控，直接走 fallback
        return await self._search_users_fallback(keyword, page, page_size)

    async def _search_users_fallback(
        self, keyword: str, page: int = 1, page_size: int = 20
    ) -> Dict[str, Any]:
        async with aiohttp.ClientSession() as s:
            # 1. 先访问首页种 buvid3 cookie
            try:
                async with s.get(
                    "https://www.bilibili.com/",
                    headers={"User-Agent": self._UA},
                    timeout=aiohttp.ClientTimeout(total=10),
                ) as r0:
                    await r0.read()
            except Exception:
                pass

            # 2. 准备 headers
            headers = {
                "User-Agent": self._UA,
                "Referer": "https://search.bilibili.com/",
                "Origin": "https://search.bilibili.com",
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "zh-CN,zh;q=0.9",
            }
            ck = self._cookie_header()
            if ck:
                headers["Cookie"] = ck

            params = {
                "keyword": keyword,
                "search_type": "bili_user",
                "page": page,
                "page_size": page_size,
            }

            async with s.get(
                "https://api.bilibili.com/x/web-interface/search/type",
                params=params,
                headers=headers,
            ) as resp:
                text = await resp.text()
                try:
                    import json as _json
                    data = _json.loads(text)
                except Exception:
                    raise Exception(
                        f"UP主搜索失败: HTTP {resp.status}, 响应非 JSON（被风控）。前200字: {text[:200]}"
                    )

                if data.get("code") != 0:
                    raise Exception(f"UP主搜索失败: {data.get('message', '未知')}")

                result = data.get("data", {})
                users = []
                result_list = result.get("result", [])
                if not isinstance(result_list, list):
                    result_list = []

                for item in result_list:
                    if not isinstance(item, dict):
                        continue
                    upic = item.get("upic", "")
                    if isinstance(upic, str) and upic.startswith("//"):
                        upic = "https:" + upic

                    uname = item.get("uname", "")
                    if isinstance(uname, str):
                        uname = uname.replace('<em class="keyword">', "").replace("</em>", "")

                    users.append({
                        "mid": item.get("mid"),
                        "uname": uname,
                        "face": upic,
                        "fans": item.get("fans", 0),
                        "videos": item.get("videos", 0),
                        "level": item.get("level", 0),
                        "sign": item.get("usign", ""),
                        "is_live": item.get("is_live", 0),
                    })

                return {
                    "keyword": keyword,
                    "page": page,
                    "page_size": result.get("pagesize", page_size),
                    "total": result.get("numResults", 0),
                    "users": users,
                }

    async def get_up_videos(
        self, mid: int, page: int = 1, page_size: int = 30, keyword: str = ""
    ) -> Dict[str, Any]:
        try:
            u = user.User(uid=mid, credential=self.credential)
            res = await u.get_videos(pn=page, ps=page_size, keyword=keyword)

            vlist = res.get("list", {}).get("vlist", [])
            videos = []
            for v in vlist:
                pic = v.get("pic", "")
                if pic.startswith("//"):
                    pic = "https:" + pic
                videos.append({
                    "bvid": v.get("bvid"),
                    "aid": v.get("aid"),
                    "title": v.get("title"),
                    "cover": pic,
                    "play": v.get("play"),
                    "danmaku": v.get("video_review"),
                    "duration": v.get("length"),
                    "pubdate": v.get("created"),
                    "author": v.get("author"),
                    "description": v.get("description"),
                })

            page_info = res.get("page", {})
            return {
                "mid": mid,
                "total": page_info.get("count", 0),
                "page": page_info.get("pn", page),
                "page_size": page_info.get("ps", page_size),
                "keyword": keyword,
                "videos": videos
            }
        except Exception as e:
            raise Exception(f"获取UP主视频失败: {e}")

    async def get_user_card(self, mid: int) -> Dict[str, Any]:
        params = {"mid": mid}
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/card",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取用户名片失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def get_user_stat(self, mid: int) -> Dict[str, Any]:
        params = {"vmid": mid}
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/relation/stat",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取用户统计失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def get_user_profile(self, mid: int) -> Dict[str, Any]:
        """整合用户名片和关系统计，返回更适合前端直接使用的资料结构。"""
        card_data = await self.get_user_card(mid)
        stat_data = await self.get_user_stat(mid)
        card = card_data.get("card", {}) if isinstance(card_data, dict) else {}

        return {
            "mid": mid,
            "name": card.get("name"),
            "face": self._normalize_cover(card.get("face", "")),
            "sign": card.get("sign"),
            "sex": card.get("sex"),
            "level": card.get("level"),
            "fans": stat_data.get("follower"),
            "following": stat_data.get("following"),
            "friend": stat_data.get("friend"),
            "archive_count": card_data.get("archive_count"),
            "article_count": card_data.get("article_count"),
            "follower": stat_data.get("follower"),
            "following_count": stat_data.get("following"),
            "raw_card": card,
        }

    async def get_video_detail(
        self, bvid: Optional[str] = None, aid: Optional[int] = None
    ) -> Dict[str, Any]:
        try:
            if bvid:
                v = video.Video(bvid=bvid, credential=self.credential)
            elif aid:
                v = video.Video(aid=aid, credential=self.credential)
            else:
                raise ValueError("必须提供 bvid 或 aid")

            info = await v.get_info()
            owner = info.get("owner", {})
            stat = info.get("stat", {})
            return {
                "bvid": info.get("bvid"),
                "aid": info.get("aid"),
                "title": info.get("title"),
                "description": info.get("desc"),
                "cover": info.get("pic"),
                "duration": info.get("duration"),
                "pubdate": info.get("pubdate"),
                "ctime": info.get("ctime"),
                "author": {
                    "mid": owner.get("mid"),
                    "name": owner.get("name"),
                    "face": owner.get("face"),
                },
                "stat": {
                    "view": stat.get("view"),
                    "danmaku": stat.get("danmaku"),
                    "reply": stat.get("reply"),
                    "favorite": stat.get("favorite"),
                    "coin": stat.get("coin"),
                    "share": stat.get("share"),
                    "like": stat.get("like"),
                },
                "pages": [
                    {
                        "cid": p.get("cid"),
                        "page": p.get("page"),
                        "title": p.get("part"),
                        "duration": p.get("duration"),
                    }
                    for p in info.get("pages", [])
                ],
                "tname": info.get("tname"),
                "copyright": info.get("copyright"),
            }
        except Exception as e:
            raise Exception(f"获取视频详情失败: {e}")

    # 清晰度代码映射
    QUALITY_MAP = {
        127: ("8K", "超高清8K"),
        126: ("Dolby", "杜比视界"),
        125: ("HDR", "真彩HDR"),
        120: ("4K", "超清4K"),
        116: ("1080P60", "高清1080P60"),
        112: ("1080P+", "高清1080P+"),
        80: ("1080P", "高清1080P"),
        74: ("720P60", "高清720P60"),
        64: ("720P", "标清720P"),
        48: ("720P", "标清720P"),
        32: ("480P", "清晰480P"),
        16: ("360P", "流畅360P"),
    }

    async def _get_play_url(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        cid: Optional[int] = None,
        qn: Optional[int] = None,
        fnval: int = 4048,  # 默认 DASH 格式
    ) -> Dict[str, Any]:
        """直接调用 B 站 API 获取播放 URL，支持指定清晰度

        Args:
            bvid: 视频 BV 号
            aid: 视频 AV 号
            cid: 分P CID
            qn: 清晰度代码 (80=1080P, 64=720P, 32=480P, 16=360P)
            fnval: 格式代码 (4048=DASH, 0=FLV/MP4)

        Returns:
            播放地址数据，包含 dash 或 durl 格式
        """
        params = {
            "cid": cid or 0,
            "fnval": fnval,
            "fnver": 0,
            "fourk": 1,
        }
        if bvid:
            params["bvid"] = bvid
        if aid:
            params["aid"] = aid
        if qn:
            params["qn"] = qn

        headers = dict(self._HEADERS)
        ck = self._cookie_header()
        if ck:
            headers["Cookie"] = ck

        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/player/playurl",
                params=params,
                headers=headers,
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    raise Exception(f"B 站 API 错误：{data.get('message', '未知错误')}")
                return data.get("data", {})


    async def _get_all_qualities(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        cid: Optional[int] = None,
    ) -> Dict[str, Any]:
        """获取所有可用清晰度列表"""
        params = {
            "cid": cid or 0,
            "fnval": 1,
            "fourk": 1,
        }
        if bvid:
            params["bvid"] = bvid
        if aid:
            params["aid"] = aid

        headers = dict(self._HEADERS)
        ck = self._cookie_header()
        if ck:
            headers["Cookie"] = ck

        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/player/playurl",
                params=params,
                headers=headers,
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    return {"accept_quality": [], "accept_description": []}
                playurl_data = data.get("data", {})
                return {
                    "accept_quality": playurl_data.get("accept_quality", []),
                    "accept_description": playurl_data.get("accept_description", []),
                }

    async def get_video_single_url(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        cid: Optional[int] = None,
        page_index: int = 0,
        quality: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        优先返回单文件可直连的视频地址。

        逻辑：
        1. 先请求传统 durl/flv（单文件/少分段，可直接播放代理）；
        2. 如果目标清晰度没有单文件，再回退到 dash；
        3. 返回统一结构，前端优先读取 `play_url`。
        """
        basic = await self._resolve_video_basic(
            bvid=bvid, aid=aid, page_index=page_index, cid=cid
        )
        bvid = basic.get("bvid")
        aid = basic.get("aid")
        cid = basic.get("cid")

        all_qualities = await self._get_all_qualities(bvid=bvid, aid=aid, cid=cid)

        # 单文件优先，最适合浏览器直接播放和下载代理。
        try:
            single_data = await self._get_play_url(
                bvid=bvid,
                aid=aid,
                cid=cid,
                qn=quality,
                fnval=0,
            )
            parsed = await self._parse_stream_data(
                single_data, quality or 0, bvid, cid
            )
            parsed["accept_quality"] = all_qualities.get("accept_quality", [])
            parsed["accept_description"] = all_qualities.get("accept_description", [])
            parsed["preferred_mode"] = "single_file"
            if parsed.get("play_url"):
                return parsed
        except Exception:
            pass

        dash_data = await self._get_play_url(
            bvid=bvid,
            aid=aid,
            cid=cid,
            qn=quality,
            fnval=4048,
        )
        parsed = await self._parse_stream_data(
            dash_data, quality or 0, bvid, cid
        )
        parsed["accept_quality"] = all_qualities.get("accept_quality", [])
        parsed["accept_description"] = all_qualities.get("accept_description", [])
        parsed["preferred_mode"] = "dash_fallback"
        return parsed


    async def get_video_url(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        page_index: int = 0,
        force_quality: Optional[int] = None,
    ) -> Dict[str, Any]:
        try:
            return await self.get_video_single_url(
                bvid=bvid,
                aid=aid,
                page_index=page_index,
                quality=force_quality,
            )
        except Exception as e:
            raise Exception(f"获取视频地址失败：{e}")

    # ---------- 新增：获取视频流（支持指定清晰度和格式） ----------

    async def get_video_stream(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        cid: Optional[int] = None,
        quality: int = 80,  # 默认 1080P
        format_type: str = "auto",  # "auto" 默认单文件优先；也支持 dash/flv/mp4
    ) -> Dict[str, Any]:
        """
        获取视频流，支持指定清晰度和格式

        Args:
            bvid: 视频 BV 号
            aid: 视频 AV 号
            cid: 分P CID（可选，不传则自动获取第一个分P）
            quality: 清晰度代码 (127=8K, 120=4K, 116=1080P60, 112=1080P+, 80=1080P, 64=720P, 32=480P, 16=360P)
            format_type: 格式类型 ("auto"=自动选择, "dash"=DASH格式, "mp4"=MP4格式, "flv"=FLV格式)

        Returns:
            包含视频流信息的字典
        """
        try:
            basic = await self._resolve_video_basic(
                bvid=bvid, aid=aid, cid=cid, page_index=0
            )
            bvid = basic.get("bvid")
            cid = basic.get("cid")
            aid = basic.get("aid")

            # 确定 fnval 参数
            if format_type == "dash":
                fnval = 4048  # DASH 格式
            elif format_type == "mp4":
                fnval = 1  # MP4 格式
            elif format_type == "flv":
                fnval = 0  # FLV 格式
            else:  # auto
                return await self.get_video_single_url(
                    bvid=bvid,
                    aid=aid,
                    cid=cid,
                    quality=quality,
                )

            # 获取播放地址
            url_data = await self._get_play_url(
                bvid=bvid,
                aid=aid,
                cid=cid,
                qn=quality,
                fnval=fnval
            )

            # 解析结果
            result = await self._parse_stream_data(url_data, quality, bvid, cid)
            return result

        except Exception as e:
            raise Exception(f"获取视频流失败: {e}")

    async def _parse_stream_data(
        self,
        url_data: Dict[str, Any],
        requested_quality: int,
        bvid: str,
        cid: int
    ) -> Dict[str, Any]:
        """解析流数据，统一返回格式"""

        actual_quality = url_data.get("quality", 0)
        quality_name = self.QUALITY_MAP.get(actual_quality, (str(actual_quality), "未知"))[0]
        quality_desc = self.QUALITY_MAP.get(actual_quality, (str(actual_quality), "未知"))[1]

        result: Dict[str, Any] = {
            "bvid": bvid,
            "cid": cid,
            "requested_quality": requested_quality,
            "actual_quality": actual_quality,
            "quality_name": quality_name,
            "quality_description": quality_desc,
            "format": "unknown",
            "has_audio": False,
            "has_video": False,
        }

        # 处理 DASH 格式（音视频分离）
        if "dash" in url_data:
            dash = url_data["dash"]
            videos = dash.get("video", [])
            audios = dash.get("audio", [])

            result["format"] = "dash"
            result["has_audio"] = len(audios) > 0
            result["has_video"] = len(videos) > 0

            # 处理视频流
            if videos:
                # 选择最佳视频流
                best_video = max(videos, key=lambda x: x.get("id", 0))

                video_streams = []
                for v in videos:
                    stream = {
                        "id": v.get("id"),
                        "base_url": v.get("baseUrl") or v.get("base_url"),
                        "backup_urls": v.get("backupUrl") or v.get("backup_url", []),
                        "bandwidth": v.get("bandwidth"),
                        "codec": v.get("codecs", "").split(".")[0] if v.get("codecs") else "",
                        "width": v.get("width"),
                        "height": v.get("height"),
                        "frame_rate": v.get("frame_rate"),
                    }
                    video_streams.append(stream)

                result["video_streams"] = video_streams
                result["video_url"] = best_video.get("baseUrl") or best_video.get("base_url")
                result["play_url"] = result["video_url"]
                result["video_quality"] = best_video.get("id")

            # 处理音频流
            if audios:
                # 选择最佳音频流（最高带宽）
                best_audio = max(audios, key=lambda x: x.get("bandwidth", 0))

                audio_streams = []
                for a in audios:
                    stream = {
                        "id": a.get("id"),
                        "base_url": a.get("baseUrl") or a.get("base_url"),
                        "backup_urls": a.get("backupUrl") or a.get("backup_url", []),
                        "bandwidth": a.get("bandwidth"),
                        "codec": a.get("codecs", "").split(".")[0] if a.get("codecs") else "",
                        "sample_rate": a.get("sample_rate"),
                    }
                    audio_streams.append(stream)

                result["audio_streams"] = audio_streams
                result["audio_url"] = best_audio.get("baseUrl") or best_audio.get("base_url")
                result["audio_quality"] = best_audio.get("id")

        # 处理 FLV/DURL 格式（音视频合并）
        elif "durl" in url_data:
            durl = url_data["durl"]
            result["format"] = "flv"
            result["has_audio"] = True
            result["has_video"] = True

            if durl:
                first = durl[0]
                result["play_url"] = first.get("url")
                result["backup_urls"] = list(first.get("backup_url") or [])
                result["segments"] = [d.get("url") for d in durl]
                result["size"] = first.get("size")
                result["length"] = first.get("length")

        return result

    async def get_1080p_stream(
        self,
        bvid: Optional[str] = None,
        cid: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        获取 1080P 视频流（音视频合并的 MP4 格式，最稳定）
        
        Returns:
            包含视频流信息的字典，格式为 flv（B站实际返回的是 FLV 容器但可以用 MP4 播放器播放）
        """
        return await self.get_video_stream(
            bvid=bvid,
            cid=cid,
            quality=80,  # 1080P
            format_type="flv"  # FLV 格式，音视频合并
        )

    async def get_dash_streams(
        self,
        bvid: Optional[str] = None,
        cid: Optional[int] = None,
        quality: int = 80,
    ) -> Dict[str, Any]:
        """
        获取 DASH 格式的音视频分离流
        
        Args:
            quality: 清晰度代码 (80=1080P, 64=720P, 32=480P, 16=360P)
            
        Returns:
            包含独立视频流和音频流的字典
        """
        return await self.get_video_stream(
            bvid=bvid,
            cid=cid,
            quality=quality,
            format_type="dash"
        )

    async def get_360p_stream(self, bvid: Optional[str] = None, cid: Optional[int] = None) -> Dict[str, Any]:
        """获取 360P 清晰度的视频流（DASH 格式，音视频分离）"""
        return await self.get_dash_streams(bvid=bvid, cid=cid, quality=16)

    async def get_720p_stream(self, bvid: Optional[str] = None, cid: Optional[int] = None) -> Dict[str, Any]:
        """获取 720P 清晰度的视频流（DASH 格式，音视频分离）"""
        return await self.get_dash_streams(bvid=bvid, cid=cid, quality=64)

    # ---------- 新增：获取视频弹幕 ----------

    async def get_video_danmaku(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        page_index: int = 0,
    ) -> Dict[str, Any]:
        """
        获取视频弹幕列表
        优先使用 bilibili_api 库，若不支持则回退到原始 protobuf API
        """
        try:
            if bvid:
                v = video.Video(bvid=bvid, credential=self.credential)
            elif aid:
                v = video.Video(aid=aid, credential=self.credential)
            else:
                raise ValueError("必须提供 bvid 或 aid")

            info = await v.get_info()
            pages = info.get("pages", [])
            if page_index >= len(pages):
                raise ValueError("分P索引超出范围")
            cid = pages[page_index]["cid"]

            # 尝试用 bilibili_api 获取弹幕
            danmaku_list = await self._get_danmaku_via_lib(v, page_index, cid)

            if danmaku_list is not None:
                return {
                    "bvid": bvid or info.get("bvid"),
                    "cid": cid,
                    "count": len(danmaku_list),
                    "danmakus": danmaku_list,
                }

            # 回退：通过 B站 XML 弹幕接口
            return await self._get_danmaku_via_xml(
                bvid=bvid or info.get("bvid"), cid=cid
            )

        except Exception as e:
            raise Exception(f"获取弹幕失败: {e}")

        # ================================================================
    #  新增：获取收藏夹与收藏视频
    # ================================================================

    async def get_favorite_folders(self, mid: Optional[int] = None) -> Dict[str, Any]:
        """获取用户的收藏夹列表。如果不传 mid，则获取当前登录用户的收藏夹"""
        if not mid:
            self._require_login()
            user_info = await self.get_user_info()
            mid = user_info.get("mid")

        params = {"up_mid": mid}
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/v3/fav/folder/created/list-all",
                params=params,
                headers=self._full_headers()
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    raise Exception(f"获取收藏夹失败: {data.get('message')}")
                
                folders = []
                for item in data.get("data", {}).get("list", []):
                    folders.append({
                        "id": item.get("id"),
                        "fid": item.get("fid"),
                        "mid": item.get("mid"),
                        "title": item.get("title"),
                        "media_count": item.get("media_count"),
                        "cover": item.get("cover"),
                        "attr": item.get("attr"), # 属性，可判断是否公开等
                    })
                return {"mid": mid, "folders": folders}

    async def get_favorite_videos(self, media_id: int, page: int = 1, page_size: int = 20) -> Dict[str, Any]:
        """获取指定收藏夹（media_id）内的视频列表"""
        params = {
            "media_id": media_id,
            "pn": page,
            "ps": page_size,
            "keyword": "",
            "order": "mtime",
            "type": 0,
            "tid": 0,
            "platform": "web"
        }
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/v3/fav/resource/list",
                params=params,
                headers=self._full_headers()
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    raise Exception(f"获取收藏视频失败: {data.get('message')}")

                info = data.get("data", {}).get("info", {})
                medias = data.get("data", {}).get("medias", [])
                videos = []
                if medias:
                    for item in medias:
                        upper = item.get("upper", {})
                        videos.append({
                            "id": item.get("id"), # 对应 aid
                            "bvid": item.get("bvid"),
                            "title": item.get("title"),
                            "cover": item.get("cover"),
                            "duration": item.get("duration"),
                            "pubtime": item.get("pubtime"),
                            "fav_time": item.get("fav_time"),
                            "author": upper.get("name"),
                            "author_mid": upper.get("mid"),
                            "play": item.get("cnt_info", {}).get("play"),
                            "danmaku": item.get("cnt_info", {}).get("danmaku"),
                        })
                return {
                    "media_id": media_id,
                    "title": info.get("title"),
                    "media_count": info.get("media_count"),
                    "has_more": data.get("data", {}).get("has_more"),
                    "page": page,
                    "videos": videos
                }

    # ================================================================
    #  新增：获取视频合集列表 (UGC Season)
    # ================================================================

    async def get_video_collection(self, bvid: Optional[str] = None, aid: Optional[int] = None) -> Dict[str, Any]:
        """获取视频所在的合集（UGC Season）列表信息"""
        try:
            if bvid:
                v = video.Video(bvid=bvid, credential=self.credential)
            elif aid:
                v = video.Video(aid=aid, credential=self.credential)
            else:
                raise ValueError("必须提供 bvid 或 aid")

            info = await v.get_info()
            ugc_season = info.get("ugc_season", {})

            if not ugc_season:
                return {"is_collection": False, "message": "该视频不属于任何合集"}

            sections_data = ugc_season.get("sections", [])
            sections = []
            for sec in sections_data:
                episodes = []
                for ep in sec.get("episodes", []):
                    arc = ep.get("arc", {})
                    stat = arc.get("stat", {})
                    episodes.append({
                        "bvid": ep.get("bvid"),
                        "aid": ep.get("aid"),
                        "cid": ep.get("cid"),
                        "title": ep.get("title"),
                        "cover": arc.get("pic"),
                        "duration": arc.get("duration"),
                        "pubdate": arc.get("pubdate"),
                        "play": stat.get("view"),
                        "danmaku": stat.get("danmaku"),
                        "reply": stat.get("reply"),
                    })
                sections.append({
                    "section_id": sec.get("id"),
                    "title": sec.get("title"),
                    "episodes": episodes
                })

            return {
                "is_collection": True,
                "season_id": ugc_season.get("id"),
                "season_title": ugc_season.get("title"),
                "cover": ugc_season.get("cover"),
                "ep_count": ugc_season.get("ep_count"),
                "sections": sections
            }
        except Exception as e:
            raise Exception(f"获取合集详情失败: {e}")

    # ================================================================
    #  新增：搜索番剧 (Bangumi)
    # ================================================================

    async def get_bangumi_detail(
        self,
        season_id: Optional[int] = None,
        media_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """获取番剧详情和剧集列表"""
        if not season_id and not media_id:
            raise ValueError("必须提供 season_id 或 media_id")

        params = {}
        if season_id:
            params["season_id"] = season_id
        elif media_id:
            params["media_id"] = media_id

        headers = dict(self._HEADERS)
        headers["Referer"] = "https://www.bilibili.com/bangumi/"
        ck = self._cookie_header()
        if ck:
            headers["Cookie"] = ck

        async with aiohttp.ClientSession() as s:
            # 先种 cookie
            try:
                async with s.get("https://www.bilibili.com/",
                                headers={"User-Agent": self._UA},
                                timeout=aiohttp.ClientTimeout(total=10)) as r0:
                    await r0.read()
            except Exception:
                pass

            async with s.get(
                "https://api.bilibili.com/pgc/view/web/season",
                params=params,
                headers=headers,
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取番剧详情失败: {data.get('message')}")

                result = data.get("result", {})
                episodes = []
                for ep in result.get("episodes", []):
                    cover = ep.get("cover", "")
                    if isinstance(cover, str) and cover.startswith("//"):
                        cover = "https:" + cover
                    episodes.append({
                        "ep_id": ep.get("id"),
                        "aid": ep.get("aid"),
                        "bvid": ep.get("bvid"),
                        "cid": ep.get("cid"),
                        "title": ep.get("title") or ep.get("share_copy"),
                        "long_title": ep.get("long_title"),
                        "cover": cover,
                        "duration": ep.get("duration"),  # 毫秒
                        "badge": ep.get("badge"),
                    })
                cover = result.get("cover", "")
                if isinstance(cover, str) and cover.startswith("//"):
                    cover = "https:" + cover

                return {
                    "season_id": result.get("season_id"),
                    "media_id": result.get("media_id"),
                    "title": result.get("title"),
                    "cover": cover,
                    "evaluate": result.get("evaluate"),  # 简介
                    "total_ep": result.get("total"),
                    "episodes": episodes,
                }


    # ================================================================
    #  新增：番剧播放地址
    # ================================================================
    async def get_bangumi_url(
        self,
        ep_id: Optional[int] = None,
        cid: Optional[int] = None,
        qn: Optional[int] = None,
    ) -> Dict[str, Any]:
        """获取番剧播放地址（必须提供 ep_id 或 cid）"""
        if not ep_id and not cid:
            raise ValueError("必须提供 ep_id 或 cid")

        params: Dict[str, Any] = {
            "fnval": 4048,   # DASH + 4K + HDR + Dolby
            "fnver": 0,
            "fourk": 1,
        }
        if ep_id:
            params["ep_id"] = ep_id
        if cid:
            params["cid"] = cid
        if qn:
            params["qn"] = qn

        headers = dict(self._HEADERS)
        headers["Referer"] = (
            f"https://www.bilibili.com/bangumi/play/ep{ep_id}"
            if ep_id else "https://www.bilibili.com/bangumi/"
        )
        ck = self._cookie_header()
        if ck:
            headers["Cookie"] = ck

        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/pgc/player/web/playurl",
                params=params,
                headers=headers,
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取番剧播放地址失败: {data.get('message')}")

                url_data = data.get("result", {}) or data.get("data", {})

                # 关键：识别试看/会员状态
                is_preview = bool(url_data.get("is_preview", 0))
                status = url_data.get("status")  # 2=需大会员, 13=付费
                vip_status = url_data.get("vip_status")
                vip_type = url_data.get("vip_type")

                result: Dict[str, Any] = {
                    "ep_id": ep_id,
                    "cid": cid,
                    "quality": url_data.get("quality"),
                    "accept_quality": url_data.get("accept_quality", []),
                    "accept_description": url_data.get("accept_description", []),
                    "is_preview": is_preview,
                    "status": status,
                    "vip_status": vip_status,
                    "vip_type": vip_type,
                    "has_paid": url_data.get("has_paid"),
                    "timelength": url_data.get("timelength"),  # 流的总时长(ms)
                }

                if is_preview:
                    if not self.sessdata:
                        result["preview_reason"] = "未登录，仅 6 分钟试看"
                    elif not vip_status:
                        result["preview_reason"] = "当前账号非大会员，仅 6 分钟试看"
                    else:
                        result["preview_reason"] = "该集需单独付费或地区受限"

                if "durl" in url_data and url_data["durl"]:
                    result["play_url"] = url_data["durl"][0].get("url")
                    result["backup_urls"] = [d.get("url") for d in url_data["durl"]]
                    result["format"] = "flv"
                elif "dash" in url_data:
                    dash = url_data["dash"]
                    vids = dash.get("video", [])
                    audios = dash.get("audio", [])
                    if vids:
                        if qn is not None:
                            target_vid = next((x for x in vids if x.get("id") == qn), None) \
                                        or max(vids, key=lambda x: x.get("id", 0))
                        else:
                            target_vid = max(vids, key=lambda x: x.get("id", 0))
                        result["play_url"] = target_vid.get("baseUrl") or target_vid.get("base_url")
                        result["quality_id"] = target_vid.get("id")
                        if audios:
                            target_audio = max(audios, key=lambda x: x.get("bandwidth", 0))
                            result["audio_url"] = target_audio.get("baseUrl") or target_audio.get("base_url")
                            result["format"] = "dash"
                        else:
                            result["format"] = "dash_video_only"

                return result

    async def search_bangumi(self, keyword, page=1, page_size=20):
        return await self._search_bangumi_fallback(keyword, page, page_size)

    async def search_movies(self, keyword: str, page: int = 1, page_size: int = 20) -> Dict[str, Any]:
        return await self._search_media_fallback(keyword, "media_ft", page, page_size)

    async def search_all(self, keyword: str, page: int = 1) -> Dict[str, Any]:
        async with aiohttp.ClientSession() as s:
            headers = {
                "User-Agent": self._UA,
                "Referer": "https://search.bilibili.com/all",
                "Origin": "https://search.bilibili.com",
            }
            ck = self._cookie_header()
            if ck:
                headers["Cookie"] = ck

            async with s.get(
                "https://api.bilibili.com/x/web-interface/search/all/v2",
                params={"keyword": keyword, "page": page},
                headers=headers,
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"综合搜索失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def search_suggest(self, term: str) -> Dict[str, Any]:
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://s.search.bilibili.com/main/suggest",
                params={"term": term},
                headers={"User-Agent": self._UA, "Referer": "https://search.bilibili.com/"},
            ) as resp:
                data = await resp.json(content_type=None)
                return {"term": term, "result": data.get("result", [])}

    async def _search_media_fallback(
        self,
        keyword: str,
        search_type: str,
        page: int,
        page_size: int,
    ) -> Dict[str, Any]:
        async with aiohttp.ClientSession() as s:
            headers = {
                "User-Agent": self._UA,
                "Referer": "https://search.bilibili.com/",
                "Origin": "https://search.bilibili.com",
                "Accept": "application/json, text/plain, */*",
            }
            ck = self._cookie_header()
            if ck:
                headers["Cookie"] = ck

            async with s.get(
                "https://api.bilibili.com/x/web-interface/search/type",
                params={
                    "keyword": keyword,
                    "search_type": search_type,
                    "page": page,
                    "page_size": page_size,
                },
                headers=headers,
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"搜索失败: {data.get('message', '未知错误')}")
                return {
                    "keyword": keyword,
                    "page": page,
                    "page_size": page_size,
                    "search_type": search_type,
                    "result": data.get("data", {}).get("result", []),
                    "raw": data.get("data", {}),
                }


    async def _search_bangumi_fallback(self, keyword: str, page: int, page_size: int) -> Dict[str, Any]:
        """先访问 B 站首页拿 buvid3 cookie，再请求搜索接口"""
        async with aiohttp.ClientSession() as s:
            # 1. 种 cookie
            try:
                async with s.get(
                    "https://www.bilibili.com/",
                    headers={"User-Agent": self._UA},
                    timeout=aiohttp.ClientTimeout(total=10),
                ) as r0:
                    await r0.read()
            except Exception:
                pass

            # 2. 准备请求头（带已有凭据 cookie）
            headers = {
                "User-Agent": self._UA,
                "Referer": "https://search.bilibili.com/",
                "Origin": "https://search.bilibili.com",
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "zh-CN,zh;q=0.9",
            }
            ck = self._cookie_header()
            if ck:
                headers["Cookie"] = ck

            params = {
                "keyword": keyword,
                "search_type": "media_bangumi",
                "page": page,
                "page_size": page_size,
            }

            async with s.get(
                "https://api.bilibili.com/x/web-interface/search/type",
                params=params,
                headers=headers,
            ) as resp:
                text = await resp.text()
                try:
                    import json as _json
                    data = _json.loads(text)
                except Exception:
                    raise Exception(
                        f"番剧搜索失败: HTTP {resp.status}, 响应非 JSON（被风控）。前200字: {text[:200]}"
                    )

                if data.get("code") != 0:
                    raise Exception(f"番剧搜索失败: {data.get('message', '未知')}")

                return self._parse_bangumi_result(
                    keyword, page, page_size, data.get("data", {})
                )


    @staticmethod
    def _parse_bangumi_result(keyword: str, page: int, page_size: int,
                            result: Dict[str, Any]) -> Dict[str, Any]:
        """统一解析番剧搜索结果"""
        bangumis = []
        result_list = result.get("result", []) if isinstance(result, dict) else []
        if not isinstance(result_list, list):
            result_list = []

        for item in result_list:
            if not isinstance(item, dict):
                continue
            cover = item.get("cover", "")
            if isinstance(cover, str) and cover.startswith("//"):
                cover = "https:" + cover

            title = item.get("title", "")
            if isinstance(title, str):
                title = title.replace('<em class="keyword">', "").replace("</em>", "")

            score = 0
            ms = item.get("media_score")
            if isinstance(ms, dict):
                score = ms.get("score", 0)

            bangumis.append({
                "season_id": item.get("season_id"),
                "media_id": item.get("media_id"),
                "title": title,
                "cover": cover,
                "areas": item.get("areas", ""),
                "styles": item.get("styles", ""),
                "cv": item.get("cv", ""),
                "desc": item.get("desc", ""),
                "ep_size": item.get("ep_size"),
                "is_finish": item.get("is_finish"),
                "pubtime": item.get("pubtime"),
                "score": score,
                "url": item.get("goto_url", "") or item.get("url", ""),
            })

        return {
            "keyword": keyword,
            "page": page,
            "page_size": result.get("pagesize", page_size) if isinstance(result, dict) else page_size,
            "total": result.get("numResults", 0) if isinstance(result, dict) else 0,
            "bangumis": bangumis,
        }

    async def _get_danmaku_via_lib(self, v, page_index: int, cid: int):
        """通过 bilibili_api 获取弹幕，返回列表或 None（表示不支持）"""
        try:
            from bilibili_api import danmaku as danmaku_mod

            # bilibili_api >= 16 使用 get_danmakus
            if hasattr(v, "get_danmakus"):
                dms = await v.get_danmakus(page_index=page_index)
                result = []
                for dm in dms:
                    result.append({
                        "id": getattr(dm, "id", None) or getattr(dm, "id_", None),
                        "text": getattr(dm, "text", ""),
                        "time": getattr(dm, "dm_time", None) or getattr(dm, "progress", None),
                        "send_time": getattr(dm, "send_time", None) or getattr(dm, "ctime", None),
                        "mode": getattr(dm, "mode", 1),
                        "font_size": getattr(dm, "font_size", 25),
                        "color": self._dm_color_hex(getattr(dm, "color", 0xFFFFFF)),
                        "mid_hash": getattr(dm, "crc32_id", None) or getattr(dm, "mid_hash", None),
                    })
                return result
        except (ImportError, AttributeError, TypeError):
            pass

        # bilibili_api 旧版 get_danmaku
        try:
            if hasattr(v, "get_danmaku"):
                dms = await v.get_danmaku(cid=cid)
                if isinstance(dms, list):
                    result = []
                    for dm in dms:
                        if isinstance(dm, dict):
                            result.append({
                                "id": dm.get("id"),
                                "text": dm.get("text", ""),
                                "time": dm.get("progress", 0) / 1000 if dm.get("progress") else 0,
                                "mode": dm.get("mode", 1),
                                "font_size": dm.get("fontsize", 25),
                                "color": self._dm_color_hex(dm.get("color", 0xFFFFFF)),
                            })
                        else:
                            result.append({
                                "text": str(dm),
                                "time": 0,
                            })
                    return result
        except (AttributeError, TypeError):
            pass

        return None  # 库不支持，回退

    async def _get_danmaku_via_xml(self, bvid: str, cid: int) -> Dict[str, Any]:
        """通过 B站 XML 弹幕接口获取弹幕（最通用的方式）"""
        import xml.etree.ElementTree as ET

        url = f"https://comment.bilibili.com/{cid}.xml"
        headers = dict(self._HEADERS)
        headers["Accept-Encoding"] = "gzip, deflate"
        ck = self._cookie_header()
        if ck:
            headers["Cookie"] = ck

        async with aiohttp.ClientSession() as s:
            async with s.get(url, headers=headers) as resp:
                if resp.status != 200:
                    raise Exception(f"弹幕接口返回 HTTP {resp.status}")
                raw = await resp.read()

        # B 站返回的 XML 可能是 gzip 压缩的
        try:
            import gzip
            xml_text = gzip.decompress(raw).decode("utf-8")
        except Exception:
            xml_text = raw.decode("utf-8")

        root = ET.fromstring(xml_text)
        danmakus = []
        for d in root.iter("d"):
            text = d.text or ""
            p = d.get("p", "")
            parts = p.split(",")
            # p 格式：出现时间,模式,字号,颜色,发送时间,弹幕池,发送者hash,弹幕ID
            try:
                dm_time = float(parts[0]) if len(parts) > 0 else 0
                mode = int(parts[1]) if len(parts) > 1 else 1
                font_size = int(parts[2]) if len(parts) > 2 else 25
                color_int = int(parts[3]) if len(parts) > 3 else 0xFFFFFF
                send_time = int(parts[4]) if len(parts) > 4 else 0
                pool = int(parts[5]) if len(parts) > 5 else 0
                mid_hash = parts[6] if len(parts) > 6 else ""
                dm_id = parts[7] if len(parts) > 7 else ""
            except (ValueError, IndexError):
                dm_time, mode, font_size, color_int = 0, 1, 25, 0xFFFFFF
                send_time, pool, mid_hash, dm_id = 0, 0, "", ""

            danmakus.append({
                "id": dm_id,
                "text": text,
                "time": dm_time,
                "send_time": send_time,
                "mode": mode,
                "font_size": font_size,
                "color": self._dm_color_hex(color_int),
                "pool": pool,
                "mid_hash": mid_hash,
            })

        return {
            "bvid": bvid,
            "cid": cid,
            "count": len(danmakus),
            "danmakus": danmakus,
        }

    @staticmethod
    def _dm_color_hex(color_int) -> str:
        """将弹幕颜色整数转换为 #RRGGBB"""
        try:
            c = int(color_int)
            return "#{:06x}".format(c & 0xFFFFFF)
        except (ValueError, TypeError):
            return "#ffffff"

    # ---------- 新增：获取相关推荐视频 ----------

    async def get_related_videos(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
    ) -> Dict[str, Any]:
        """获取视频下方的相关推荐视频列表"""
        try:
            if bvid:
                v = video.Video(bvid=bvid, credential=self.credential)
            elif aid:
                v = video.Video(aid=aid, credential=self.credential)
            else:
                raise ValueError("必须提供 bvid 或 aid")

            # 尝试 bilibili_api 的 get_related 方法
            related = await self._get_related_via_lib(v)
            if related is not None:
                return {
                    "bvid": bvid,
                    "count": len(related),
                    "videos": related,
                }

            # 回退到直接调用 B 站 API
            real_aid = aid
            if not real_aid and bvid:
                info = await v.get_info()
                real_aid = info.get("aid")

            return await self._get_related_via_api(bvid=bvid, aid=real_aid)

        except Exception as e:
            raise Exception(f"获取相关推荐失败: {e}")

    async def get_video_relation(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if bvid:
            params["bvid"] = bvid
        if aid:
            params["aid"] = aid
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/archive/relation",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取视频关系失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def get_reply_list(
        self,
        oid: int,
        page: int = 1,
        sort: int = 2,
        reply_type: int = 1,
    ) -> Dict[str, Any]:
        params = {"oid": oid, "pn": page, "type": reply_type, "sort": sort}
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/v2/reply",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    # 新接口兜底
                    async with s.get(
                        "https://api.bilibili.com/x/v2/reply/main",
                        params={"oid": oid, "next": page, "type": reply_type, "mode": sort},
                        headers=self._full_headers(),
                    ) as resp2:
                        data2 = await resp2.json(content_type=None)
                        if data2.get("code") != 0:
                            raise Exception(f"获取评论失败: {data2.get('message', '未知错误')}")
                        return data2.get("data", {})
                return data.get("data", {})

    async def get_reply_replies(
        self,
        oid: int,
        root: int,
        page: int = 1,
        reply_type: int = 1,
    ) -> Dict[str, Any]:
        params = {"oid": oid, "pn": page, "type": reply_type, "root": root}
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/v2/reply/reply",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取评论回复失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def like_reply(
        self,
        oid: int,
        rpid: int,
        action: int = 1,
        reply_type: int = 1,
    ) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "oid": oid,
            "rpid": rpid,
            "action": action,
            "type": reply_type,
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/v2/reply/action",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"评论点赞失败: {data.get('message', '未知错误')}")
                return data

    async def add_reply(
        self,
        oid: int,
        message: str,
        root: Optional[int] = None,
        parent: Optional[int] = None,
        reply_type: int = 1,
    ) -> Dict[str, Any]:
        self._require_login()
        payload: Dict[str, Any] = {
            "oid": oid,
            "type": reply_type,
            "message": message,
            "plat": 1,
            "csrf": self._csrf_token(),
        }
        if root is not None:
            payload["root"] = root
        if parent is not None:
            payload["parent"] = parent
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/v2/reply/add",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"发表评论失败: {data.get('message', '未知错误')}")
                return data

    async def get_history(self, cursor: Optional[Dict[str, Any]] = None, ps: int = 20) -> Dict[str, Any]:
        self._require_login()
        params: Dict[str, Any] = {"ps": ps}
        if cursor:
            for key in ["max", "view_at", "business"]:
                if key in cursor and cursor[key] is not None:
                    params[key] = cursor[key]
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/history/cursor",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取历史记录失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def get_video_has_like(
        self,
        aid: Optional[int] = None,
        bvid: Optional[str] = None,
    ) -> Dict[str, Any]:
        self._require_login()
        params: Dict[str, Any] = {}
        if aid:
            params["aid"] = aid
        if bvid:
            params["bvid"] = bvid
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/archive/has/like",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取点赞状态失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def get_video_coins(
        self,
        aid: Optional[int] = None,
        bvid: Optional[str] = None,
    ) -> Dict[str, Any]:
        self._require_login()
        params: Dict[str, Any] = {}
        if aid:
            params["aid"] = aid
        if bvid:
            params["bvid"] = bvid
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/archive/coins",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取投币状态失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def report_playback_start(
        self,
        aid: int,
        cid: int,
        bvid: str,
        played_time: int = 1,
    ) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "aid": aid,
            "cid": cid,
            "bvid": bvid,
            "played_time": played_time,
            "play_type": 1,
            "realtime": played_time,
            "start_ts": 0,
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/click-interface/web/heartbeat",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"播放心跳上报失败: {data.get('message', '未知错误')}")
                return data

    async def get_favorite_folder_info(self, media_id: int) -> Dict[str, Any]:
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/v3/fav/folder/info",
                params={"media_id": media_id},
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"获取收藏夹信息失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def create_favorite_folder(
        self,
        title: str,
        intro: str = "",
        privacy: int = 0,
    ) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "title": title,
            "intro": intro,
            "privacy": privacy,
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/v3/fav/folder/add",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"创建收藏夹失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def delete_favorite_folders(self, media_ids: List[int]) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "media_ids": ",".join(str(x) for x in media_ids),
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/v3/fav/folder/del",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"删除收藏夹失败: {data.get('message', '未知错误')}")
                return data

    async def update_favorite_resource(
        self,
        rid: int,
        add_media_ids: Optional[List[int]] = None,
        del_media_ids: Optional[List[int]] = None,
        resource_type: int = 2,
    ) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "rid": rid,
            "type": resource_type,
            "add_media_ids": ",".join(str(x) for x in (add_media_ids or [])),
            "del_media_ids": ",".join(str(x) for x in (del_media_ids or [])),
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/v3/fav/resource/batch-deal",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"更新收藏夹内容失败: {data.get('message', '未知错误')}")
                return data

    async def is_video_favoured(
        self,
        aid: Optional[int] = None,
        bvid: Optional[str] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if aid:
            params["aid"] = aid
        if bvid:
            params["bvid"] = bvid
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/v2/fav/video/favoured",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"检查收藏状态失败: {data.get('message', '未知错误')}")
                return data.get("data", {})

    async def like_video(self, aid: int, like: int = 1) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "aid": aid,
            "like": like,
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/web-interface/archive/like",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"点赞操作失败: {data.get('message', '未知错误')}")
                return data

    async def triple_video(self, aid: int, bvid: str) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "aid": aid,
            "bvid": bvid,
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/web-interface/archive/like/triple",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"三连失败: {data.get('message', '未知错误')}")
                return data

    async def send_coin(self, aid: int, multiply: int = 1, and_like: int = 0) -> Dict[str, Any]:
        self._require_login()
        payload = {
            "aid": aid,
            "multiply": multiply,
            "select_like": and_like,
            "csrf": self._csrf_token(),
        }
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/web-interface/coin/add",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"投币失败: {data.get('message', '未知错误')}")
                return data

    async def follow_user(self, mid: int, action: int = 1) -> Dict[str, Any]:
        self._require_login()
        payload = {"fid": mid, "act": action, "re_src": 11, "csrf": self._csrf_token()}
        async with aiohttp.ClientSession() as s:
            async with s.post(
                "https://api.bilibili.com/x/relation/modify",
                data=payload,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json(content_type=None)
                if data.get("code") != 0:
                    raise Exception(f"关注操作失败: {data.get('message', '未知错误')}")
                return data

    async def _get_related_via_lib(self, v) -> Optional[List[Dict[str, Any]]]:
        """通过 bilibili_api 获取相关视频"""
        try:
            if hasattr(v, "get_related"):
                items = await v.get_related()
                if isinstance(items, list):
                    return self._parse_related_list(items)
        except (AttributeError, TypeError):
            pass
        return None

    async def _get_related_via_api(
        self, bvid: Optional[str] = None, aid: Optional[int] = None
    ) -> Dict[str, Any]:
        """直接调用 B 站相关推荐 API"""
        params: Dict[str, Any] = {}
        if bvid:
            params["bvid"] = bvid
        if aid:
            params["aid"] = aid

        headers = dict(self._HEADERS)
        ck = self._cookie_header()
        if ck:
            headers["Cookie"] = ck

        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/archive/related",
                params=params,
                headers=headers,
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    raise Exception(f"相关推荐API错误: {data.get('message', '未知')}")

                items = data.get("data", [])
                if not isinstance(items, list):
                    items = []

                videos = self._parse_related_list(items)
                return {
                    "bvid": bvid,
                    "count": len(videos),
                    "videos": videos,
                }

    @staticmethod
    def _parse_related_list(items: list) -> List[Dict[str, Any]]:
        """统一解析相关视频列表"""
        videos = []
        for item in items:
            if not isinstance(item, dict):
                continue

            owner = item.get("owner", {})
            stat = item.get("stat", {})
            pic = item.get("pic", "")
            if isinstance(pic, str) and pic.startswith("//"):
                pic = "https:" + pic

            videos.append({
                "bvid": item.get("bvid"),
                "aid": item.get("aid"),
                "title": item.get("title"),
                "cover": pic,
                "duration": item.get("duration"),
                "author": owner.get("name") if isinstance(owner, dict) else None,
                "author_mid": owner.get("mid") if isinstance(owner, dict) else None,
                "author_face": owner.get("face") if isinstance(owner, dict) else None,
                "play": stat.get("view") if isinstance(stat, dict) else None,
                "danmaku": stat.get("danmaku") if isinstance(stat, dict) else None,
                "like": stat.get("like") if isinstance(stat, dict) else None,
                "pubdate": item.get("pubdate"),
                "description": item.get("desc"),
                "tname": item.get("tname"),
            })
        return videos

    # ---------- 需要登录的接口 ----------

    async def get_user_info(self) -> Dict[str, Any]:
        self._require_login()
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/nav",
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    raise PermissionError(
                        f"凭据无效或已过期: {data.get('message', '未知错误')}"
                    )
                d = data["data"]
                return {
                    "is_login": d.get("isLogin", False),
                    "mid": d.get("mid"),
                    "uname": d.get("uname"),
                    "face": d.get("face"),
                    "level": d.get("level_info", {}).get("current_level"),
                    "vip_type": d.get("vipType"),
                    "vip_status": d.get("vipStatus"),
                }

    async def get_recommend_videos(self, fresh_idx=1, ps=20):
        self._require_login()
        params = {
            "fresh_type": 4, "ps": min(ps, 30),
            "fresh_idx": fresh_idx, "fresh_idx_1h": fresh_idx,
            "brush": fresh_idx, "homepage_ver": 1, "feed_version": "V8",
        }
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/web-interface/index/top/feed/rcmd",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    raise Exception(f"获取推荐失败: {data.get('message')}")
                videos = []
                for item in data.get("data", {}).get("item", []):
                    if item.get("business_info") or item.get("ad_info"):
                        continue
                    if not item.get("bvid"):
                        continue
                    owner = item.get("owner", {})
                    stat = item.get("stat", {})
                    rcmd = item.get("rcmd_reason")
                    rcmd_text = (rcmd.get("content", "") if isinstance(rcmd, dict)
                                 else (rcmd if isinstance(rcmd, str) else ""))
                    videos.append({
                        "bvid": item.get("bvid"),
                        "aid": item.get("id"),
                        "title": item.get("title"),
                        "author": owner.get("name") if isinstance(owner, dict) else None,
                        "author_mid": owner.get("mid") if isinstance(owner, dict) else None,
                        "cover": item.get("pic"),
                        "duration": item.get("duration"),
                        "play": stat.get("view") if isinstance(stat, dict) else None,
                        "danmaku": stat.get("danmaku") if isinstance(stat, dict) else None,
                        "like": stat.get("like") if isinstance(stat, dict) else None,
                        "pubdate": item.get("pubdate"),
                        "rcmd_reason": rcmd_text,
                    })
                return videos

    async def get_following_feed(self, page=1, offset="", ps=20):
        self._require_login()
        params = {"timezone_offset": -480, "type": "video", "page": page}
        if offset:
            params["offset"] = offset
        async with aiohttp.ClientSession() as s:
            async with s.get(
                "https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all",
                params=params,
                headers=self._full_headers(),
            ) as resp:
                data = await resp.json()
                if data.get("code") != 0:
                    raise Exception(f"获取动态失败: {data.get('message')}")
                feed = data.get("data", {})
                has_more = feed.get("has_more", False)
                next_offset = feed.get("offset", "")
                videos = []
                for card in feed.get("items", []):
                    modules = card.get("modules", {})
                    author_mod = modules.get("module_author", {})
                    dyn_main = modules.get("module_dynamic", {})
                    major = dyn_main.get("major", {})
                    archive = major.get("archive") if major else None
                    if not archive:
                        continue
                    arch_stat = archive.get("stat", {})
                    videos.append({
                        "bvid": archive.get("bvid"),
                        "aid": archive.get("aid"),
                        "title": archive.get("title"),
                        "cover": archive.get("cover"),
                        "duration_text": archive.get("duration_text"),
                        "author": author_mod.get("name"),
                        "author_mid": author_mod.get("mid"),
                        "pubdate": author_mod.get("pub_ts"),
                        "play": arch_stat.get("play"),
                        "danmaku": arch_stat.get("danmaku"),
                    })
                return {"has_more": has_more, "offset": next_offset, "videos": videos}


# ================================================================
#  全局实例 & 便捷函数
# ================================================================

_client: Optional[BiliClient] = None


def get_client() -> BiliClient:
    global _client
    if _client is None:
        _client = BiliClient()
    return _client


def init_client(sessdata="", bili_jct="", buvid3="") -> BiliClient:
    global _client
    _client = BiliClient(sessdata, bili_jct, buvid3)
    return _client


def _client_from_creds(creds: Dict[str, str]) -> BiliClient:
    return BiliClient(
        sessdata=creds.get("sessdata", ""),
        bili_jct=creds.get("bili_jct", ""),
        buvid3=creds.get("buvid3", ""),
        dedeuserid=creds.get("dedeuserid", ""),
    )


async def get_hot_videos(limit=20):
    return await get_client().get_hot_videos(limit)


async def search_videos(keyword, page=1):
    return await get_client().search_videos(keyword, page)


async def get_video_detail(bvid=None, aid=None):
    return await get_client().get_video_detail(bvid, aid)


async def get_video_url(bvid=None, aid=None, page_index=0, force_quality=None):
    return await get_client().get_video_url(bvid, aid, page_index, force_quality)


async def proxy_video_stream(url: str):
    headers = {
        "Referer": "https://www.bilibili.com",
        "User-Agent": BiliClient._UA,
    }
    async with aiohttp.ClientSession() as session:
        async with session.get(url, headers=headers) as resp:
            return resp


# ================================================================
#  二维码登录（无状态）
# ================================================================

async def login_generate_qrcode() -> Dict[str, Any]:
    headers = {
        "User-Agent": BiliClient._UA,
        "Referer": "https://passport.bilibili.com",
    }
    async with aiohttp.ClientSession() as s:
        async with s.get(
            "https://passport.bilibili.com/x/passport-login/web/qrcode/generate",
            headers=headers,
        ) as resp:
            data = await resp.json()
            if data.get("code") != 0:
                raise Exception(f"生成二维码失败: {data.get('message')}")

            qr_url = data["data"]["url"]
            qrcode_key = data["data"]["qrcode_key"]

            result: Dict[str, Any] = {
                "url": qr_url,
                "qrcode_key": qrcode_key,
                "qrcode_base64": None,
            }

            try:
                import qrcode as _qr
                import io, base64

                qr = _qr.QRCode(version=1, box_size=8, border=4)
                qr.add_data(qr_url)
                qr.make(fit=True)
                img = qr.make_image(fill_color="black", back_color="white")
                buf = io.BytesIO()
                img.save(buf, format="PNG")
                buf.seek(0)
                result["qrcode_base64"] = (
                    "data:image/png;base64," + base64.b64encode(buf.read()).decode()
                )
            except ImportError:
                pass

            return result


async def login_poll_qrcode(qrcode_key: str) -> Dict[str, Any]:
    headers = {
        "User-Agent": BiliClient._UA,
        "Referer": "https://passport.bilibili.com",
    }
    status_map = {86101: "waiting", 86090: "scanned", 86038: "expired", 0: "success"}
    msg_map = {
        86101: "等待扫码",
        86090: "已扫码，请在手机上确认",
        86038: "二维码已过期，请重新生成",
        0: "登录成功",
    }

    async with aiohttp.ClientSession() as s:
        async with s.get(
            "https://passport.bilibili.com/x/passport-login/web/qrcode/poll",
            params={"qrcode_key": qrcode_key},
            headers=headers,
        ) as resp:
            data = await resp.json(content_type=None)
            poll = data.get("data", {})
            code = poll.get("code")

            result: Dict[str, Any] = {
                "status": status_map.get(code, "unknown"),
                "code": code,
                "message": msg_map.get(code, poll.get("message", "未知状态")),
            }

            if code == 0:
                url_str = poll.get("url", "")

                raw_params = {}
                if "?" in url_str:
                    query_str = url_str.split("?", 1)[1]
                    for part in query_str.split("&"):
                        if "=" in part:
                            k, v = part.split("=", 1)
                            raw_params[k] = v

                result["credentials"] = {
                    "sessdata":      raw_params.get("SESSDATA", ""),
                    "bili_jct":      raw_params.get("bili_jct", ""),
                    "dedeuserid":    raw_params.get("DedeUserID", ""),
                    "refresh_token": poll.get("refresh_token", ""),
                }

            return result


# ================================================================
#  FastAPI 路由
# ================================================================

router = APIRouter()


# ==================== 登录 ====================

@router.get("/bili/login/qrcode/generate")
async def api_login_qrcode_generate():
    try:
        result = await login_generate_qrcode()
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/login/qrcode/poll")
async def api_login_qrcode_poll(qrcode_key: str):
    try:
        if not qrcode_key:
            return JSONResponse(
                content={"code": 0, "error": "qrcode_key 不能为空"}, status_code=400
            )
        result = await login_poll_qrcode(qrcode_key)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 用户信息 ====================

@router.post("/bili/user/info")
async def api_user_info(request: Request):
    try:
        creds = await request.json()
        if not creds.get("sessdata"):
            return JSONResponse(
                content={"code": 0, "error": "sessdata 不能为空"}, status_code=400
            )
        client = _client_from_creds(creds)
        result = await client.get_user_info()
        return JSONResponse(content={"code": 1, "data": result})
    except PermissionError as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=401)
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/user/card/{mid}")
async def api_user_card(mid: int):
    try:
        result = await get_client().get_user_card(mid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/user/stat/{mid}")
async def api_user_stat(mid: int):
    try:
        result = await get_client().get_user_stat(mid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/user/profile/{mid}")
async def api_user_profile(mid: int):
    try:
        result = await get_client().get_user_profile(mid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 个性化推荐 ====================

@router.post("/bili/recommend")
async def api_recommend(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(
                content={"code": 0, "error": "sessdata 不能为空，请先登录"},
                status_code=400,
            )
        client = _client_from_creds(req)
        videos = await client.get_recommend_videos(
            fresh_idx=req.get("fresh_idx", 1),
            ps=req.get("ps", 20),
        )
        return JSONResponse(
            content={
                "code": 1,
                "data": {
                    "count": len(videos),
                    "fresh_idx": req.get("fresh_idx", 1),
                    "videos": videos,
                },
            }
        )
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 关注动态 ====================

@router.post("/bili/feed/following")
async def api_following_feed(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(
                content={"code": 0, "error": "sessdata 不能为空，请先登录"},
                status_code=400,
            )
        client = _client_from_creds(req)
        result = await client.get_following_feed(
            page=req.get("page", 1),
            offset=req.get("offset", ""),
            ps=req.get("ps", 20),
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 搜索（支持视频和UP主） ====================
@router.post("/bili/search")
async def bili_search(request: Request):
    try:
        request_data = await request.json()
        keyword = request_data.get("keyword", "")
        page = request_data.get("page", 1)
        search_type = request_data.get("type", "video") # 支持 video, user, bangumi

        if not keyword:
            return JSONResponse(
                content={"code": 0, "error": "keyword 不能为空"}, status_code=400
            )
        if page < 1:
            return JSONResponse(
                content={"code": 0, "error": "page 必须大于 0"}, status_code=400
            )

        client = get_client()

        if search_type == "user":
            result = await client.search_users(keyword=keyword, page=page)
        elif search_type == "bangumi":
            result = await client.search_bangumi(keyword=keyword, page=page)
        elif search_type == "movie":
            result = await client.search_movies(keyword=keyword, page=page)
        elif search_type == "all":
            result = await client.search_all(keyword=keyword, page=page)
        else:
            result = await client.search_videos(keyword=keyword, page=page)

        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse(
            content={"code": 0, "error": str(e)}, status_code=500
        )


@router.get("/bili/search/suggest")
async def api_search_suggest(term: str):
    try:
        result = await get_client().search_suggest(term)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)

@router.post("/bili/bangumi/detail")
async def api_bangumi_detail(request: Request):
    try:
        req = await request.json()
        season_id = req.get("season_id")
        media_id = req.get("media_id")
        if not season_id and not media_id:
            return JSONResponse(content={"code": 0, "error": "必须提供 season_id 或 media_id"}, status_code=400)

        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        result = await client.get_bangumi_detail(
            season_id=int(season_id) if season_id else None,
            media_id=int(media_id) if media_id else None,
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/bangumi/url")
async def api_bangumi_url(request: Request):
    try:
        req = await request.json()
        ep_id = req.get("ep_id")
        cid = req.get("cid")
        if not ep_id and not cid:
            return JSONResponse(content={"code": 0, "error": "必须提供 ep_id 或 cid"}, status_code=400)

        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        result = await client.get_bangumi_url(
            ep_id=int(ep_id) if ep_id else None,
            cid=int(cid) if cid else None,
            qn=req.get("qn"),
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)

# ==================== UP主主页视频 ====================

@router.post("/bili/up/videos")
async def api_up_videos(request: Request):
    try:
        req = await request.json()
        mid = req.get("mid")
        if not mid:
            return JSONResponse(content={"code": 0, "error": "mid 不能为空"}, status_code=400)

        client = _client_from_creds(req) if req.get("sessdata") else get_client()

        result = await client.get_up_videos(
            mid=int(mid),
            page=req.get("page", 1),
            page_size=req.get("page_size", 30),
            keyword=req.get("keyword", "")
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 公开接口 ====================

@router.get("/bili/hot")
async def bili_hot(limit: int = 20):
    try:
        result = await get_hot_videos(limit=limit)
        return JSONResponse(content={"code": 1, "data": {"count": len(result), "videos": result}})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/video/detail/{bvid}")
async def bili_video_detail(bvid: str):
    try:
        result = await get_video_detail(bvid=bvid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/video/relation/{bvid}")
async def api_video_relation_get(bvid: str):
    try:
        result = await get_client().get_video_relation(bvid=bvid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 新增：视频流接口（支持指定清晰度和格式） ====================

@router.get("/bili/video/single/{bvid}")
async def api_video_single_get(
    bvid: str,
    cid: Optional[int] = None,
    page_index: int = 0,
    quality: Optional[int] = None,
):
    """
    优先获取单文件直链。
    对前端播放器、下载代理最友好，只有单文件拿不到时才会回退到 DASH。
    """
    try:
        client = get_client()
        result = await client.get_video_single_url(
            bvid=bvid,
            cid=cid,
            page_index=page_index,
            quality=quality,
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)

@router.get("/bili/video/stream/{bvid}")
async def api_video_stream_get(
    bvid: str,
    cid: Optional[int] = None,
    quality: int = 80,
    format_type: str = "auto"
):
    """
    GET 获取视频流
    - bvid: 视频BV号
    - cid: 分P CID（可选）
    - quality: 清晰度代码 (80=1080P, 64=720P, 32=480P, 16=360P)
    - format_type: 格式类型 (auto/dash/mp4/flv)
    """
    try:
        client = get_client()
        result = await client.get_video_stream(
            bvid=bvid,
            cid=cid,
            quality=quality,
            format_type=format_type
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/video/stream")
async def api_video_stream_post(request: Request):
    """
    POST 获取视频流（支持传凭据获取高码率视频）
    Body: {
        "bvid": "...",
        "cid": 123,
        "quality": 80,
        "format_type": "auto",
        "sessdata": "..."
    }
    """
    try:
        req = await request.json()
        bvid = req.get("bvid")
        cid = req.get("cid")
        quality = req.get("quality", 80)
        format_type = req.get("format_type", "auto")

        if not bvid and not cid:
            return JSONResponse(
                content={"code": 0, "error": "必须提供 bvid 或 cid"}, status_code=400
            )

        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        result = await client.get_video_stream(
            bvid=bvid,
            cid=cid,
            quality=quality,
            format_type=format_type
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/video/qualities/{bvid}")
async def api_video_qualities(bvid: str, cid: Optional[int] = None):
    """
    获取视频所有可用清晰度
    - bvid: 视频BV号
    - cid: 分P CID（可选）
    """
    try:
        client = get_client()

        # 如果没有提供 cid，获取视频的第一个分P
        if cid is None:
            v = video.Video(bvid=bvid, credential=client.credential)
            info = await v.get_info()
            pages = info.get("pages", [])
            if not pages:
                return JSONResponse(content={"code": 0, "error": "视频没有分P信息"}, status_code=400)
            cid = pages[0]["cid"]

        qualities = await client._get_all_qualities(bvid=bvid, cid=cid)

        # 转换为更易读的格式
        quality_list = []
        for qid, desc in zip(
            qualities.get('accept_quality', []),
            qualities.get('accept_description', [])
        ):
            quality_info = client.QUALITY_MAP.get(qid, (str(qid), desc))
            quality_list.append({
                "quality": qid,
                "name": quality_info[0],
                "description": desc or quality_info[1]
            })

        return JSONResponse(content={
            "code": 1,
            "data": {
                "bvid": bvid,
                "cid": cid,
                "qualities": quality_list
            }
        })
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/video/comments/{oid}")
async def api_video_comments_get(oid: int, page: int = 1, sort: int = 2):
    try:
        result = await get_client().get_reply_list(oid=oid, page=page, sort=sort)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/video/comments/{oid}/replies/{root}")
async def api_video_comment_replies_get(oid: int, root: int, page: int = 1):
    try:
        result = await get_client().get_reply_replies(oid=oid, root=root, page=page)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/video/comment/like")
async def api_video_comment_like(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"}, status_code=400)
        client = _client_from_creds(req)
        result = await client.like_reply(
            oid=int(req.get("oid", 0)),
            rpid=int(req.get("rpid", 0)),
            action=int(req.get("action", 1)),
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/video/comment/add")
async def api_video_comment_add(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"}, status_code=400)
        if not req.get("oid") or not req.get("message"):
            return JSONResponse(content={"code": 0, "error": "oid 和 message 不能为空"}, status_code=400)
        client = _client_from_creds(req)
        result = await client.add_reply(
            oid=int(req["oid"]),
            message=req["message"],
            root=int(req["root"]) if req.get("root") is not None else None,
            parent=int(req["parent"]) if req.get("parent") is not None else None,
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/video/url")
async def api_video_url_post(request: Request):
    try:
        request_data = await request.json()
        bvid = request_data.get("bvid")
        aid = request_data.get("aid")
        page_index = request_data.get("page_index", 0)
        force_quality = request_data.get("force_quality")

        client = _client_from_creds(request_data) if request_data.get("sessdata") else get_client()
        result = await client.get_video_url(bvid=bvid, aid=aid, page_index=page_index, force_quality=force_quality)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/video/url/{bvid}")
async def bili_video_url_get(bvid: str, page_index: int = 0, force_quality: Optional[int] = None):
    try:
        result = await get_video_url(bvid=bvid, page_index=page_index, force_quality=force_quality)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 新增：视频弹幕 ====================

@router.get("/bili/video/danmaku/{bvid}")
async def api_video_danmaku_get(bvid: str, page_index: int = 0):
    """
    GET 获取弹幕
    - bvid: 视频BV号
    - page_index: 分P索引（默认0）
    返回弹幕列表，每条包含 text, time(秒), color, mode 等
    """
    try:
        client = get_client()
        result = await client.get_video_danmaku(bvid=bvid, page_index=page_index)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/video/danmaku")
async def api_video_danmaku_post(request: Request):
    """
    POST 获取弹幕（支持传凭据获取更多弹幕）
    Body: { "bvid": "...", "aid": 123, "page_index": 0, "sessdata": "..." }
    """
    try:
        req = await request.json()
        bvid = req.get("bvid")
        aid = req.get("aid")
        page_index = req.get("page_index", 0)

        if not bvid and not aid:
            return JSONResponse(
                content={"code": 0, "error": "必须提供 bvid 或 aid"}, status_code=400
            )

        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        result = await client.get_video_danmaku(bvid=bvid, aid=aid, page_index=page_index)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 新增：相关推荐视频 ====================

@router.get("/bili/video/related/{bvid}")
async def api_video_related_get(bvid: str):
    """
    GET 获取视频的相关推荐
    - bvid: 视频BV号
    返回推荐视频列表
    """
    try:
        client = get_client()
        result = await client.get_related_videos(bvid=bvid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/video/related")
async def api_video_related_post(request: Request):
    """
    POST 获取相关推荐（支持传凭据获取个性化推荐）
    Body: { "bvid": "...", "aid": 123, "sessdata": "..." }
    """
    try:
        req = await request.json()
        bvid = req.get("bvid")
        aid = req.get("aid")

        if not bvid and not aid:
            return JSONResponse(
                content={"code": 0, "error": "必须提供 bvid 或 aid"}, status_code=400
            )

        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        result = await client.get_related_videos(bvid=bvid, aid=aid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


# ==================== 代理下载 ====================

@router.get("/bili/proxy/download")
async def bili_proxy_download(url: str):
    if not url:
        return JSONResponse(content={"code": 0, "error": "url 不能为空"}, status_code=400)

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                       "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Referer": "https://www.bilibili.com",
        "Accept": "*/*",
        "Accept-Encoding": "identity",
        "Connection": "keep-alive",
    }

    timeout = aiohttp.ClientTimeout(
        total=600,
        connect=30,
        sock_read=60,
        sock_connect=30,
    )

    try:
        session = aiohttp.ClientSession(timeout=timeout)
        resp = await session.get(url, headers=headers)

        content_length = resp.headers.get("Content-Length", "")
        content_type = resp.headers.get("Content-Type", "application/octet-stream")

        response_headers = {
            "Cache-Control": "no-cache",
            "Content-Disposition": "attachment",
        }
        if content_length:
            response_headers["Content-Length"] = content_length

        async def stream_generator():
            try:
                while True:
                    chunk = await resp.content.read(65536)
                    if not chunk:
                        break
                    yield chunk
            except Exception:
                pass
            finally:
                await resp.release()
                await session.close()

        return StreamingResponse(
            stream_generator(),
            media_type=content_type,
            headers=response_headers,
        )

    except Exception as e:
        try:
            await session.close()
        except Exception:
            pass
        return JSONResponse(
            content={"code": 0, "error": f"代理下载失败: {str(e)}"},
            status_code=502,
        )

# ==================== 新增：收藏夹与收藏视频 ====================

@router.post("/bili/fav/folders")
async def api_fav_folders(request: Request):
    """获取收藏夹列表（传凭据可获取自己的，传 mid 可获取他人的公开收藏夹）"""
    try:
        req = await request.json()
        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        mid = req.get("mid")  # 如果不传，则依赖 sessdata 获取当前用户
        
        result = await client.get_favorite_folders(mid=mid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)

@router.post("/bili/fav/videos")
async def api_fav_videos(request: Request):
    """获取收藏夹内的视频"""
    try:
        req = await request.json()
        media_id = req.get("media_id")
        if not media_id:
            return JSONResponse(content={"code": 0, "error": "media_id 不能为空"}, status_code=400)

        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        result = await client.get_favorite_videos(
            media_id=int(media_id),
            page=req.get("page", 1),
            page_size=req.get("page_size", 20)
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/fav/folder/{media_id}")
async def api_fav_folder_info(media_id: int):
    try:
        result = await get_client().get_favorite_folder_info(media_id)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.get("/bili/fav/status")
async def api_fav_status(aid: Optional[int] = None, bvid: Optional[str] = None):
    try:
        result = await get_client().is_video_favoured(aid=aid, bvid=bvid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/fav/folder/create")
async def api_fav_folder_create(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"}, status_code=400)
        if not req.get("title"):
            return JSONResponse(content={"code": 0, "error": "title 不能为空"}, status_code=400)
        client = _client_from_creds(req)
        result = await client.create_favorite_folder(
            title=req["title"],
            intro=req.get("intro", ""),
            privacy=int(req.get("privacy", 0)),
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/fav/folder/delete")
async def api_fav_folder_delete(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"}, status_code=400)
        media_ids = req.get("media_ids") or []
        if not media_ids:
            return JSONResponse(content={"code": 0, "error": "media_ids 不能为空"}, status_code=400)
        client = _client_from_creds(req)
        result = await client.delete_favorite_folders([int(x) for x in media_ids])
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/fav/resource/update")
async def api_fav_resource_update(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"}, status_code=400)
        if not req.get("rid"):
            return JSONResponse(content={"code": 0, "error": "rid 不能为空"}, status_code=400)
        client = _client_from_creds(req)
        result = await client.update_favorite_resource(
            rid=int(req["rid"]),
            add_media_ids=[int(x) for x in (req.get("add_media_ids") or [])],
            del_media_ids=[int(x) for x in (req.get("del_media_ids") or [])],
            resource_type=int(req.get("type", 2)),
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)

# ==================== 新增：视频合集 (UGC Season) ====================

@router.get("/bili/video/collection/{bvid}")
async def api_video_collection_get(bvid: str):
    """GET 获取视频所属合集列表"""
    try:
        client = get_client()
        result = await client.get_video_collection(bvid=bvid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)

@router.post("/bili/video/collection")
async def api_video_collection_post(request: Request):
    """POST 获取视频所属合集列表"""
    try:
        req = await request.json()
        bvid = req.get("bvid")
        aid = req.get("aid")

        if not bvid and not aid:
            return JSONResponse(
                content={"code": 0, "error": "必须提供 bvid 或 aid"}, status_code=400
            )

        client = _client_from_creds(req) if req.get("sessdata") else get_client()
        result = await client.get_video_collection(bvid=bvid, aid=aid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/history")
async def api_history(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(
                content={"code": 0, "error": "sessdata 不能为空，请先登录"},
                status_code=400,
            )
        client = _client_from_creds(req)
        cursor = req.get("cursor")
        result = await client.get_history(cursor=cursor, ps=req.get("ps", 20))
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)}, status_code=500)


@router.post("/bili/action/follow")
async def api_follow_user(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"})
        if not req.get("mid"):
            return JSONResponse(content={"code": 0, "error": "mid 不能为空"})
        client = _client_from_creds(req)
        result = await client.follow_user(mid=int(req["mid"]), action=int(req.get("action", 1)))
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


@router.post("/bili/action/like")
async def api_like_video(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"})
        if not req.get("aid"):
            return JSONResponse(content={"code": 0, "error": "aid 不能为空"})
        client = _client_from_creds(req)
        result = await client.like_video(aid=int(req["aid"]), like=int(req.get("like", 1)))
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


@router.post("/bili/action/triple")
async def api_triple_video(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"})
        if not req.get("aid") or not req.get("bvid"):
            return JSONResponse(content={"code": 0, "error": "aid 和 bvid 都不能为空"})
        client = _client_from_creds(req)
        result = await client.triple_video(aid=int(req["aid"]), bvid=req["bvid"])
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


@router.post("/bili/action/coin")
async def api_coin_video(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"})
        if not req.get("aid"):
            return JSONResponse(content={"code": 0, "error": "aid 不能为空"})
        client = _client_from_creds(req)
        result = await client.send_coin(
            aid=int(req["aid"]),
            multiply=int(req.get("multiply", 1)),
            and_like=int(req.get("and_like", 0)),
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


@router.post("/bili/action/status")
async def api_video_action_status(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"})
        client = _client_from_creds(req)
        aid = req.get("aid")
        bvid = req.get("bvid")
        like_data = await client.get_video_has_like(
            aid=int(aid) if aid else None,
            bvid=bvid,
        )
        coin_data = await client.get_video_coins(
            aid=int(aid) if aid else None,
            bvid=bvid,
        )
        fav_data = await client.is_video_favoured(
            aid=int(aid) if aid else None,
            bvid=bvid,
        )
        return JSONResponse(content={"code": 1, "data": {
            "liked": like_data,
            "coins": coin_data,
            "favoured": fav_data,
        }})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


@router.post("/bili/action/heartbeat")
async def api_video_heartbeat(request: Request):
    try:
        req = await request.json()
        if not req.get("sessdata"):
            return JSONResponse(content={"code": 0, "error": "sessdata 不能为空，请先登录"})
        for key in ["aid", "cid", "bvid"]:
            if not req.get(key):
                return JSONResponse(content={"code": 0, "error": f"{key} 不能为空"})
        client = _client_from_creds(req)
        result = await client.report_playback_start(
            aid=int(req["aid"]),
            cid=int(req["cid"]),
            bvid=req["bvid"],
            played_time=int(req.get("played_time", 1)),
        )
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})

@router.get("/bili/proxy/stream")
async def bili_proxy_stream(request: Request, url: str, backup: str = ""):
    """主 URL 失败时按 backup 列表依次回退。backup 用 | 分隔多个 URL。"""
    if not url:
        return JSONResponse(content={"code": 0, "error": "url 不能为空"}, status_code=400)

    candidates = [url] + [u for u in backup.split("|") if u]

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://www.bilibili.com",
        "Accept": "*/*",
    }
    range_hdr = request.headers.get("Range")
    if range_hdr:
        headers["Range"] = range_hdr

    timeout = aiohttp.ClientTimeout(total=300, connect=10)
    last_err: Optional[str] = None

    for target in candidates:
        session = aiohttp.ClientSession(timeout=timeout)
        try:
            resp = await session.get(target, headers=headers, allow_redirects=True)
            # 4xx/5xx 视为该 CDN 不可用，尝试下一个
            if resp.status >= 400:
                last_err = f"{target} -> HTTP {resp.status}"
                await resp.release()
                await session.close()
                continue

            response_headers = {}
            for key in ["Content-Type", "Content-Length", "Content-Range",
                        "Accept-Ranges", "Connection"]:
                val = resp.headers.get(key)
                if val:
                    response_headers[key] = val

            async def stream(_resp=resp, _session=session):
                try:
                    async for chunk in _resp.content.iter_chunked(65536):
                        yield chunk
                finally:
                    await _resp.release()
                    await _session.close()

            return StreamingResponse(
                stream(),
                status_code=resp.status,
                headers=response_headers,
            )
        except Exception as e:
            last_err = f"{target} -> {e}"
            try:
                await session.close()
            except Exception:
                pass
            continue

    return JSONResponse(
        content={"code": 0, "error": f"所有 CDN 均失败: {last_err}"},
        status_code=502,
    )


@router.get("/bili/proxy/merged")
async def bili_proxy_merged_stream(
    video_url: str,
    audio_url: str,
    format: str = "mp4"
):
    """
    通过代理合并音频和视频流
    
    注意：此接口需要服务器安装 ffmpeg 才能正常工作
    
    Args:
        video_url: 视频流 URL
        audio_url: 音频流 URL  
        format: 输出格式 (mp4/flv/mkv)
    """
    import subprocess
    import tempfile
    import os

    if not video_url or not audio_url:
        return JSONResponse(
            content={"code": 0, "error": "video_url 和 audio_url 都不能为空"},
            status_code=400
        )

    try:
        # 检查 ffmpeg 是否可用
        try:
            subprocess.run(["ffmpeg", "-version"], capture_output=True, check=True)
        except (subprocess.CalledProcessError, FileNotFoundError):
            return JSONResponse(
                content={
                    "code": 0,
                    "error": "服务器未安装 ffmpeg，无法合并音视频流。请先安装 ffmpeg。"
                },
                status_code=500
            )

        # 创建临时文件
        with tempfile.NamedTemporaryFile(suffix=f".{format}", delete=False) as tmp:
            output_path = tmp.name

        # 构建 ffmpeg 命令
        cmd = [
            "ffmpeg",
            "-i", video_url,
            "-i", audio_url,
            "-c", "copy",
            "-f", format,
            "-y",  # 覆盖已存在的文件
            output_path
        ]

        # 执行 ffmpeg
        process = subprocess.run(
            cmd,
            capture_output=True,
            timeout=300  # 5分钟超时
        )

        if process.returncode != 0:
            os.unlink(output_path)
            return JSONResponse(
                content={
                    "code": 0,
                    "error": f"ffmpeg 合并失败: {process.stderr.decode('utf-8', errors='ignore')}"
                },
                status_code=500
            )

        # 读取合并后的文件并返回
        def file_generator():
            try:
                with open(output_path, 'rb') as f:
                    while True:
                        chunk = f.read(65536)
                        if not chunk:
                            break
                        yield chunk
            finally:
                # 清理临时文件
                try:
                    os.unlink(output_path)
                except:
                    pass

        media_type = {
            "mp4": "video/mp4",
            "flv": "video/x-flv",
            "mkv": "video/x-matroska"
        }.get(format, "video/mp4")

        return StreamingResponse(
            file_generator(),
            media_type=media_type,
            headers={
                "Content-Disposition": f'inline; filename="merged.{format}"',
                "Cache-Control": "no-cache"
            }
        )

    except subprocess.TimeoutExpired:
        return JSONResponse(
            content={"code": 0, "error": "ffmpeg 合并超时"},
            status_code=500
        )
    except Exception as e:
        return JSONResponse(
            content={"code": 0, "error": f"合并失败: {str(e)}"},
            status_code=500
        )
