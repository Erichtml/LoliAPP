<template>
    <div class="container">
        <div v-if="currentView === 'chat'" class="chat-view">
            <div class="chat-topbar">
                <div class="chat-topbar-main">
                    <text class="chat-title">{{ getConversationTitle() }}</text>
                </div>
                <div class="chat-actions">
                    <text class="top-btn" @click="newChat">新建</text>
                    <text class="top-btn" @click="switchView('history')">记录</text>
                    <div class="model-btn" @click="showModelSelector = true">
                        <text class="model-btn-label">模型</text>
                        <text class="model-btn-value">{{ getModelDisplayName(selectedModel) || '未选择' }}</text>
                    </div>
                </div>
            </div>

            <scroller class="messages" scroll-direction="vertical" scroll-y="true">
                <div v-if="messages.length === 0" class="empty">
                    <text class="empty-text">开始与AI对话吧</text>
                </div>

                <div v-for="(msg, idx) in messages" :key="idx" :class="msg.role === 'user' ? 'msg-user' : 'msg-assistant'" @click="showMsgMenu(idx, msg)">
                    <text class="msg-role">{{ msg.role === 'user' ? '我' : 'AI' }}</text>
                    <div :class="msg.role === 'user' ? 'msg-bubble-user' : 'msg-bubble'">
                        <div v-if="msg.role !== 'user' && hasReasoning(msg)" class="reasoning-box">
                            <text class="reasoning-title">思维链</text>
                            <text class="reasoning-text">{{ msg.reasoningContent }}</text>
                        </div>
                        <text v-if="msg.role === 'user'" class="msg-content-user">{{ msg.content }}</text>
                        <md-renderer v-else-if="msg.content" :content="msg.content"></md-renderer>
                    </div>
                    <text class="msg-time">{{ formatTime(msg.timestamp || 0) }}</text>
                </div>

                <div v-if="isSending && (streamingReasoning || streamingContent)" class="msg-assistant">
                    <text class="msg-role">AI</text>
                    <div class="msg-bubble">
                        <div v-if="streamingReasoning" class="reasoning-box" @click="toggleStreamingReasoning">
                            <text class="reasoning-title">思维链{{ expandStreamingReasoning ? '（收起）' : '（展开）' }}</text>
                            <text :class="expandStreamingReasoning ? 'reasoning-text' : 'reasoning-text reasoning-text-collapsed'">{{ streamingReasoning }}</text>
                        </div>
                        <md-renderer v-if="streamingContent" :content="streamingContent"></md-renderer>
                        <text v-else class="msg-loading">思考中...</text>
                    </div>
                </div>
                <div v-else-if="isSending" class="msg-assistant">
                    <text class="msg-role">AI</text>
                    <div class="msg-bubble">
                        <text class="msg-loading">思考中...</text>
                    </div>
                </div>
            </scroller>

            <div class="input-area">
                <text class="input-box" @click="openKeyboard">{{ inputText || '输入消息...' }}</text>
                <text class="send-btn" @click="sendMessage">发送</text>
            </div>
        </div>

        <div v-else class="history-view">
            <div class="history-topbar">
                <text class="chat-title">聊天记录</text>
                <div class="chat-actions">
                    <text class="top-btn" @click="switchView('chat')">返回</text>
                    <text class="top-btn" @click="confirmClearAll">清空</text>
                    <text class="top-btn top-btn-primary" @click="newChat">新建</text>
                </div>
            </div>

            <scroller class="history-list" scroll-direction="vertical">
                <div v-if="isLoadingHistory" class="loading">
                    <text class="loading-text">加载中...</text>
                </div>

                <div v-else-if="conversations.length === 0" class="empty">
                    <text class="empty-text">暂无聊天记录</text>
                </div>

                <div v-else>
                    <div v-for="conv in conversations" :key="conv.id" class="conv-item">
                        <div class="conv-main" @click="openConversation(conv.id)">
                            <text class="conv-title">{{ conv.title }}</text>
                            <text class="conv-preview">{{ getMessagePreview(conv) }}</text>
                            <div class="conv-meta">
                                <text class="conv-time">{{ formatDate(conv.updatedAt) }}</text>
                            </div>
                        </div>
                        <div class="conv-delete" @click="confirmDelete(conv.id)">
                            <text class="conv-delete-text">删除</text>
                        </div>
                    </div>
                </div>
            </scroller>
        </div>

        <div class="status-bar" v-if="statusText">
            <text class="status-text">{{ statusText }}</text>
        </div>

        <div class="modal-mask" v-if="showModelSelector" @click="showModelSelector = false">
            <div class="modal-content" @click.stop>
                <text class="modal-title">选择模型</text>
                <scroller class="model-list" scroll-direction="vertical">
                    <div v-for="model in models" :key="model.id" class="model-row" @click="selectModel(model.id)">
                        <text class="model-name">{{ model.id }}</text>
                        <text class="model-check" v-if="selectedModel === model.id">✓</text>
                    </div>
                </scroller>
                <div class="modal-cancel" @click="showModelSelector = false">
                    <text class="modal-cancel-text">取消</text>
                </div>
            </div>
        </div>

        <div class="modal-mask" v-if="showMsgMenuModal" @click="hideMsgMenu">
            <div class="modal-content" @click.stop>
                <text class="modal-title">消息操作</text>
                <div class="menu-item" @click="copyMessage">
                    <text class="menu-text">复制</text>
                </div>
                <div class="menu-item" v-if="selectedMsg && selectedMsg.role === 'user'" @click="editAndResend">
                    <text class="menu-text">编辑并重发</text>
                </div>
                <div class="menu-item" v-if="selectedMsg && selectedMsg.role === 'assistant'" @click="regenerateResponse">
                    <text class="menu-text">重新生成</text>
                </div>
                <div class="menu-item menu-delete" @click="deleteMessage">
                    <text class="menu-text">删除</text>
                </div>
                <div class="modal-cancel" @click="hideMsgMenu">
                    <text class="modal-cancel-text">取消</text>
                </div>
            </div>
        </div>

        <div class="modal-mask" v-if="showDeleteConfirm" @click="cancelDelete">
            <div class="modal-content" @click.stop>
                <text class="modal-title">确认删除</text>
                <text class="modal-msg">{{ deleteConfirmMsg || '确定要删除这个对话吗？' }}</text>
                <div class="modal-btns">
                    <div class="modal-confirm" @click="doDelete">
                        <text class="modal-btn-text">删除</text>
                    </div>
                    <div class="modal-cancel" @click="cancelDelete">
                        <text class="modal-btn-text">取消</text>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('aiChat.less');
</style>

<script>
import aiChat from './aiChat';
import mdRenderer from '../../components/mdRenderer.vue';
export default {
    ...aiChat,
    components: { 'md-renderer': mdRenderer }
};
</script>
