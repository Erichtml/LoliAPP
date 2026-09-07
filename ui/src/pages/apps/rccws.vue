<template>
  <div class="app">
    <!-- ===== 未配置/连接状态条 ===== -->
    <div class="top-bar">
      <div class="conn-badge">
        <div :class="['conn-dot', 'dot-' + rcWsState]"></div>
        <text class="conn-txt">{{ connStateText }}</text>
      </div>
      <text class="session-id-txt" v-if="rcSessionId">{{ rcSessionId }}</text>
      <div class="top-spacer"></div>
      <div class="top-btn" @click="toggleSettings">
        <text class="top-btn-txt">{{ showSettings ? '收起' : '设置' }}</text>
      </div>
    </div>

    <!-- ===== 设置区（可折叠） ===== -->
    <div class="settings-panel" v-if="showSettings">
      <div class="set-row">
        <text class="field-label">服务器地址</text>
        <input class="set-input" type="text" :value="rcWsUrl" @input="onUrlInput" />
      </div>
      <div class="set-row">
        <text class="field-label">Token</text>
        <input class="set-input" type="password" :value="rcToken" @input="onTokenInput" placeholder="必填" />
      </div>
      <div class="set-btns">
        <div class="set-btn set-btn-primary" @click="onConnectClick">
          <text class="set-btn-txt">{{ rcWsConnected ? '重连' : '连接' }}</text>
        </div>
        <div class="set-btn set-btn-danger" @click="onDisconnectClick">
          <text class="set-btn-txt">断开</text>
        </div>
        <div class="set-btn set-btn-secondary" @click="onDropSessionClick">
          <text class="set-btn-txt">销毁会话</text>
        </div>
      </div>
      <text class="set-hint" v-if="rcStatusMessage">{{ rcStatusMessage }}</text>
    </div>

    <!-- ===== 主体：会话栏 + 聊天区 ===== -->
    <div class="main-row">
      <!-- 左侧会话栏 -->
      <div class="side-col">
        <div class="new-session-btn" @click="onNewSessionClick">
          <text class="new-session-txt">＋ 新会话</text>
        </div>
        <scroller class="session-scroller">
          <div v-for="(h, i) in rcSessionHistory" :key="'s'+i"
               :class="['sess-item', h === rcSessionId ? 'sess-active' : '']"
               @click="onPickSession(h)">
            <text class="sess-name">{{ h }}</text>
          </div>
          <div v-if="rcSessionHistory.length === 0" class="sess-empty">
            <text class="sess-empty-txt">暂无历史会话</text>
          </div>
        </scroller>
        <div class="side-foot" @click="onRefreshSessions">
          <text class="side-foot-txt">{{ rcSessionsLoading ? '拉取中…' : '刷新列表' }}</text>
        </div>
      </div>

      <!-- 右侧聊天区 -->
      <div class="chat-col">
        <scroller class="msg-scroll" ref="msgScroller">
          <div v-for="(m, i) in msgs" :key="m.id">
            <!-- 我方消息：右 -->
            <div v-if="m.role === 'user'" class="msg-wrapper msg-self">
              <div class="msg-bubble bubble-self">
                <text class="msg-text msg-text-self">{{ m.text }}</text>
              </div>
            </div>

            <!-- CC 回复：左（含流式/loading 态） -->
            <div v-else-if="m.role === 'cc'" class="msg-wrapper msg-other">
              <div class="msg-bubble bubble-other">
                <text class="msg-text msg-text-other">{{ m.text }}</text>
                <text class="bubble-hint" v-if="m.state === 'loading'">…</text>
                <text class="bubble-hint" v-else-if="m.state === 'streaming'">▌</text>
                <text class="bubble-meta" v-if="m.meta">{{ m.meta }}</text>
              </div>
            </div>

            <!-- 工具活动：居中小灰条 -->
            <div v-else-if="m.role === 'tool'" class="tool-row">
              <text class="tool-txt">🔧 {{ m.text }}</text>
            </div>

            <!-- 系统事件：居中提示 -->
            <div v-else-if="m.role === 'sys'" class="tool-row">
              <text class="sys-txt">{{ m.text }}</text>
            </div>

            <!-- 提问卡片（ask） -->
            <div v-else-if="m.role === 'ask'" class="ask-card">
              <text class="ask-title">{{ m.kind === 'question' ? '❓ CC 提问' : '🔐 权限请求' }}</text>
              <text class="ask-tool" v-if="m.toolName">{{ m.toolName }}</text>
              <text class="ask-input" v-if="m.inputSummary">{{ m.inputSummary }}</text>

              <!-- permission：允许/拒绝 -->
              <div v-if="m.kind === 'permission' && !m.answered" class="ask-btns">
                <div class="ask-btn ask-allow" @click="onAskReply(m, 'allow')">
                  <text class="ask-btn-txt">允许</text>
                </div>
                <div class="ask-btn ask-deny" @click="onAskReply(m, 'deny')">
                  <text class="ask-btn-txt">拒绝</text>
                </div>
              </div>

              <!-- question：逐题选项 -->
              <div v-if="m.kind === 'question' && !m.answered">
                <div v-for="(q, qi) in m.questions" :key="'q'+qi" class="ask-q-block">
                  <text class="ask-q-text">{{ q.header ? q.header + '：' : '' }}{{ q.question }}</text>
                  <div v-for="(opt, oi) in q.options" :key="'o'+oi" class="ask-opt" @click="onPickOption(m, qi, opt.label)">
                    <text class="ask-opt-txt">{{ opt.label }}</text>
                    <text class="ask-opt-desc" v-if="opt.description">{{ opt.description }}</text>
                  </div>
                </div>
              </div>

              <text class="ask-answered" v-if="m.answered">已答复：{{ m.answeredLabel }}</text>
            </div>
          </div>

          <div v-if="msgs.length === 0" class="empty-hint">
            <text class="empty-t">{{ emptyHintText }}</text>
          </div>
          <text class="anchor"></text>
        </scroller>

        <!-- 输入区 -->
        <div class="input-row">
          <input class="chat-input" type="text" :value="inputText" @input="onInputText"
                 :disabled="inputDisabled" :placeholder="inputPlaceholder" />
          <div class="send-btn" :class="inputDisabled ? 'send-disabled' : ''" @click="onSendClick">
            <text class="send-txt">{{ turnRunning ? '停止' : '发送' }}</text>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import {
  rccwsMixin,
  rcString,
  rcShortId,
  rcSummarizeInput,
  rcNormalizeQuestions,
  rcBuildQuestionAnswers,
  RCCWS_DB_KEY
} from '../../rccws.js';

