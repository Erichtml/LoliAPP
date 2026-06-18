import { defineComponent } from '../utils/compatVue';
import { APP_ID, CURRENT_VERSION, UPDATE_LOG } from './update/update';
import { checkForUpdate, downloadUpdate, installUpdate, UpdateInfo } from '../utils/updateService';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            version: CURRENT_VERSION,
            appId: APP_ID,
            updateLog: UPDATE_LOG,
            updateInfo: null as UpdateInfo | null,
            updateStatus: '',
            updateBusy: false,
            downloadPercent: 0
        };
    },
    async mounted() {
        await this.checkUpdate(false);
    },
    methods: {
        showUpdateStatus(text: string) {
            this.updateStatus = text;
        },
        async checkUpdate(showLatest: boolean = true) {
            if (this.updateBusy) return;
            this.updateBusy = true;
            this.showUpdateStatus('正在检查更�?..');
            try {
                const info = await checkForUpdate();
                this.updateInfo = info;
                if (!info || !info.enabled) {
                    this.showUpdateStatus('更新服务暂不可用');
                } else if (info.available) {
                    this.showUpdateStatus(`发现新版�?${info.version}`);
                } else if (showLatest) {
                    this.showUpdateStatus('已是最新版�?');
                } else {
                    this.updateStatus = '';
                }
            } catch (_error) {
                this.showUpdateStatus('检查更新失�?');
            } finally {
                this.updateBusy = false;
            }
        },
        async installUpdate() {
            if (!this.updateInfo || !this.updateInfo.available || this.updateBusy) return;
            this.updateBusy = true;
            this.downloadPercent = 0;
            this.showUpdateStatus('正在下载更新...');
            const ok = await downloadUpdate(this.updateInfo, (p) => {
                this.downloadPercent = p.percent;
                if (p.total > 0) {
                    this.showUpdateStatus(`下载�?${p.percent}%`);
                }
            });
            if (!ok) {
                this.showUpdateStatus('下载失败，请重试');
                this.updateBusy = false;
                return;
            }
            this.showUpdateStatus('正在安装...');
            const installed = await installUpdate();
            this.showUpdateStatus(installed ? '安装命令已执行，请返回桌面重启应�?' : '更新安装失败');
            this.updateBusy = false;
        }
    }
});
