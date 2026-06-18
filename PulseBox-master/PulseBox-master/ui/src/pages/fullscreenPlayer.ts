import { defineComponent } from '../utils/compatVue';
import { musicPlayer, PlayerState, ParsedLyricLine, PlayMode } from '../utils/musicPlayer';
import { BluetoothAudioDevice, applyAudioDevice, getCurrentAudioDevice, listAudioDevices } from '../utils/bluetoothAudio';

type DisplayLyricLine = {
    text: string;
    translation?: string;
    active: boolean;
    displayLines: string[];
};

const SEEK_STEP = 10;

function splitLyricText(text: string, limit: number = 40): string[] {
    const normalized = (text || '').trim();
    if (!normalized) {
        return ['...'];
    }
    const segments: string[] = [];
    let current = '';
    for (const char of normalized) {
        current += char;
        if (current.length >= limit) {
            segments.push(current);
            current = '';
        }
    }
    if (current) {
        segments.push(current);
    }
    return segments.length ? segments : [normalized];
}

function getLyricItemHeight(line: ParsedLyricLine): number {
    const textHeight = splitLyricText(line.text).length * 20;
    const translationHeight = line.translation ? 16 : 0;
    return textHeight + translationHeight + 14;
}

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ sourcePage?: string }>,
            sourcePage: '',
            playerState: {
                currentTrackPath: '',
                currentTrackName: '未选择音乐',
                currentTrackArtist: '本地播放',
                currentTrackCover: '',
                isPlaying: false,
                currentTime: 0,
                duration: 0,
                lyricLines: [] as DisplayLyricLine[],
                lyricOffset: 0,
                progressPercent: 0,
                playMode: 'list_loop' as PlayMode,
                error: '',
                playlist: [] as any[],
                playlistIndex: -1
            },
            viewMode: 'lyrics' as 'lyrics' | 'playlist',
            pendingSeekTarget: -1,
            audioDevices: [] as BluetoothAudioDevice[],
            currentAudioDevice: 'default',
            audioDeviceStatus: ''
        };
    },
    mounted() {
        const options = this.$page.options || {};
        this.sourcePage = options.sourcePage || '';
        this.syncPlayerState(musicPlayer.getState());
        musicPlayer.on('stateChanged', (state: PlayerState) => {
            this.syncPlayerState(state);
        });
        musicPlayer.on('playlistPrefetched', (state: PlayerState) => {
            this.syncPlayerState(state);
        });
        this.refreshAudioDevices();
    },
    methods: {
        closeFullscreen() {
            $falcon.back();
        },
        pausePlayback() {
            musicPlayer.pause();
        },
        resumePlayback() {
            musicPlayer.resume();
        },
        async playPreviousTrack() {
            const ok = await musicPlayer.playPrevious();
            if (!ok) {
                this.playerState.error = '没有上一�?';
            }
        },
        async playNextTrack() {
            const ok = await musicPlayer.playNext();
            if (!ok) {
                this.playerState.error = '没有下一�?';
            }
        },
        cyclePlayMode() {
            musicPlayer.cyclePlayMode();
        },
        toggleViewMode() {
            this.viewMode = this.viewMode === 'lyrics' ? 'playlist' : 'lyrics';
        },
        async refreshAudioDevices() {
            this.audioDevices = await listAudioDevices();
            this.currentAudioDevice = await getCurrentAudioDevice();
        },
        async switchAudioDevice(device: BluetoothAudioDevice) {
            if (!device || device.name === this.currentAudioDevice) return;
            this.audioDeviceStatus = '正在切换输出...';
            const ok = await applyAudioDevice(device.name);
            const switched = ok ? await musicPlayer.switchAudioDevice(device.name) : false;
            if (switched) {
                this.currentAudioDevice = device.name;
                this.audioDeviceStatus = `已切换到 ${device.description || device.name}`;
            } else {
                this.audioDeviceStatus = '输出切换失败';
            }
        },
        seekBackward() {
            const base = this.pendingSeekTarget >= 0 ? this.pendingSeekTarget : this.playerState.currentTime;
            const target = Math.max(0, base - SEEK_STEP);
            this.pendingSeekTarget = target;
            this.playerState.currentTime = target;
            this.playerState.progressPercent = this.playerState.duration > 0 ? Math.max(0, Math.min(100, (target / this.playerState.duration) * 100)) : 0;
            musicPlayer.seek(target);
        },
        seekForward() {
            const base = this.pendingSeekTarget >= 0 ? this.pendingSeekTarget : this.playerState.currentTime;
            const duration = this.playerState.duration > 0 ? this.playerState.duration : base + SEEK_STEP;
            const target = Math.min(duration, base + SEEK_STEP);
            this.pendingSeekTarget = target;
            this.playerState.currentTime = target;
            this.playerState.progressPercent = this.playerState.duration > 0 ? Math.max(0, Math.min(100, (target / this.playerState.duration) * 100)) : 0;
            musicPlayer.seek(target);
        },
        playPlaylistItem(index: number) {
            const track = this.playerState.playlist[index];
            if (track) {
                musicPlayer.play(track);
            }
        },
        buildDisplayLyrics(lines: ParsedLyricLine[], activeIndex: number, emptyText: string): { lyricLines: DisplayLyricLine[]; lyricOffset: number } {
            const displayLines: DisplayLyricLine[] = lines.map((line, index) => ({
                text: line.text,
                translation: line.translation,
                active: index === activeIndex,
                displayLines: splitLyricText(line.text)
            }));
            if (!displayLines.length) {
                return {
                    lyricLines: [{ text: emptyText, active: true, displayLines: [emptyText] }],
                    lyricOffset: 0
                };
            }
            const resolvedIndex = activeIndex < 0 ? 0 : Math.min(activeIndex, displayLines.length - 1);
            let offset = 0;
            for (let index = 0; index < resolvedIndex; index += 1) {
                offset -= getLyricItemHeight(lines[index]);
            }
            offset -= Math.floor(getLyricItemHeight(lines[resolvedIndex]) / 2);
            offset += 52;
            return {
                lyricLines: displayLines,
                lyricOffset: offset
            };
        },
        syncPlayerState(state: PlayerState) {
            const emptyText = state.currentTrack?.sourceType === 'stream' ? '获取歌词失败' : '本地歌词缺失';
            const builtLyrics = this.buildDisplayLyrics(state.lyricLines, state.currentLyricIndex, emptyText);
            if (this.pendingSeekTarget >= 0 && Math.abs(state.position - this.pendingSeekTarget) <= 2) {
                this.pendingSeekTarget = -1;
            }
            const displayPosition = this.pendingSeekTarget >= 0 ? Math.max(this.pendingSeekTarget, state.position) : state.position;
            const displayProgress = state.duration > 0 ? Math.max(0, Math.min(100, (displayPosition / state.duration) * 100)) : musicPlayer.progressPercent();
            this.playerState = {
                currentTrackPath: state.currentTrack?.path || '',
                currentTrackName: state.currentTrack?.name || '未选择音乐',
                currentTrackArtist: state.currentTrack?.artist || '本地播放',
                currentTrackCover: state.currentTrack?.cover || '',
                isPlaying: state.isPlaying,
                currentTime: displayPosition,
                duration: state.duration,
                lyricLines: builtLyrics.lyricLines,
                lyricOffset: builtLyrics.lyricOffset,
                progressPercent: displayProgress,
                playMode: state.playMode,
                error: state.error,
                playlist: state.playlist || [],
                playlistIndex: state.playlistIndex
            };
        },
        formatPlaybackTime(seconds: number): string {
            return musicPlayer.formatTime(seconds);
        }
    }
});
