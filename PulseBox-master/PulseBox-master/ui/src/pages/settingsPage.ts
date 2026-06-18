import { defineComponent } from '../utils/compatVue';
import { aiConfig } from '../utils/aiConfig';
import { musicConfig } from '../utils/musicConfig';
import { bilibiliConfig, normalizeBilibiliCookieInput } from '../utils/bilibiliConfig';
import { storage } from '../utils/musicService';
import { NETEASE_QUALITY_OPTIONS } from '../utils/musicApi';
import { getGlobalModule } from '../utils/keyboard';
import { createQrPng } from '../utils/bilibiliQr';
import { Shell } from 'sixi';
import { setBilibiliLogEnabled, getBilibiliLogEnabled } from '../utils/bilibiliApi';
import { applyAudioDevice, getBluetoothAudioPolicy, getCurrentAudioDevice, listAudioDevices, setBluetoothAudioPolicy, BluetoothAudioPolicy } from '../utils/bluetoothAudio';

const NETEASE_QUALITY_KEY = 'netease_download_quality';
const HTTP_PORT_KEY = 'http_server_port';
const BILIBILI_PRELOAD_SECONDS_KEY = 'bilibili_preload_seconds';
const HTTP_ROOT_KEY = 'http_server_root';
const LYRIC_DISPLAY_MODE_KEY = 'lyric_display_mode';
const HTTP_HOST_LOCAL = '127.0.0.1';
const HTTP_HOST_ALL = '0.0.0.0';
const HTTP_PING_PATH = '/__ping__';
const HTTP_QR_DIR = '/userdisk/Favorite/http-server';
const HTTP_QR_PATH = `${HTTP_QR_DIR}/http-server-qr.svg`;

