import { defineComponent } from '../utils/compatVue';
import { musicDownloader } from '../utils/musicService';
import { musicPlayer, DownloadedTrack, PlayerState } from '../utils/musicPlayer';
import { formatFileSize } from '../utils/musicApi';

export type localPlayerOptions = {};

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<localPlayerOptions>,
            downloadedFiles: [] as { name: string; path: string; size: number }[],
            isLoadingFiles: false,
            playerState: {
                currentTrackPath: ''
            }
        };
    },
    async mounted() {
        await this.loadDownloadedFiles();
        this.syncPlayerState(musicPlayer.getState());
        musicPlayer.on('stateChanged', (state: PlayerState) => {
            this.syncPlayerState(state);
        });
    },
    methods: {
        enterPlayerView() {
            if (this.playerState.currentTrackPath) {
                const currentTrack = musicPlayer.getState().currentTrack;
                const sourcePage = currentTrack && currentTrack.sourceType === 'stream' ? 'onlineMusic' : '';
                $falcon.navTo('fullscreenPlayer', { sourcePage });
            }
        },
        async loadDownloadedFiles() {
            this.isLoadingFiles = true;
            this.downloadedFiles = await musicDownloader.getDownloadedMusic();
            musicPlayer.setPlaylist(this.downloadedFiles.map((file: { name: string; path: string; size: number }) => ({ ...file, sourceType: 'local' as const })), this.playerState.currentTrackPath);
            this.isLoadingFiles = false;
        },
        async playAndEnter(file: { name: string; path: string; size: number }) {
            const success = await musicPlayer.play(file as DownloadedTrack);
            if (success) {
                $falcon.navTo('fullscreenPlayer', {});
            }
        },
        async playAll() {
            if (this.downloadedFiles.length > 0) {
                const success = await musicPlayer.play(this.downloadedFiles[0] as DownloadedTrack);
                if (success) {
                    $falcon.navTo('fullscreenPlayer', {});
                }
            }
        },
        syncPlayerState(state: PlayerState) {
            this.playerState = {
                currentTrackPath: state.currentTrack?.path || ''
            };
        },
        formatSize(bytes: number): string {
            return formatFileSize(bytes);
        }
    }
});
