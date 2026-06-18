
<template>
    <div class="container">
        <div class="modal-mask" v-if="checkingAuth" @click.stop>
            <div class="auth-panel" @click.stop>
                <text class="auth-text">正在验证软件授权...</text>
            </div>
        </div>
        <div class="header">
            <text class="header-title">PulseBox</text>
            <text class="header-version">v1.6.39</text>
        </div>
        <scroller class="main-scroll" scroll-direction="horizontal" :show-scrollbar="false">
            <div class="menu-row">
                <div class="menu-card now-playing-card" @click="openNowPlaying">
                    <image v-if="nowPlaying.cover" class="now-playing-cover" :src="nowPlaying.cover" resize="cover" />
                    <div class="now-playing-overlay"></div>
                    <div class="now-playing-progress-track">
                        <div class="now-playing-progress-fill" :style="{ width: nowPlaying.progressPercent + '%' }"></div>
                    </div>
                    <div class="now-playing-content now-playing-content-bottom">
                        <text class="now-playing-title">{{ nowPlaying.name }}</text>
                        <text class="now-playing-artist">{{ nowPlaying.artist }}</text>
                    </div>
                </div>
                <div class="menu-card" @click="openOnlineMusic">
                    <image class="card-icon" :src="require('../../images/icons/music.png')" resize="contain" />
                    <text class="card-text">网易云音乐</text>
                </div>
                <div class="menu-card" @click="openBilibili">
                    <image class="card-icon" :src="require('../../images/icons/bilibili.png')" resize="contain" />
                    <text class="card-text">哔哩哔哩</text>
                </div>
                <div class="menu-card" @click="openAiChat">
                    <image class="card-icon" :src="require('../../images/icons/ai.png')" resize="contain" />
                    <text class="card-text">AI 助手</text>
                </div>
                <div class="menu-card" @click="openLocalPlayer">
                    <image class="card-icon" :src="require('../../images/icons/player.png')" resize="contain" />
                    <text class="card-text">本地音乐</text>
                </div>
                <div class="menu-card" @click="openFileManager">
                    <image class="card-icon" :src="require('../../images/icons/folder.png')" resize="contain" />
                    <text class="card-text">文件管理</text>
                </div>
                <div class="menu-card" @click="openSettings">
                    <image class="card-icon" :src="require('../../images/icons/settings.png')" resize="contain" />
                    <text class="card-text">功能设置</text>
                </div>
                <div class="menu-card" @click="openLicense">
                    <image class="card-icon" :src="require('../../images/icons/bookmark.png')" resize="contain" />
                    <text class="card-text">授权管理</text>
                </div>
            </div>
        </scroller>
        <div class="toast-bar" v-if="statusText">
            <text class="toast-text">{{ statusText }}</text>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('index.less');
</style>

<script>
import index from './index';
export default index;
</script>
