import { defineComponent } from '../../utils/compatVue';
import { aiService, Message, Conversation, Model } from '../../utils/aiService';
import { aiConfig, AIConfig } from '../../utils/aiConfig';
import { getGlobalModule } from '../../utils/keyboard';

export type aiChatOptions = {
    conversationId?: string;
};

type ViewType = 'chat' | 'history';
const aiChat = defineComponent({
    data() {
        return {
            $page: {} as FalconPage<aiChatOptions>,
            currentView: 'chat' as ViewType,
            conversation: null as Conversation | null,
            messages: [] as Message[],
            conversations: [] as Conversation[],
            models: [] as Model[],
            selectedModel: '',
            isLoading: false,
            isSending: false,
            isLoadingHistory: false,
            inputText: '',
            statusText: '',
            showModelSelector: false,
            config: null as AIConfig | null,
            retryMessage: null as Message | null,
            inputTaskUuid: '',
            editFinished: null as ((uuid: string, jsonData: string) => void) | null,
            streamingContent: '',
            streamingReasoning: '',
            expandStreamingReasoning: false,
            enableStream: true,
            showMsgMenuModal: false,
            selectedMsgIdx: -1,
            selectedMsg: null as Message | null,
            copiedText: '',
            showDeleteConfirm: false,
            deleteTargetId: '',
            deleteConfirmMsg: '',
            isClearingAll: false
        };
    },

    async mounted() {
        const options = this.$page.options || {};
        this.config = await aiConfig.load();
        this.enableStream = this.config.enableStream !== false;
        await this.loadModels();
        await this.loadConversations();
        if (options.conversationId) {
            await this.loadConversation(options.conversationId);
        } else if (this.conversations.length > 0) {
            await this.loadConversation(this.conversations[0].id);
        } else {
            this.createNewConversation();
        }
        this.onEditFinished();
    },

    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm && gm.textEditFinished && gm.textEditFinished.off && this.editFinished) {
            gm.textEditFinished.off(this.editFinished);
        }
        if (gm && gm.closeTextEdit && this.inputTaskUuid) {
            gm.closeTextEdit(this.inputTaskUuid);
        }
        this.inputTaskUuid = '';
    },

    methods: {
        switchView(view: ViewType) {
            this.currentView = view;
            if (view === 'history') {
                this.loadConversations();
            }
        },

        onEditFinished() {
            const gm = getGlobalModule();
            this.editFinished = (uuid: string, jsonData: string) => {
                if (uuid === this.inputTaskUuid) {
                    try {
                        const result = JSON.parse(jsonData);
                        if (result.editConfirmed) {
                            this.editFinishedClicked(result.text);
                        }
                    } catch (e) {
                    }
                }
            };
            if (gm && gm.textEditFinished) {
                gm.textEditFinished.on(this.editFinished);
            }
        },

        editFinishedClicked(text: string) {
            const gm = getGlobalModule();
            const cleaned = (text || '').replace(/\n/g, '');
            this.inputText = cleaned;
            if (cleaned) {
                this.sendMessage();
            }
            if (gm && gm.closeTextEdit && this.inputTaskUuid) {
                gm.closeTextEdit(this.inputTaskUuid);
            }
            this.inputTaskUuid = '';
        },

        openKeyboard() {
            const gm = getGlobalModule();
            if (gm && gm.startTextEdit) {
                this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                    text: this.inputText,
                    placeholder: '输入消息...',
                    placeholderColor: '#878A99',
                    autofocus: true,
                    maxlength: 2000,
                    showCursor: true,
                    cursorColor: '#FF683D',
                    cursorSize: 3,
                    confirmButtonDisabledOnTextEmpty: true,
                    inputType: 'ZhCNPreferred',
                    multiLinesEditVisible: true,
                    capsLockSwitchOn: false,
                    enterButtonText: '发�?',
                }));
            }
        },

        async loadModels() {
            this.isLoading = true;
            try {
                this.models = await aiService.getModels();
                if (this.models.length > 0) {
                    if (this.config?.defaultModel && this.models.some((m: Model) => m.id === this.config!.defaultModel)) {
                        this.selectedModel = this.config.defaultModel;
                    } else {
                        this.selectedModel = this.models[0].id;
                    }
                    this.statusText = '';
                } else if (this.config?.defaultModel) {
                    this.models = [{ id: this.config.defaultModel, name: this.config.defaultModel }];
                    this.selectedModel = this.config.defaultModel;
                    this.statusText = '模型列表为空，已使用默认模型';
                } else {
                    this.statusText = '未找到可用模�?';
                }
            } catch (e: any) {
                if (this.config?.defaultModel) {
                    this.models = [{ id: this.config.defaultModel, name: this.config.defaultModel }];
                    this.selectedModel = this.config.defaultModel;
                    this.statusText = '获取模型失败，已回退到默认模�?';
                } else {
                    this.statusText = '加载模型失败: ' + (e.message || '未知错误');
                }
            } finally {
                this.isLoading = false;
            }
        },

        selectModel(modelId: string) {
            this.selectedModel = modelId;
            this.showModelSelector = false;
            aiConfig.save({ defaultModel: modelId });
        },

        getModelDisplayName(modelId: string): string {
            if (!modelId) {
                return '';
            }
            const model = this.models.find((m: Model) => m.id === modelId);
            const resolvedId = model ? model.id : modelId;
            const parts = resolvedId.split('/');
            return parts[parts.length - 1];
        },

        getConversationTitle(): string {
            if (this.conversation && this.conversation.title) {
                return this.conversation.title;
            }
            return 'AI助手';
        },

        toggleStreamingReasoning() {
            this.expandStreamingReasoning = !this.expandStreamingReasoning;
        },

        hasReasoning(msg: Message): boolean {
            return !!(msg.reasoningContent && msg.reasoningContent.trim());
        },

        async loadConversations() {
            this.isLoadingHistory = true;
            try {
                this.conversations = await aiService.getConversations();
            } catch (e) {
            }
            this.isLoadingHistory = false;
        },

        async loadConversation(id: string) {
            const conv = await aiService.getConversation(id);
            if (conv) {
                this.conversation = conv;
                this.messages = conv.messages;
                this.selectedModel = conv.model || this.selectedModel;
                this.currentView = 'chat';
            } else {
                this.createNewConversation();
            }
        },

        createNewConversation() {
            this.conversation = aiService.createConversation(this.selectedModel);
            this.messages = [];
        },

        async openConversation(id: string) {
            await this.loadConversation(id);
        },

        newChat() {
            this.createNewConversation();
            this.currentView = 'chat';
            this.statusText = '已创建新对话';
            setTimeout(() => {
                if (this.statusText === '已创建新对话') {
                    this.statusText = '';
                }
            }, 2000);
        },

        confirmDelete(id: string) {
            this.deleteTargetId = id;
            this.deleteConfirmMsg = '确定要删除这个对话吗�?';
            this.isClearingAll = false;
            this.showDeleteConfirm = true;
        },

        confirmClearAll() {
            if (this.conversations.length === 0) return;
            this.deleteConfirmMsg = '确定要清空所有聊天记录吗�?';
            this.isClearingAll = true;
            this.showDeleteConfirm = true;
        },

        cancelDelete() {
            this.showDeleteConfirm = false;
            this.deleteTargetId = '';
            this.isClearingAll = false;
        },

        async doDelete() {
            if (this.isClearingAll) {
                let success = true;
                for (const conv of this.conversations) {
                    const result = await aiService.deleteConversation(conv.id);
                    if (!result) success = false;
                }
                if (success) {
                    await this.loadConversations();
                    this.createNewConversation();
                    this.statusText = '记录已清�?';
                } else {
                    this.statusText = '部分删除失败';
                }
                setTimeout(() => { this.statusText = ''; }, 2000);
            } else if (this.deleteTargetId) {
                const success = await aiService.deleteConversation(this.deleteTargetId);
                if (success) {
                    await this.loadConversations();
                    if (this.conversation && this.conversation.id === this.deleteTargetId) {
                        this.createNewConversation();
                    }
                    this.statusText = '对话已删�?';
                    setTimeout(() => {
                        if (this.statusText === '对话已删�?') {
                            this.statusText = '';
                        }
                    }, 2000);
                } else {
                    this.statusText = '删除失败';
                    setTimeout(() => {
                        if (this.statusText === '删除失败') {
                            this.statusText = '';
                        }
                    }, 2000);
                }
            }
            this.showDeleteConfirm = false;
            this.deleteTargetId = '';
            this.isClearingAll = false;
        },

        async sendMessage() {
            const content = this.inputText.trim();
            if (!content || this.isSending) return;
            if (!this.selectedModel) {
                this.statusText = '没有可用模型';
                return;
            }

            this.inputText = '';
            this.isSending = true;
            this.statusText = '';
            this.retryMessage = null;
            this.streamingContent = '';
            this.streamingReasoning = '';
            this.expandStreamingReasoning = false;

            const userMsg: Message = {
                role: 'user',
                content,
                timestamp: Date.now()
            };
            this.messages.push(userMsg);

            if (this.conversation) {
                await aiService.ensureConversationTitle(this.conversation, this.messages, this.selectedModel);
            }

            try {
                let response;
                if (this.enableStream) {
                    response = await aiService.chatStream(
                        this.messages,
                        this.selectedModel,
                        (partialContent: string, reasoningContent: string) => {
                            this.streamingContent = partialContent;
                            this.streamingReasoning = reasoningContent;
                            this.$forceUpdate();
                        }
                    );
                } else {
                    response = await aiService.chat(this.messages, this.selectedModel);
                }

                if (response.success && (response.content || response.reasoningContent)) {
                    const assistantMsg: Message = {
                        role: 'assistant',
                        content: response.content || '',
                        reasoningContent: response.reasoningContent || '',
                        timestamp: Date.now()
                    };
                    this.messages.push(assistantMsg);
                    this.streamingContent = '';
                    this.streamingReasoning = '';
                    this.expandStreamingReasoning = false;
                    if (this.conversation) {
                        this.conversation.messages = this.messages;
                        this.conversation.model = this.selectedModel;
                        this.conversation.updatedAt = Date.now();
                        await aiService.saveConversation(this.conversation);
                    }
                } else {
                    this.streamingContent = '';
                    this.streamingReasoning = '';
                    this.statusText = response.error || '发送失�?';
                    this.retryMessage = userMsg;
                }
            } catch (e: any) {
                this.streamingContent = '';
                this.streamingReasoning = '';
                this.statusText = '发送失�? ' + (e.message || '未知错误');
                this.retryMessage = userMsg;
            } finally {
                this.isSending = false;
            }
        },

        showMsgMenu(idx: number, msg: Message) {
            this.selectedMsgIdx = idx;
            this.selectedMsg = msg;
            this.showMsgMenuModal = true;
        },

        hideMsgMenu() {
            this.showMsgMenuModal = false;
            this.selectedMsgIdx = -1;
            this.selectedMsg = null;
        },

        copyMessage() {
            if (this.selectedMsg) {
                this.copiedText = this.selectedMsg.content;
                this.statusText = '已复制到剪贴�?';
                setTimeout(() => {
                    if (this.statusText === '已复制到剪贴�?') {
                        this.statusText = '';
                    }
                }, 2000);
            }
            this.hideMsgMenu();
        },

        editAndResend() {
            if (this.selectedMsg && this.selectedMsg.role === 'user') {
                this.messages = this.messages.slice(0, this.selectedMsgIdx);
                this.inputText = this.selectedMsg.content;
                this.hideMsgMenu();
            }
        },

        async regenerateResponse() {
            if (this.selectedMsg && this.selectedMsg.role === 'assistant' && this.selectedMsgIdx > 0) {
                this.messages = this.messages.slice(0, this.selectedMsgIdx);
                const userMsg = this.messages[this.messages.length - 1];
                if (userMsg && userMsg.role === 'user') {
                    this.inputText = userMsg.content;
                    this.messages.pop();
                    await this.sendMessage();
                }
            }
            this.hideMsgMenu();
        },

        async deleteMessage() {
            if (this.selectedMsgIdx >= 0) {
                this.messages.splice(this.selectedMsgIdx, 1);
                if (this.conversation) {
                    this.conversation.messages = this.messages;
                    this.conversation.updatedAt = Date.now();
                    await aiService.saveConversation(this.conversation);
                }
                this.statusText = '消息已删�?';
                setTimeout(() => {
                    if (this.statusText === '消息已删�?') {
                        this.statusText = '';
                    }
                }, 2000);
            }
            this.hideMsgMenu();
        },

        formatTime(timestamp: number): string {
            if (!timestamp) return '';
            const date = new Date(timestamp);
            const h = date.getHours().toString().padStart(2, '0');
            const m = date.getMinutes().toString().padStart(2, '0');
            return `${h}:${m}`;
        },

        formatDate(timestamp: number): string {
            const date = new Date(timestamp);
            const month = (date.getMonth() + 1).toString().padStart(2, '0');
            const day = date.getDate().toString().padStart(2, '0');
            const h = date.getHours().toString().padStart(2, '0');
            const m = date.getMinutes().toString().padStart(2, '0');
            return `${month}/${day} ${h}:${m}`;
        },

        getMessagePreview(conv: Conversation): string {
            if (conv.messages.length === 0) {
                return '暂无消息';
            }
            const lastMsg = conv.messages[conv.messages.length - 1];
            const preview = lastMsg.content.substring(0, 30);
            return preview + (lastMsg.content.length > 30 ? '...' : '');
        }
    }
});

export default aiChat;
