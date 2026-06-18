<template>
    <div class="container">
        <div class="folder-bar">
            <scroller class="folder-scroll" scroll-direction="horizontal">
                <text
                    class="folder-chip"
                    :class="selectedFolderId === folder.id ? 'folder-chip-active' : ''"
                    v-for="folder in folders"
                    :key="folder.id"
                    @click="selectFolder(folder)"
                >{{ folder.title }}</text>
            </scroller>
        </div>

        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card" v-if="title || folderIntro">
                <text class="section-title">{{ title || '收藏夹' }}</text>
                <text class="video-meta" v-if="folderIntro">{{ folderIntro }}</text>
                <text class="video-meta">共 {{ folderMediaCount }} 个内容</text>
            </div>
            <div class="section-card" v-if="videos.length > 0">
                <text class="section-title">收藏内容</text>
                <div class="video-row" v-for="video in videos" :key="video.aid" @click="openVideo(video)">
                    <image v-if="video.cover" class="video-cover" :src="video.cover" resize="cover" />
                    <div class="video-info">
                        <text class="video-title">{{ video.title }}</text>
                        <text class="video-meta">{{ video.author }} · {{ formatCount(video.play) }} 播放</text>
                    </div>
                    <image class="row-action-icon" :src="require('../images/icons/open_in_new.png')" resize="contain" />
                </div>
                <text class="video-meta" v-if="hasMore" @click="loadMore">加载更多</text>
            </div>
            <div class="status-box" v-if="isLoading || statusText">
                <text class="status-text">{{ isLoading ? '正在加载...' : statusText }}</text>
            </div>
            <div class="bottom-gap"></div>
        </scroller>
    </div>
</template>

<style lang="less" scoped>
@import url('bilibiliFavorites.less');
</style>

<script>
import bilibiliFavorites from './bilibiliFavorites';
export default bilibiliFavorites;
</script>
