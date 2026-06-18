<template>
    <div class="container">
        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card up-card">
                <image v-if="userFace" class="avatar" :src="userFace" resize="cover" />
                <div class="up-meta">
                    <div class="up-title-row">
                        <text class="section-title">{{ userName || 'UP主' }}</text>
                        <text class="verify-chip" v-if="officialVerifyText">认证</text>
                    </div>
                    <text class="section-desc" v-if="officialVerifyText">{{ officialVerifyText }}</text>
                    <text class="section-desc">{{ userSign || '这个 UP 主很神秘' }}</text>
                    <text class="section-desc">粉丝 {{ formatCount(userFans) }} · 关注 {{ formatCount(userFollowing) }} · 投稿 {{ archiveCount }}</text>
                    <text class="recommend-reason" v-if="recReason">推荐理由：{{ recReason }}</text>
                    <div class="follow-btn-wrap" @click="followUp">
                        <text class="follow-btn">{{ isFollowed ? '已关注' : '关注 UP 主' }}</text>
                    </div>
                </div>
            </div>

            <div class="section-card">
                <text class="section-title">投稿视频</text>
                <div class="video-row" v-for="video in videos" :key="video.aid" @click="openVideo(video)">
                    <image v-if="video.cover" class="video-cover" :src="video.cover" resize="cover" />
                    <div class="video-info">
                        <text class="video-title">{{ video.title }}</text>
                        <text class="section-desc">{{ formatCount(video.play) }} 播放 · {{ video.duration }}</text>
                    </div>
                </div>
                <div class="load-more-row" v-if="hasMore" @click="loadMore">
                    <text class="load-more-text">加载更多投稿</text>
                </div>
            </div>

            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '正在加载...' : statusText }}</text>
            </div>
            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('bilibiliUpVideos.less');
</style>

<script>
import bilibiliUpVideos from './bilibiliUpVideos';
export default bilibiliUpVideos;
</script>
