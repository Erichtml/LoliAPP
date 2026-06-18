import { defineComponent } from '../utils/compatVue';
import { Shell } from 'sixi';
import { BilibiliDmMessage, BilibiliDmSession, getBilibiliDmMessages, getBilibiliDmSessions, getBilibiliUnreadCount, markBilibiliDmRead, sendBilibiliDmMessage } from '../utils/bilibiliApi';
import { bilibiliConfig } from '../utils/bilibiliConfig';
import { getGlobalModule } from '../utils/keyboard';

function formatDmTime(ts: number): string {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) {
        return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) {
        return `昨天 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            view: 'list' as 'list' | 'chat',
            sessions: [] as BilibiliDmSession[],
            sessionsOffset: '',
            sessionsHasMore: true,
            isLoading: false,
            statusText: '',
            talkerId: 0,
            talkerName: '',
            talkerFace: '',
            messages: [] as BilibiliDmMessage[],
            messagesHasMore: false,
            inputText: '',
            sending: false,
            unreadCount: 0,
            inputTaskUuid: '',
            editFinished: null as ((uuid: string, jsonData: string) => void) | null
        };
    },
    async mounted() {
        this.onEditFinished();
        await this.loadSessions();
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
        formatTime: formatDmTime,
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) this.statusText = '';
            }, duration);
        },
        async loadSessions() {
            this.isLoading = true;
            try {
                this.sessionsOffset = '';
                const [result, unread] = await Promise.all([
                    getBilibiliDmSessions(),
                    getBilibiliUnreadCount()
                ]);
                this.sessions = result.sessions;
                this.sessionsHasMore = result.hasMore;
                this.sessionsOffset = result.offset;
                this.unreadCount = unread;
                if (!this.sessions.length) {
                    this.showStatus('暂无私信');
                }
            } catch (e) {
                this.showStatus('加载私信失败');
            } finally {
                this.isLoading = false;
            }
        },
        async loadMoreSessions() {
            if (this.isLoading || !this.sessionsHasMore || !this.sessionsOffset) return;
            this.isLoading = true;
            try {
                const result = await getBilibiliDmSessions(this.sessionsOffset);
                this.sessions = this.sessions.concat(result.sessions);
                this.sessionsHasMore = result.hasMore;
                this.sessionsOffset = result.offset;
            } catch (e) {
                this.showStatus('加载更多失败');
            } finally {
                this.isLoading = false;
            }
        },
        async openChat(session: BilibiliDmSession) {
            this.talkerId = session.talkerId;
            this.talkerName = session.talkerName || String(session.talkerId);
            this.talkerFace = session.talkerFace;
            this.view = 'chat';
            this.messages = [];
            await this.loadMessages();
            if (session.unreadCount > 0) {
                const lastSeqno = this.messages.length ? this.messages[this.messages.length - 1].seqno : 0;
                await markBilibiliDmRead(this.talkerId, lastSeqno);
            }
        },
        async loadMessages() {
            this.isLoading = true;
            try {
                const result = await getBilibiliDmMessages(this.talkerId);
                this.messages = result.messages;
                this.messagesHasMore = result.hasMore;
            } catch (e) {
                this.showStatus('加载消息失败');
            } finally {
                this.isLoading = false;
            }
        },
        goBackToList() {
            this.view = 'list';
            this.talkerId = 0;
            this.messages = [];
        },
        openInput() {
            const gm = getGlobalModule();
            if (!gm || !gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: this.inputText,
                placeholder: '输入私信内容',
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength: 500,
                showCursor: true,
                cursorColor: '#3EA6FF',
                cursorSize: 3,
                confirmButtonDisabledOnTextEmpty: true,
                inputType: 'All',
                multiLinesEditVisible: false,
                capsLockSwitchOn: false,
                enterButtonText: '发�?',
            }));
        },
        onEditFinished() {
            const gm = getGlobalModule();
            this.editFinished = async (uuid: string, jsonData: string) => {
                if (uuid !== this.inputTaskUuid) return;
                try {
                    const result = JSON.parse(jsonData);
                    if (result.editConfirmed && result.text) {
                        this.inputText = result.text.trim();
                        if (this.inputText) {
                            await this.doSend();
                        }
                    }
                } catch (_) {}
                this.inputTaskUuid = '';
            };
            if (gm && gm.textEditFinished) {
                gm.textEditFinished.on(this.editFinished);
            }
        },
        async doSend() {
            if (!this.inputText || this.sending || !this.talkerId) return;
            this.sending = true;
            try {
                const ok = await sendBilibiliDmMessage(this.talkerId, this.inputText);
                if (ok) {
                    const config = await bilibiliConfig.load();
                    const selfMid = Number(((config.cookie || '').match(/(?:^|;\s*)DedeUserID=([^;]+)/) || [])[1] || 0);
                    this.messages.push({
                        msgId: Date.now(),
                        senderUid: selfMid,
                        receiverId: this.talkerId,
                        msgType: 1,
                        content: this.inputText,
                        timestamp: Date.now(),
                        isSelf: true,
                        seqno: 0
                    });
                    this.inputText = '';
                } else {
                    this.showStatus('发送失败，请检查登录状�?');
                }
            } catch (e) {
                this.showStatus('发送失�?');
            } finally {
                this.sending = false;
            }
        },
        closePage() {
            if (this.view === 'chat') {
                this.goBackToList();
                return;
            }
            $falcon.back();
        }
    }
});
