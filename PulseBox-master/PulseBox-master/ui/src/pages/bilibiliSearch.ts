import { defineComponent } from '../utils/compatVue';
import { BilibiliVideoItem, BilibiliSearchUser, BilibiliSearchBangumi, searchBilibiliVideos, searchBilibiliUsers, searchBilibiliBangumi, searchBilibiliMovies } from '../utils/bilibiliApi';
import { storage } from '../utils/musicService';
import { getGlobalModule } from '../utils/keyboard';

const SEARCH_HISTORY_KEY = 'bilibili_search_history';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ keyword?: string }>,
            keyword: '',
            searchType: 'video' as 'video' | 'user' | 'bangumi' | 'movie',
            videos: [] as BilibiliVideoItem[],
            users: [] as BilibiliSearchUser[],
            bangumis: [] as BilibiliSearchBangumi[],
            history: [] as string[],
            page: 1,
            hasMore: true,
            isLoading: false,
            statusText: '',
            inputTaskUuid: '',
            autoLoadTimer: 0 as any,
            lastLoadMoreAt: 0,
            editFinished: null as ((uuid: string, jsonData: string) => void) | null
        };
    },
    async mounted() {
        this.keyword = this.$page.options?.keyword || '';
        const history = await storage.get(SEARCH_HISTORY_KEY);
        this.history = Array.isArray(history) ? history : [];
        this.onEditFinished();
        if (this.keyword) {
            await this.doSearch();
        }
    },
    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm.closeTextEdit && this.inputTaskUuid) {
            gm.closeTextEdit(this.inputTaskUuid);
        }
        if (gm.textEditFinished && this.editFinished) {
            gm.textEditFinished.off(this.editFinished);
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
        switchType(type: 'video' | 'user' | 'bangumi' | 'movie') {
            this.searchType = type;
            this.videos = [];
            this.users = [];
            this.bangumis = [];
            this.page = 1;
            this.hasMore = true;
            if (this.keyword.trim()) {
                this.doSearch();
            }
        },
        openKeyboard() {
            const gm = getGlobalModule();
            if (!gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: this.keyword,
                placeholder: '搜索视频、UP主、番剧、电�?',
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength: 50,
                showCursor: true,
                cursorColor: '#3EA6FF',
                cursorSize: 3,
                confirmButtonDisabledOnTextEmpty: true,
                inputType: 'ZhCNPreferred',
                multiLinesEditVisible: false,
                capsLockSwitchOn: false,
                enterButtonText: '搜索'
            }));
        },
        async doSearch() {
            const keyword = this.keyword.trim();
            if (!keyword) {
                return;
            }
            this.page = 1;
            this.hasMore = true;
            this.isLoading = true;
            this.statusText = '';
            try {
                this.history = [keyword, ...this.history.filter((item: string) => item !== keyword)].slice(0, 10);
                await storage.set(SEARCH_HISTORY_KEY, this.history);

                if (this.searchType === 'video') {
                    const results = await searchBilibiliVideos(keyword, 1);
                    this.videos = results;
                    this.hasMore = results.length === 20;
                    if (!results.length) this.showStatus('未找到相关视�?');
                } else if (this.searchType === 'user') {
                    const results = await searchBilibiliUsers(keyword, 1);
                    this.users = results;
                    this.hasMore = results.length === 20;
                    if (!results.length) this.showStatus('未找到相关UP�?');
                } else if (this.searchType === 'bangumi') {
                    const results = await searchBilibiliBangumi(keyword, 1);
                    this.bangumis = results;
                    this.hasMore = results.length === 20;
                    if (!results.length) this.showStatus('未找到相关番�?');
                } else if (this.searchType === 'movie') {
                    const results = await searchBilibiliMovies(keyword, 1);
                    this.bangumis = results;
                    this.hasMore = results.length === 20;
                    if (!results.length) this.showStatus('未找到相关电�?');
                }
            } catch (error) {
                this.showStatus('搜索失败');
            } finally {
                this.isLoading = false;
            }
        },
        async loadMore() {
            if (this.isLoading || !this.hasMore || !this.keyword.trim()) {
                return;
            }
            this.isLoading = true;
            try {
                const nextPage = this.page + 1;
                if (this.searchType === 'video') {
                    const results = await searchBilibiliVideos(this.keyword.trim(), nextPage);
                    if (results.length) {
                        this.videos = this.videos.concat(results);
                        this.page = nextPage;
                    }
                    this.hasMore = results.length === 20;
                } else if (this.searchType === 'user') {
                    const results = await searchBilibiliUsers(this.keyword.trim(), nextPage);
                    if (results.length) {
                        this.users = this.users.concat(results);
                        this.page = nextPage;
                    }
                    this.hasMore = results.length === 20;
                } else if (this.searchType === 'bangumi') {
                    const results = await searchBilibiliBangumi(this.keyword.trim(), nextPage);
                    if (results.length) {
                        this.bangumis = this.bangumis.concat(results);
                        this.page = nextPage;
                    }
                    this.hasMore = results.length === 20;
                } else if (this.searchType === 'movie') {
                    const results = await searchBilibiliMovies(this.keyword.trim(), nextPage);
                    if (results.length) {
                        this.bangumis = this.bangumis.concat(results);
                        this.page = nextPage;
                    }
                    this.hasMore = results.length === 20;
                }
            } catch (error) {
            } finally {
                this.isLoading = false;
            }
        },
        handleScroll(event?: any) {
            if (!this.hasMore || this.isLoading || this.autoLoadTimer) {
                return;
            }
            const now = Date.now();
            if (now - this.lastLoadMoreAt < 600) {
                return;
            }
            const offsetY = Number(event?.contentOffset?.y || event?.offsetY || 0);
            const contentHeight = Number(event?.contentSize?.height || event?.contentHeight || 0);
            const viewHeight = Number(event?.layoutMeasurement?.height || event?.height || 0);
            if (contentHeight > 0 && viewHeight > 0 && contentHeight - (offsetY + viewHeight) > 120) {
                return;
            }
            this.autoLoadTimer = setTimeout(() => {
                this.autoLoadTimer = 0;
                this.lastLoadMoreAt = Date.now();
                this.loadMore();
            }, 80);
        },
        useHistory(keyword: string) {
            this.keyword = keyword;
            this.doSearch();
        },
        clearHistory() {
            this.history = [];
            storage.set(SEARCH_HISTORY_KEY, []);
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
        },
        openUpVideos(user: BilibiliSearchUser) {
            if (!user.mid) return;
            $falcon.navTo('bilibiliUpVideos', {
                mid: String(user.mid),
                name: user.uname
            });
        },
        openBangumi(bangumi: BilibiliSearchBangumi) {
            if (!bangumi.seasonId) return;
            const gm = getGlobalModule();
            if (gm && gm.trigger) {
                gm.trigger('bilibili_video_detail_refresh', { aid: '', bvid: '', epId: `ss${bangumi.seasonId}` });
            }
            $falcon.navTo('bilibiliVideoDetail', {
                aid: '',
                bvid: '',
                epId: `ss${bangumi.seasonId}`,
                title: bangumi.title
            });
        },
        onEditFinished() {
            const gm = getGlobalModule();
            this.editFinished = async (uuid: string, jsonData: string) => {
                if (uuid !== this.inputTaskUuid) {
                    return;
                }
                try {
                    const result = JSON.parse(jsonData);
                    if (result.editConfirmed) {
                        this.keyword = (result.text || '').replace(/\n/g, '').trim();
                        await this.doSearch();
                    }
                } catch (error) {
                }
                this.inputTaskUuid = '';
            };
            if (gm.textEditFinished) {
                gm.textEditFinished.on(this.editFinished);
            }
        }
    }
});
