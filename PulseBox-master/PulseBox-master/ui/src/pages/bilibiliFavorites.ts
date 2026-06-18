import { defineComponent } from '../utils/compatVue';
import { BilibiliFavoriteFolder, formatBilibiliCount, getBilibiliFavoriteDetail, getBilibiliFavoriteFolderInfo, getBilibiliFavoriteFolders } from '../utils/bilibiliApi';
import { getGlobalModule } from '../utils/keyboard';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ mid?: string; title?: string }>,
            mid: '',
            title: '',
            folderIntro: '',
            folderMediaCount: 0,
            folders: [] as BilibiliFavoriteFolder[],
            selectedFolderId: 0,
            videos: [] as any[],
            detailPage: 1,
            hasMore: false,
            isLoading: false,
            statusText: ''
        };
    },
    async mounted() {
        this.mid = String(this.$page.options?.mid || '');
        this.title = this.$page.options?.title || '收藏�?';
        await this.loadFolders();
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
        async loadFolders() {
            if (!this.mid) {
                this.showStatus('缺少用户 ID');
                return;
            }
            this.isLoading = true;
            try {
                this.folders = await getBilibiliFavoriteFolders(this.mid);
                if (this.folders.length) {
                    await this.selectFolder(this.folders[0]);
                } else {
                    this.showStatus('暂无收藏�?');
                }
            } catch (error) {
                this.showStatus('加载失败');
            } finally {
                this.isLoading = false;
            }
        },
        async selectFolder(folder: BilibiliFavoriteFolder) {
            this.selectedFolderId = folder.id;
            this.detailPage = 1;
            const [detail, info] = await Promise.all([
                getBilibiliFavoriteDetail(folder.id, 1),
                getBilibiliFavoriteFolderInfo(folder.id)
            ]);
            this.title = info?.title || detail?.title || folder.title;
            this.folderIntro = info?.intro || detail?.intro || '';
            this.folderMediaCount = Number(info?.media_count || detail?.mediaCount || folder.mediaCount || 0);
            this.videos = detail?.medias || [];
            this.hasMore = !!detail?.hasMore;
        },
        async loadMore() {
            if (this.isLoading || !this.selectedFolderId || !this.hasMore) {
                return;
            }
            this.isLoading = true;
            try {
                const nextPage = this.detailPage + 1;
                const detail = await getBilibiliFavoriteDetail(this.selectedFolderId, nextPage);
                const medias = detail?.medias || [];
                this.videos = this.videos.concat(medias);
                this.detailPage = nextPage;
                this.hasMore = !!detail?.hasMore && medias.length > 0;
            } catch (error) {
                this.showStatus('加载更多失败');
            } finally {
                this.isLoading = false;
            }
        },
        openVideo(video: any) {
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
