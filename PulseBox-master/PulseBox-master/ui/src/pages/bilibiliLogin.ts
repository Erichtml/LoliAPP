import { defineComponent } from '../utils/compatVue';
import { BilibiliNavProfile, BilibiliQrLoginState, createBilibiliQrLogin, getBilibiliNavProfile, logoutBilibili, pollBilibiliQrLogin } from '../utils/bilibiliApi';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            profile: null as BilibiliNavProfile | null,
            qrLogin: null as BilibiliQrLoginState | null,
            qrPollingTimer: null as number | null,
            isLoading: false,
            statusText: ''
        };
    },
    async mounted() {
        await this.refreshProfile();
    },
    beforeDestroy() {
        this.stopQrPolling();
    },
    computed: {
        isLoggedIn() {
            return !!this.profile?.isLogin;
        },
        userDisplayName() {
            return this.profile?.uname || '未登�?';
        },
        loginStatusText() {
            return this.isLoggedIn ? '已登录，可使用收藏、点赞、投币等功能' : '请使用哔哩哔�?App 扫码登录';
        }
    },
    methods: {
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) this.statusText = '';
            }, duration);
        },
        async refreshProfile() {
            this.profile = await getBilibiliNavProfile();
        },
        async generateQrLogin() {
            this.stopQrPolling();
            this.isLoading = true;
            try {
                const state = await createBilibiliQrLogin();
                if (!state) {
                    this.showStatus('二维码生成失�?');
                    return;
                }
                this.qrLogin = state;
                this.startQrPolling(state.qrcodeKey);
                this.showStatus('二维码已生成');
            } catch (error) {
                this.showStatus('二维码生成失�?');
            } finally {
                this.isLoading = false;
            }
        },
        startQrPolling(qrcodeKey: string) {
            this.stopQrPolling();
            this.qrPollingTimer = setInterval(async () => {
                try {
                    const state = await pollBilibiliQrLogin(qrcodeKey);
                    if (!state) return;
                    this.qrLogin = {
                        ...(this.qrLogin || state),
                        statusCode: state.statusCode,
                        statusText: state.statusText
                    };
                    if (state.statusCode === 0) {
                        this.stopQrPolling();
                        await this.refreshProfile();
                        this.showStatus(`登录成功�?{this.userDisplayName}`);
                    } else if (state.statusCode === 86038) {
                        this.stopQrPolling();
                    }
                } catch (error) {
                }
            }, 2000) as unknown as number;
        },
        stopQrPolling() {
            if (this.qrPollingTimer !== null) {
                clearInterval(this.qrPollingTimer);
                this.qrPollingTimer = null;
            }
        },
        async logout() {
            await logoutBilibili();
            this.stopQrPolling();
            this.qrLogin = null;
            await this.refreshProfile();
            this.showStatus('已退出登�?');
        }
    }
});
