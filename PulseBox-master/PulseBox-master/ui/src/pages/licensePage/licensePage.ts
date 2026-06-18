import { defineComponent } from '../../utils/compatVue';
import { checkLicense, getStatusText, getRemainingTime, getPlanLabel, isFeatureAllowed, redeemLicense, LicenseCache } from '../../utils/licenseService';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            isLoading: true,
            licenseInfo: null as LicenseCache | null,
            shortDeviceId: '',
            boundQQ: '',
            requireQQBinding: false,
            statusText: '',
            _statusTimer: null as any,
            licenseKeyInput: '',
            redeeming: false
        };
    },

    async mounted() {
        await this.loadLicenseInfo();
    },

    beforeDestroy() {
        if (this._statusTimer) { clearTimeout(this._statusTimer); this._statusTimer = null; }
    },

    computed: {
        statusLabel(): string {
            return this.licenseInfo ? getStatusText(this.licenseInfo.status) : '加载�?';
        },
        isExpired(): boolean {
            return this.licenseInfo?.status === 'expired';
        },
        isActive(): boolean {
            return this.licenseInfo ? isFeatureAllowed(this.licenseInfo.status) : false;
        },
        isTrial(): boolean {
            return this.licenseInfo?.status === 'trial';
        },
        hasExpiry(): boolean {
            return !!(this.licenseInfo && (this.licenseInfo.expires_at || this.licenseInfo.trial_end));
        },
        expiresText(): string {
            if (!this.licenseInfo) return '未知';
            const t = this.licenseInfo.expires_at || this.licenseInfo.trial_end;
            if (!t) return '未知';
            return getRemainingTime(t);
        },
        planLabel(): string {
            return this.licenseInfo ? getPlanLabel(this.licenseInfo.plan_name) : '';
        },
        swapsInfo(): string {
            if (!this.licenseInfo || !this.licenseInfo.max_swaps) return '';
            const r = this.licenseInfo.swaps_remaining ?? (this.licenseInfo.max_swaps - (this.licenseInfo.swap_count || 0));
            return `换绑: ${this.licenseInfo.swap_count || 0}/${this.licenseInfo.max_swaps} (剩余${r}�?`;
        },
        canPurchaseInBrowser(): boolean {
            return this.licenseInfo?.expires_at !== -1;
        }
    },

    methods: {
        showStatus(msg: string, duration = 3000) {
            if (this._statusTimer) { clearTimeout(this._statusTimer); this._statusTimer = null; }
            this.statusText = msg;
            this._statusTimer = setTimeout(() => { if (this.statusText === msg) this.statusText = ''; this._statusTimer = null; }, duration);
        },

        async loadLicenseInfo() {
            this.isLoading = true;
            try {
                this.licenseInfo = await checkLicense();
                this.shortDeviceId = this.licenseInfo.short_id || '';
                this.boundQQ = this.licenseInfo.bound_qq || '';
                this.requireQQBinding = !!this.licenseInfo.require_qq_binding;
            } catch (e) {
                this.showStatus('加载失败');
            } finally {
                this.isLoading = false;
            }
        },

        async refreshStatus() {
            this.isLoading = true;
            try {
                this.licenseInfo = await checkLicense(true);
                this.shortDeviceId = this.licenseInfo.short_id || '';
                this.boundQQ = this.licenseInfo.bound_qq || '';
                this.requireQQBinding = !!this.licenseInfo.require_qq_binding;
                this.showStatus('已刷�?', 2000);
            } catch (e) {
                this.showStatus('刷新失败');
            } finally {
                this.isLoading = false;
            }
        },

        copyDeviceId() {
            this.showStatus('设备 ID: ' + this.shortDeviceId, 5000);
        },


        async redeemAction() {
            const key = this.licenseKeyInput.trim();
            if (!key || this.redeeming) return;
            this.redeeming = true;
            try {
                const r = await redeemLicense(key);
                if (r.success) {
                    this.showStatus('激活成功！', 3000);
                    this.licenseKeyInput = '';
                    await this.loadLicenseInfo();
                } else {
                    this.showStatus(r.error || '激活失�?');
                }
            } catch (e) {
                this.showStatus('网络错误');
            } finally {
                this.redeeming = false;
            }
        }
    }
});
