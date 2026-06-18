<template>
    <div class="container">
        <div class="header">
            <text class="header-title">设备信息</text>
        </div>

        <scroller class="main" scroll-direction="vertical">
            <div v-if="isLoading" class="loading">
                <text class="loading-text">加载中...</text>
            </div>

            <div v-else>
                <div class="section">
                    <div class="section-heading">
                        <image class="section-icon" :src="require('../../images/icons/device.png')" resize="contain" />
                        <text class="section-title">系统信息</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">设备名</text>
                        <text class="info-value">{{ deviceInfo.deviceName }}</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">分辨率</text>
                        <text class="info-value">{{ deviceInfo.screenWidth }} x {{ deviceInfo.screenHeight }}</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">内核版本</text>
                        <text class="info-value">{{ deviceInfo.systemVersion }}</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">设备ID</text>
                        <text class="info-value">{{ deviceInfo.deviceId }}</text>
                    </div>
                </div>

                <div class="section">
                    <div class="section-heading">
                        <image class="section-icon" :src="require('../../images/icons/info.png')" resize="contain" />
                        <text class="section-title">网络信息</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">类型</text>
                        <text class="info-value">{{ deviceInfo.networkType }}</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">IP 地址</text>
                        <text class="info-value">{{ deviceInfo.ip }}</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">MAC 地址</text>
                        <text class="info-value">{{ deviceInfo.mac }}</text>
                    </div>
                </div>

                <div class="section">
                    <div class="section-heading">
                        <image class="section-icon" :src="require('../../images/icons/folder.png')" resize="contain" />
                        <text class="section-title">存储空间</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">总容量</text>
                        <text class="info-value">{{ deviceInfo.storage.total }}</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">已使用</text>
                        <text class="info-value">{{ deviceInfo.storage.used }}</text>
                    </div>
                    <div class="info-row">
                        <text class="info-label">可用空间</text>
                        <text class="info-value">{{ deviceInfo.storage.free }}</text>
                    </div>
                </div>
            </div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('deviceInfo.less');
</style>

<script>
import deviceInfo from './deviceInfo';
export default deviceInfo;
</script>
