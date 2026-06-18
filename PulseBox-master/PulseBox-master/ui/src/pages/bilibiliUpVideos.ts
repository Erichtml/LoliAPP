import { defineComponent } from '../utils/compatVue';
import { BilibiliVideoItem, followBilibiliUser, formatBilibiliCount, getBilibiliUserCard, getBilibiliUserProfile, getBilibiliUserSpaceInfo, getBilibiliUserStat, getBilibiliUserVideos } from '../utils/bilibiliApi';
import { getGlobalModule } from '../utils/keyboard';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ mid?: string; name?: string; recReason?: string }>,
            mid: '',
            userName: '',
            userFace: '',
            userSign: '',
            userFans: 0,
            userFollowing: 0,
            recReason: '',
            officialVerifyText: '',
            archiveCount: 0,
            isFollowed: false,
            videos: [] as BilibiliVideoItem[],
            page: 1,
            hasMore: true,
            isLoading: false,
            statusText: ''
        };
    },
    async mounted() {
        await this.syncPageOptions(true);
    },
    async onShow() {
        await this.syncPageOptions();
    },
    methods: {
        formatCount: formatBilibiliCount,
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, duration);
        },
        async syncPageOptions(forceReload: boolean = false) {
            const nextMid = String(this.$page.options?.mid || '');
            const nextName = this.$page.options?.name || '';
            const nextRecReason = this.$page.options?.recReason || '';
            const changed = forceReload || nextMid !== this.mid;
            this.mid = nextMid;
            this.userName = nextName || this.userName;
            this.recReason = nextRecReason;
            if (changed) {
                await this.loadData();
            }
        },
        async loadData(page: number = 1) {
            if (!this.mid) {
                this.showStatus('缺少 UP �?ID');
                return;
            }
            this.isLoading = true;
            try {
                if (page === 1) {
                    const [profile, videos, stat, card, spaceInfo] = await Promise.all([
                        getBilibiliUserProfile(this.mid),
                        getBilibiliUserVideos(this.mid, page),
                        getBilibiliUserStat(this.mid),
                        getBilibiliUserCard(this.mid),
                        getBilibiliUserSpaceInfo(this.mid)
                    ]);
                    this.userName = spaceInfo?.name || profile?.name || card?.card?.name || this.userName || 'UP�?';
                    this.userFace = spaceInfo?.face || profile?.face || card?.card?.face || '';
                    this.userSign = spaceInfo?.sign || profile?.sign || card?.card?.sign || '';
                    this.userFans = Number(spaceInfo?.fans || stat?.follower || 0);
                    this.userFollowing = Number(spaceInfo?.following || stat?.following || 0);
                    this.officialVerifyText = spaceInfo?.officialVerifyText || profile?.official?.desc || profile?.official_verify?.desc || card?.card?.official_verify?.desc || '';
                    this.archiveCount = Number(spaceInfo?.archiveCount || card?.archive_count || 0);
                    this.isFollowed = !!(card?.card?.following || profile?.following || spaceInfo?.isFollowed);
                    this.videos = videos;
                    this.page = 1;
                    this.hasMore = videos.length >= 30;
                    if (!videos.length) {
                        this.showStatus('暂无视频，请在设置里检查哔哩哔哩登录状态和 Cookie');
                    }
                } else {
                    const videos = await getBilibiliUserVideos(this.mid, page);
                    if (videos.length) {
                        this.videos = this.videos.concat(videos);
                        this.page = page;
                    }
                    this.hasMore = videos.length >= 30;
                }
            } catch (error) {
                this.showStatus('加载失败');
            } finally {
                this.isLoading = false;
            }
        },
        async loadMore() {
            if (this.isLoading || !this.hasMore) {
                return;
            }
            await this.loadData(this.page + 1);
        },
        async followUp() {
            if (this.isFollowed) {
                this.showStatus('已经关注过了');
                return;
            }
            const ok = await followBilibiliUser(this.mid, 1);
            if (!ok) {
                this.showStatus('关注失败');
                return;
            }
            this.isFollowed = true;
            this.userFans += 1;
            this.showStatus('已关�?');
        },
        openVideo(video: BilibiliVideoItem) {
            if (!video.aid && !video.bvid) return;
            const gm = getGlobalModule();
            if (gm && gm.trigger) {
                gm.trigger('bilibili_video_detail_refresh', { aid: String(video.aid || ''), bvid: video.bvid || '' });
            }
            $falcon.navTo('bilibiliVideoDetail', {
                aid: String(video.aid || ''),
                bvid: video.bvid || '',
                title: video.title || ''
            });
        }
    }
});