let msgSeq = 0;

export default {
  name: 'rccws',
  mixins: [rccwsMixin],
  data() {
    return {
      showSettings: true,
      inputText: '',
      msgs: [],
      turnRunning: false,
      streamingMsg: null,
      rcSessionsLoading: false,
      rcModal: null,
      askMap: {},
      selChoices: []
    };
  },
  computed: {
    connStateText: function () {
      var map = {
        connected: '已连接',
        connecting: '连接中…',
        reconnecting: '重连中…',
        auth_error: '令牌无效',
        network_error: '连接断开',
        stopped: '未连接',
        idle: '未配置'
      };
      return map[this.rcWsState] || '未知';
    },
    inputDisabled: function () {
      if (!this.rcToken || !this.rcWsConnected) return true;
      if (this.turnRunning) return true;
      return false;
    },
    inputPlaceholder: function () {
      if (!this.rcToken) return '请先在设置中填写 Token';
      if (!this.rcWsConnected) return '请先连接服务器';
      if (this.turnRunning) return 'CC 正在回复…';
      return '输入消息，发给 Claude Code';
    },
    emptyHintText: function () {
      if (!this.rcToken) return '先点右上角「设置」填写 Token';
      if (!this.rcWsConnected) return '未连接服务器';
      return '新建会话后开始对话';
    }
  },
  mounted: function () {
    try { this.rcModal = weex.requireModule('modal'); } catch (e) {}
    var self = this;
    setTimeout(function () {
      self.initRccwsBridge();
      self.loadRccwsSettings();
      if (self.rcToken && self.rcWsUrl) {
        self.showSettings = false;
        setTimeout(function () { self.rcConnect(); }, 300);
      }
    }, 500);
  },
  beforeDestroy: function () {
    this.rcDisconnect();
  },
  methods: {
    // ===== 顶栏/设置 =====
    toggleSettings: function () { this.showSettings = !this.showSettings; },
    onUrlInput: function (e) { this.rcWsUrl = this.evtValue(e); },
    onTokenInput: function (e) { this.rcToken = this.evtValue(e); },
    evtValue: function (e) {
      return rcString(e && e.value) || rcString(e && e.target && e.target.value) || rcString(e && e.detail && e.detail.value);
    },
    onConnectClick: function () {
      if (!rcString(this.rcToken).trim()) { this.rcToast('请先填写 Token'); return; }
      this.rcConnect();
    },
    onDisconnectClick: function () { this.rcDisconnect(); },

    // ===== 连接生命周期回调（mixin 调用）=====
    onRccwsConnected: function () {
      // 重连成功：若已有 session 则 resume 认领
      if (this.rcSessionId) {
        this.rcSend('new_session', { session_id: this.rcSessionId, resume: true });
        this.pushSys('已连接，正在认领会话 ' + this.rcSessionId);
      } else {
        this.pushSys('已连接，点击「＋ 新会话」开始');
      }
    },
    onRccwsDisconnected: function () {
      this.turnRunning = false;
      this.streamingMsg = null;
    },
    onRccwsRequestTimeout: function (action) {
      this.pushSys(action + ' 请求超时');
      if (action === 'send') { this.turnRunning = false; this.streamingMsg = null; }
    },

    // ===== 会话管理 =====
    onNewSessionClick: function () {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      var sid = rcShortId(Date.now());
      this.rcSessionId = sid;
      this.rememberSession(sid);
      this.rcSend('new_session', { session_id: sid });
      this.msgs = [];
      this.pushSys('正在创建会话 ' + sid);
    },
    onPickSession: function (sid) {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      if (sid === this.rcSessionId) return;
      this.rcSessionId = sid;
      this.rememberSession(sid);
      this.rcSend('new_session', { session_id: sid, resume: true });
      this.msgs = [];
      this.pushSys('正在恢复会话 ' + sid);
    },
    onDropSessionClick: function () {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('无活动会话'); return; }
      this.rcSend('drop_session', { session_id: this.rcSessionId });
      this.msgs = [];
      this.pushSys('已请求销毁会话');
    },
    onRefreshSessions: function () {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      this.rcSessionsLoading = true;
      this.rcSend('sessions.list', {});
    },
    rememberSession: function (sid) {
      var arr = this.rcSessionHistory || [];
      var idx = arr.indexOf(sid);
      if (idx >= 0) arr.splice(idx, 1);
      arr.unshift(sid);
      this.rcSessionHistory = arr.slice(0, 30);
      this.saveRccwsSettings();
    },

    // ===== 消息渲染辅助 =====
    pushMsg: function (role, fields) {
      msgSeq += 1;
      var m = Object.assign({ id: 'm' + msgSeq, role: role, time: Date.now() }, fields || {});
      this.msgs.push(m);
      this.scrollBottom();
      return m;
    },
    pushSys: function (text) { this.pushMsg('sys', { text: text }); },
    scrollBottom: function () {
      var self = this;
      this.$nextTick(function () {
        try {
          var el = self.$refs.msgScroller && (self.$refs.msgScroller.$el || self.$refs.msgScroller);
          if (el && typeof el.scrollToElement === 'function') el.scrollToElement(el, false);
          else if (el && el.node && typeof el.node.scrollerEnd === 'function') el.node.scrollerEnd();
          else if (el && typeof el.resetLoadmore === 'function') el.resetLoadmore();
        } catch (e) {}
      });
    },

    // ===== 帧处理（协议分发）=====
    handleRccwsFrame: function (frame) {
      var type = rcString(frame.post_type);
      var sid = rcString(frame.session_id);
      if (sid && this.rcSessionId && sid !== this.rcSessionId) {
        // 非当前会话事件：忽略（只保留 echo 应答）
        if (!frame.echo) return;
      }
      switch (type) {
        case 'session_ready': this.onSessionReady(frame); break;
        case 'session_queued': this.pushSys('排队中，前方 ' + rcString(frame.position) + ' 人'); break;
        case 'sessions': this.onSessionsList(frame); break;
        case 'delta': this.onDelta(frame); break;
        case 'tool_activity': this.onToolActivity(frame); break;
        case 'final': this.onFinal(frame); break;
        case 'turn_aborted':
          this.turnRunning = false;
          this.streamingMsg = null;
          this.pushSys('已中断（' + rcString(frame.reason) + '）');
          break;
        case 'ask': this.onAsk(frame); break;
        case 'error': this.onError(frame); break;
        case 'session_closed':
          this.pushSys('会话已关闭（' + rcString(frame.reason) + '）');
          if (sid === this.rcSessionId) { this.turnRunning = false; this.streamingMsg = null; }
          break;
        case 'pong': break;
        default:
          console.log('[rccws] unknown post_type: ' + type);
          if (frame.echo) this.rcClearPendingEcho(frame.echo);
      }
      if (frame.echo) this.rcClearPendingEcho(frame.echo);
    },

    onSessionsList: function (frame) {
      this.rcSessionsLoading = false;
      var list = frame.sessions || frame.list || [];
      if (!Array.isArray(list)) list = [];
      var ids = [];
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var sid = typeof item === 'string' ? item : rcString(item && item.session_id);
        if (sid) ids.push(sid);
      }
      // 服务端活跃会话并入本地历史列表（本地记忆在前，去重）
      var merged = (this.rcSessionHistory || []).slice(0);
      for (var j = 0; j < ids.length; j++) {
        if (merged.indexOf(ids[j]) < 0) merged.push(ids[j]);
      }
      this.rcSessionHistory = merged.slice(0, 30);
      this.saveRccwsSettings();
      this.rcToast('拉取到 ' + ids.length + ' 个活跃会话');
    },

    onSessionReady: function (frame) {
      this.turnRunning = false;
      this.streamingMsg = null;
      this.pushSys('会话就绪' + (frame.model ? '（' + rcString(frame.model) + '）' : ''));
      this.saveRccwsSettings();
    },

    onDelta: function (frame) {
      var text = rcString(frame.text);
      if (!text) return;
      if (!this.streamingMsg) {
        this.streamingMsg = this.pushMsg('cc', { text: text, state: 'streaming', meta: '' });
      } else {
        this.streamingMsg.text += text;
      }
    },

    onToolActivity: function (frame) {
      var brief = rcSummarizeInput(frame.brief);
      this.pushMsg('tool', { text: rcString(frame.tool) + (brief ? '：' + brief : '') });
    },

    onFinal: function (frame) {
      this.turnRunning = false;
      var text = rcString(frame.text);
      if (this.streamingMsg) {
        this.streamingMsg.text = text || this.streamingMsg.text;
        this.streamingMsg.state = frame.is_error ? 'error' : 'done';
        this.streamingMsg.meta = this.fmtUsage(frame);
        this.streamingMsg = null;
      } else {
        this.pushMsg('cc', { text: text, state: frame.is_error ? 'error' : 'done', meta: this.fmtUsage(frame) });
      }
      this.saveRccwsSettings();
    },

    fmtUsage: function (frame) {
      var usage = frame && frame.usage && typeof frame.usage === 'object' ? frame.usage : null;
      var parts = [];
      if (usage && usage.output_tokens) parts.push('出 ' + usage.output_tokens);
      if (usage && usage.input_tokens) parts.push('入 ' + usage.input_tokens);
      if (frame && frame.cost_usd) parts.push('$' + Number(frame.cost_usd).toFixed(4));
      return parts.join(' · ');
    },

    onAsk: function (frame) {
      var askId = rcString(frame.ask_id);
      if (!askId) return;
      var kind = rcString(frame.kind) || 'permission';
      var m = this.pushMsg('ask', {
        askId: askId,
        kind: kind,
        toolName: rcString(frame.tool_name),
        inputSummary: rcSummarizeInput(frame.input),
        questions: kind === 'question' ? rcNormalizeQuestions(frame.input && frame.input.questions) : [],
        answered: false,
        answeredLabel: ''
      });
      this.askMap[askId] = m;
      this.turnRunning = true; // ask 期间轮未结束，保持停止按钮可点
    },

    onAskReply: function (m, behavior) {
      if (m.answered) return;
      m.answered = true;
      m.answeredLabel = behavior === 'allow' ? '允许' : '拒绝';
      this.rcSend('ask_reply', {
        session_id: this.rcSessionId,
        ask_id: m.askId,
        behavior: behavior
      });
    },

    onPickOption: function (m, qi, label) {
      if (m.answered) return;
      var sel = this.selChoices.slice(0, m.questions.length);
      sel[qi] = label;
      this.selChoices = sel;
      // 多题场景：最后一题选定即提交（词典笔逐题点击）
      var complete = true;
      for (var i = 0; i < m.questions.length; i++) {
        if (!sel[i]) { complete = false; break; }
      }
      if (!complete) return;
      var answers = rcBuildQuestionAnswers(m.questions, sel);
      m.answered = true;
      m.answeredLabel = sel.filter(Boolean).join(' / ');
      this.selChoices = [];
      this.rcSend('ask_reply', {
        session_id: this.rcSessionId,
        ask_id: m.askId,
        behavior: 'allow',
        updatedInput: { answers: answers }
      });
    },

    onError: function (frame) {
      var code = rcString(frame.code);
      var message = rcString(frame.message);
      if (code === 'busy') { this.rcToast('CC 忙碌中，稍后再试'); return; }
      if (code === 'unknown_session') {
        this.pushSys('会话不存在，已重建');
        this.rcSend('new_session', { session_id: this.rcSessionId });
        return;
      }
      this.pushMsg('sys', { text: '错误 [' + (code || 'unknown') + ']：' + message });
      if (code === 'ask_timeout') {
        this.turnRunning = false;
        this.streamingMsg = null;
      }
    },

    // ===== 输入发送 =====
    onInputText: function (e) { this.inputText = this.evtValue(e); },
    onSendClick: function () {
      if (this.turnRunning) { this.onStopClick(); return; }
      var text = rcString(this.inputText).trim();
      if (!text) return;
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('先连接并新建会话'); return; }
      this.pushMsg('user', { text: text });
      this.inputText = '';
      this.turnRunning = true;
      this.streamingMsg = null;
      var echo = this.rcSend('send', { session_id: this.rcSessionId, text: text, stream: true });
      if (!echo) {
        this.turnRunning = false;
        this.rcToast('发送失败：连接已断开');
      }
    },
    onStopClick: function () {
      if (!this.rcSessionId) return;
      this.rcSend('stop', { session_id: this.rcSessionId });
    }
  }
};
</script>

