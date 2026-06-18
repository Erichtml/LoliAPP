import { defineComponent } from '../../utils/compatVue';
import { musicPlayer, PlayerState } from '../../utils/musicPlayer';
import { Shell } from 'sixi';
import { checkLicense, isFeatureAllowed, getStatusText, LicenseCache, LicenseStatus } from '../../utils/licenseService';
import { applyAudioDevice, detectBluetoothAudioDevice, getBluetoothAudioPolicy } from '../../utils/bluetoothAudio';
import { checkForUpdate } from '../../utils/updateService';

export type indexOptions = {};
type IndexLicenseStatus = LicenseStatus | 'checking';

const index = defineComponent({
    data() {
        return {
            $page: {} as FalconPage<indexOptions>,
            nowPlaying: {
                name: '暂无播放',
                artist: '',
                cover: '',
                isPlaying: false,
                currentTrackPath: '',
                progressPercent: 0
            },
            statusText: '',
            _statusTimer: null as any,
            _stateHandler: null as ((state: PlayerState) => void) | null,
            _btTimer: null as any,
            lastBtDeviceName: '',
            checkingAuth: true,
            licenseStatus: 'checking' as IndexLicenseStatus,
            licenseInfo: null as LicenseCache | null,
        };
    },

    async mounted() {
        this.syncPlayerState(musicPlayer.getState());
        this._stateHandler = (state: PlayerState) => { this.syncPlayerState(state); };
        musicPlayer.on('stateChanged', this._stateHandler);
        await musicPlayer.restorePlayerState();
        await this.checkAuth();
        this.startBluetoothWatch();
        this.checkAppUpdateOnHome();
    },

    beforeDestroy() {
        if (this._stateHandler) { musicPlayer.off('stateChanged', this._stateHandler); this._stateHandler = null; }
        if (this._statusTimer) { clearTimeout(this._statusTimer); this._statusTimer = null; }
        if (this._btTimer) { clearInterval(this._btTimer); this._btTimer = null; }
    },

    computed: {},

    methods: {
        startBluetoothWatch() {
            this.checkBluetoothAudio();
            if (this._btTimer) clearInterval(this._btTimer);
            this._btTimer = setInterval(() => { this.checkBluetoothAudio(); }, 5000);
        },
        async checkBluetoothAudio() {
            try {
                const device = await detectBluetoothAudioDevice();
                if (!device) {
                    this.lastBtDeviceName = '';
                    return;
                }
                if (device.name === this.lastBtDeviceName) return;
                this.lastBtDeviceName = device.name;
                const policy = await getBluetoothAudioPolicy();
                if (policy === 'always') {
                    await applyAudioDevice(device.name);
                    this.showStatus('已自动切换到蓝牙输出');
                } else if (policy !== 'never') {
                    $falcon.navTo('bluetoothAudioPrompt', {
                        name: device.name,
                        description: device.description,
                        mac: device.mac || ''
                    });
                }
            } catch (e) {
            }
        },
        async checkAuth() {
            try {
                this.showStatus('正在验证授权...');
                await Shell.initialize();
                this.licenseInfo = await checkLicense();
                this.licenseStatus = this.licenseInfo.status;
                this.checkingAuth = false;
                if (this.licenseStatus === 'banned') {
                    this.showStatus('设备已被封禁，所有功能不可用');
                } else {
                    this.showStatus(getStatusText(this.licenseInfo.status));
                }
            } catch (error) {
                this.licenseStatus = 'expired';
                this.checkingAuth = false;
                this.showStatus('授权验证异常，已降级为基础模式');
            }
        },
        isBanned() {
            return this.licenseStatus === 'banned';
        },
        hasFeatureAccess() {
            if (this.licenseStatus === 'checking') return false;
            return isFeatureAllowed(this.licenseStatus);
        },
        openLicense() {
            $falcon.navTo('licensePage', {});
        },
        async checkAppUpdateOnHome() {
            try {
                const info = await checkForUpdate();
                if (info && info.enabled && info.available) {
                    $falcon.navTo('updatePage', {});
                }
            } catch (e) {
            }
        },
        syncPlayerState(state: PlayerState) {
            const progressPercent = state.duration > 0 ? Math.max(0, Math.min(100, (state.position / state.duration) * 100)) : 0;
            this.nowPlaying = {
                name: state.currentTrack?.name || '暂无播放',
                artist: state.currentTrack?.artist || '',
                cover: state.currentTrack?.cover || '',
                isPlaying: state.isPlaying,
                currentTrackPath: state.currentTrack?.path || '',
                progressPercent
            };
        },
        openOnlineMusic() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            if (!this.hasFeatureAccess()) { this.showStatus('授权已过期，请激�?'); return; }
            $falcon.navTo('onlineMusic', {});
        },
        openBilibili() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            if (!this.hasFeatureAccess()) { this.showStatus('授权已过期，请激�?'); return; }
            $falcon.navTo('bilibiliHome', {});
        },
        openLocalPlayer() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            $falcon.navTo('localPlayer', {});
        },
        openAiChat() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            if (!this.hasFeatureAccess()) { this.showStatus('授权已过期，请激�?'); return; }
            $falcon.navTo('aiChat', {});
        },
        openDeviceInfo() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            $falcon.navTo('deviceInfo', {});
        },
        openSettings() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            $falcon.navTo('settingsPage', {});
        },
        openFileManager() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            $falcon.navTo('fileManager', {});
        },
        openNowPlaying() {
            if (this.checkingAuth) return;
            if (this.isBanned()) { this.showStatus('设备已被封禁'); return; }
            if (this.nowPlaying.currentTrackPath) {
                const currentTrack = musicPlayer.getState().currentTrack;
                const sourcePage = currentTrack && currentTrack.sourceType === 'stream' ? 'onlineMusic' : '';
                $falcon.navTo('fullscreenPlayer', { sourcePage });
            }
        },
        showStatus(msg: string) {
            if (this._statusTimer) { clearTimeout(this._statusTimer); this._statusTimer = null; }
            this.statusText = msg;
            this._statusTimer = setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
                this._statusTimer = null;
            }, 3000);
        }
    }
});

export default index;
