import { defineComponent } from '../utils/compatVue';
import { getNeteaseHomeData, getLoginStatus, NeteaseSession, PlaylistSummary, Song } from '../utils/musicApi';
import { musicDownloader, DownloadTask, storage } from '../utils/musicService';
import { getGlobalModule } from '../utils/keyboard';

const SEARCH_HISTORY_KEY = 'music_search_history';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            sidebarVisible: false,
            searchKeyword: '',
            recommendSongs: [] as Song[],
            recommendPlaylists: [] as PlaylistSummary[],
            session: null as NeteaseSession | null,
            isLoading: false,
            statusText: '',
            inputTaskUuid: '',
            editFinished: null as ((uuid: string, jsonData: string) => void) | null,
            downloadTasks: [] as DownloadTask[],
            removeDownloadListener: null as (() => void) | null
        };
    },
    async mounted() {
        this.downloadTasks = musicDownloader.getAllTasks();
        this.removeDownloadListener = musicDownloader.on('taskUpdated', () => {
            this.downloadTasks = musicDownloader.getAllTasks();
        });
        this.onEditFinished();
        await this.refreshOverview();
    },
    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm.closeTextEdit && this.inputTaskUuid) {
            gm.closeTextEdit(this.inputTaskUuid);
        }
        if (gm.textEditFinished && this.editFinished) {
            gm.textEditFinished.off(this.editFinished);
        }
        if (this.removeDownloadListener) {
            this.removeDownloadListener();
            this.removeDownloadListener = null;
        }
        this.inputTaskUuid = '';
    },
    computed: {
        isLoggedIn() {
            return !!this.session && !this.session.isAnonymous && !!this.session.profile?.userId;
        },
        userDisplayName() {
            return this.session?.profile?.nickname || (this.session?.isAnonymous ? 'Guest mode' : 'Not logged in');
        },
        visibleDownloadTasks() {
            return this.downloadTasks
                .slice()
                .sort((left: DownloadTask, right: DownloadTask) => {
                    const weight = (task: DownloadTask) => {
                        if (task.status === 'downloading') return 0;
                        if (task.status === 'error') return 1;
                        if (task.status === 'completed') return 2;
                        return 3;
                    };
                    return weight(left) - weight(right);
                })
                .slice(0, 4);
        },
        hasActiveDownloads() {
            return this.downloadTasks.some((task: DownloadTask) => task.status === 'downloading');
        }
    },
    methods: {
        toggleSidebar() {
            this.sidebarVisible = !this.sidebarVisible;
        },
        closeSidebar() {
            this.sidebarVisible = false;
        },
        getTaskStatusText(task: DownloadTask) {
            if (task.status === 'error') {
                return task.error || '涓嬭浇澶辫触';
            }
            if (task.status === 'completed') {
                return task.coverPath ? 'Saved with cover' : (task.lyricSaved ? 'Saved with lyric' : 'Saved');
            }
            return task.stageText || 'Processing';
        },
        getTaskProgressWidth(task: DownloadTask) {
            const safeProgress = Math.max(0, Math.min(100, Number(task.progress || 0)));
            return `width:${safeProgress}%;`;
        },
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, duration);
        },
        async refreshOverview() {
            this.isLoading = true;
            try {
                this.session = await getLoginStatus();
                const homeData = await getNeteaseHomeData(30);
                this.recommendSongs = homeData.recommendSongs;
                this.recommendPlaylists = homeData.recommendPlaylists;
                if (!homeData.recommendSongs.length && !homeData.recommendPlaylists.length) {
                    this.statusText = '鏆傛棤鍙敤鎺ㄨ崘鍐呭';
                }
            } catch (error) {
                this.statusText = '鍔犺浇澶辫触';
            } finally {
                this.isLoading = false;
            }
        },
        async saveHistory(keyword: string) {
            if (!keyword) return;
            const currentHistory = await storage.get(SEARCH_HISTORY_KEY);
            const history = Array.isArray(currentHistory) ? currentHistory : [];
            const nextHistory = [keyword, ...history.filter((item: string) => item !== keyword)].slice(0, 10);
            await storage.set(SEARCH_HISTORY_KEY, nextHistory);
        },
        async openSearchKeyboard() {
            const gm = getGlobalModule();
            if (!gm.startTextEdit) {
                this.showStatus('绯荤粺閿洏涓嶅彲鐢?');
                return;
            }
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: this.searchKeyword,
                placeholder: '鎼滅储姝屾洸銆佹瓕鎵嬫垨姝屽崟',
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
                enterButtonText: '鎼滅储'
            }));
        },
        async goSearch() {
            const keyword = this.searchKeyword.trim();
            if (keyword) {
                await this.saveHistory(keyword);
            }
            this.closeSidebar();
            $falcon.navTo('neteaseSearch', { keyword });
        },
        openSearchPage() {
            this.closeSidebar();
            $falcon.navTo('neteaseSearch', { keyword: this.searchKeyword.trim() });
        },
        openLoginPage() {
            this.closeSidebar();
            $falcon.navTo('neteaseLogin', {});
        },
        openPlaylistPage(playlist: PlaylistSummary) {
            this.closeSidebar();
            $falcon.navTo('neteasePlaylist', {
                id: playlist.id,
                name: playlist.name
            });
        },
        openMyPlaylistsPage() {
            this.closeSidebar();
            $falcon.navTo('neteasePlaylistList', {});
        },
        async openSongPage(song: Song) {
            this.closeSidebar();
            if (this.recommendSongs.length > 0) {
                const { musicPlayer } = await import('../utils/musicPlayer');
                const playlist = this.recommendSongs.map((s: Song) => ({
                    name: s.name,
                    path: `netease:${s.mid}`,
                    size: 0,
                    artist: s.singer,
                    cover: s.albumImg,
                    sourceType: 'stream' as const
                }));
                musicPlayer.setPlaylist(playlist, `netease:${song.mid}`);
            }
            $falcon.navTo('neteaseSongDetail', {
                id: song.mid,
                name: song.name,
                singer: song.singer,
                album: song.album,
                cover: song.albumImg,
                duration: song.duration,
                fee: song.fee || 0,
                contextType: 'homeRecommend',
                contextName: '鎺ㄨ崘姝屾洸',
                contextSongs: this.recommendSongs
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
                        this.searchKeyword = (result.text || '').replace(/\n/g, '').trim();
                        if (this.searchKeyword) {
                            await this.goSearch();
                        }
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
