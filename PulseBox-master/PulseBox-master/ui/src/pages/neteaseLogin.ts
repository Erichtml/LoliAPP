import { defineComponent } from '../utils/compatVue';
import {
    loginWithCellphone,
    loginAnonymously,
    getLoginStatus,
    logoutNetease,
    NeteaseSession,
    createQrLogin,
    checkQrLogin,
    QrLoginState
} from '../utils/musicApi';
import { getGlobalModule } from '../utils/keyboard';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            session: null as NeteaseSession | null,
            qrLogin: null as QrLoginState | null,
            qrPollingTimer: null as number | null,
            loginPhone: '',
            loginPassword: '',
            loginStep: '' as '' | 'phone' | 'password',
            isLoggingIn: false,
            statusText: '',
            inputTaskUuid: '',
            editFinished: null as ((uuid: string, jsonData: string) => void) | null
        };
    },
    async mounted() {
        this.onEditFinished();
        await this.refreshSession();
    },
    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm.closeTextEdit && this.inputTaskUuid) {
            gm.closeTextEdit(this.inputTaskUuid);
        }
        if (gm.textEditFinished && this.editFinished) {
            gm.textEditFinished.off(this.editFinished);
        }
        this.stopQrPolling();
        this.inputTaskUuid = '';
    },
    computed: {
        isLoggedIn() {
            return !!this.session && !this.session.isAnonymous && !!this.session.profile?.userId;
        },
        userDisplayName() {
            return this.session?.profile?.nickname || (this.session?.isAnonymous ? 'Guest mode' : 'Not logged in');
        },
        loginStatusText() {
            if (this.isLoggedIn) {
                return '已登录，可返回音乐页查看日推与个人歌�?';
            }
            if (this.session?.isAnonymous) {
                return '当前为游客模�?';
            }
            return '支持手机号和二维码登�?';
        }
    },
    methods: {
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
        async refreshSession() {
            this.session = await getLoginStatus();
        },
        async openKeyboardFor(field: 'phone' | 'password') {
            const gm = getGlobalModule();
            if (!gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            const isPhone = field === 'phone';
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: isPhone ? this.loginPhone : this.loginPassword,
                placeholder: isPhone ? 'Phone number' : 'Password',
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength: isPhone ? 20 : 64,
                showCursor: true,
                cursorColor: '#ff683d',
                cursorSize: 3,
                confirmButtonDisabledOnTextEmpty: true,
                inputType: isPhone ? 'Number' : 'All',
                multiLinesEditVisible: false,
                capsLockSwitchOn: false,
                enterButtonText: isPhone ? 'Next' : 'Login'
            }));
        },
        async beginPhoneLogin() {
            this.loginStep = 'phone';
            await this.openKeyboardFor('phone');
        },
        async continueLoginInput(text: string) {
            if (this.loginStep === 'phone') {
                this.loginPhone = text;
                this.loginStep = 'password';
                await this.openKeyboardFor('password');
                return;
            }
            if (this.loginStep === 'password') {
                this.loginPassword = text;
                this.loginStep = '';
                await this.submitPhoneLogin();
            }
        },
        async submitPhoneLogin() {
            if (!this.loginPhone || !this.loginPassword) {
                this.showStatus('手机号或密码不能为空');
                return;
            }
            this.isLoggingIn = true;
            try {
                const session = await loginWithCellphone(this.loginPhone, this.loginPassword);
                if (!session) {
                    this.showStatus('登录失败');
                    return;
                }
                this.stopQrPolling();
                this.qrLogin = null;
                await this.refreshSession();
                this.loginPassword = '';
                this.showStatus(`登录成功�?{this.userDisplayName}`);
            } catch (error) {
                this.showStatus('登录异常');
            } finally {
                this.isLoggingIn = false;
            }
        },
        async generateQrLogin() {
            this.stopQrPolling();
            this.isLoggingIn = true;
            try {
                const qrState = await createQrLogin();
                if (!qrState) {
                    this.showStatus('二维码生成失�?');
                    return;
                }
                this.qrLogin = qrState;
                this.startQrPolling(qrState.key);
                this.showStatus('二维码已生成，请使用网易云扫�?');
            } catch (error) {
                this.showStatus('二维码生成失�?');
            } finally {
                this.isLoggingIn = false;
            }
        },
        startQrPolling(key: string) {
            this.stopQrPolling();
            this.qrPollingTimer = setInterval(async () => {
                try {
                    const state = await checkQrLogin(key);
                    if (!state) {
                        return;
                    }
                    this.qrLogin = {
                        ...(this.qrLogin || state),
                        statusCode: state.statusCode,
                        statusText: state.statusText
                    };
                    if (state.statusCode === 803) {
                        this.stopQrPolling();
                        await this.refreshSession();
                        this.showStatus(`登录成功�?{this.userDisplayName}`);
                    } else if (state.statusCode === 800) {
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
        async enterGuestMode() {
            this.isLoggingIn = true;
            try {
                const session = await loginAnonymously();
                if (!session) {
                    this.showStatus('游客模式初始化失�?');
                    return;
                }
                this.stopQrPolling();
                this.qrLogin = null;
                this.session = session;
                this.showStatus('已进入游客模�?');
            } catch (error) {
                this.showStatus('游客模式失败');
            } finally {
                this.isLoggingIn = false;
            }
        },
        async logout() {
            await logoutNetease();
            this.stopQrPolling();
            this.qrLogin = null;
            this.session = null;
            this.showStatus('已退出登�?');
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
                        const cleaned = (result.text || '').replace(/\n/g, '').trim();
                        if (this.loginStep) {
                            await this.continueLoginInput(cleaned);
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
