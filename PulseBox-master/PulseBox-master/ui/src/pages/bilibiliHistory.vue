<template>
    <div class="container">
        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card">
                <text class="section-title">观看历史</text>
                <text class="section-desc">优先显示 B 站历史，失败时回退到应用内记录</text>
            </div>

            <div class="section-card" v-if="displayItems.length > 0">
                <div class="video-row" v-for="item in displayItems" :key="`${item.bvid || item.aid}-${item.viewAt || item.viewedAt || 0}`" @click="openVideo(item)">
                    <image v-if="item.cover" class="video-cover" :src="item.cover" resize="cover" />
                    <div class="video-info">
                        <text class="video-title">{{ item.title }}</text>
                        <text class="video-meta">{{ item.author }} · {{ formatCount(item.play || 0) }} 播放</text>
                        <text class="video-meta">{{ item.showTitle || item.duration }}</text>
                        <text class="video-meta">{{ formatDate(item.viewAt || item.viewedAt || 0) }}</text>
                    </div>
                    <image class="row-action-icon" :src="require('../images/icons/open_in_new.png')" resize="contain" />
                </div>
                <div class="load-more-row" v-if="hasMore" @click="loadMore">
                    <text class="load-more-text">加载更多</text>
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
@import url('bilibiliHistory.less');
</style>

<script>
import bilibiliHistory from './bilibiliHistory';
export default bilibiliHistory;
</script>
