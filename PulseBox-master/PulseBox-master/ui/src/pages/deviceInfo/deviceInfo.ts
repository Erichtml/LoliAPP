import { defineComponent } from '../../utils/compatVue';
import { Shell } from 'sixi';

export type deviceInfoOptions = {};

interface StorageInfo {
    total: string;
    used: string;
    free: string;
}

const deviceInfo = defineComponent({
    data() {
        return {
            $page: {} as FalconPage<deviceInfoOptions>,
            isLoading: true,
            shellInitialized: false,
            deviceInfo: {
                screenWidth: 960,
                screenHeight: 266,
                ip: '未知',
                mac: '未知',
                deviceName: '未知',
                systemVersion: '未知',
                appVersion: '1.6.39',
                networkType: '未知',
                storage: {
                    total: '未知',
                    used: '未知',
                    free: '未知'
                } as StorageInfo,
                deviceId: '未知',
                batteryPercent: '不可�?',
            }
        };
    },

    mounted() {
        this.initializeAndLoad();
    },

    methods: {
        async initializeAndLoad() {
            this.isLoading = true;
            try {
                await this.initializeShell();
                await this.fetchDeviceInfo();
            } catch (e) {
            } finally {
                this.isLoading = false;
            }
        },

        async initializeShell() {
            if (!Shell) return;
            try {
                await Shell.initialize();
                this.shellInitialized = true;
            } catch (e) {
                this.shellInitialized = false;
            }
        },

        async fetchDeviceInfo() {
            this.deviceInfo.screenWidth = $falcon.env?.screenWidth || 960;
            this.deviceInfo.screenHeight = $falcon.env?.screenHeight || 266;

            if (!this.shellInitialized) return;

            try {
                const snapshot = await Shell.getDeviceInfo();
                this.deviceInfo.ip = snapshot?.ip || '未知';
                this.deviceInfo.mac = snapshot?.mac || '未知';
                this.deviceInfo.deviceName = snapshot?.deviceName || '未知';
                this.deviceInfo.systemVersion = snapshot?.systemVersion || '未知';
                this.deviceInfo.networkType = snapshot?.networkType || '未知';
                this.deviceInfo.deviceId = snapshot?.deviceId || '未知';
                this.deviceInfo.batteryPercent = snapshot?.batteryPercent || '不可�?';
                this.deviceInfo.storage = {
                    total: snapshot?.storage?.total || '未知',
                    used: snapshot?.storage?.used || '未知',
                    free: snapshot?.storage?.free || '未知'
                };
            } catch (e) {
            }
        }
    }
});

export default deviceInfo;
