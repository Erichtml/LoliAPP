import sixi from 'sixi';
import { getSongUrlInfo, getLyric, NETEASE_QUALITY_OPTIONS } from './musicApi';
import { storage } from './musicService';
import { parseLyricsContent } from './lyricParser';

const PLAYER_STATE_KEY = 'player_last_state';

export interface PlayableTrack {
    name: string;
    path: string;
    size: number;
    artist?: string;
    cover?: string;
    lyricText?: string;
    streamUrl?: string;
    sourceType?: 'local' | 'stream';
}

export type DownloadedTrack = PlayableTrack;

export interface ParsedLyricLine {
    time: number;
    text: string;
    translation?: string;
}

export type PlayMode = 'list_loop' | 'list_seq' | 'single' | 'shuffle';

export interface PlayerState {
    currentTrack: PlayableTrack | null;
    isPlaying: boolean;
    position: number;
    duration: number;
    lyricLines: ParsedLyricLine[];
    currentLyricIndex: number;
    error: string;
    playMode: PlayMode;
    playlist: PlayableTrack[];
    playlistIndex: number;
}

const shellInstance = (sixi as any).Shell;
const audioBridgeInstance = (sixi as any).AudioBridge;
const LYRIC_TIME_OFFSET = 0.2;

class MusicPlayerService {
    private listeners: Map<string, Function[]> = new Map();
    private progressTimer: number | null = null;
    private lastSeekPosition: number | null = null;
    private lastSeekAt = 0;
    private isNextTrackPrefetching = false;
    private state: PlayerState = {
        currentTrack: null,
        isPlaying: false,
        position: 0,
        duration: 0,
        lyricLines: [],
        currentLyricIndex: -1,
        error: '',
        playMode: 'list_loop',
        playlist: [],
        playlistIndex: -1
    };

    private get soundPlayer(): SoundPlayer | null {
        return $falcon.soundPlayer || null;
    }

    private get audioBridge(): any | null {
        return audioBridgeInstance || null;
    }

    getState(): PlayerState {
        return {
            ...this.state,
            lyricLines: [...this.state.lyricLines],
            playlist: [...this.state.playlist]
        };
    }

    async savePlayerState(): Promise<void> {
        try {
            if (!this.state.currentTrack) return;
            const snapshot = {
                currentTrack: {
                    name: this.state.currentTrack.name,
                    path: this.state.currentTrack.path,
                    artist: this.state.currentTrack.artist,
                    cover: this.state.currentTrack.cover,
                    sourceType: this.state.currentTrack.sourceType,
                    streamUrl: this.state.currentTrack.streamUrl || '',
                    size: this.state.currentTrack.size || 0
                },
                playlist: this.state.playlist.map((t) => ({
                    name: t.name,
                    path: t.path,
                    artist: t.artist,
                    cover: t.cover,
                    sourceType: t.sourceType,
                    streamUrl: t.streamUrl || '',
                    size: t.size || 0
                })),
                playlistIndex: this.state.playlistIndex,
                playMode: this.state.playMode,
                savedAt: Date.now()
            };
            await storage.set(PLAYER_STATE_KEY, snapshot);
        } catch (_) {}
    }

    async restorePlayerState(): Promise<boolean> {
        try {
            const saved = await storage.get(PLAYER_STATE_KEY);
            if (!saved || !saved.currentTrack || !Array.isArray(saved.playlist) || !saved.playlist.length) {
                return false;
            }
            this.state.playlist = saved.playlist;
            this.state.playlistIndex = typeof saved.playlistIndex === 'number' ? saved.playlistIndex : 0;
            this.state.playMode = saved.playMode || 'list_loop';
            this.state.currentTrack = saved.playlist[this.state.playlistIndex] || saved.playlist[0];
            this.state.isPlaying = false;
            this.state.position = 0;
            this.state.duration = 0;
            this.state.lyricLines = [];
            this.state.currentLyricIndex = -1;
            this.state.error = '';
            this.emit('stateChanged', this.getState());
            return true;
        } catch (_) {
            return false;
        }
    }

