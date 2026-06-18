import sixi from 'sixi';
import { aiConfig, AIConfig } from './aiConfig';

export interface Message {
    role: 'system' | 'user' | 'assistant';
    content: string;
    reasoningContent?: string;
    timestamp?: number;
}

export interface Conversation {
    id: string;
    title: string;
    messages: Message[];
    model: string;
    createdAt: number;
    updatedAt: number;
}

export interface Model {
    id: string;
    name: string;
    owned_by?: string;
}

export interface ChatResponse {
    success: boolean;
    content?: string;
    reasoningContent?: string;
    error?: string;
}

const DATA_DIR = '/userdisk/Favorite';
const CONVERSATIONS_DIR = `${DATA_DIR}/conversations`;
const INDEX_FILE = `${CONVERSATIONS_DIR}/index.json`;
const shell = (sixi as any).Shell;

class AIService {
    private initialized: boolean = false;
    private config: AIConfig | null = null;
    private models: Model[] = [];

    async init(): Promise<void> {
        if (this.initialized) return;

        try {
            if (shell) {
                await shell.initialize();
                await shell.makeDirs(DATA_DIR);
                await shell.makeDirs(CONVERSATIONS_DIR);
            }
            this.config = await aiConfig.load();
            this.initialized = true;
        } catch (e) {
        }
    }

    private get authHeaders(): { [key: string]: string } {
        return this.config ? { 'Authorization': `Bearer ${this.config.apiKey}` } : {};
    }

    private async requestJson(url: string, options: {
        method?: string;
        body?: any;
        headers?: { [key: string]: string };
        timeout?: number;
        connectTimeout?: number;
    } = {}): Promise<any> {
        if (!shell) {
            throw new Error('Shell module not available');
        }
        await shell.initialize();

        const headers = options.headers || {};
        const body = options.body !== undefined ? JSON.stringify(options.body) : '';
        const response = await shell.httpRequest({
            method: options.method || (body ? 'POST' : 'GET'),
            url,
            body,
            headers,
            timeout: options.timeout || 30,
            connectTimeout: options.connectTimeout || 10,
            followLocation: true
        });

        if (!response || typeof response.body !== 'string') {
            throw new Error('Empty response');
        }

        return JSON.parse(response.body);
    }

    private buildConversationFile(id: string): string {
        return `${CONVERSATIONS_DIR}/${id}.json`;
    }

    private extractReasoningFromMessage(message: any): string {
        if (!message) {
            return '';
        }
        if (typeof message.reasoning_content === 'string') {
            return message.reasoning_content;
        }
        if (typeof message.reasoning === 'string') {
            return message.reasoning;
        }
        if (Array.isArray(message.reasoning)) {
            return message.reasoning.map((item: any) => {
                if (typeof item === 'string') {
                    return item;
                }
                return item?.text || item?.content || '';
            }).join('');
        }
        return '';
    }

    private extractReasoningFromDelta(delta: any): string {
        if (!delta) {
            return '';
        }
        if (typeof delta.reasoning_content === 'string') {
            return delta.reasoning_content;
        }
        if (typeof delta.reasoning === 'string') {
            return delta.reasoning;
        }
        if (Array.isArray(delta.reasoning)) {
            return delta.reasoning.map((item: any) => {
                if (typeof item === 'string') {
                    return item;
                }
                return item?.text || item?.content || '';
            }).join('');
        }
        return '';
    }

    private async generateConversationTitle(messages: Message[], model?: string): Promise<string> {
        await this.init();
        if (!this.config) {
            return '鏂板璇?';
        }
        const userMessage = messages.find((item) => item.role === 'user')?.content || '';
        if (!userMessage) {
            return '鏂板璇?';
        }
        try {
            const titlePrompt: Message[] = [
                { role: 'system', content: '璇锋牴鎹敤鎴烽鏉℃秷鎭敓鎴愪竴涓?2瀛椾互鍐呯殑涓枃鏍囬锛屽彧杈撳嚭鏍囬鏈韩锛屼笉瑕佽В閲婏紝涓嶈鏍囩偣缁撳熬銆?' },
                { role: 'user', content: userMessage }
            ];
            const response = await this.chat(titlePrompt, model || this.config.defaultModel);
            const title = (response.content || '').replace(/\n/g, ' ').trim();
            if (title) {
                return title.slice(0, 24);
            }
        } catch (e) {
        }
        return this.generateTitle(userMessage);
    }

