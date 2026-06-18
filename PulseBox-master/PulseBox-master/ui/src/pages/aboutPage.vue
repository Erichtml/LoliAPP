<template>
    <div class="container">
        <div class="header">
            <image class="header-icon" :src="require('../images/icons/info.png')" resize="contain" />
            <text class="header-title">关于应用</text>
        </div>

        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card brand-card">
                <text class="brand-title">PulseBox</text>
                <text class="brand-version">版本 {{ version }}</text>
                <text class="brand-desc">一个面向宽屏设备的音乐与 AI 多功能小应用。</text>
                <text class="brand-desc">AI 服务需由用户在设置中自行配置。</text>
                <text class="brand-desc">应用 ID：{{ appId }}</text>
            </div>

            <div class="section-card">
                <text class="section-title">在线更新</text>
                <text class="info-text">{{ updateStatus || '可从服务器检查 GitHub Actions 构建的新版本。' }}</text>
                <text v-if="updateInfo" class="info-text">设备包：{{ updateInfo.device || 'p5' }}</text>
                <text v-if="updateInfo && updateInfo.available" class="info-text">最新版本：{{ updateInfo.version }}</text>
                <text v-if="updateInfo && updateInfo.notes" class="info-text">{{ updateInfo.notes }}</text>
                <div class="update-actions">
                    <div class="update-btn" @click="checkUpdate(true)">
                        <text class="update-btn-text">检查更新</text>
                    </div>
                    <div v-if="updateInfo && updateInfo.available" class="update-btn update-btn-primary" @click="installUpdate">
                        <text class="update-btn-text update-btn-text-primary">下载并安装</text>
                    </div>
                </div>
            </div>

            <div class="section-card">
                <text class="section-title">更新日志</text>
                <div v-for="(item, index) in updateLog" :key="index" class="log-row">
                    <text class="log-text">{{ item }}</text>
                </div>
            </div>

            <div class="section-card">
                <text class="section-title">路径信息</text>
                <text class="info-text">数据目录：/userdisk/Favorite</text>
                <text class="info-text">音乐目录：/userdisk/Music</text>
            </div>

            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('aboutPage.less');
</style>

<script>
import aboutPage from './aboutPage';
export default aboutPage;
</script>
