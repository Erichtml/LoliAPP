<template>
    <div class="container">
        <scroller class="main-scroller" scroll-direction="vertical" @scroll="handleScroll">
            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '正在加载歌单...' : statusText }}</text>
            </div>

            <div class="playlist-list" v-if="visiblePlaylists.length > 0">
                <div class="playlist-card" v-for="playlist in visiblePlaylists" :key="playlist.id" @click="openPlaylist(playlist)">
                    <image v-if="playlist.coverImgUrl" class="playlist-cover" :src="playlist.coverImgUrl" resize="cover" />
                    <div v-else class="playlist-cover-none"><text class="note-icon">♬</text></div>
                    <div class="playlist-info">
                        <text class="playlist-name">{{ playlist.name }}</text>
                        <text class="playlist-desc">{{ playlist.trackCount || 0 }} 首</text>
                    </div>
                </div>
                <text class="load-more" v-if="hasMore">继续下滑自动加载</text>
            </div>

            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('neteasePlaylistList.less');
</style>

<script>
import neteasePlaylistList from './neteasePlaylistList';
export default neteasePlaylistList;
</script>