    private async readConversationIndex(): Promise<Conversation[]> {
        await this.init();
        try {
            if (!shell) return [];
            const conversations = await shell.readConversationIndex(INDEX_FILE);
            return Array.isArray(conversations) ? conversations as Conversation[] : [];
        } catch (e) {
            return [];
        }
    }

    private async writeConversationIndex(conversations: Conversation[]): Promise<boolean> {
        await this.init();
        try {
            if (!shell) return false;
            const content = JSON.stringify(conversations.sort((a: Conversation, b: Conversation) => b.updatedAt - a.updatedAt));
            await shell.writeFile({ path: INDEX_FILE, content });
            return true;
        } catch (e) {
            return false;
        }
    }

    async getModels(): Promise<Model[]> {
        await this.init();
        if (!this.config) {
            throw new Error('Config not loaded');
        }
        const url = `${this.config.baseUrl}/models`;
        const response = await this.requestJson(url, {
            method: 'GET',
            headers: this.authHeaders
        });
        if (response && response.data && Array.isArray(response.data)) {
            this.models = response.data.map((m: any) => ({
                id: m.id,
                name: m.id,
                owned_by: m.owned_by || 'unknown'
            }));
            return this.models;
        }
        return [];
    }

    async chat(messages: Message[], model?: string): Promise<ChatResponse> {
        await this.init();
        if (!this.config) {
            return { success: false, error: 'Config not loaded' };
        }
        const useModel = model || this.config.defaultModel;
        if (!useModel) {
            return { success: false, error: 'No model selected' };
        }
        try {
            const chatMessages = [
                { role: 'system', content: this.config.systemPrompt },
                ...messages.map((m: Message) => ({ role: m.role, content: m.content }))
            ];
            const url = `${this.config.baseUrl}/chat/completions`;
            const body = {
                model: useModel,
                messages: chatMessages,
                max_tokens: this.config.maxTokens,
                temperature: this.config.temperature
            };
            const response = await this.requestJson(url, {
                method: 'POST',
                body,
                headers: {
                    'Content-Type': 'application/json',
                    ...this.authHeaders
                },
                timeout: 60,
                connectTimeout: 10
            });
            if (response && response.choices && response.choices.length > 0) {
                const message = response.choices[0].message || {};
                const content = message.content || '';
                const reasoningContent = this.extractReasoningFromMessage(message);
                return { success: true, content, reasoningContent };
            }
            if (response && response.error) {
                return { success: false, error: response.error.message || 'API error' };
            }
            return { success: false, error: 'Invalid response format' };
        } catch (e: any) {
            return { success: false, error: e.message || 'Request failed' };
        }
    }

