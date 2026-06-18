<template>
    <div class="container">
        <scroller class="main-scroller" scroll-direction="vertical">
            <div class="section-card" v-if="title">
                <text class="section-title">{{ title }}</text>
                <text class="section-desc">评论与回复</text>
            </div>

            <div class="section-card composer-card">
                <div class="composer-top">
                    <text class="composer-title">{{ replyTarget ? `正在回复 ${replyTarget.userName}` : '发送评论' }}</text>
                    <text class="composer-action" @click="postComment">{{ replyTarget ? '改为发主评论' : '写评论' }}</text>
                </div>
                <text class="section-desc">点击后使用系统键盘发送内容</text>
            </div>

            <div class="section-card" v-if="comments.length > 0">
                <div class="comment-item" v-for="comment in comments" :key="comment.id">
                    <div class="comment-top">
                        <image class="comment-avatar" :src="comment.userAvatar || require('../images/icons/device.png')" resize="cover" />
                        <text class="comment-user">{{ comment.userName }}</text>
                    </div>
                    <text class="comment-content">{{ comment.message }}</text>
                    <div class="comment-images" v-if="comment.pictures && comment.pictures.length">
                        <image v-for="(pic, picIndex) in comment.pictures" :key="picIndex" class="comment-image" :src="pic" resize="contain" @click="openCommentImage(pic)" />
                    </div>
                    <text class="comment-meta">赞 {{ comment.like }} · 回复 {{ comment.replyCount }}</text>
                    <div class="comment-actions">
                        <text class="action-btn" @click="likeComment(comment)">点赞评论</text>
                        <text class="action-btn" @click="replyComment(comment)">回复评论</text>
                        <text class="reply-toggle" v-if="comment.replyCount > 0" @click="toggleReplies(comment)">
                            {{ isRepliesLoading(comment) ? '加载中...' : (isRepliesExpanded(comment) ? '收起回复' : `展开回复 (${comment.replyCount})`) }}
                        </text>
                    </div>
                    <div class="reply-list" v-if="isRepliesExpanded(comment)">
                        <div class="reply-item" v-for="reply in getReplies(comment)" :key="reply.id">
                            <div class="comment-top">
                                <image class="comment-avatar reply-avatar" :src="reply.userAvatar || require('../images/icons/device.png')" resize="cover" />
                                <text class="comment-user">{{ reply.userName }}</text>
                            </div>
                            <text class="comment-content reply-content">{{ reply.message }}</text>
                            <text class="comment-meta">赞 {{ reply.like }}</text>
                            <div class="comment-actions reply-actions">
                                <text class="action-btn" @click="likeComment(reply)">点赞评论</text>
                                <text class="action-btn" @click="replyComment(reply)">回复评论</text>
                            </div>
                        </div>
                        <text class="reply-toggle" v-if="hasMoreReplies(comment)" @click="loadMoreReplies(comment)">加载更多回复</text>
                    </div>
                </div>
                <div class="load-more-row" v-if="hasMore" @click="loadMore">
                    <text class="reply-toggle">加载更多评论</text>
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
@import url('bilibiliComments.less');
</style>

<script>
import bilibiliComments from './bilibiliComments';
export default bilibiliComments;
</script>