    on(event: string, callback: Function) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, []);
        }
        this.listeners.get(event)!.push(callback);
        return () => this.off(event, callback);
    }

    off(event: string, callback: Function) {
        const list = this.listeners.get(event);
        if (!list) return;
        const index = list.indexOf(callback);
        if (index !== -1) {
            list.splice(index, 1);
        }
    }

    private emit(event: string, payload?: any) {
        const list = this.listeners.get(event);
        if (!list) return;
        list.forEach((callback) => {
            try {
                callback(payload);
            } catch (error) {
            }
        });
    }

    private updateState(updates: Partial<PlayerState>) {
        this.state = {
            ...this.state,
            ...updates
        };
        this.state.currentLyricIndex = this.findCurrentLyricIndex(this.state.position, this.state.lyricLines);
        this.emit('stateChanged', this.getState());
    }

    private startProgressTimer() {
        this.stopProgressTimer();
        this.progressTimer = setInterval(() => {
            let position = 0;
            let duration = this.state.duration;

            const player = this.soundPlayer;
            if (player) {
                position = Number(player.getPosition?.() || 0);
                duration = Number(player.getDuration?.() || 0);
                if (duration > 0 && position >= duration - 1 && !this.state.error) {
                    this.playNextModeAction();
                    return;
                }
            } else if (this.audioBridge && this.audioBridge.getPosition) {
                position = Number(this.audioBridge.getPosition() || 0) / 1000;
                duration = Number(this.audioBridge.getDuration?.() || 0) / 1000;
                if (this.audioBridge.checkAudioEOS?.()) {
                    this.playNextModeAction();
                    return;
                }
            } else {
                return;
            }

            const now = Date.now();
            if (this.lastSeekPosition !== null) {
                if (position <= 1 && this.lastSeekPosition > 1 && now - this.lastSeekAt < 1600) {
                    position = this.lastSeekPosition;
                } else if (Math.abs(position - this.lastSeekPosition) <= 2 || now - this.lastSeekAt >= 1600) {
                    this.lastSeekPosition = null;
                } else if (position < this.lastSeekPosition && now - this.lastSeekAt < 1600) {
                    position = this.lastSeekPosition;
                }
            }

            if (duration > 0 && duration - position <= 50 && !this.isNextTrackPrefetching && !this.state.error) {
                this.prefetchNextTrack();
            }

            this.updateState({ position, duration });
        }, 200) as unknown as number;
    }

    private stopProgressTimer() {
        if (this.progressTimer !== null) {
            clearInterval(this.progressTimer);
            this.progressTimer = null;
        }
    }

    private getLyricPath(trackPath: string): string {
        return trackPath.replace(/\.[^.]+$/, '.lrc');
    }

    private normalizeCoverSource(path: string): string {
        if (!path) {
            return '';
        }
        if (path.startsWith('/') && !path.startsWith('file://')) {
            return `file://${path}`;
        }
        return path;
    }

    private async resolveLocalCover(track: PlayableTrack): Promise<string> {
        if (track.cover || track.sourceType === 'stream' || !shellInstance) {
            return this.normalizeCoverSource(track.cover || '');
        }
        const basePath = track.path.replace(/\.[^.]+$/, '');
        const candidates = [
            `${basePath}.jpg`,
            `${basePath}.jpeg`,
            `${basePath}.png`,
            `${basePath}.webp`
        ];
        try {
            await shellInstance.initialize();
            for (const coverPath of candidates) {
                const exists = await shellInstance.fileExists(coverPath);
                if (exists) {
                    return this.normalizeCoverSource(coverPath);
                }
            }
        } catch (error) {
        }
        return '';
    }

    private async readLyricFile(track: PlayableTrack): Promise<string> {
        if (track.lyricText) {
            return track.lyricText;
        }
        if (track.sourceType === 'stream') {
            return '';
        }
        const lyricPath = this.getLyricPath(track.path);
        if (!shellInstance) return '';
        try {
            await shellInstance.initialize();
            const exists = await shellInstance.fileExists(lyricPath);
            if (!exists) {
                return '';
            }
            const result = await shellInstance.readFile(lyricPath);
            return result || '';
        } catch (error) {
            return '';
        }
    }

    private async parseLyrics(content: string): Promise<ParsedLyricLine[]> {
        if (!content) return [];
        try {
            return parseLyricsContent(content);
        } catch (error) {
            return [];
        }
    }

    private findCurrentLyricIndex(position: number, lines: ParsedLyricLine[]): number {
        if (!lines.length) return -1;
        const targetPosition = Math.max(0, position + LYRIC_TIME_OFFSET);
        let index = -1;
        for (let currentIndex = 0; currentIndex < lines.length; currentIndex += 1) {
            if (targetPosition >= lines[currentIndex].time) {
                index = currentIndex;
            } else {
                break;
            }
        }
        return index;
    }

    setPlaylist(tracks: PlayableTrack[], currentTrackPath?: string) {
        const playlist = Array.isArray(tracks) ? tracks.slice() : [];
        let playlistIndex = -1;
        if (currentTrackPath) {
            playlistIndex = playlist.findIndex((item) => item.path === currentTrackPath || item.streamUrl === currentTrackPath);
        }
        if (playlistIndex < 0 && this.state.currentTrack) {
            playlistIndex = playlist.findIndex((item) => item.path === this.state.currentTrack?.path || item.streamUrl === this.state.currentTrack?.streamUrl);
        }
        this.updateState({ playlist, playlistIndex });
        this.savePlayerState();
    }

    setPlayMode(mode: PlayMode) {
        this.updateState({ playMode: mode });
    }

    cyclePlayMode(): PlayMode {
        const nextMode: PlayMode = this.state.playMode === 'list_loop'
            ? 'list_seq'
            : this.state.playMode === 'list_seq'
                ? 'single'
                : this.state.playMode === 'single'
                    ? 'shuffle'
                    : 'list_loop';
        this.updateState({ playMode: nextMode });
        return nextMode;
    }

    async switchAudioDevice(deviceName: string): Promise<boolean> {
        if (!this.audioBridge || !this.audioBridge.setAudioDevice) {
            return false;
        }
        const wasPlaying = this.state.isPlaying;
        const currentTrack = this.state.currentTrack;
        const position = this.state.position;
        this.audioBridge.setAudioDevice(deviceName || 'default');
        if (!currentTrack) {
            return true;
        }
        const ok = await this.play(currentTrack);
        if (ok && position > 0) {
            this.seek(position);
        }
        if (ok && !wasPlaying) {
            this.pause();
        }
        return ok;
    }

    async playNextModeAction(): Promise<void> {
        if (this.state.playMode === 'single') {
            if (this.state.currentTrack) {
                await this.play(this.state.currentTrack);
            } else {
                this.stop();
            }
        } else if (this.state.playMode === 'list_seq') {
            if (this.state.playlistIndex >= this.state.playlist.length - 1 && this.state.playlist.length > 0) {
                this.stop();
            } else {
                await this.playNext();
            }
        } else {
            await this.playNext();
        }
    }

    private resolveNextPlaylistIndex(step: 1 | -1): number {
        const playlist = this.state.playlist || [];
        if (!playlist.length) {
            return -1;
        }
        const currentIndex = this.state.playlistIndex >= 0 ? this.state.playlistIndex : 0;
        if (this.state.playMode === 'shuffle' && playlist.length > 1) {
            let nextIndex = currentIndex;
            while (nextIndex === currentIndex) {
                nextIndex = Math.floor(Math.random() * playlist.length);
            }
            return nextIndex;
        }
        if (this.state.playMode === 'single') {
            return currentIndex;
        }
        const delta = step === 1 ? 1 : -1;
        if (this.state.playMode === 'list_seq') {
            const nextIndex = currentIndex + delta;
            if (nextIndex < 0 || nextIndex >= playlist.length) {
                return -1;
            }
            return nextIndex;
        }
        return (currentIndex + delta + playlist.length) % playlist.length;
    }

    private async prefetchNextTrack() {
        if (this.isNextTrackPrefetching) return;
        const nextIndex = this.resolveNextPlaylistIndex(1);
        if (nextIndex < 0 || nextIndex === this.state.playlistIndex) return;

        const nextTrack = this.state.playlist[nextIndex];
        if (nextTrack.sourceType === 'stream' && !nextTrack.streamUrl && nextTrack.path.startsWith('netease:')) {
            this.isNextTrackPrefetching = true;
            try {
                const hydratedTrack = await this.resolveStreamTrack(nextTrack);
                const newPlaylist = [...this.state.playlist];
                newPlaylist[nextIndex] = hydratedTrack;
                this.updateState({ playlist: newPlaylist });
                this.emit('playlistPrefetched', this.getState());
            } catch (e) {
            } finally {
                this.isNextTrackPrefetching = false;
            }
        }
    }

    private async resolveStreamTrack(track: PlayableTrack): Promise<PlayableTrack> {
        if (track.sourceType !== 'stream' || track.streamUrl || !track.path.startsWith('netease:')) {
            return track;
        }
        const mid = track.path.replace('netease:', '');
        const preferred = await storage.get('netease_download_quality') || 5;
        const info = await getSongUrlInfo(mid, preferred as number, 'netease');
        if (!info || !info.url) {
            throw new Error('鏃犳硶鑾峰彇鎾斁閾炬帴');
        }
        const lyric = track.lyricText || await getLyric(mid, 'netease');
        return {
            ...track,
            streamUrl: info.url,
            lyricText: lyric || ''
        };
    }

    async playNext(): Promise<boolean> {
        const nextIndex = this.resolveNextPlaylistIndex(1);
        if (nextIndex < 0) {
            return false;
        }
        const nextTrack = this.state.playlist[nextIndex];
        const ok = await this.play(nextTrack);
        if (ok) {
            this.updateState({ playlistIndex: nextIndex });
            this.savePlayerState();
        }
        return ok;
    }

    async playPrevious(): Promise<boolean> {
        const previousIndex = this.resolveNextPlaylistIndex(-1);
        if (previousIndex < 0) {
            return false;
        }
        const previousTrack = this.state.playlist[previousIndex];
        const ok = await this.play(previousTrack);
        if (ok) {
            this.updateState({ playlistIndex: previousIndex });
            this.savePlayerState();
        }
        return ok;
    }

    async play(track: PlayableTrack): Promise<boolean> {
        const player = this.soundPlayer;
        if (!player && !(this.audioBridge && this.audioBridge.playAudio)) {
            this.updateState({ error: '鎾斁鍣ㄤ笉鍙敤' });
            return false;
        }

        try {
            this.isNextTrackPrefetching = false;
            let normalizedTrack = { ...track };
            
            normalizedTrack = await this.resolveStreamTrack(normalizedTrack);

            const lyricContent = await this.readLyricFile(normalizedTrack);
            const lyricLines = await this.parseLyrics(lyricContent);
            const cover = await this.resolveLocalCover(normalizedTrack);
            normalizedTrack = {
                ...normalizedTrack,
                cover: this.normalizeCoverSource(normalizedTrack.cover || cover)
            };
            let played = false;
            let duration = 0;
            const source = normalizedTrack.streamUrl || normalizedTrack.path;

            if (player) {
                await player.play(source);
                played = true;
                duration = Number(player.getDuration?.() || 0);
            } else if (this.audioBridge && this.audioBridge.playAudio) {
                played = !!this.audioBridge.playAudio(source);
                duration = Number(this.audioBridge.getDuration?.() || 0) / 1000;
            }

            if (!played) {
                throw new Error('鎾斁澶辫触');
            }

            const playlistIndex = this.state.playlist.findIndex((item) => item.path === normalizedTrack.path || item.streamUrl === normalizedTrack.streamUrl);
            const nextPlaylist = this.state.playlist.slice();
            if (playlistIndex >= 0) {
                nextPlaylist[playlistIndex] = normalizedTrack;
            }
            this.updateState({
                currentTrack: normalizedTrack,
                isPlaying: true,
                position: 0,
                duration,
                lyricLines,
                playlist: nextPlaylist,
                playlistIndex,
                error: ''
            });
            this.startProgressTimer();
            this.prefetchNextTrack();
            this.savePlayerState();
            return true;
        } catch (error: any) {
            this.updateState({
                currentTrack: null,
                isPlaying: false,
                position: 0,
                duration: 0,
                lyricLines: [],
                error: error?.message || '鎾斁澶辫触'
            });
            this.stopProgressTimer();
            return false;
        }
    }

    pause() {
        try {
            const player = this.soundPlayer;
            if (player) {
                player.pause();
            } else if (this.audioBridge && this.audioBridge.pauseAudio) {
                this.audioBridge.pauseAudio();
            } else {
                return;
            }
            this.updateState({ isPlaying: false });
            this.stopProgressTimer();
        } catch (error) {
        }
    }

    resume() {
        try {
            const player = this.soundPlayer;
            if (player) {
                player.resume();
            } else if (this.audioBridge && this.audioBridge.resumeAudio) {
                this.audioBridge.resumeAudio();
            } else {
                return;
            }
            this.updateState({ isPlaying: true, error: '' });
            this.startProgressTimer();
        } catch (error) {
        }
    }

    seek(position: number) {
        const target = Math.max(0, Number(position) || 0);
        try {
            const player = this.soundPlayer;
            if (player && player.seek) {
                this.lastSeekPosition = target;
                this.lastSeekAt = Date.now();
                this.updateState({ position: target });
                player.seek(target);
                return;
            }
            if (this.audioBridge && this.audioBridge.seekAudio) {
                this.lastSeekPosition = target;
                this.lastSeekAt = Date.now();
                this.updateState({ position: target });
                this.audioBridge.seekAudio(Math.floor(target * 1000));
            }
        } catch (error) {
        }
    }

    stop() {
        const player = this.soundPlayer;
        if (player) {
            try {
                player.stop();
            } catch (error) {
            }
        } else if (this.audioBridge && this.audioBridge.stopAudio) {
            try {
                this.audioBridge.stopAudio();
            } catch (error) {
            }
        }
        this.stopProgressTimer();
        this.updateState({
            currentTrack: null,
            isPlaying: false,
            position: 0,
            duration: 0,
            lyricLines: [],
            currentLyricIndex: -1,
            playlistIndex: -1,
            error: ''
        });
    }

    toggle(track?: DownloadedTrack) {
        if (track && this.state.currentTrack?.path !== track.path) {
            return this.play(track);
        }
        if (this.state.isPlaying) {
            this.pause();
            return Promise.resolve(true);
        }
        if (this.state.currentTrack) {
            this.resume();
            return Promise.resolve(true);
        }
        if (track) {
            return this.play(track);
        }
        return Promise.resolve(false);
    }

    formatTime(seconds: number): string {
        const totalSeconds = Math.max(0, Math.floor(seconds || 0));
        const minutes = Math.floor(totalSeconds / 60);
        const remainSeconds = totalSeconds % 60;
        return `${minutes}:${remainSeconds.toString().padStart(2, '0')}`;
    }

    progressPercent(): number {
        if (!this.state.duration) return 0;
        return Math.min(100, Math.max(0, (this.state.position / this.state.duration) * 100));
    }

    getCurrentLyricText(): string {
        const index = this.state.currentLyricIndex;
        if (index < 0 || index >= this.state.lyricLines.length) {
            return this.state.lyricLines.length ? this.state.lyricLines[0].text : '鏆傛棤姝岃瘝';
        }
        return this.state.lyricLines[index].text;
    }

    getCurrentLyricTranslation(): string {
        const index = this.state.currentLyricIndex;
        if (index < 0 || index >= this.state.lyricLines.length) {
            return '';
        }
        return this.state.lyricLines[index].translation || '';
    }

    getLyricWindow(range: number = 2): ParsedLyricLine[] {
        if (!this.state.lyricLines.length) {
            return [];
        }
        const centerIndex = this.state.currentLyricIndex < 0 ? 0 : this.state.currentLyricIndex;
        const start = Math.max(0, centerIndex - range);
        const end = Math.min(this.state.lyricLines.length, centerIndex + range + 1);
        return this.state.lyricLines.slice(start, end);
    }
}

export const musicPlayer = new MusicPlayerService();
