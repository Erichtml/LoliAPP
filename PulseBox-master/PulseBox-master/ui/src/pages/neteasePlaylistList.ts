import { defineComponent } from '../utils/compatVue';
import { getLoginStatus, getUserPlaylists, NeteaseSession, PlaylistSummary } from '../utils/musicApi';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            session: null as NeteaseSession | null,
            playlists: [] as PlaylistSummary[],
            visiblePlaylists: [] as PlaylistSummary[],
            page: 1,
            hasMore: false,
            isLoading: false,
            statusText: '',
            autoLoadTimer: 0 as any
        };
    },
    async mounted() {
        await this.loadPlaylists();
    },
    methods: {
        async loadPlaylists() {
            this.isLoading = true;
            this.statusText = '';
            try {
                this.session = await getLoginStatus();
                const userId = this.session?.profile?.userId;
                if (!userId || this.session?.isAnonymous) {
                    this.statusText = '请先登录网易云账�?';
                    return;
                }
                this.playlists = await getUserPlaylists(userId);
                this.visiblePlaylists = this.playlists.slice(0, 10);
                this.page = 1;
                this.hasMore = this.visiblePlaylists.length < this.playlists.length;
                if (!this.playlists.length) {
                    this.statusText = '暂无我的歌单';
                }
            } catch (error) {
                this.statusText = '歌单加载失败';
            } finally {
                this.isLoading = false;
            }
        },
        loadMore() {
            if (!this.hasMore) return;
            const nextPage = this.page + 1;
            this.visiblePlaylists = this.playlists.slice(0, nextPage * 10);
            this.page = nextPage;
            this.hasMore = this.visiblePlaylists.length < this.playlists.length;
        },
        handleScroll() {
            if (!this.hasMore) return;
            if (this.autoLoadTimer) return;
            this.autoLoadTimer = setTimeout(() => {
                this.autoLoadTimer = 0;
                this.loadMore();
            }, 180);
        },
        openPlaylist(playlist: PlaylistSummary) {
            $falcon.navTo('neteasePlaylist', {
                id: playlist.id,
                name: playlist.name
            });
        }
    }
});
