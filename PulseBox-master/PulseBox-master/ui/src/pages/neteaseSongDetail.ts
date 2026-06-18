import { defineComponent } from '../utils/compatVue';
import { SongComment, SongDetail, getSongComments, getSongDetail, Song, getSongUrlInfo, getLyric, NETEASE_QUALITY_OPTIONS, formatDuration, formatFileSize, getPlaylistDetail, PlaylistDetail, searchMusic, toggleSongLike } from '../utils/musicApi';
import { musicPlayer } from '../utils/musicPlayer';
import { musicDownloader, storage } from '../utils/musicService';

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
            $page: {} as FalconPage<any>,
            songId: '',
            song: null as SongDetail | null,
            contextType: '',
            contextId: '',
            contextName: '',
            contextKeyword: '',
            contextSongs: [] as Song[],
            comments: [] as SongComment[],
            commentTotal: 0,
            commentOffset: 0,
            hasMoreComments: false,
            isLoadingComments: false,
            isLoading: false,
            statusText: '',
            showQualitySelector: false
        };
    },
    async mounted() {
        this.songId = String(this.$page.options?.id || '');
        this.contextType = this.$page.options?.contextType || '';
        this.contextId = this.$page.options?.contextId || '';
        this.contextName = this.$page.options?.contextName || '';
        this.contextKeyword = this.$page.options?.contextKeyword || '';
        this.contextSongs = Array.isArray(this.$page.options?.contextSongs) ? this.$page.options.contextSongs : [];
        await this.loadSongDetail();
        await Promise.all([
            this.loadContextSongs(),
            this.loadComments()
        ]);
    },
    computed: {
        qualityOptions() {
            return NETEASE_QUALITY_OPTIONS;
        }
    },
    methods: {
        formatDuration,
        formatFileSize,
        goBack() {
            $falcon.back();
        },
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, duration);
        },
        async loadSongDetail() {
            if (!this.songId) {
                this.statusText = '缺少歌曲 ID';
                return;
            }
            this.isLoading = true;
            this.statusText = '';
            try {
                this.song = await getSongDetail(this.songId);
                if (!this.song) {
                    this.statusText = '歌曲信息加载失败';
                }
            } catch (error) {
                this.statusText = '歌曲信息加载失败';
            } finally {
                this.isLoading = false;
            }
        },
        async loadContextSongs() {
            try {
                if (this.contextType === 'playlist' && this.contextId) {
                    const detail: PlaylistDetail | null = await getPlaylistDetail(this.contextId);
                    this.contextSongs = detail?.tracks || [];
                    return;
                }
                if (this.contextType === 'search' && this.contextKeyword && !this.contextSongs.length) {
                    this.contextSongs = await searchMusic(this.contextKeyword, 1, 100, 'netease');
                    return;
                }
                if (this.contextType === 'homeRecommend' && !this.contextSongs.length) {
                    const homeSongs = await searchMusic(this.song?.name || '', 1, 30, 'netease');
                    this.contextSongs = homeSongs.length ? homeSongs : (this.song ? [this.song] : []);
                    return;
                }
                if (!this.contextSongs.length && this.song) {
                    this.contextSongs = [this.song];
                }
            } catch (error) {
                if (!this.contextSongs.length) {
                    this.contextSongs = this.song ? [this.song] : [];
                }
            }
        },
        async loadComments(append: boolean = false) {
            if (!this.songId || this.isLoadingComments) return;
            this.isLoadingComments = true;
            try {
                const offset = append ? this.commentOffset : 0;
                const page = await getSongComments(this.songId, 20, offset);
                const nextComments = append ? this.comments.concat(page.comments) : page.comments;
                const seen = new Set<string>();
                this.comments = nextComments.filter((comment: SongComment) => {
                    const key = comment.id || `${comment.userName}:${comment.content}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                });
                this.commentTotal = page.total;
                this.commentOffset = this.comments.length;
                this.hasMoreComments = page.hasMore && this.commentOffset < this.commentTotal;
            } catch (error) {
                if (!append) {
                    this.comments = [];
                    this.commentTotal = 0;
                    this.commentOffset = 0;
                    this.hasMoreComments = false;
                }
            } finally {
                this.isLoadingComments = false;
            }
        },
        async loadMoreComments() {
            if (!this.hasMoreComments || this.isLoadingComments) return;
            await this.loadComments(true);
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
        async playSong() {
            if (!this.song) return;
            try {
                const [resolved, lyric] = await Promise.all([
                    this.resolvePlayableInfo(this.song),
                    getLyric(this.song.mid, 'netease')
                ]);
                if (!resolved || !resolved.info || !resolved.info.url) {
                    this.showStatus('获取播放链接失败');
                    return;
                }
                const playlistSource = this.contextSongs.length ? this.contextSongs : [this.song];
                const streamTracks = playlistSource.map((item: Song) => buildStreamTrack(item, item.mid === this.songId ? resolved.info.url : '', item.mid === this.songId ? lyric : ''));
                const currentTrack = streamTracks.find((item: any) => item.path === `netease:${this.songId}`) || buildStreamTrack(this.song, resolved.info.url, lyric);
                musicPlayer.setPlaylist(streamTracks, currentTrack.path);
                const ok = await musicPlayer.play(currentTrack);
                if (ok) {
                    $falcon.navTo('fullscreenPlayer', { sourcePage: 'neteaseSongDetail' });
                } else {
                    this.showStatus('播放失败');
                }
            } catch (error) {
                this.showStatus('播放异常');
            }
        },
        async toggleLike() {
            if (!this.song) return;
            const nextLiked = !this.song.liked;
            const ok = await toggleSongLike(this.song.mid, nextLiked);
            if (ok) {
                this.song = {
                    ...this.song,
                    liked: nextLiked
                };
                this.showStatus(nextLiked ? '已收�?' : '已取消收�?');
            } else {
                this.showStatus('收藏操作失败');
            }
        },
        showQuality() {
            this.showQualitySelector = true;
        },
        async confirmDownload(quality: number) {
            if (!this.song) return;
            this.showQualitySelector = false;
            this.showStatus(`开始下�? ${this.song.name}`);
            try {
                await musicDownloader.download({
                    mid: this.song.mid,
                    name: this.song.name,
                    singer: this.song.singer,
                    quality,
                    cover: this.song.albumImg,
                    onComplete: () => this.showStatus('下载完成: ' + this.song?.name),
                    onError: (err) => this.showStatus('下载失败: ' + err)
                });
            } catch (error) {
                this.showStatus('下载异常');
            }
        }
    }
});
