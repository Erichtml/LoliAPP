import { defineComponent } from '../utils/compatVue';
import { storage } from '../utils/musicService';
import { BilibiliHistoryItem, formatBilibiliCount, formatBilibiliDate, getBilibiliHistory } from '../utils/bilibiliApi';
import { getGlobalModule } from '../utils/keyboard';

const BILIBILI_HISTORY_KEY = 'bilibili_history';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            items: [] as BilibiliHistoryItem[],
            localItems: [] as any[],
            cursor: null as any,
            hasMore: true,
            isLoading: false,
            statusText: ''
        };
    },
    async mounted() {
        await this.loadHistory();
    },
    computed: {
        displayItems() {
            return this.items.length ? this.items : this.localItems;
        }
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
        async loadHistory(reset: boolean = true) {
            this.isLoading = true;
            try {
                const result = await getBilibiliHistory(reset ? undefined : this.cursor);
                if (reset) {
                    this.items = result.items;
                } else {
                    this.items = this.items.concat(result.items);
                }
                this.cursor = result.cursor;
                this.hasMore = result.items.length === 20 && !!result.cursor;
                const local = await storage.get(BILIBILI_HISTORY_KEY);
                this.localItems = Array.isArray(local) ? local : [];
                if (!this.items.length && !this.localItems.length) {
                    this.showStatus('暂无历史记录');
                }
            } catch (error) {
                const local = await storage.get(BILIBILI_HISTORY_KEY);
                this.localItems = Array.isArray(local) ? local : [];
                this.hasMore = false;
                if (!this.localItems.length) {
                    this.showStatus('历史记录加载失败');
                }
            } finally {
                this.isLoading = false;
            }
        },
        async loadMore() {
            if (this.isLoading || !this.hasMore) {
                return;
            }
            await this.loadHistory(false);
        },
        openVideo(item: any) {
            if (!item.aid && !item.bvid) return;
            const gm = getGlobalModule();
            if (gm && gm.trigger) {
                gm.trigger('bilibili_video_detail_refresh', { aid: String(item.aid || ''), bvid: item.bvid || '' });
            }
            $falcon.navTo('bilibiliVideoDetail', {
                aid: String(item.aid || ''),
                bvid: item.bvid || '',
                title: item.title || ''
            });
        }
    }
});