    async chatStream(
        messages: Message[],
        model: string | undefined,
        onChunk: (content: string, reasoningContent: string) => void
    ): Promise<ChatResponse> {
        await this.init();
        if (!this.config) {
            return { success: false, error: 'Config not loaded' };
        }
        const useModel = model || this.config.defaultModel;
        if (!useModel) {
            return { success: false, error: 'No model selected' };
        }
        if (!shell) {
            return { success: false, error: 'Shell not available' };
        }

        const requestId = `stream_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        let fullContent = '';
        let reasoningContent = '';
        let finalError = '';
        const processedLines = new Set<string>();

        const onData = (event: { requestId: string; line: string }) => {
            if (!event || event.requestId !== requestId) {
                return;
            }
            const line = event.line || '';
            if (!line.startsWith('data: ')) {
                return;
            }
            const data = line.substring(6).trim();
            if (!data || processedLines.has(data)) {
                return;
            }
            processedLines.add(data);
            if (data === '[DONE]') {
                return;
            }
            try {
                const parsed = JSON.parse(data);
                const delta = parsed.choices?.[0]?.delta || {};
                const contentDelta = delta.content || '';
                const reasoningDelta = this.extractReasoningFromDelta(delta);
                if (reasoningDelta) {
                    reasoningContent += reasoningDelta;
                }
                if (contentDelta) {
                    fullContent += contentDelta;
                }
                if (contentDelta || reasoningDelta) {
                    onChunk(fullContent, reasoningContent);
                }
            } catch (error) {
            }
        };

        const onError = (event: { requestId: string; error: string }) => {
            if (event && event.requestId === requestId) {
                finalError = event.error || 'Request failed';
            }
        };

        const dataToken = shell.on('httpStreamData', onData);
        const errorToken = shell.on('httpStreamError', onError);

        try {
            const chatMessages = [
                { role: 'system', content: this.config.systemPrompt },
                ...messages.map((m: Message) => ({ role: m.role, content: m.content }))
            ];
            const url = `${this.config.baseUrl}/chat/completions`;
            const body = {
                model: useModel,
                messages: chatMessages,
                max_tokens: this.config.maxTokens,
                temperature: this.config.temperature,
                stream: true
            };

            await shell.httpStream({
                requestId,
                method: 'POST',
                url,
                body: JSON.stringify(body),
                headers: {
                    'Content-Type': 'application/json',
                    ...this.authHeaders
                },
                timeout: 60,
                connectTimeout: 10,
                followLocation: true
            });

            if (finalError) {
                return { success: false, error: finalError };
            }
            if (fullContent || reasoningContent) {
                return { success: true, content: fullContent, reasoningContent };
            }
            return { success: false, error: 'Invalid response format' };
        } catch (e: any) {
            return { success: false, error: finalError || e.message || 'Request failed' };
        } finally {
            shell.off('httpStreamData', dataToken);
            shell.off('httpStreamError', errorToken);
        }
    }

    async getConversations(): Promise<Conversation[]> {
        const conversations = await this.readConversationIndex();
        return conversations.sort((a: Conversation, b: Conversation) => b.updatedAt - a.updatedAt);
    }

    async saveConversation(conversation: Conversation): Promise<boolean> {
        await this.init();
        try {
            if (!shell) return false;
            const content = JSON.stringify(conversation);
            const conversationFile = this.buildConversationFile(conversation.id);
            await shell.writeFile({ path: conversationFile, content });
            const conversations = await this.readConversationIndex();
            const idx = conversations.findIndex((c: Conversation) => c.id === conversation.id);
            if (idx >= 0) {
                conversations[idx] = conversation;
            } else {
                conversations.unshift(conversation);
            }
            return await this.writeConversationIndex(conversations);
        } catch (e) {
            return false;
        }
    }

    async deleteConversation(id: string): Promise<boolean> {
        await this.init();
        try {
            if (!shell) return false;
            const conversations = await this.readConversationIndex();
            const filtered = conversations.filter((c: Conversation) => c.id !== id);
            await shell.removeFile(this.buildConversationFile(id));
            return await this.writeConversationIndex(filtered);
        } catch (e) {
            return false;
        }
    }

    async getConversation(id: string): Promise<Conversation | null> {
        await this.init();
        try {
            if (!shell) return null;
            const filePath = this.buildConversationFile(id);
            const exists = await shell.fileExists(filePath);
            if (!exists) {
                return null;
            }
            const result = await shell.readFile(filePath);
            if (result && result.trim()) {
                return JSON.parse(result) as Conversation;
            }
        } catch (e) {
        }
        return null;
    }

    createConversation(model: string): Conversation {
        return {
            id: Date.now().toString(36) + Math.random().toString(36).substr(2),
            title: '鏂板璇?',
            messages: [],
            model,
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
    }

    async ensureConversationTitle(conversation: Conversation | null, messages: Message[], model?: string): Promise<string> {
        if (!conversation) {
            return '鏂板璇?';
        }
        const userCount = messages.filter((msg: Message) => msg.role === 'user').length;
        if (userCount !== 1) {
            return conversation.title || '鏂板璇?';
        }
        const title = await this.generateConversationTitle(messages, model);
        conversation.title = title;
        return title;
    }

    generateTitle(content: string): string {
        const maxLen = 30;
        const cleaned = content.replace(/\n/g, ' ').trim();
        if (!cleaned) {
            return '鏂板璇?';
        }
        if (cleaned.length <= maxLen) {
            return cleaned;
        }
        return cleaned.substring(0, maxLen) + '...';
    }
}

export const aiService = new AIService();
