from fastapi.responses import JSONResponse, StreamingResponse
from fastapi import APIRouter, Request
# 核心修改：引入了 user, danmaku 模块
from bilibili_api import video, search, hot, Credential, user
from typing import Optional, List, Dict, Any
from urllib.parse import urlparse, parse_qs
import aiohttp
import random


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

    async def _get_play_url(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        cid: Optional[int] = None,
        qn: Optional[int] = None,
    ) -> Dict[str, Any]:
        """直接调用 B 站 API 获取播放 URL，支持指定清晰度"""
        params = {
            "cid": cid or 0,
            "fnval": 4048,   # 走 dash + 4K + HDR + Dolby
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


    async def get_video_url(
        self,
        bvid: Optional[str] = None,
        aid: Optional[int] = None,
        page_index: int = 0,
        force_quality: Optional[int] = None,
    ) -> Dict[str, Any]:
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
                raise ValueError("分 P 索引超出范围")
            cid = pages[page_index]["cid"]

            # 获取完整清晰度列表
            all_qualities = await self._get_all_qualities(bvid=bvid, aid=aid, cid=cid)

            # 获取播放地址（force_quality=None 时返回最高可用画质）
            url_data = await self._get_play_url(bvid=bvid, aid=aid, cid=cid, qn=force_quality)

            result: Dict[str, Any] = {
                "bvid": bvid,
                "cid": cid,
                "quality": url_data.get("quality"),
                "accept_quality": all_qualities.get("accept_quality", []),
                "accept_description": all_qualities.get("accept_description", []),
            }

            if "durl" in url_data and url_data["durl"]:
                first = url_data["durl"][0]
                result["play_url"] = first.get("url")
                # 真正的备用 CDN（B 站会给同一段视频准备多个 CDN 域名）
                result["backup_urls"] = list(first.get("backup_url") or [])
                # 分段列表（多段视频才有）
                result["segments"] = [d.get("url") for d in url_data["durl"]]
                result["format"] = "flv"
            elif "dash" in url_data:
                dash = url_data["dash"]
                vids = dash.get("video", [])
                audios = dash.get("audio", [])
                if vids:
                    target_vid = None
                    if force_quality is not None:
                        target_vid = next((x for x in vids if x.get("id") == force_quality), None)
                        if not target_vid:
                            lower_qns = [x for x in vids if x.get("id", 999) < force_quality]
                            if lower_qns:
                                target_vid = max(lower_qns, key=lambda x: x.get("id", 0))
                    if not target_vid:
                        target_vid = max(vids, key=lambda x: x.get("id", 0))

                    result["play_url"] = target_vid.get("baseUrl") or target_vid.get("base_url")
                    result["quality_id"] = target_vid.get("id")
                    # dash 流的备用 CDN 列表
                    result["backup_urls"] = list(
                        target_vid.get("backupUrl") or target_vid.get("backup_url") or []
                    )

                    if audios:
                        target_audio = max(audios, key=lambda x: x.get("bandwidth", 0))
                        result["audio_url"] = target_audio.get("baseUrl") or target_audio.get("base_url")
                        result["audio_backup_urls"] = list(
                            target_audio.get("backupUrl") or target_audio.get("backup_url") or []
                        )
                        result["audio_quality"] = target_audio.get("id")
                        result["format"] = "dash"
                    else:
                        result["format"] = "dash_video_only"

            return result
        except Exception as e:
            raise Exception(f"获取视频地址失败：{e}")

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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        else:
            result = await client.search_videos(keyword=keyword, page=page)

        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse(
            content={"code": 0, "error": str(e)}
        )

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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})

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
        return JSONResponse(content={"code": 0, "error": str(e)})


# ==================== 公开接口 ====================

@router.get("/bili/hot")
async def bili_hot(limit: int = 20):
    try:
        result = await get_hot_videos(limit=limit)
        return JSONResponse(content={"code": 1, "data": {"count": len(result), "videos": result}})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


@router.get("/bili/video/detail/{bvid}")
async def bili_video_detail(bvid: str):
    try:
        result = await get_video_detail(bvid=bvid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


@router.get("/bili/video/url/{bvid}")
async def bili_video_url_get(bvid: str, page_index: int = 0, force_quality: Optional[int] = None):
    try:
        result = await get_video_url(bvid=bvid, page_index=page_index, force_quality=force_quality)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})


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
        return JSONResponse(content={"code": 0, "error": str(e)})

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
        return JSONResponse(content={"code": 0, "error": str(e)})

# ==================== 新增：视频合集 (UGC Season) ====================

@router.get("/bili/video/collection/{bvid}")
async def api_video_collection_get(bvid: str):
    """GET 获取视频所属合集列表"""
    try:
        client = get_client()
        result = await client.get_video_collection(bvid=bvid)
        return JSONResponse(content={"code": 1, "data": result})
    except Exception as e:
        return JSONResponse(content={"code": 0, "error": str(e)})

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
