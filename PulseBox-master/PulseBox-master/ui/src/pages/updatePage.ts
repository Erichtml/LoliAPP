import { defineComponent } from '../utils/compatVue';
import { Shell } from 'sixi';
import { checkForUpdate, downloadUpdate, installUpdate, UpdateInfo, DownloadProgress } from '../utils/updateService';
import { CURRENT_VERSION } from './update/update';

function formatSize(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            currentVersion: CURRENT_VERSION,
            checking: true,
            updateInfo: null as UpdateInfo | null,
            downloading: false,
            downloadPercent: 0,
            downloadText: '',
            statusText: '',
            installed: false
        };
    },
    async mounted() {
        await this.doCheck();
    },
    computed: {
        sizeText(): string {
            if (!this.updateInfo?.size) return '';
            return formatSize(this.updateInfo.size);
        }
    },
    methods: {
        showStatus(msg: string, dur = 2500) {
            this.statusText = msg;
            setTimeout(() => { if (this.statusText === msg) this.statusText = ''; }, dur);
        },
        async doCheck() {
            this.checking = true;
            try {
                const info = await checkForUpdate();
                if (info && info.enabled && info.available) {
                    this.updateInfo = info;
                } else {
                    this.updateInfo = null;
                }
            } catch (e) {
                this.updateInfo = null;
            }
            this.checking = false;
        },
        async startUpdate() {
            if (!this.updateInfo || this.downloading) return;
            this.downloading = true;
            this.downloadPercent = 0;
            this.downloadText = '准备下载...';

            const ok = await downloadUpdate(this.updateInfo, (p: DownloadProgress) => {
                this.downloadPercent = p.percent;
                if (p.total > 0) {
                    this.downloadText = `${formatSize(p.downloaded)} / ${formatSize(p.total)} (${p.percent}%)`;
                } else {
                    this.downloadText = `${formatSize(p.downloaded)}...`;
                }
            });

            if (!ok) {
                this.downloading = false;
                this.downloadPercent = 0;
                this.downloadText = '';
                this.showStatus('下载失败，请重试');
                return;
            }

            this.downloadPercent = 100;
            this.downloadText = '下载完成';
            this.downloading = false;
            this.installed = false;

            this.showStatus('正在安装，请勿关�?..', 10000);
            const success = await installUpdate();
            if (success) {
                this.installed = true;
                this.showStatus('安装命令已执行，应用将重�?', 5000);
            } else {
                this.showStatus('安装失败，请手动安装');
            }
        },
        goBack() {
            $falcon.back();
        }
    }
});
