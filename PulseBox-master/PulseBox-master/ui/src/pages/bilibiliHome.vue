<template>
    <div class="container">
        <div class="header">
            <div class="header-left">
                <text class="header-title">哔哩哔哩</text>
                <text class="header-user">{{ displayName }}</text>
            </div>
            <div class="header-actions">
                <image class="header-icon-btn" :src="require('../images/icons/search.png')" resize="contain" @click="openSearch" />
                <image class="header-icon-btn" :src="require('../images/icons/refresh.png')" resize="contain" @click="openRefresh" />
                <image class="header-icon-btn" :src="require('../images/icons/history.png')" resize="contain" @click="openHistory" />
                <image class="header-icon-btn" :src="require('../images/icons/folder.png')" resize="contain" @click="openFavorites" />
                <image class="header-icon-btn" :src="require('../images/icons/bookmark.png')" resize="contain" @click="openDm" />
                <image class="header-icon-btn" :src="require('../images/icons/settings.png')" resize="contain" @click="openSettings" />
            </div>
        </div>

        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card" v-if="profile">
                <div class="profile-summary">
                    <image v-if="profile.face" class="profile-avatar" :src="profile.face" resize="cover" />
                    <div v-else class="profile-avatar-fallback"><image class="profile-fallback-icon" :src="require('../images/icons/device.png')" resize="contain" /></div>
                    <div class="profile-meta">
                        <div class="profile-title-row">
                            <text class="section-title" style="margin-bottom: 0">{{ profile.uname || '哔哩哔哩' }}</text>
                            <text class="stat-chip" v-if="profile.vipLabel">{{ profile.vipLabel }}</text>
                        </div>
                        <text class="section-desc">Lv{{ profile.level }} · 硬币 {{ profile.coins }}</text>
                        <div class="quick-action-row">
                            <div class="quick-action quick-action-primary" @click="openSearch">
                                <image class="quick-action-icon" :src="require('../images/icons/search.png')" resize="contain" />
                                <text class="quick-action-text quick-action-text-primary">搜索视频</text>
                            </div>
                            <div class="quick-action" @click="openFavorites">
                                <image class="quick-action-icon" :src="require('../images/icons/folder.png')" resize="contain" />
                                <text class="quick-action-text">我的收藏</text>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="section-card">
                <div class="section-heading-row">
                    <text class="section-title" style="margin-bottom: 0">推荐视频</text>
                    <text class="section-desc">个性化内容</text>
                </div>
                <div class="simple-list" v-if="recommendedVideos.length > 0">
                    <div class="media-row" v-for="video in recommendedVideos" :key="`rcmd-${video.aid}`" @click="openVideo(video)">
                        <image v-if="video.cover" class="media-cover-video" :src="video.cover" resize="cover" />
                        <div class="media-info">
                            <text class="media-title">{{ video.title }}</text>
                            <text class="media-desc">{{ video.author }} · {{ video.play }} 播放 · {{ video.duration }}</text>
                        </div>
                        <image class="row-action-icon" :src="require('../images/icons/play.png')" resize="contain" />
                    </div>
                </div>
                <text class="section-desc" v-else>登录后更容易拿到个性化推荐视频</text>
            </div>

            <div class="section-card">
                <div class="section-heading-row">
                    <text class="section-title" style="margin-bottom: 0">热门视频</text>
                    <text class="section-desc">补充发现内容</text>
                </div>
                <div class="simple-list" v-if="popularVideos.length > 0">
                    <div class="media-row" v-for="video in popularVideos" :key="video.aid" @click="openVideo(video)">
                        <image v-if="video.cover" class="media-cover-video" :src="video.cover" resize="cover" />
                        <div class="media-info">
                            <text class="media-title">{{ video.title }}</text>
                            <text class="media-desc">{{ video.author }} · {{ video.play }} 播放 · {{ video.duration }}</text>
                        </div>
                        <image class="row-action-icon" :src="require('../images/icons/play.png')" resize="contain" />
                    </div>
                </div>
                <text class="section-desc" v-else>暂无视频</text>
            </div>

            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '正在加载...' : statusText }}</text>
            </div>

            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('bilibiliHome.less');
</style>

<script>
import bilibiliHome from './bilibiliHome';
export default bilibiliHome;
</script>