<style scoped>
/* ========== 全局暗色系（跟 qqbot 惯例） ========== */
.app { flex: 1; background-color: #15171b; }

/* 顶栏 */
.top-bar { flex-direction: row; align-items: center; height: 40px; padding-left: 12px; padding-right: 12px; background-color: #1b1d22; border-bottom-width: 1px; border-bottom-color: #23262c; }
.conn-badge { flex-direction: row; align-items: center; border-radius: 10px; padding-left: 8px; padding-right: 8px; height: 22px; background-color: #26292f; }
.conn-dot { width: 8px; height: 8px; border-radius: 4px; margin-right: 6px; background-color: #6b7280; }
.dot-connected { background-color: #22c55e; }
.dot-connecting, .dot-reconnecting { background-color: #facc15; }
.dot-auth_error { background-color: #ef4444; }
.dot-network_error { background-color: #f97316; }
.conn-txt { color: #c4cad3; font-size: 11px; }
.session-id-txt { color: #6f7681; font-size: 11px; margin-left: 8px; lines: 1; text-overflow: ellipsis; }
.top-spacer { flex: 1; }
.top-btn { border-radius: 8px; padding-left: 12px; padding-right: 12px; height: 26px; justify-content: center; background-color: #2c3036; }
.top-btn:active { background-color: #3a3f47; }
.top-btn-txt { color: #f3f4f6; font-size: 12px; }

/* 设置区 */
.settings-panel { background-color: #1e2126; padding: 10px 12px; border-bottom-width: 1px; border-bottom-color: #23262c; }
.set-row { flex-direction: row; align-items: center; margin-bottom: 8px; }
.field-label { color: #9197a1; font-size: 12px; width: 80px; }
.set-input { flex: 1; height: 32px; background-color: #2c3036; border-radius: 6px; padding-left: 10px; padding-right: 10px; color: #f3f4f6; font-size: 13px; }
.set-btns { flex-direction: row; margin-top: 4px; }
.set-btn { border-radius: 8px; height: 32px; justify-content: center; align-items: center; margin-right: 8px; padding-left: 14px; padding-right: 14px; }
.set-btn:active { opacity: 0.85; }
.set-btn-primary { background-color: #2f6fe4; }
.set-btn-danger { background-color: #ef4444; }
.set-btn-secondary { background-color: #3a3f47; }
.set-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.set-hint { color: #facc15; font-size: 11px; margin-top: 6px; }

/* 主体 */
.main-row { flex: 1; flex-direction: row; min-height: 0; }
.side-col { width: 150px; background-color: #1b1d22; border-right-width: 1px; border-right-color: #23262c; padding-top: 8px; }
.new-session-btn { height: 34px; border-radius: 8px; background-color: #2f6fe4; justify-content: center; align-items: center; margin-left: 8px; margin-right: 8px; margin-bottom: 8px; }
.new-session-btn:active { background-color: #2a5fc5; }
.new-session-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.session-scroller { flex: 1; min-height: 0; }
.sess-item { padding: 8px 10px; border-bottom-width: 1px; border-bottom-color: #23262c; }
.sess-active { background-color: #252930; }
.sess-name { color: #c4cad3; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.sess-empty { padding: 16px 10px; align-items: center; }
.sess-empty-txt { color: #6f7681; font-size: 11px; }
.side-foot { height: 32px; justify-content: center; align-items: center; border-top-width: 1px; border-top-color: #23262c; }
.side-foot-txt { color: #8f949d; font-size: 12px; }

/* 聊天区 */
.chat-col { flex: 1; flex-direction: column; min-height: 0; background-color: #14161a; }
.msg-scroll { flex: 1; min-height: 0; padding: 10px 12px; }
.anchor { height: 1px; font-size: 1px; }

.msg-wrapper { flex-direction: row; margin-bottom: 10px; }
.msg-self { justify-content: flex-end; }
.msg-other { justify-content: flex-start; }
.msg-bubble { max-width: 72%; padding: 8px 12px; border-radius: 14px; }
.bubble-self { background-color: #2f6fe4; border-top-right-radius: 0; }
.bubble-other { background-color: #26292f; border-top-left-radius: 0; }
.msg-text { font-size: 14px; line-height: 20px; }
.msg-text-self { color: #ffffff; }
.msg-text-other { color: #f3f4f6; }
.bubble-hint { color: #8f949d; font-size: 12px; margin-top: 2px; }
.bubble-meta { color: #6f7681; font-size: 10px; margin-top: 4px; }

/* 工具活动 / 系统提示：居中小灰条 */
.tool-row { flex-direction: row; justify-content: center; margin-top: 4px; margin-bottom: 8px; }
.tool-txt { color: #8f949d; font-size: 11px; background-color: #202329; border-radius: 9px; padding: 3px 10px; lines: 1; text-overflow: ellipsis; }
.sys-txt { color: #6f7681; font-size: 11px; lines: 1; text-overflow: ellipsis; }

/* ask 卡片 */
.ask-card { background-color: #23262c; border-radius: 12px; padding: 12px; margin-bottom: 10px; border-left-width: 3px; border-left-color: #facc15; }
.ask-title { color: #facc15; font-size: 13px; font-weight: 700; margin-bottom: 4px; }
.ask-tool { color: #7dd3fc; font-size: 13px; font-weight: 600; margin-bottom: 2px; }
.ask-input { color: #aeb4bd; font-size: 12px; line-height: 17px; margin-bottom: 6px; }
.ask-btns { flex-direction: row; margin-top: 6px; }
.ask-btn { border-radius: 8px; height: 30px; justify-content: center; align-items: center; padding-left: 18px; padding-right: 18px; margin-right: 10px; }
.ask-btn:active { opacity: 0.85; }
.ask-allow { background-color: #22c55e; }
.ask-deny { background-color: #ef4444; }
.ask-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.ask-answered { color: #22c55e; font-size: 11px; margin-top: 6px; }
.ask-q-block { margin-top: 8px; }
.ask-q-text { color: #f3f4f6; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.ask-opt { background-color: #2c3036; border-radius: 8px; padding: 8px 10px; margin-bottom: 6px; }
.ask-opt:active { background-color: #3a3f47; }
.ask-opt-txt { color: #f3f4f6; font-size: 13px; font-weight: 500; }
.ask-opt-desc { color: #8f949d; font-size: 11px; margin-top: 2px; }

/* 输入区 */
.input-row { flex-direction: row; align-items: center; padding: 8px 10px; background-color: #1b1d22; border-top-width: 1px; border-top-color: #23262c; }
.chat-input { flex: 1; height: 38px; background-color: #2c3036; border-radius: 8px; padding-left: 12px; padding-right: 12px; color: #f3f4f6; font-size: 14px; }
.send-btn { width: 64px; height: 38px; border-radius: 8px; background-color: #2f6fe4; justify-content: center; align-items: center; margin-left: 8px; }
.send-btn:active { opacity: 0.85; }
.send-disabled { background-color: #3a3f47; }
.send-txt { color: #ffffff; font-size: 13px; font-weight: 600; }

.empty-hint { justify-content: center; align-items: center; padding-top: 60px; }
.empty-t { color: #7f858f; font-size: 14px; }
</style>
