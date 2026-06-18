
<template>
    <div class="container">
        <div class="header">
            <text class="header-title">{{ view === 'chat' ? talkerName : '私信' }}</text>
            <div class="header-actions">
                <div class="header-btn-box" @click="closePage">
                    <image class="header-btn-icon" :src="require('../images/icons/close.png')" resize="contain" />
                    <text class="header-btn">返回</text>
                </div>
            </div>
        </div>

        <div v-if="view === 'list'" class="list-wrap">
            <scroller class="session-scroller" scroll-direction="vertical">
                <div v-if="isLoading && !sessions.length" class="empty-block">
                    <text class="empty-text">正在加载...</text>
                </div>
                <div v-else-if="!sessions.length" class="empty-block">
                    <text class="empty-text">暂无私信</text>
                </div>
                <div v-for="s in sessions" :key="s.talkerId" class="session-row" @click="openChat(s)">
                    <image v-if="s.talkerFace" class="session-avatar" :src="s.talkerFace" resize="cover" />
                    <div v-else class="session-avatar session-avatar-placeholder"></div>
                    <div class="session-info">
                        <div class="session-top-row">
                            <text class="session-name">{{ s.talkerName || String(s.talkerId) }}</text>
                            <text class="session-time">{{ formatTime(s.lastMsgTime) }}</text>
                        </div>
                        <div class="session-bottom-row">
                            <text class="session-last-msg">{{ s.lastMsg || '暂无消息' }}</text>
                            <text v-if="s.unreadCount > 0" class="session-badge">{{ s.unreadCount > 99 ? '99+' : s.unreadCount }}</text>
                        </div>
                    </div>
                </div>
                <div v-if="sessionsHasMore" class="load-more-row" @click="loadMoreSessions">
                    <text class="load-more-text">加载更多</text>
                </div>
                <div class="bottom-gap"></div>
            </scroller>
        </div>

        <div v-if="view === 'chat'" class="chat-wrap">
            <scroller class="msg-scroller" scroll-direction="vertical">
                <div v-if="isLoading && !messages.length" class="empty-block">
                    <text class="empty-text">正在加载...</text>
                </div>
                <div v-else-if="!messages.length" class="empty-block">
                    <text class="empty-text">暂无消息</text>
                </div>
                <div v-for="m in messages" :key="m.msgId" class="msg-row" :class="m.isSelf ? 'msg-self' : 'msg-other'">
                    <div class="msg-bubble" :class="m.isSelf ? 'msg-bubble-self' : 'msg-bubble-other'">
                        <text :class="m.isSelf ? 'msg-text-self' : 'msg-text-other'">{{ m.content }}</text>
                        <text :class="m.isSelf ? 'msg-time-self' : 'msg-time-other'">{{ formatTime(m.timestamp) }}</text>
                    </div>
                </div>
                <div class="bottom-gap"></div>
            </scroller>
            <div class="input-bar">
                <div class="input-field" @click="openInput">
                    <text class="input-placeholder" v-if="!inputText">点击输入私信...</text>
                    <text class="input-value" v-else>{{ inputText }}</text>
                </div>
                <div class="send-btn" :class="sending || !inputText ? 'send-btn-disabled' : ''" @click="doSend">
                    <text class="send-btn-text">{{ sending ? '...' : '发送' }}</text>
                </div>
            </div>
        </div>

        <div class="toast-bar" v-if="statusText">
            <text class="toast-text">{{ statusText }}</text>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('bilibiliDm.less');
</style>

<script>
import bilibiliDm from './bilibiliDm';
export default bilibiliDm;
</script>