type HttpBindMode = 'local' | 'all';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            neteaseApiBase: '',
            bilibiliApiBase: 'https://api.bilibili.com',
            bilibiliCookie: '',
            bilibiliPreloadSeconds: 5,
            neteasePlaybackQuality: 5,
            enableAIStream: true,
            aiBaseUrl: '',
            aiApiKey: '',
            aiDefaultModel: '',
            aiMaxTokens: 2048,
            aiTemperature: 0.7,
            httpServerRunning: false,
            httpServerPort: 18080,
            httpServerHost: HTTP_HOST_LOCAL,
            httpServerRoot: '/root',
            lyricDisplayMode: 'stable',
            bilibiliLogEnabled: true,
            audioDevices: [] as { name: string; description: string; isBluetooth: boolean; mac?: string }[],
            currentAudioDevice: 'default',
            bluetoothAudioPolicy: 'ask' as BluetoothAudioPolicy,
            expandedSection: 'http',
            httpServerUrl: '',
            httpServerQrPath: '',
            deviceIp: '',
            settingsField: '',
            neteaseQualityOptions: NETEASE_QUALITY_OPTIONS,
            statusText: '',
            inputTaskUuid: '',
            editFinished: null as ((uuid: string, jsonData: string) => void) | null
        };
    },
    async mounted() {
        await this.loadPlaybackQuality();
        await this.loadBilibiliSettings();
        await this.loadAISettings();
        await this.loadHttpServerSettings();
        await this.loadLyricDisplayMode();
        this.bilibiliLogEnabled = getBilibiliLogEnabled();
        await this.loadAudioDevices();
        this.onEditFinished();
    },
    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm && gm.textEditFinished && gm.textEditFinished.off && this.editFinished) {
            gm.textEditFinished.off(this.editFinished);
        }
        if (gm && gm.closeTextEdit && this.inputTaskUuid) {
            gm.closeTextEdit(this.inputTaskUuid);
        }
        this.inputTaskUuid = '';
    },
    computed: {
        httpBindMode(): HttpBindMode {
            return this.httpServerHost === HTTP_HOST_ALL ? 'all' : 'local';
        },
        httpBindModeLabel(): string {
            return this.httpBindMode === 'all' ? 'All networks' : 'Local only';
        },
        httpServerAddressText(): string {
            if (!this.httpServerRunning) {
                return '未启�?';
            }
            if (this.httpBindMode !== 'all') {
                return '仅本机访问，扫码不可�?';
            }
            if (!this.httpServerUrl) {
                return '正在获取局域网地址';
            }
            return this.httpServerUrl;
        },
        httpServerQrHintText(): string {
            if (!this.httpServerRunning) {
                return '请先启动本地 HTTP 服务';
            }
            if (this.httpBindMode !== 'all') {
                return '切到“全部网络访问”后才会生成局域网二维�?';
            }
            if (!this.deviceIp) {
                return '未获取到设备局域网地址';
            }
            return '手机扫码可直接打开局域网地址';
        }
    },
    methods: {
        showStatus(msg: string) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) this.statusText = '';
            }, 1800);
        },
        toggleSection(section: string) {
            this.expandedSection = this.expandedSection === section ? '' : section;
        },
        isSectionExpanded(section: string) {
            return this.expandedSection === section;
        },
        toggleBilibiliLog() {
            this.bilibiliLogEnabled = !this.bilibiliLogEnabled;
            setBilibiliLogEnabled(this.bilibiliLogEnabled);
            this.showStatus(this.bilibiliLogEnabled ? '日志已开�?' : '日志已关�?');
        },
        async loadAudioDevices() {
            try {
                this.audioDevices = await listAudioDevices();
                this.currentAudioDevice = await getCurrentAudioDevice();
                this.bluetoothAudioPolicy = await getBluetoothAudioPolicy();
            } catch (e) {
            }
        },
        async selectAudioDevice(device: { name: string; description: string; isBluetooth: boolean; mac?: string }) {
            try {
                await applyAudioDevice(device.name);
                this.currentAudioDevice = device.name;
                this.showStatus(device.isBluetooth ? '已切换蓝牙音频输�?' : '已切�? ' + (device.description || device.name));
            } catch (e) {
                this.showStatus('切换音频失败');
            }
        },
        async resetAudioDevice() {
            try {
                await applyAudioDevice('default');
                this.currentAudioDevice = 'default';
                this.showStatus('已恢复默认音频输�?');
            } catch (e) {
                this.showStatus('恢复失败');
            }
        },
        async setBluetoothPolicy(policy: BluetoothAudioPolicy) {
            this.bluetoothAudioPolicy = policy;
            await setBluetoothAudioPolicy(policy);
            this.showStatus(policy === 'always' ? '已默认切换蓝�?' : policy === 'never' ? '已默认不用蓝�?' : '连接时会询问');
        },
        onEditFinished() {
            const gm = getGlobalModule();
            this.editFinished = async (uuid: string, jsonData: string) => {
                if (uuid === this.inputTaskUuid) {
                    try {
                        const result = JSON.parse(jsonData);
                        if (result.editConfirmed) {
                            await this.applyInputValue((result.text || '').replace(/\n/g, '').trim());
                        }
                    } catch (e) {
                    }
                    this.inputTaskUuid = '';
                    this.settingsField = '';
                }
            };
            if (gm && gm.textEditFinished) {
                gm.textEditFinished.on(this.editFinished);
            }
        },
        async refreshDeviceIp() {
            if (!Shell) {
                this.deviceIp = '';
                return;
            }
            try {
                await Shell.initialize();
                const info = await Shell.getDeviceInfo();
                const ip = String(info?.ip || '').trim();
                this.deviceIp = ip && ip !== '未知' ? ip : '';
            } catch (e) {
                this.deviceIp = '';
            }
        },
        clearHttpServerQrState() {
            this.httpServerUrl = '';
            this.httpServerQrPath = '';
        },
        async refreshHttpServerQr() {
            this.clearHttpServerQrState();
            if (!this.httpServerRunning || this.httpServerHost !== HTTP_HOST_ALL || !this.deviceIp || !Shell) {
                return;
            }
            try {
                await Shell.initialize();
                await Shell.makeDirs(HTTP_QR_DIR);
                const url = `http://${this.deviceIp}:${this.httpServerPort}/`;
                await createQrPng(HTTP_QR_PATH, url);
                this.httpServerUrl = url;
                this.httpServerQrPath = `file://${HTTP_QR_PATH}`;
            } catch (error) {
                this.clearHttpServerQrState();
            }
        },
        async loadHttpServerSettings() {
            const port = await storage.get(HTTP_PORT_KEY);
            if (port && !isNaN(parseInt(port))) {
                this.httpServerPort = parseInt(port);
            }
            this.httpServerHost = HTTP_HOST_LOCAL;
            const rootPath = await storage.get(HTTP_ROOT_KEY);
            if (rootPath) {
                this.httpServerRoot = rootPath;
            }
            await this.refreshDeviceIp();
            if (Shell) {
                try {
                    await Shell.initialize();
                    const info = await Shell.getLocalHttpServerInfo();
                    this.httpServerRunning = !!info.running;
                    this.httpServerHost = info.running && info.host === HTTP_HOST_ALL ? HTTP_HOST_ALL : HTTP_HOST_LOCAL;
                } catch (e) {
                }
            }
            await this.refreshHttpServerQr();
        },
        async ensureHttpServerRunning() {
            await Shell.initialize();
            if (!this.httpServerRunning) {
                const res = await Shell.startLocalHttpServer({
                    port: this.httpServerPort,
                    host: this.httpServerHost,
                    rootPath: this.httpServerRoot || '/root'
                });
                this.httpServerRunning = !!res.running;
                this.httpServerHost = res.host === HTTP_HOST_ALL ? HTTP_HOST_ALL : HTTP_HOST_LOCAL;
            }
            return await Shell.getLocalHttpServerInfo();
        },
        async restartHttpServerIfRunning() {
            if (!Shell || !this.httpServerRunning) {
                return;
            }
            await Shell.initialize();
            await Shell.stopLocalHttpServer();
            const started = await Shell.startLocalHttpServer({
                port: this.httpServerPort,
                host: this.httpServerHost,
                rootPath: this.httpServerRoot || '/root'
            });
            this.httpServerRunning = !!started.running;
            this.httpServerHost = started.host === HTTP_HOST_ALL ? HTTP_HOST_ALL : HTTP_HOST_LOCAL;
        },
        async toggleHttpServer() {
            if (!Shell) {
                this.showStatus('Shell 模块不可�?');
                return;
            }
            try {
                await Shell.initialize();
                if (this.httpServerRunning) {
                    const res = await Shell.stopLocalHttpServer();
                    this.httpServerRunning = !!res.running;
                    this.httpServerHost = HTTP_HOST_LOCAL;
                    await this.refreshHttpServerQr();
                    this.showStatus('本地服务已停�?');
                } else {
                    const res = await Shell.startLocalHttpServer({
                        port: this.httpServerPort,
                        host: this.httpServerHost,
                        rootPath: this.httpServerRoot || '/root'
                    });
                    this.httpServerRunning = !!res.running;
                    this.httpServerHost = res.host === HTTP_HOST_ALL ? HTTP_HOST_ALL : HTTP_HOST_LOCAL;
                    await this.refreshDeviceIp();
                    await this.refreshHttpServerQr();
                    this.showStatus('本地服务已启�?');
                }
            } catch (e) {
                this.showStatus('操作失败');
            }
        },
        async setHttpBindMode(mode: HttpBindMode) {
            const nextHost = mode === 'all' ? HTTP_HOST_ALL : HTTP_HOST_LOCAL;
            if (this.httpServerHost === nextHost) {
                this.showStatus(mode === 'all' ? '当前已是全部网络模式' : '当前已是仅本机模�?');
                return;
            }
            this.httpServerHost = nextHost;
            try {
                await this.restartHttpServerIfRunning();
                await this.refreshDeviceIp();
                await this.refreshHttpServerQr();
                this.showStatus(mode === 'all' ? '已切到全部网络，仅本次运行有�?' : '已切到仅本机访问');
            } catch (error) {
                this.showStatus('切换绑定地址失败');
            }
        },
        async testHttpServer() {
            if (!Shell || !this.httpServerRunning) {
                this.showStatus('请先启动本地服务');
                return;
            }
            try {
                await Shell.initialize();
                this.showStatus('测试�?..');
                const res = await Shell.httpRequest({
                    method: 'GET',
                    url: `http://${HTTP_HOST_LOCAL}:${this.httpServerPort}${HTTP_PING_PATH}`,
                    timeout: 2,
                    connectTimeout: 2,
                    followLocation: false
                });
                if (res && res.status === 200) {
                    this.showStatus('测试成功');
                } else {
                    this.showStatus(`响应异常 (HTTP ${res?.status || '未知'})`);
                }
            } catch (e) {
                this.showStatus('测试失败：服务未响应');
            }
        },
        testVideoPlayer() {
            $falcon.navTo('falcon://8001661999525016/index', {
                url: 'https://media.w3.org/2010/05/sintel/trailer.mp4',
                title: 'Sintel Trailer'
            });
        },
        async rebootDevice() {
            if (!Shell) {
                this.showStatus('Shell 模块不可�?');
                return;
            }
            try {
                await Shell.initialize();
                this.showStatus('设备重启�?..');
                await Shell.exec('reboot');
            } catch (e) {
                this.showStatus('重启失败');
            }
        },
        openDeviceInfo() {
            $falcon.navTo('deviceInfo', {});
        },
        editHttpServerPort() {
            this.settingsField = 'httpServerPort';
            this.openKeyboard();
        },
        editHttpServerHost() {
            this.setHttpBindMode(this.httpBindMode === 'local' ? 'all' : 'local');
        },
        editHttpServerRoot() {
            this.settingsField = 'httpServerRoot';
            this.openKeyboard();
        },
        async applyInputValue(cleaned: string) {
            if (this.settingsField === 'httpServerPort') {
                const port = parseInt(cleaned);
                if (port > 0 && port < 65536) {
                    this.httpServerPort = port;
                    await storage.set(HTTP_PORT_KEY, port);
                    if (this.httpServerRunning) {
                        await this.restartHttpServerIfRunning();
                    }
                    await this.refreshHttpServerQr();
                    this.showStatus('端口已更�?');
                } else {
                    this.showStatus('端口必须�?1-65535 之间的数�?');
                }
            } else if (this.settingsField === 'httpServerRoot') {
                if (cleaned.startsWith('/')) {
                    this.httpServerRoot = cleaned;
                    await storage.set(HTTP_ROOT_KEY, cleaned);
                    if (this.httpServerRunning) {
                        await this.restartHttpServerIfRunning();
                    }
                    await this.refreshHttpServerQr();
                    this.showStatus('根目录已更新');
                } else {
                    this.showStatus('必须是绝对路�?');
                }
            } else if (this.settingsField === 'neteaseApiBase') {
                this.neteaseApiBase = cleaned || 'https://example.com';
                await musicConfig.save({ neteaseApiBase: this.neteaseApiBase });
                this.showStatus('网易�?API 地址已更�?');
            } else if (this.settingsField === 'bilibiliApiBase') {
                this.bilibiliApiBase = cleaned || 'https://api.bilibili.com';
                await bilibiliConfig.save({ apiBase: this.bilibiliApiBase });
                this.showStatus('B�?API 地址已更�?');
            } else if (this.settingsField === 'bilibiliCookie') {
                const normalizedCookie = normalizeBilibiliCookieInput(cleaned);
                this.bilibiliCookie = normalizedCookie;
                await bilibiliConfig.save({ cookie: normalizedCookie });
                this.showStatus(normalizedCookie ? 'B�?Cookie 已导�?' : 'B�?Cookie 已清�?');
            } else if (this.settingsField === 'bilibiliPreloadSeconds') {
                const seconds = parseInt(cleaned);
                if (seconds >= 0 && seconds <= 60) {
                    this.bilibiliPreloadSeconds = seconds;
                    await storage.set(BILIBILI_PRELOAD_SECONDS_KEY, seconds);
                    await bilibiliConfig.save({ preloadSeconds: seconds });
                    this.showStatus('B站预缓存等待时间已更�?');
                } else {
                    this.showStatus('请输�?0-60 �?');
                }
            } else if (this.settingsField === 'aiBaseUrl') {
                this.aiBaseUrl = cleaned;
                await aiConfig.save({ baseUrl: cleaned });
                this.showStatus(cleaned ? 'AI 接口地址已更�?' : 'AI 接口地址已清�?');
            } else if (this.settingsField === 'aiApiKey') {
                this.aiApiKey = cleaned;
                await aiConfig.save({ apiKey: cleaned });
                this.showStatus(cleaned ? 'AI API Key 已更�?' : 'AI API Key 已清�?');
            } else if (this.settingsField === 'aiDefaultModel') {
                this.aiDefaultModel = cleaned;
                await aiConfig.save({ defaultModel: cleaned });
                this.showStatus(cleaned ? '默认模型已更�?' : '默认模型已清�?');
            } else if (this.settingsField === 'aiMaxTokens') {
                const val = parseInt(cleaned);
                if (val > 0 && val <= 100000) {
                    this.aiMaxTokens = val;
                    await aiConfig.save({ maxTokens: val });
                    this.showStatus('最�?Token 已更�?');
                } else {
                    this.showStatus('Token 范围应为 1-100000');
                }
            } else if (this.settingsField === 'aiTemperature') {
                const val = parseFloat(cleaned);
                if (val >= 0 && val <= 2) {
                    this.aiTemperature = val;
                    await aiConfig.save({ temperature: val });
                    this.showStatus('温度已更�?');
                } else {
                    this.showStatus('温度范围应为 0-2');
                }
            }
        },
        openKeyboard() {
            const gm = getGlobalModule();
            if (!gm || !gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            let text = '';
            let placeholder = '请输入内�?';
            let maxlength = 64;
            let inputType = 'All';
            let confirmButtonDisabledOnTextEmpty = true;

            if (this.settingsField === 'httpServerPort') {
                text = String(this.httpServerPort);
                placeholder = '请输�?1-65535 的端口号';
                maxlength = 5;
            } else if (this.settingsField === 'httpServerRoot') {
                text = this.httpServerRoot;
                placeholder = '请输入绝对路径作为根目录';
                maxlength = 128;
            } else if (this.settingsField === 'neteaseApiBase') {
                text = this.neteaseApiBase;
                placeholder = '请输入网易云 API 地址';
                maxlength = 256;
                confirmButtonDisabledOnTextEmpty = false;
            } else if (this.settingsField === 'bilibiliApiBase') {
                text = this.bilibiliApiBase;
                placeholder = '请输�?B�?API 地址';
                maxlength = 256;
                confirmButtonDisabledOnTextEmpty = false;
            } else if (this.settingsField === 'bilibiliCookie') {
                text = this.bilibiliCookie;
                placeholder = '可粘贴整�?Cookie 或带 cookies 字段�?JSON';
                maxlength = 8192;
                confirmButtonDisabledOnTextEmpty = false;
            } else if (this.settingsField === 'bilibiliPreloadSeconds') {
                text = String(this.bilibiliPreloadSeconds);
                placeholder = '请输�?0-60 �?';
                maxlength = 2;
            } else if (this.settingsField === 'aiBaseUrl') {
                text = this.aiBaseUrl;
                placeholder = '请输�?AI 接口地址';
                maxlength = 256;
            } else if (this.settingsField === 'aiApiKey') {
                text = this.aiApiKey;
                placeholder = '请输�?AI API Key';
                maxlength = 256;
                confirmButtonDisabledOnTextEmpty = false;
            } else if (this.settingsField === 'aiDefaultModel') {
                text = this.aiDefaultModel;
                placeholder = '请输入默认模型名';
                maxlength = 128;
            } else if (this.settingsField === 'aiTemperature') {
                text = String(this.aiTemperature);
                placeholder = '请输�?0 �?2 的温�?';
                maxlength = 8;
            } else {
                text = String(this.aiMaxTokens);
                placeholder = '请输入最�?Token';
                maxlength = 8;
            }

            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text,
                placeholder,
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength,
                showCursor: true,
                cursorColor: '#3EA6FF',
                cursorSize: 3,
                confirmButtonDisabledOnTextEmpty,
                inputType,
                multiLinesEditVisible: false,
                capsLockSwitchOn: false,
                enterButtonText: '确认'
            }));
        },
        async loadPlaybackQuality() {
            const config = await musicConfig.load();
            this.neteaseApiBase = config.neteaseApiBase || 'https://example.com';

            const neteaseQuality = await storage.get(NETEASE_QUALITY_KEY);
            if (neteaseQuality && NETEASE_QUALITY_OPTIONS.some((q) => q.code === neteaseQuality)) {
                this.neteasePlaybackQuality = neteaseQuality;
            }
        },
        async loadLyricDisplayMode() {
            const mode = await storage.get(LYRIC_DISPLAY_MODE_KEY);
            this.lyricDisplayMode = mode === 'animated' ? 'animated' : 'stable';
        },
        async setLyricDisplayMode(mode: 'stable' | 'animated') {
            this.lyricDisplayMode = mode;
            await storage.set(LYRIC_DISPLAY_MODE_KEY, mode);
            this.showStatus(mode === 'animated' ? '已切换到动画模式，歌词可能轻微偏�?' : '已切换到稳定模式');
        },
        async loadBilibiliSettings() {
            const config = await bilibiliConfig.load();
            this.bilibiliApiBase = config.apiBase || 'https://api.bilibili.com';
            this.bilibiliCookie = config.cookie || '';
            const preloadSeconds = await storage.get(BILIBILI_PRELOAD_SECONDS_KEY);
            this.bilibiliPreloadSeconds = typeof preloadSeconds === 'number' ? preloadSeconds : (config.preloadSeconds || 5);
        },
        async loadAISettings() {
            const config = await aiConfig.load();
            this.enableAIStream = config.enableStream !== false;
            this.aiBaseUrl = config.baseUrl || '';
            this.aiApiKey = config.apiKey || '';
            this.aiDefaultModel = config.defaultModel || '';
            this.aiMaxTokens = config.maxTokens || 2048;
            this.aiTemperature = config.temperature || 0.7;
        },
        editNeteaseApiBase() {
            this.settingsField = 'neteaseApiBase';
            this.openKeyboard();
        },
        editBilibiliApiBase() {
            this.settingsField = 'bilibiliApiBase';
            this.openKeyboard();
        },
        editBilibiliCookie() {
            this.settingsField = 'bilibiliCookie';
            this.openKeyboard();
        },
        editBilibiliPreloadSeconds() {
            this.settingsField = 'bilibiliPreloadSeconds';
            this.openKeyboard();
        },
        openBilibiliLogin() {
            $falcon.navTo('bilibiliLogin', {});
        },
        async setNeteaseQuality(quality: number) {
            this.neteasePlaybackQuality = quality;
            await storage.set(NETEASE_QUALITY_KEY, quality);
            this.showStatus('网易云播放音质已更新');
        },
        async toggleAIStream() {
            this.enableAIStream = !this.enableAIStream;
            await aiConfig.save({ enableStream: this.enableAIStream });
            this.showStatus(this.enableAIStream ? '流式输出已开�?' : '流式输出已关�?');
        },
        editAIBaseUrl() {
            this.settingsField = 'aiBaseUrl';
            this.openKeyboard();
        },
        editAIApiKey() {
            this.settingsField = 'aiApiKey';
            this.openKeyboard();
        },
        editAIDefaultModel() {
            this.settingsField = 'aiDefaultModel';
            this.openKeyboard();
        },
        editAIMaxTokens() {
            this.settingsField = 'aiMaxTokens';
            this.openKeyboard();
        },
        editAITemperature() {
            this.settingsField = 'aiTemperature';
            this.openKeyboard();
        },
        openAboutPage() {
            $falcon.navTo('aboutPage', {});
        },
        openFileManager() {
            $falcon.navTo('fileManager', {});
        }
    }
});
