<template>
    <div class="container">
        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card" v-if="detail">
                <image v-if="detail.cover" class="hero-cover" :src="detail.cover" resize="cover" />
                <text class="hero-title">{{ detail.title }}</text>
                <text class="hero-meta">{{ detail.author }} · {{ formatCount(detail.play) }} 播放 · {{ detail.duration }}</text>
                <text class="hero-meta">{{ formatDate(detail.pubdate) }} · {{ detail.qualityLabel || '默认清晰度' }}</text>
                <div class="action-row">
                    <div class="action-btn action-btn-primary" @click="playVideo">
                        <image class="action-btn-icon" :src="require('../images/icons/play.png')" resize="contain" />
                        <text class="action-btn-text action-btn-text-primary">播放</text>
                    </div>
                    <div class="action-btn" @click="toggleLikeAction">
                        <image class="action-btn-icon" :src="require('../images/icons/thumb_up.png')" resize="contain" />
                        <text class="action-btn-text">{{ detail.liked ? '取消点赞' : '点赞' }}</text>
                    </div>
                    <div class="action-btn" @click="coinOne">
                        <image class="action-btn-icon" :src="require('../images/icons/monetization_on.png')" resize="contain" />
                        <text class="action-btn-text">投币</text>
                    </div>
                    <div class="action-btn" @click="tripleAction">
                        <image class="action-btn-icon" :src="require('../images/icons/favorite.png')" resize="contain" />
                        <text class="action-btn-text">三连</text>
                    </div>
                    <div class="action-btn" @click="openFavoritePanel">
                        <image class="action-btn-icon" :src="require('../images/icons/bookmark.png')" resize="contain" />
                        <text class="action-btn-text">收藏</text>
                    </div>
                    <div class="action-btn" @click="openUpVideos">
                        <image class="action-btn-icon" :src="require('../images/icons/account_circle.png')" resize="contain" />
                        <text class="action-btn-text">UP主页</text>
                    </div>
                    <div class="action-btn" v-if="isCollection" @click="openVideo(detail.relatedVideos[0] || detail)">
                        <image class="action-btn-icon" :src="require('../images/icons/list_seq.png')" resize="contain" />
                        <text class="action-btn-text">合集 {{ detail.pages.length }}</text>
                    </div>
                </div>
            </div>

            <div class="section-card" v-if="detail">
                <div class="section-link-row" @click="toggleDescription">
                    <text class="section-title" style="margin-bottom: 0">视频简介</text>
                    <text class="section-link-text">{{ descriptionExpanded ? '收起' : '展开' }}</text>
                </div>
                <text class="section-desc" v-if="descriptionExpanded">{{ detail.description || '暂无简介' }}</text>
                <text class="section-desc" v-else>点击展开查看简介</text>
            </div>

            <div class="section-card" v-if="detail" @click="openComments">
                <div class="section-link-row">
                    <text class="section-title" style="margin-bottom: 0">评论</text>
                    <text class="section-link-text">查看全部 {{ detail.reply }} 条</text>
                </div>
                <div class="comment-item" v-for="comment in detail.comments.slice(0, 2)" :key="comment.id">
                    <div class="comment-top">
                        <image class="comment-avatar" :src="comment.userAvatar || require('../images/icons/device.png')" resize="cover" />
                        <text class="comment-user">{{ comment.userName }}</text>
                    </div>
                    <text class="comment-content">{{ comment.message }}</text>
                    <text class="comment-meta">赞 {{ comment.like }} · 回复 {{ comment.replyCount }}</text>
                </div>
                <text class="section-desc" v-if="detail.comments.length === 0">暂无评论</text>
            </div>

            <div class="section-card" v-if="detail">
                <text class="section-title">相关视频</text>
                <div class="video-row" v-for="video in detail.relatedVideos" :key="video.aid" @click="openVideo(video)">
                    <image v-if="video.cover" class="video-cover" :src="video.cover" resize="cover" />
                    <div class="video-info">
                        <text class="video-title">{{ video.title }}</text>
                        <text class="video-meta">{{ video.author }} · {{ formatCount(video.play) }} 播放</text>
                    </div>
                    <image class="row-action-icon" :src="require('../images/icons/open_in_new.png')" resize="contain" />
                </div>
            </div>

            <div class="status-box" v-if="isLoading || statusText || playbackPreparing">
                <text class="status-text">{{ isLoading ? '正在加载...' : (playbackPreparing ? `顶部等待缓存 ${playbackCountdown} 秒` : statusText) }}</text>
            </div>
            <div class="bottom-gap"></div>
        </scroller>

        <div class="modal-mask" v-if="showFavoritePanel" @click="closeFavoritePanel">
            <div class="favorite-panel" @click.stop>
                <text class="section-title">选择收藏夹</text>
                <div class="favorite-item" v-for="folder in favoriteFolders" :key="folder.id" @click="favoriteTo(folder)">
                    <image class="favorite-item-icon" :src="require('../images/icons/folder.png')" resize="contain" />
                    <div class="favorite-item-info">
                        <text class="favorite-title">{{ folder.title }}</text>
                        <text class="favorite-meta">{{ folder.mediaCount }} 个视频</text>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('bilibiliVideoDetail.less');
</style>

<script>
import bilibiliVideoDetail from './bilibiliVideoDetail';
export default bilibiliVideoDetail;
</script>
