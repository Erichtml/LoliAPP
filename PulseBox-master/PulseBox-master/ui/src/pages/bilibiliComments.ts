import { defineComponent } from '../utils/compatVue';
import { BilibiliCommentItem, BilibiliCommentReplyItem, addBilibiliReply, getBilibiliCommentReplies, getBilibiliReplyList, likeBilibiliReply } from '../utils/bilibiliApi';
import { getGlobalModule } from '../utils/keyboard';

type ReplyTarget = {
    rootId: number;
    parentId: number;
    userName: string;
};

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{ aid?: string; bvid?: string; title?: string }>,
            aid: '',
            title: '',
            comments: [] as BilibiliCommentItem[],
            page: 1,
            hasMore: true,
            isLoading: false,
            statusText: '',
            loadingReplies: {} as Record<string, boolean>,
            expandedReplies: {} as Record<string, BilibiliCommentReplyItem[]>,
            replyPages: {} as Record<string, number>,
            replyHasMore: {} as Record<string, boolean>,
            replyTarget: null as ReplyTarget | null,
            inputTaskUuid: '',
            editFinished: null as ((uuid: string, jsonData: string) => void) | null
        };
    },
    async mounted() {
        this.aid = String(this.$page.options?.aid || '');
        this.title = this.$page.options?.title || '评论';
        this.onEditFinished();
        await this.loadComments();
    },
    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm && gm.textEditFinished && gm.textEditFinished.off && this.editFinished) {
            gm.textEditFinished.off(this.editFinished);
        }
        if (gm && gm.closeTextEdit && this.inputTaskUuid) {
            gm.closeTextEdit(this.inputTaskUuid);
        }
    },
    methods: {
        showStatus(msg: string, duration = 2200) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, duration);
        },
        openCommentImage(url: string) {
            if (!url) return;
            $falcon.navTo('imageViewer', { url, title: '评论图片' });
        },
        async loadComments(reset: boolean = true) {
            if (!this.aid) {
                this.showStatus('缺少视频 ID');
                return;
            }
            if (reset) {
                this.page = 1;
                this.hasMore = true;
            }
            this.isLoading = true;
            try {
                const page = reset ? 1 : this.page + 1;
                const list = await getBilibiliReplyList(this.aid, page, 1);
                this.comments = reset ? list : this.comments.concat(list);
                this.page = page;
                this.hasMore = list.length === 20;
                if (!this.comments.length) {
                    this.showStatus('暂无评论');
                }
            } catch (error) {
                this.showStatus('评论加载失败');
            } finally {
                this.isLoading = false;
            }
        },
        async toggleReplies(comment: BilibiliCommentItem) {
            const key = String(comment.id);
            if (this.expandedReplies[key]) {
                const next = { ...this.expandedReplies };
                delete next[key];
                this.expandedReplies = next;
                return;
            }
            this.loadingReplies = { ...this.loadingReplies, [key]: true };
            try {
                const replies = await getBilibiliCommentReplies(this.aid, comment.id, 1);
                this.expandedReplies = { ...this.expandedReplies, [key]: replies };
                this.replyPages = { ...this.replyPages, [key]: 1 };
                this.replyHasMore = { ...this.replyHasMore, [key]: replies.length === 20 };
            } catch (error) {
                this.showStatus('回复加载失败');
            } finally {
                this.loadingReplies = { ...this.loadingReplies, [key]: false };
            }
        },
        getReplies(comment: BilibiliCommentItem) {
            return this.expandedReplies[String(comment.id)] || [];
        },
        isRepliesExpanded(comment: BilibiliCommentItem) {
            return !!this.expandedReplies[String(comment.id)];
        },
        isRepliesLoading(comment: BilibiliCommentItem) {
            return !!this.loadingReplies[String(comment.id)];
        },
        hasMoreReplies(comment: BilibiliCommentItem) {
            return !!this.replyHasMore[String(comment.id)];
        },
        async loadMoreReplies(comment: BilibiliCommentItem) {
            const key = String(comment.id);
            if (this.loadingReplies[key] || !this.replyHasMore[key]) {
                return;
            }
            this.loadingReplies = { ...this.loadingReplies, [key]: true };
            try {
                const nextPage = (this.replyPages[key] || 1) + 1;
                const replies = await getBilibiliCommentReplies(this.aid, comment.id, nextPage);
                this.expandedReplies = {
                    ...this.expandedReplies,
                    [key]: (this.expandedReplies[key] || []).concat(replies)
                };
                this.replyPages = { ...this.replyPages, [key]: nextPage };
                this.replyHasMore = { ...this.replyHasMore, [key]: replies.length === 20 };
            } catch (error) {
                this.showStatus('加载更多回复失败');
            } finally {
                this.loadingReplies = { ...this.loadingReplies, [key]: false };
            }
        },
        async likeComment(comment: BilibiliCommentItem | BilibiliCommentReplyItem) {
            const ok = await likeBilibiliReply(Number(this.aid || 0), comment.id, 1);
            if (!ok) {
                this.showStatus('点赞评论失败');
                return;
            }
            comment.like += 1;
            this.showStatus('评论已点�?');
        },
        replyComment(comment: BilibiliCommentItem | BilibiliCommentReplyItem) {
            this.replyTarget = {
                rootId: Number(comment.rootId || comment.id || 0),
                parentId: Number(comment.id || comment.parentId || 0),
                userName: comment.userName || '用户'
            };
            this.openKeyboard(`回复 ${this.replyTarget.userName}`);
        },
        postComment() {
            this.replyTarget = null;
            this.openKeyboard('发送评�?');
        },
        openKeyboard(placeholder: string) {
            const gm = getGlobalModule();
            if (!gm || !gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: '',
                placeholder,
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength: 200,
                showCursor: true,
                cursorColor: '#3EA6FF',
                cursorSize: 3,
                confirmButtonDisabledOnTextEmpty: true,
                inputType: 'ZhCNPreferred',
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
                    if (result.editConfirmed) {
                        const message = (result.text || '').replace(/\n/g, '').trim();
                        if (message) {
                            const ok = this.replyTarget
                                ? await addBilibiliReply(Number(this.aid || 0), message, this.replyTarget.rootId, this.replyTarget.parentId)
                                : await addBilibiliReply(Number(this.aid || 0), message);
                            this.showStatus(ok ? '发送成�?' : '发送失�?');
                            if (ok) {
                                await this.loadComments();
                            }
                        }
                    }
                } catch (error) {
                }
                this.inputTaskUuid = '';
                this.replyTarget = null;
            };
            if (gm && gm.textEditFinished) {
                gm.textEditFinished.on(this.editFinished);
            }
        },
        async loadMore() {
            if (this.isLoading || !this.hasMore) {
                return;
            }
            await this.loadComments(false);
        }
    }
});
