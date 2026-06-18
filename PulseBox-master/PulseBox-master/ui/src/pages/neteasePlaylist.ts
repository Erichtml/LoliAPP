import { defineComponent } from '../utils/compatVue';
import { getPlaylistDetail, PlaylistDetail, Song, getSongUrlInfo, getLyric, NETEASE_QUALITY_OPTIONS } from '../utils/musicApi';
import { musicPlayer } from '../utils/musicPlayer';
import { storage } from '../utils/musicService';

function buildStreamTrack(song: Song, url: string, lyric: string) {
    return {
        name: song.name,
        path: `netease:${song.mid}`,
        streamUrl: url,
        size: 0,
        artist: song.singer,
        cover: song.albumImg,
        lyricText: lyric || '',
        sourceType: 'stream' as const
    };
}

const NETEASE_QUALITY_KEY = 'netease_download_quality';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ id?: string; name?: string }>,
            playlistId: '',
            playlistName: '',
            playlist: null as PlaylistDetail | null,
            songs: [] as Song[],
            visibleSongs: [] as Song[],
            page: 1,
            hasMore: false,
            statusText: '',
            isLoading: false,
            playlistLoaded: false,
            autoLoadTimer: 0 as any
        };
    },
    async mounted() {
        this.playlistId = String(this.$page.options?.id || '');
        this.playlistName = this.$page.options?.name || '';
        await this.loadPlaylist();
    },
    computed: {
        qualityOptions() {
            return NETEASE_QUALITY_OPTIONS;
        },
        coverImage() {
            return this.playlist?.coverImgUrl || '';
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
        async loadPlaylist() {
            if (!this.playlistId) {
                this.statusText = '缺少歌单 ID';
                return;
            }
            this.isLoading = true;
            this.statusText = '';
            try {
                const detail = await getPlaylistDetail(this.playlistId);
                this.playlist = detail;
                this.playlistName = detail?.name || this.playlistName;
                this.songs = detail?.tracks || [];
                this.visibleSongs = this.songs.slice(0, 10);
                this.page = 1;
                this.hasMore = this.songs.length > this.visibleSongs.length;
                this.playlistLoaded = this.songs.length > 0;
                if (!this.songs.length) {
                    this.statusText = '歌单暂无歌曲';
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
            const nextVisible = this.songs.slice(0, nextPage * 10);
            this.visibleSongs = nextVisible;
            this.page = nextPage;
            this.hasMore = this.visibleSongs.length < this.songs.length;
        },
        handleScroll() {
            if (!this.hasMore) return;
            if (this.autoLoadTimer) return;
            this.autoLoadTimer = setTimeout(() => {
                this.autoLoadTimer = 0;
                this.loadMore();
            }, 180);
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
                contextType: 'playlist',
                contextId: this.playlistId,
                contextName: this.playlistName,
                contextSongs: this.songs
            });
        },
        async getPlaybackQuality(): Promise<number> {
            const preferred = await storage.get(NETEASE_QUALITY_KEY);
            if (NETEASE_QUALITY_OPTIONS.some((item) => item.code === preferred)) {
                return preferred;
            }
            return 5;
        },
        buildQualityFallbacks(preferredQuality: number): number[] {
            const values = [preferredQuality, 5, 4, 3, 2, 1];
            const availableCodes = NETEASE_QUALITY_OPTIONS.map((item) => item.code);
            return values.filter((code, index) => availableCodes.includes(code) && values.indexOf(code) === index);
        },
        async resolvePlayableInfo(song: Song) {
            const preferredQuality = await this.getPlaybackQuality();
            const qualities = this.buildQualityFallbacks(preferredQuality);
            for (const quality of qualities) {
                const info = await getSongUrlInfo(song.mid, quality, 'netease');
                if (info && info.url) {
                    return {
                        info,
                        quality,
                        usedFallback: quality !== preferredQuality
                    };
                }
            }
            return null;
        },
        async playSong(song: Song) {
            try {
                const [resolved, lyric] = await Promise.all([
                    this.resolvePlayableInfo(song),
                    getLyric(song.mid, 'netease')
                ]);
                if (!resolved || !resolved.info || !resolved.info.url) {
                    this.showStatus('获取播放链接失败');
                    return;
                }
                const streamTracks = this.songs.map((item: Song) => buildStreamTrack(item, item.mid === song.mid ? resolved.info.url : '', item.mid === song.mid ? lyric : ''));
                const currentTrack = buildStreamTrack(song, resolved.info.url, lyric);
                musicPlayer.setPlaylist(streamTracks, currentTrack.path);
                const ok = await musicPlayer.play(currentTrack);
                if (ok) {
                    $falcon.navTo('fullscreenPlayer', { sourcePage: 'neteasePlaylist' });
                } else {
                    this.showStatus('播放失败');
                }
            } catch (error) {
                this.showStatus('播放异常');
            }
        }
    }
});
