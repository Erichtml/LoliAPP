<template>
    <div class="player-page">
        <div class="list-view">
            <div class="list-shell">
                <div class="list-toolbar">
                    <div>
                        <text class="list-title">本地播放器</text>
                    </div>
                    <div class="list-toolbar-actions">
                        <text class="list-mode" @click="playAll" v-if="downloadedFiles.length > 0">全部播放</text>
                        <text class="list-mode" @click="enterPlayerView" v-if="playerState.currentTrackPath">继续播放</text>
                        <text class="list-refresh" @click="loadDownloadedFiles">刷新</text>
                    </div>
                </div>
                <scroller class="list-scroll" scroll-direction="vertical" v-if="downloadedFiles.length > 0">
                    <div v-for="file in downloadedFiles" :key="file.path" class="song-card" @click="playAndEnter(file)">
                        <image class="song-icon" :src="require('../images/icons/player.png')" resize="contain" />
                        <div class="song-meta">
                            <text class="song-name">{{ file.name }}</text>
                            <text class="song-size">{{ formatSize(file.size) }}</text>
                        </div>
                        <text class="song-enter">播放</text>
                    </div>
                </scroller>
                <div class="empty-view" v-else>
                    <text class="empty-text">{{ isLoadingFiles ? '加载中...' : '暂无可播放文件' }}</text>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('localPlayer.less');
</style>

<script>
import localPlayer from './localPlayer';
export default localPlayer;
</script>
