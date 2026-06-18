<template>
    <div class="container">
        <div class="toolbar">
            <div class="input-wrap" @click="openKeyboard">
                <image class="toolbar-icon" :src="require('../images/icons/search.png')" resize="contain" />
                <text class="input-placeholder">{{ keyword || '搜索视频、UP主、番剧、电影' }}</text>
            </div>
            <text class="search-confirm" @click="doSearch">搜索</text>
        </div>

        <div class="type-tabs">
            <text :class="searchType === 'video' ? 'type-tab type-tab-active' : 'type-tab'" @click="switchType('video')">视频</text>
            <text :class="searchType === 'user' ? 'type-tab type-tab-active' : 'type-tab'" @click="switchType('user')">UP主</text>
            <text :class="searchType === 'bangumi' ? 'type-tab type-tab-active' : 'type-tab'" @click="switchType('bangumi')">番剧</text>
            <text :class="searchType === 'movie' ? 'type-tab type-tab-active' : 'type-tab'" @click="switchType('movie')">电影</text>
        </div>

        <scroller class="main-scroller" scroll-direction="vertical" @scroll="handleScroll">
            <div class="history-card" v-if="history.length > 0 && !videos.length && !users.length && !bangumis.length">
                <div class="history-head">
                    <text class="history-title">搜索历史</text>
                    <text class="history-clear" @click="clearHistory">清空</text>
                </div>
                <div class="history-tags">
                    <text class="history-tag" v-for="item in history" :key="item" @click="useHistory(item)">{{ item }}</text>
                </div>
            </div>

            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '正在搜索...' : statusText }}</text>
            </div>

            <div class="video-list" v-if="searchType === 'video' && videos.length > 0">
                <div class="video-card" v-for="video in videos" :key="video.aid" @click="openVideo(video)">
                    <image v-if="video.cover" class="video-cover" :src="video.cover" resize="cover" />
                    <div class="video-info">
                        <text class="video-title">{{ video.title }}</text>
                        <text class="video-meta">{{ video.author }} · {{ video.play }} 播放</text>
                        <text class="video-meta">{{ video.duration }}</text>
                    </div>
                    <image class="row-action-icon" :src="require('../images/icons/play.png')" resize="contain" />
                </div>
            </div>

            <div class="video-list" v-if="searchType === 'user' && users.length > 0">
                <div class="video-card" v-for="user in users" :key="user.mid" @click="openUpVideos(user)">
                    <image v-if="user.face" class="video-cover" :src="user.face" resize="cover" style="border-radius: 20px;" />
                    <div class="video-info">
                        <text class="video-title">{{ user.uname }}</text>
                        <text class="video-meta">粉丝 {{ user.fans }} · {{ user.videos }} 个视频</text>
                        <text class="video-meta" v-if="user.sign">{{ user.sign }}</text>
                    </div>
                    <image class="row-action-icon" :src="require('../images/icons/open_in_new.png')" resize="contain" />
                </div>
            </div>

            <div class="video-list" v-if="(searchType === 'bangumi' || searchType === 'movie') && bangumis.length > 0">
                <div class="video-card" v-for="bgm in bangumis" :key="bgm.seasonId" @click="openBangumi(bgm)">
                    <image v-if="bgm.cover" class="video-cover" :src="bgm.cover" resize="cover" />
                    <div class="video-info">
                        <text class="video-title">{{ bgm.title }}</text>
                        <text class="video-meta">{{ bgm.typeName }} · {{ bgm.episodes }} 集</text>
                        <text class="video-meta" v-if="bgm.rating">评分: {{ bgm.rating }}</text>
                    </div>
                    <image class="row-action-icon" :src="require('../images/icons/play.png')" resize="contain" />
                </div>
            </div>

            <div class="load-more-row" v-if="hasMore && (videos.length || users.length || bangumis.length)" @click="loadMore">
                <text class="load-more-text">{{ isLoading ? '加载中...' : '加载更多' }}</text>
            </div>

            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('bilibiliSearch.less');
</style>

<script>
import bilibiliSearch from './bilibiliSearch';
export default bilibiliSearch;
</script>
