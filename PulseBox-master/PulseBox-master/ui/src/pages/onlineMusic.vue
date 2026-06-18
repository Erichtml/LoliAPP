<template>
    <div class="container">
        <div class="header">
            <div class="header-left">
                <text class="menu-btn" @click="toggleSidebar">≡</text>
                <div class="header-meta">
                    <text class="header-title">网易云音乐</text>
                </div>
            </div>
            <text class="header-user">{{ userDisplayName }}</text>
        </div>

        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card download-panel" v-if="visibleDownloadTasks.length > 0">
                <div class="download-panel-header">
                    <text class="section-title download-panel-title">下载进度</text>
                    <text class="download-panel-badge" v-if="hasActiveDownloads">下载中</text>
                </div>
                <div class="download-task-list">
                    <div class="download-task" v-for="task in visibleDownloadTasks" :key="task.mid">
                        <div class="download-task-top">
                            <text class="download-task-name">{{ task.name }}</text>
                            <text class="download-task-progress">{{ task.progress }}%</text>
                        </div>
                        <text class="download-task-desc">{{ task.singer }} · {{ getTaskStatusText(task) }}</text>
                        <div class="download-progress-track">
                            <div class="download-progress-fill" :style="getTaskProgressWidth(task)"></div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="section-card">
                <text class="section-title">推荐歌曲</text>
                <div class="simple-list" v-if="recommendSongs.length > 0">
                    <div class="media-row" v-for="song in recommendSongs" :key="song.mid" @click="openSongPage(song)">
                        <image v-if="song.albumImg" class="media-cover" :src="song.albumImg" resize="cover" />
                        <div v-else class="media-cover-none"><text class="note-icon">♪</text></div>
                        <div class="media-info">
                            <div class="media-title-row">
                                <text class="media-title">{{ song.name }}</text>
                                <text class="song-tag vip-tag" v-if="song.fee === 1 || song.fee === 8">VIP</text>
                            </div>
                            <text class="media-desc">{{ song.singer }}</text>
                        </div>
                    </div>
                </div>
                <text class="section-desc" v-else>暂无推荐歌曲</text>
            </div>

            <div class="section-card">
                <text class="section-title">推荐歌单</text>
                <div class="simple-list" v-if="recommendPlaylists.length > 0">
                    <div class="media-row" v-for="playlist in recommendPlaylists" :key="playlist.id" @click="openPlaylistPage(playlist)">
                        <image v-if="playlist.coverImgUrl" class="media-cover" :src="playlist.coverImgUrl" resize="cover" />
                        <div v-else class="media-cover-none"><text class="note-icon">♬</text></div>
                        <div class="media-info">
                            <text class="media-title">{{ playlist.name }}</text>
                            <text class="media-desc">{{ playlist.trackCount || 0 }} 首</text>
                        </div>
                    </div>
                </div>
                <text class="section-desc" v-else>暂无推荐歌单</text>
            </div>

            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '正在加载...' : statusText }}</text>
            </div>

            <div class="bottom-gap"></div>
        </scroller>

        <div class="sidebar-mask" v-if="sidebarVisible" @click="closeSidebar"></div>
        <div class="sidebar" v-if="sidebarVisible">
            <text class="sidebar-title">导航</text>
            <scroller class="sidebar-scroller" scroll-direction="vertical">
                <text class="sidebar-item" @click="closeSidebar">首页推荐</text>
                <text class="sidebar-item" @click="openLoginPage">登录页面</text>
                <text class="sidebar-item" @click="openSearchPage">搜索页面</text>
                <text class="sidebar-item" v-if="isLoggedIn" @click="openMyPlaylistsPage">我的歌单页</text>
            </scroller>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('onlineMusic.less');
</style>

<script>
import onlineMusic from './onlineMusic';
export default onlineMusic;
</script>