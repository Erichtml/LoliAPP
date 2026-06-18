import { defineComponent } from '../utils/compatVue';
import { Shell } from 'sixi';
import { getGlobalModule } from '../utils/keyboard';
import { aiService, Message } from '../utils/aiService';
import { aiConfig } from '../utils/aiConfig';

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ path: string; title: string }>,
            path: '',
            title: '',
            content: '',
            isLoading: false,
            statusText: '',
            inputTaskUuid: '',
            editFinished: null as ((uuid: string, jsonData: string) => void) | null
        };
    },
    async mounted() {
        this.path = this.$page.options?.path || '';
        this.title = this.$page.options?.title || '文本编辑';
        
        this.onEditFinished();
        await this.loadFile();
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
        showStatus(msg: string) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, 1800);
        },
        async loadFile() {
            if (!this.path || !Shell) return;
            this.isLoading = true;
            try {
                await Shell.initialize();
                const text = await Shell.readFile(this.path);
                this.content = text || '';
            } catch (e) {
                this.showStatus('读取失败');
            } finally {
                this.isLoading = false;
            }
        },
        onEditFinished() {
            const gm = getGlobalModule();
            this.editFinished = async (uuid: string, jsonData: string) => {
                if (uuid !== this.inputTaskUuid) {
                    return;
                }
                try {
                    const result = JSON.parse(jsonData);
                    if (result.editConfirmed) {
                        const newText = result.text || '';
                        await Shell.writeFile({
                            path: this.path,
                            content: newText
                        });
                        this.content = newText;
                        this.showStatus('文件已保�?');
                    }
                } catch (e) {
                    this.showStatus('保存失败');
                }
                this.inputTaskUuid = '';
            };
            if (gm && gm.textEditFinished) {
                gm.textEditFinished.on(this.editFinished);
            }
        },
        startEdit() {
            const gm = getGlobalModule();
            if (!gm || !gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: this.content,
                placeholder: '编辑文件',
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength: 50000,
                showCursor: true,
                cursorColor: '#3EA6FF',
                cursorSize: 3,
                confirmButtonDisabledOnTextEmpty: false,
                inputType: 'All',
                multiLinesEditVisible: true,
                capsLockSwitchOn: false,
                enterButtonText: '保存'
            }));
        },
        async aiSummarize() {
            if (!this.content || this.content.trim() === '') {
                this.showStatus('内容为空');
                return;
            }
            this.showStatus('AI生成摘要�?..');
            try {
                const config = await aiConfig.load();
                if (!config.defaultModel) {
                    this.showStatus('请先配置AI模型');
                    return;
                }
                const prompt = `请帮我总结以下文件内容的主旨摘要，保持简明扼要：\n\n${this.content.substring(0, 3000)}`;
                const messages: Message[] = [{ role: 'user', content: prompt, timestamp: Date.now() }];
                const response = await aiService.chat(messages, config.defaultModel);
                if (response.success && response.content) {
                    this.showStatus('摘要生成成功');
                    const conv = aiService.createConversation(config.defaultModel);
                    conv.title = `[摘要] ${this.title}`;
                    conv.messages = [
                        { role: 'user', content: prompt, timestamp: Date.now() },
                        { role: 'assistant', content: response.content, timestamp: Date.now() }
                    ];
                    await aiService.saveConversation(conv);
                    $falcon.navTo('aiChat', { conversationId: conv.id });
                } else {
                    this.showStatus('生成失败');
                }
            } catch (e) {
                this.showStatus('生成出错');
            }
        },
        closePage() {
            $falcon.back();
        }
    }
});
