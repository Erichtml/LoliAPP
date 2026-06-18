
<template>
    <div class="container">
        <div class="header">
            <div class="header-back" @click="goBack">
                <text class="header-back-text">← 返回</text>
            </div>
            <text class="header-title">软件更新</text>
            <text class="header-ver">v{{ currentVersion }}</text>
        </div>

        <div class="body-wrap">
            <div v-if="checking" class="center-block">
                <text class="center-text">正在检查更新...</text>
            </div>

            <div v-else-if="!updateInfo" class="center-block">
                <text class="icon-ok">✓</text>
                <text class="center-title">已是最新版本</text>
                <text class="center-text">当前版本 v{{ currentVersion }}</text>
                <div class="btn-wrap" @click="doCheck">
                    <text class="btn-text">重新检查</text>
                </div>
            </div>

            <div v-else class="update-card">
                <text class="update-title">发现新版本 v{{ updateInfo.version }}</text>
                <text class="update-label">设备包：{{ updateInfo.device || 'p5' }}</text>
                <text v-if="sizeText" class="update-label">大小：{{ sizeText }}</text>
                <text v-if="updateInfo.notes" class="update-notes">{{ updateInfo.notes }}</text>

                <div v-if="downloading" class="progress-wrap">
                    <div class="progress-track">
                        <div class="progress-fill" :style="{ width: downloadPercent + '%' }"></div>
                    </div>
                    <text class="progress-text">{{ downloadText }}</text>
                </div>

                <div v-if="installed" class="done-block">
                    <text class="done-text">安装命令已执行，设备将自动重启</text>
                </div>

                <div v-if="!downloading && !installed" class="action-row">
                    <div class="btn-primary" @click="startUpdate">
                        <text class="btn-primary-text">立即更新</text>
                    </div>
                    <div class="btn-secondary" @click="doCheck">
                        <text class="btn-text">刷新</text>
                    </div>
                </div>
            </div>
        </div>

        <div class="toast-bar" v-if="statusText">
            <text class="toast-text">{{ statusText }}</text>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('updatePage.less');
</style>

<script>
import updatePage from './updatePage';
export default updatePage;
</script>
