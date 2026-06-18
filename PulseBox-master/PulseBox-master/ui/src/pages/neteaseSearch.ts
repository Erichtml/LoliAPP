import { defineComponent } from '../utils/compatVue';
import { searchMusic, Song } from '../utils/musicApi';
import { storage } from '../utils/musicService';
import { getGlobalModule } from '../utils/keyboard';

const SEARCH_HISTORY_KEY = 'music_search_history';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ keyword?: string }>,
            keyword: '',
            songs: [] as Song[],
            history: [] as string[],
            page: 1,
            hasMore: true,
            isLoading: false,
            isLoadingMore: false,
            statusText: '',
            inputTaskUuid: '',
            autoLoadTimer: 0 as any,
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
        async openKeyboard() {
            const gm = getGlobalModule();
            if (!gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: this.keyword,
                placeholder: '搜索歌曲、歌手或歌单',
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength: 50,
                showCursor: true,
                cursorColor: '#FF683D',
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
                const results = await searchMusic(keyword, this.page, 10, 'netease');
                this.songs = results;
                this.hasMore = results.length === 10;
                const nextHistory = [keyword, ...this.history.filter((item: string) => item !== keyword)].slice(0, 10);
                this.history = nextHistory;
                await storage.set(SEARCH_HISTORY_KEY, nextHistory);
                if (!this.songs.length) {
                    this.statusText = '未找到相关歌�?';
                }
            } catch (error) {
                this.statusText = '搜索失败';
            } finally {
                this.isLoading = false;
            }
        },
        async loadMore() {
            if (this.isLoadingMore || !this.hasMore || !this.keyword.trim()) {
                return;
            }
            this.isLoadingMore = true;
            try {
                const nextPage = this.page + 1;
                const results = await searchMusic(this.keyword.trim(), nextPage, 10, 'netease');
                if (results.length) {
                    this.songs = this.songs.concat(results);
                    this.page = nextPage;
                }
                this.hasMore = results.length === 10;
            } catch (error) {
            } finally {
                this.isLoadingMore = false;
            }
        },
        handleScroll() {
            if (!this.hasMore || this.isLoadingMore) return;
            if (this.autoLoadTimer) return;
            this.autoLoadTimer = setTimeout(() => {
                this.autoLoadTimer = 0;
                this.loadMore();
            }, 180);
        },
        useHistory(keyword: string) {
            this.keyword = keyword;
            this.doSearch();
        },
        clearHistory() {
            this.history = [];
            storage.set(SEARCH_HISTORY_KEY, []);
        },
        openSongDetail(song: Song) {
            $falcon.navTo('neteaseSongDetail', {
                id: song.mid,
                name: song.name,
                singer: song.singer,
                album: song.album,
                cover: song.albumImg,
                duration: song.duration,
                fee: song.fee || 0,
                contextType: 'search',
                contextKeyword: this.keyword,
                contextSongs: this.songs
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
