<template>
    <div class="container">
        <div class="toolbar">
            <div class="input-wrap" @click="openKeyboard">
                <text class="input-placeholder">{{ keyword || '搜索歌曲、歌手、歌单...' }}</text>
            </div>
            <text class="search-confirm" @click="doSearch">搜索</text>
        </div>

        <scroller class="main-scroller" scroll-direction="vertical" @scroll="handleScroll">
            <div class="section-card" v-if="history.length > 0">
                <text class="section-title">搜索历史</text>
                <div class="history-tags">
                    <text class="history-tag" v-for="(item, index) in history" :key="index" @click="useHistory(item)">{{ item }}</text>
                    <text class="history-clear" @click="clearHistory">清空</text>
                </div>
            </div>

            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '正在搜索...' : statusText }}</text>
            </div>

            <div class="song-list" v-if="songs.length > 0">
                <div class="song-card" v-for="song in songs" :key="song.mid" @click="openSongDetail(song)">
                    <image v-if="song.albumImg" class="song-cover" :src="song.albumImg" resize="cover" />
                    <div v-else class="song-cover-none"><text class="note-icon">♪</text></div>

                    <div class="song-info">
                        <div class="song-name-row">
                            <text class="song-name">{{ song.name }}</text>
                            <text class="song-tag vip-tag" v-if="song.fee === 1 || song.fee === 8">VIP</text>
                        </div>
                        <text class="song-artist">{{ song.singer }}</text>
                    </div>
                </div>
                <text class="load-more" v-if="hasMore && !isLoadingMore">继续下滑自动加载</text>
                <text class="load-more" v-if="isLoadingMore">正在加载更多...</text>
            </div>

            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('neteaseSearch.less');
</style>

<script>
import neteaseSearch from './neteaseSearch';
export default neteaseSearch;
</script>
