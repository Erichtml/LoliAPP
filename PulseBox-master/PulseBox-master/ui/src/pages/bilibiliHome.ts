import { defineComponent } from '../utils/compatVue';
import { getBilibiliNavProfile, getBilibiliPopularVideos, getBilibiliRecommendedVideos, BilibiliNavProfile, BilibiliVideoItem } from '../utils/bilibiliApi';
import { getGlobalModule } from '../utils/keyboard';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            profile: null as BilibiliNavProfile | null,
            popularVideos: [] as BilibiliVideoItem[],
            recommendedVideos: [] as BilibiliVideoItem[],
            isLoading: false,
            statusText: ''
        };
    },
    async mounted() {
        await this.refreshData();
    },
    computed: {
        displayName() {
            if (!this.profile) {
                return '未配�?';
            }
            return this.profile.isLogin ? this.profile.uname : '未登�?';
        }
    },
    methods: {
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, duration);
        },
        async refreshData() {
            this.isLoading = true;
            try {
                const [profile, videos, recommendedVideos] = await Promise.all([
                    getBilibiliNavProfile(),
                    getBilibiliPopularVideos(1),
                    getBilibiliRecommendedVideos(1)
                ]);
                this.profile = profile;
                this.popularVideos = videos;
                this.recommendedVideos = recommendedVideos;

                if (recommendedVideos.length === 0 && videos.length > 0) {
                    // Fallback to popular videos if recommendations are empty
                    this.recommendedVideos = videos;
                }

                if (!videos.length && !recommendedVideos.length) {
                    this.showStatus('暂无可展示内�?');
                }
            } catch (error) {
                this.showStatus('加载失败');
            } finally {
                this.isLoading = false;
            }
        },
        openSearch() {
            $falcon.navTo('bilibiliSearch', {});
        },
        openFavorites() {
            if (!this.profile?.mid) {
                this.showStatus('请先登录 Bilibili');
                $falcon.navTo('bilibiliLogin', {});
                return;
            }
            $falcon.navTo('bilibiliFavorites', { mid: this.profile.mid, title: '我的收藏' });
        },
        openRefresh() {
            this.refreshData();
        },
        openSettings() {
            $falcon.navTo('bilibiliLogin', {});
        },
        openHistory() {
            if (!this.profile?.mid) {
                this.showStatus('请先登录 Bilibili');
                $falcon.navTo('bilibiliLogin', {});
                return;
            }
            $falcon.navTo('bilibiliHistory', {});
        },
        openDm() {
            if (!this.profile?.mid) {
                this.showStatus('请先登录 Bilibili');
                $falcon.navTo('bilibiliLogin', {});
                return;
            }
            $falcon.navTo('bilibiliDm', {});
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
