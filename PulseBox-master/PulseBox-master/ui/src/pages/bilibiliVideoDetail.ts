import { defineComponent } from '../utils/compatVue';
import { storage } from '../utils/musicService';
import { BilibiliFavoriteFolder, BilibiliVideoDetail, BilibiliVideoItem, formatBilibiliCount, formatBilibiliDate, getBilibiliFavoriteFolders, getBilibiliPlayInfo, getBilibiliStreamProxyURLWithCookie, getBilibiliVideoDetail, getBilibiliVideoRelation, logBilibiliPlayAttempt, reportBilibiliPlaybackStart, sendBilibiliCoin, toggleBilibiliLike, tripleBilibiliVideo, updateBilibiliFavorite } from '../utils/bilibiliApi';
import { getGlobalModule } from '../utils/keyboard';

const BILIBILI_HISTORY_KEY = 'bilibili_history';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ aid?: string; bvid?: string; epId?: string; title?: string }>,
            aid: '',
            bvid: '',
            epId: '',
            detail: null as BilibiliVideoDetail | null,
            descriptionExpanded: false,
            isLoading: false,
            statusText: '',
            playbackPreparing: false,
            showFavoritePanel: false,
            favoriteFolders: [] as BilibiliFavoriteFolder[],
            relation: null as any,
            playInfo: null as any
        };
    },
    async mounted() {
        const gm = getGlobalModule();
        if (gm && gm.on) {
            gm.on('bilibili_video_detail_refresh', (data: any) => {
                this.aid = String(data.aid || '');
                this.bvid = data.bvid || '';
                this.epId = String(data.epId || '');
                this.detail = null;
                this.relation = null;
                this.playInfo = null;
                this.descriptionExpanded = false;
                this.loadDetail();
            });
        }
        await this.syncPageOptions(true);
    },
    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm && gm.off) {
            gm.off('bilibili_video_detail_refresh');
        }
    },
    async onShow() {
        await this.syncPageOptions();
    },
    methods: {
        formatCount: formatBilibiliCount,
        formatDate: formatBilibiliDate,
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, duration);
        },
        async syncPageOptions(forceReload: boolean = false) {
            const gm = getGlobalModule();
            let nextAid = String(this.$page.options?.aid || '');
            let nextBvid = String(this.$page.options?.bvid || '');
            let nextEpId = String(this.$page.options?.epId || '');
            if (gm && gm.get) {
                const gmAid = gm.get('bilibili_video_detail_aid');
                const gmBvid = gm.get('bilibili_video_detail_bvid');
                const gmEpId = gm.get('bilibili_video_detail_ep_id');
                if (gmAid || gmBvid || gmEpId) {
                    nextAid = gmAid || nextAid;
                    nextBvid = gmBvid || nextBvid;
                    nextEpId = gmEpId || nextEpId;
                    if (gm.set) {
                        gm.set('bilibili_video_detail_aid', '');
                        gm.set('bilibili_video_detail_bvid', '');
                        gm.set('bilibili_video_detail_ep_id', '');
                    }
                }
            }
            const changed = forceReload || nextAid !== this.aid || nextBvid !== this.bvid || nextEpId !== this.epId;
            this.aid = nextAid;
            this.bvid = nextBvid;
            this.epId = nextEpId;
            if (changed) {
                this.detail = null;
                this.relation = null;
                this.playInfo = null;
                this.descriptionExpanded = false;
                await this.loadDetail();
            }
        },
        async loadDetail() {
            this.isLoading = true;
            try {
                const lookupId = this.epId ? this.epId : (this.bvid || this.aid);
                this.detail = await getBilibiliVideoDetail(lookupId);
                if (!this.detail) {
                    this.showStatus('视频信息加载失败');
                    return;
                }
                const [relation, playInfo] = await Promise.all([
                    this.detail.bvid ? getBilibiliVideoRelation(this.detail.bvid) : Promise.resolve(null),
                    getBilibiliPlayInfo(this.detail.aid, this.detail.bvid, Number(this.detail.cid || this.detail.pages?.[0]?.cid || 0))
                ]);
                this.relation = relation;
                this.playInfo = playInfo;
                await this.saveHistory();
            } catch (error) {
                this.showStatus('视频信息加载失败');
            } finally {
                this.isLoading = false;
            }
        },
        async toggleLikeAction() {
            if (!this.detail) return;
            const nextLiked = !this.detail.liked;
            const ok = await toggleBilibiliLike(this.detail.aid, nextLiked);
            if (!ok) {
                this.showStatus('点赞操作失败');
                return;
            }
            this.detail = {
                ...this.detail,
                liked: nextLiked,
                like: this.detail.like + (nextLiked ? 1 : -1)
            };
            this.showStatus(nextLiked ? '已点�?' : '已取消点�?');
        },
        async coinOne() {
            if (!this.detail) return;
            const ok = await sendBilibiliCoin(this.detail.aid, 1, false);
            if (!ok) {
                this.showStatus('投币失败');
                return;
            }
            this.detail = {
                ...this.detail,
                coinCount: this.detail.coinCount + 1,
                coin: this.detail.coin + 1
            };
            this.showStatus('已投 1 �?');
        },
        async tripleAction() {
            if (!this.detail?.bvid) return;
            const ok = await tripleBilibiliVideo(this.detail.aid, this.detail.bvid);
            if (!ok) {
                this.showStatus('三连失败');
                return;
            }
            this.showStatus('三连成功');
            await this.loadDetail();
        },
        async openFavoritePanel() {
            if (!this.detail) return;
            this.favoriteFolders = await getBilibiliFavoriteFolders('', this.detail.aid);
            this.showFavoritePanel = true;
        },
        closeFavoritePanel() {
            this.showFavoritePanel = false;
        },
        async favoriteTo(folder: BilibiliFavoriteFolder) {
            if (!this.detail) return;
            const ok = await updateBilibiliFavorite(this.detail.aid, [folder.id], []);
            if (!ok) {
                this.showStatus('收藏失败');
                return;
            }
            this.detail = {
                ...this.detail,
                favoured: true,
                favorite: this.detail.favorite + 1
            };
            this.showFavoritePanel = false;
            this.showStatus(`已收藏到 ${folder.title}`);
        },
        openVideo(video: BilibiliVideoItem) {
            if (!video.aid && !video.bvid) return;
            const gm = getGlobalModule();
            if (gm && gm.set) {
                gm.set('bilibili_video_detail_aid', String(video.aid || ''));
                gm.set('bilibili_video_detail_bvid', video.bvid || '');
                gm.set('bilibili_video_detail_ep_id', String(video.epId || ''));
            }
            this.aid = String(video.aid || '');
            this.bvid = video.bvid || '';
            this.epId = String(video.epId || '');
            this.detail = null;
            this.relation = null;
            this.playInfo = null;
            this.descriptionExpanded = false;
            this.loadDetail();
        },
        async saveHistory() {
            if (!this.detail) return;
            try {
                const raw = await storage.get(BILIBILI_HISTORY_KEY);
                const history: any[] = Array.isArray(raw) ? raw : [];
                const next = [{
                    bvid: this.detail.bvid,
                    aid: this.detail.aid,
                    title: this.detail.title,
                    cover: this.detail.cover,
                    author: this.detail.author,
                    play: this.detail.play,
                    duration: this.detail.duration,
                    viewedAt: Math.floor(Date.now() / 1000)
                }, ...history.filter((item: any) => String(item?.bvid || '') !== String(this.detail?.bvid || '')).slice(0, 49)];
                await storage.set(BILIBILI_HISTORY_KEY, next);
            } catch (_) {}
        },
        sanitizeVideoFileName(name: string) {
            return String(name || 'video')
                .replace(/[<>:"/\\|?*]/g, '_')
                .replace(/\s+/g, ' ')
                .trim()
                .substring(0, 80) || 'video';
        },
        async playVideo() {
            if (!this.detail?.title) {
                this.showStatus('暂无可播放地址');
                return;
            }
            try {
                const cid = Number(this.detail.cid || this.detail.pages?.[0]?.cid || 0);
                if (!this.detail.bvid || !cid) {
                    this.showStatus('缺少视频参数');
                    return;
                }

                this.playbackPreparing = true;

                const historyReported = await reportBilibiliPlaybackStart(this.detail.aid, this.detail.bvid, cid);
                if (!historyReported) {
                }

                const proxyUrl = await getBilibiliStreamProxyURLWithCookie(this.detail.bvid, cid);

                await logBilibiliPlayAttempt({
                    bvid: this.detail.bvid,
                    aid: this.detail.aid,
                    title: this.detail.title,
                    streamUrl: proxyUrl,
                    qualityLabel: this.detail.qualityLabel,
                    playInfo: {
                        sourceUrl: this.detail.streamUrl || '',
                        proxyUrl,
                        playInfo: this.playInfo,
                        downloadMethod: 'server-proxy'
                    }
                });

                this.playbackPreparing = false;
                this.showStatus('正在跳转播放�?..', 1500);
                $falcon.navTo('falcon://8001661999525016/index', {
                    url: proxyUrl,
                    title: this.detail.title
                });
            } catch (error) {
                this.playbackPreparing = false;
                this.showStatus('播放失败');
            }
        }
    }
});
