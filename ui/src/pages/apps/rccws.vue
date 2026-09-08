<template>
  <div class="app">
    <!-- ===== 左侧导航栏 ===== -->
    <div class="nav-rail">
      <div class="rail-item rail-active">
        <text class="rail-txt">CC</text>
      </div>
      <div class="rail-item" @click="toggleSettings">
        <text class="rail-txt">设</text>
      </div>
      <div class="rail-spacer"></div>
    </div>

    <!-- ===== 会话列表 ===== -->
    <div class="side-main">
      <div class="side-top">
        <div class="side-btn side-btn-primary" @click="onNewSessionClick">
          <text class="side-btn-txt">＋ 新会话</text>
        </div>
        <div class="side-btn side-btn-ghost" @click="onRefreshSessions">
          <text class="side-btn-txt">{{ rcSessionsLoading ? '拉取…' : '刷新' }}</text>
        </div>
      </div>
      <scroller class="session-scroller">
        <div v-for="(h, i) in rcSessionHistory" :key="'s'+i"
             :class="['c-item', h === rcSessionId ? 'c-active' : '']"
             @click="onPickSession(h)">
          <div class="c-avatar">
            <text class="c-avatar-txt">{{ cAvatarText(h) }}</text>
          </div>
          <div class="c-body">
            <text class="c-name">{{ h }}</text>
            <text class="c-summary">{{ h === rcSessionId ? '当前会话' : '历史会话' }}</text>
          </div>
        </div>
        <div v-if="rcSessionHistory.length === 0" class="sess-empty">
          <text class="sess-empty-txt">暂无历史会话</text>
        </div>
      </scroller>
    </div>

    <!-- ===== 聊天区 ===== -->
    <div class="chat-zone">
      <div class="chat-head">
        <div class="conn-badge">
          <div :class="['conn-dot', 'dot-' + rcWsState]"></div>
          <text class="conn-txt">{{ connStateText }}</text>
        </div>
        <text class="session-id-txt" v-if="rcSessionId">{{ rcSessionId }}</text>
        <div class="head-spacer"></div>
        <div class="fab-btn" :class="turnRunning ? 'fab-stop' : ''" @click="onFabClick">
          <text class="fab-txt">{{ turnRunning ? '停止' : '发送' }}</text>
        </div>
      </div>

      <scroller class="msg-scroll" ref="msgScroller">
        <div v-if="msgHasOlder" class="load-more-wrap" @click="onLoadOlderMessages">
          <div class="load-more-btn">
            <text class="load-more-txt">加载更早消息</text>
          </div>
        </div>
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
              <text class="bubble-hint" v-else-if="m.state === 'thinking'">✻</text>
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
        <text class="anchor" ref="msgBottomAnchor"></text>
      </scroller>
    </div>

    <!-- ===== 设置弹窗 ===== -->
    <div v-if="showSettings" class="modal-overlay" @click="showSettings = false">
      <div class="modal-box" @click.stop="">
        <text class="modal-title">连接设置</text>

        <div class="modal-field">
          <text class="field-label">服务器地址</text>
          <div class="field-input" @click="editField('rcWsUrl')">
            <text class="field-input-txt">{{ rcWsUrl || 'wss://…' }}</text>
          </div>
        </div>

        <div class="modal-field">
          <text class="field-label">Token</text>
          <div class="field-input" @click="editField('rcToken')">
            <text class="field-input-txt">{{ rcToken ? '••••••••' : '未填写' }}</text>
          </div>
        </div>

        <div class="modal-field">
          <text class="field-label">权限</text>
          <div class="field-input field-input-row" @click="toggleAutoAllow">
            <text class="field-input-txt">{{ autoAllowPermissions ? '完全允许（自动放行工具权限）' : '每次询问' }}</text>
            <text class="field-input-switch">{{ autoAllowPermissions ? '开' : '关' }}</text>
          </div>
        </div>

        <text class="set-hint" v-if="rcStatusMessage">{{ rcStatusMessage }}</text>

        <div class="modal-btns">
          <div class="modal-btn modal-btn-primary" @click="onConnectClick">
            <text class="modal-btn-txt">{{ rcWsConnected ? '重连' : '连接' }}</text>
          </div>
          <div class="modal-btn modal-btn-danger" @click="onDisconnectClick">
            <text class="modal-btn-txt">断开</text>
          </div>
          <div class="modal-btn modal-btn-secondary" @click="showSettings = false">
            <text class="modal-btn-txt">关闭</text>
          </div>
        </div>

        <div class="modal-danger-line" @click="onDropSessionClick">
          <text class="modal-danger-txt">销毁当前会话</text>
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
  rcNormalizeMsgForStore,
  rcMsgReadWindow,
  rcMsgPersist,
  RCCWS_DB_KEY
} from '../../rccws.js';
import { openKeyboard } from '../../res/base.js';

let msgSeq = 0;

export default {
  name: 'rccws',
  mixins: [rccwsMixin],
    data() {
    return {
      showSettings: true,
      msgs: [],
      turnRunning: false,
      streamingMsg: null,
      rcSessionsLoading: false,
      rcModal: null,
      askMap: {},
      selChoices: [],
      // 本地历史翻页状态：当前会话已加载的 shard 游标
      msgHasOlder: false,
      msgStartShard: 0,
      msgEndShard: -1,
      _msgSaveTimer: null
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
    emptyHintText: function () {
      if (!this.rcToken) return '先点「设置」填写 Token';
      if (!this.rcWsConnected) return '未连接服务器';
      return '新建会话后开始对话';
    }
  },
  mounted: function () {
    try { this.rcModal = weex.requireModule('modal'); } catch (e) {}
    var self = this;
    var initialize = function (attempt) {
      if (self._rccwsBridgeReady) return;
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      var actualM = M && M.default ? M.default : M;
      if ((!actualM || !actualM.Fetch || !actualM.Fetch.WebSocket) && attempt < 8) {
        self._rccwsBridgeInitTimer = setTimeout(function () { initialize(attempt + 1); }, 250);
        return;
      }
      self._rccwsBridgeInitTimer = null;
      self._rccwsBridgeReady = !!actualM;
      self.initRccwsBridge(actualM);
      self.loadRccwsSettings();
      if (self.rcToken && self.rcWsUrl) {
        self.showSettings = false;
        setTimeout(function () { self.rcConnect(); }, 300);
      }
    };
    setTimeout(function () { initialize(0); }, 300);
  },
  beforeDestroy: function () {
    if (this._rccwsBridgeInitTimer) { clearTimeout(this._rccwsBridgeInitTimer); this._rccwsBridgeInitTimer = null; }
    this.rcDisconnect();
  },
  methods: {
    // ===== 软键盘（笔端 openKeyboard，替代原生 input）=====
    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },
    editField: function (field) {
      var self = this;
      self.callKeyboard(rcString(self[field]), function (val) {
        if (val !== undefined && val !== null) self[field] = val;
      });
    },
    onFabClick: function () {
      if (this.turnRunning) { this.onStopClick(); return; }
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('先连接并新建会话'); return; }
      var self = this;
      self.callKeyboard('', function (val) {
        var text = rcString(val).trim();
        if (text.length > 0) self.onSendText(text);
      });
    },
    onSendText: function (text) {
      if (!this.rcWsConnected || !this.rcSessionId) { this.rcToast('先连接并新建会话'); return; }
      this.pushMsg('user', { text: text });
      this.turnRunning = true;
      // 与直接使用 cc 一致：消息发出立刻出 CC 状态气泡（思考/生成中），
      // 不用等第一条 delta；thinking 事件会把 meta 更新为 token 数。
      this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '思考中…', thinkTokens: 0 });
      var echo = this.rcSend('send', { session_id: this.rcSessionId, text: text, stream: true });
      if (!echo) {
        this.turnRunning = false;
        this.streamingMsg = null;
        this.rcToast('发送失败：连接已断开');
      }
    },
    onStopClick: function () {
      if (!this.rcSessionId) return;
      this.rcSend('stop', { session_id: this.rcSessionId });
    },
    cAvatarText: function (h) {
      return rcString(h).charAt(0).toUpperCase();
    },

    // ===== 顶栏/设置 =====
    toggleSettings: function () { this.showSettings = !this.showSettings; },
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
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      this.scheduleMsgSave();
      this.pushSys('正在创建会话 ' + sid);
    },
    onPickSession: function (sid) {
      if (!this.rcWsConnected) { this.rcToast('请先连接服务器'); return; }
      if (sid === this.rcSessionId) return;
      this.saveLocalMessages();
      this.rcSessionId = sid;
      this.rememberSession(sid);
      this.rcSend('new_session', { session_id: sid, resume: true });
      this.msgs = [];
      this.msgHasOlder = false;
      this.msgStartShard = 0;
      this.msgEndShard = -1;
      // 先渲染本地历史（若存在），再等服务端 resume/history 补推
      var hasLocal = this.loadLocalMessages(sid);
      if (!hasLocal) this.pushSys('正在恢复会话 ' + sid);
      this.scrollBottom();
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
      this.scheduleMsgSave();
      return m;
    },
    pushSys: function (text) { this.pushMsg('sys', { text: text }); },
    scrollBottom: function () {
      var self = this;
      if (!this.$page || !this.$page.$dom || !this.$page.$dom.scrollToElement) return;
      var run = function () {
        try {
          var el = self.$refs.msgBottomAnchor;
          if (el) self.$page.$dom.scrollToElement(el, { offset: -12 });
        } catch (e) {}
      };
      this.$nextTick(function () {
        setTimeout(run, 30);
      });
    },

    // ===== 本地消息持久化（按 session 分片，参考 chaty 模式）=====
    scheduleMsgSave: function () {
      var self = this;
      if (this._msgSaveTimer) clearTimeout(this._msgSaveTimer);
      this._msgSaveTimer = setTimeout(function () {
        self._msgSaveTimer = null;
        self.saveLocalMessages();
      }, 400);
    },
    saveLocalMessages: function () {
      if (!this.$rccwsDbase || !this.rcSessionId || !this.msgs) return;
      var list = [];
      for (var i = 0; i < this.msgs.length; i++) {
        var m = rcNormalizeMsgForStore(this.msgs[i]);
        if (m) list.push(m);
      }
      try { rcMsgPersist(this.$rccwsDbase, this.rcSessionId, this.msgStartShard, list); } catch (e) {}
    },
    // 打开/切换会话时从本地读最近窗口；返回是否读到了历史
    loadLocalMessages: function (sid) {
      if (!this.$rccwsDbase || !sid) return false;
      var win;
      try { win = rcMsgReadWindow(this.$rccwsDbase, sid, 2); } catch (e) { win = null; }
      if (!win || !win.messages || win.messages.length === 0) return false;
      this.msgStartShard = win.startShard;
      this.msgEndShard = win.endShard;
      this.msgHasOlder = win.hasOlder;
      var list = win.messages;
      msgSeq += list.length;
      for (var i = 0; i < list.length; i++) {
        var m = list[i] || {};
        this.msgs.push(Object.assign({ id: 'm' + (msgSeq - list.length + i + 1), role: 'sys' }, m));
      }
      return true;
    },
    onLoadOlderMessages: function () {
      if (!this.$rccwsDbase || !this.rcSessionId) return;
      var win;
      try { win = rcMsgReadWindow(this.$rccwsDbase, this.rcSessionId, 2, this.msgStartShard - 1); } catch (e) { win = null; }
      if (!win || !win.messages || win.messages.length === 0) {
        this.msgHasOlder = false;
        return;
      }
      var older = win.messages;
      var injected = [];
      for (var i = 0; i < older.length; i++) {
        var m = Object.assign({ id: 'h' + Date.now() + '_' + i, role: 'sys' }, older[i]);
        injected.push(m);
      }
      this.msgs = injected.concat(this.msgs);
      msgSeq += older.length;
      this.msgStartShard = win.startShard;
      this.msgEndShard = win.endShard;
      this.msgHasOlder = win.hasOlder;
      this.scrollBottom();
    },
    toggleAutoAllow: function () {
      this.autoAllowPermissions = !this.autoAllowPermissions;
      this.saveRccwsSettings();
      this.rcToast(this.autoAllowPermissions ? '已开启完全允许' : '已关闭完全允许');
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
        case 'history': this.onHistory(frame); break;
        case 'delta': this.onDelta(frame); break;
        case 'thinking': this.onThinking(frame); break;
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
      // 接管/恢复时同步 turn 状态：上一轮还在跑则保持停止按钮可用
      if (frame.turn_active === true) {
        this.turnRunning = true;
        this.pushSys('上一轮还在跑，等它结束或点停止');
      }
      this.pushSys('会话就绪' + (frame.model ? '（' + rcString(frame.model) + '）' : ''));
      this.saveRccwsSettings();
    },

    // 服务端离线累计消息：断线期间 turn 产物，重连 resume 后补推；合并进本地消息
    onHistory: function (frame) {
      var list = frame.messages || [];
      if (!Array.isArray(list) || list.length === 0) {
        this.saveLocalMessages();
        return;
      }
      var newCount = 0;
      var seenTimes = {};
      for (var i = 0; i < this.msgs.length; i++) {
        if (this.msgs[i].time) seenTimes[this.msgs[i].time] = true;
      }
      for (var i = 0; i < list.length; i++) {
        var item = list[i] || {};
        var text = rcString(item.text);
        if (!text) continue;
        var ts = item.ts ? Number(item.ts) * 1000 : Date.now();
        // 本地已渲染过同一时刻的消息则跳过（重连防重）
        if (seenTimes[ts]) continue;
        seenTimes[ts] = true;
        this.pushMsg(item.role === 'user' ? 'user' : 'cc', {
          text: text,
          state: 'done',
          meta: '',
          time: ts
        });
        newCount += 1;
      }
      if (newCount > 0) this.pushSys('补推 ' + newCount + ' 条离线消息');
      this.saveLocalMessages();
    },

    onDelta: function (frame) {
      var text = rcString(frame.text);
      if (!text) return;
      if (!this.streamingMsg || this.streamingMsg.state === 'done' || this.streamingMsg.state === 'error') {
        this.streamingMsg = this.pushMsg('cc', { text: text, state: 'streaming', meta: '' });
      } else {
        // 思考态 -> 正文输出：停掉思考展示，直接追加文本
        if (this.streamingMsg.state === 'thinking') {
          this.streamingMsg.state = 'streaming';
          this.streamingMsg.meta = '';
        }
        this.streamingMsg.text += text;
      }
    },

    onThinking: function (frame) {
      // 服务端已去重累计，直接显示（不再累加，修"无限增长"）
      var tokens = Number(frame.tokens) || 0;
      if (!this.streamingMsg || this.streamingMsg.state === 'done' || this.streamingMsg.state === 'error') {
        this.streamingMsg = this.pushMsg('cc', { text: '', state: 'thinking', meta: '思考中…', thinkTokens: 0 });
      }
      this.streamingMsg.thinkTokens = tokens;
      this.streamingMsg.state = 'thinking';
      this.streamingMsg.meta = '思考中 · ' + this.fmtTokens(tokens);
    },

    fmtTokens: function (n) {
      n = Number(n) || 0;
      if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
      return String(n);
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
      if (usage && usage.reasoning_tokens) parts.push('思 ' + usage.reasoning_tokens);
      if (usage && usage.input_tokens) parts.push('入 ' + usage.input_tokens);
      if (frame && frame.cost_usd) parts.push('$' + Number(frame.cost_usd).toFixed(4));
      return parts.join(' · ');
    },

    onAsk: function (frame) {
      // ask 到来时思考已结束：清掉空思考气泡，避免提问时还挂着"思考中"
      if (this.streamingMsg && !this.streamingMsg.text && this.streamingMsg.state === 'thinking') {
        var idx = this.msgs.indexOf(this.streamingMsg);
        if (idx >= 0) this.msgs.splice(idx, 1);
        this.streamingMsg = null;
      }
      var askId = rcString(frame.ask_id);
      if (!askId) return;
      // 接管重发去重：同一 ask 只渲染一张卡片
      var old = this.askMap[askId];
      if (old && this.msgs.indexOf(old) >= 0 && !old.answered) return;
      var kind = rcString(frame.kind) || 'permission';

      // 完全允许模式：permission 类自动放行，不弹卡片（question 仍必须人工选）
      if (this.autoAllowPermissions && kind === 'permission') {
        this.rcSend('ask_reply', {
          session_id: this.rcSessionId,
          ask_id: askId,
          behavior: 'allow'
        });
        this.pushMsg('sys', { text: '⚡ 已自动允许：' + rcString(frame.tool_name) });
        return;
      }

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
    }
  }
};
</script>

<style scoped>
/* ========== 全局暗色系（跟 qqbot 惯例） ========== */
.app { flex: 1; flex-direction: row; background-color: #15171b; }

/* ===== 左侧导航栏 ===== */
.nav-rail { width: 64px; height: 100%; background-color: #202329; flex-direction: column; align-items: center; padding-top: 14px; padding-bottom: 14px; flex-shrink: 0; }
.rail-item { width: 44px; height: 44px; border-radius: 22px; justify-content: center; align-items: center; background-color: #26292f; margin-bottom: 10px; }
.rail-item:active { background-color: #3a3f47; }
.rail-active { background-color: #2f6fe4; }
.rail-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.rail-spacer { flex: 1; }

/* ===== 会话列表 ===== */
.side-main { width: 170px; background-color: #1b1d22; border-right-width: 1px; border-right-color: #23262c; flex-direction: column; flex-shrink: 0; }
.side-top { flex-direction: row; padding: 8px; border-bottom-width: 1px; border-bottom-color: #23262c; }
.side-btn { height: 32px; border-radius: 8px; justify-content: center; align-items: center; }
.side-btn:active { opacity: 0.85; }
.side-btn-primary { flex: 1; background-color: #2f6fe4; margin-right: 6px; }
.side-btn-ghost { width: 56px; background-color: #2c3036; }
.side-btn-txt { color: #ffffff; font-size: 12px; font-weight: 600; }
.session-scroller { flex: 1; min-height: 0; }
.c-item { flex-direction: row; align-items: center; padding-left: 10px; padding-right: 10px; height: 54px; border-bottom-width: 1px; border-bottom-color: #202329; }
.c-item:active { background-color: #26292f; }
.c-active { background-color: #26292f; border-left-width: 3px; border-left-color: #2f6fe4; }
.c-avatar { width: 32px; height: 32px; border-radius: 16px; background-color: #2f6fe4; justify-content: center; align-items: center; margin-right: 8px; }
.c-avatar-txt { color: #ffffff; font-size: 15px; font-weight: 700; }
.c-body { flex: 1; min-width: 0; }
.c-name { color: #e5e7eb; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.c-summary { color: #6f7681; font-size: 11px; margin-top: 2px; lines: 1; text-overflow: ellipsis; }
.sess-empty { padding: 16px 10px; align-items: center; }
.sess-empty-txt { color: #6f7681; font-size: 11px; }

/* ===== 聊天区 ===== */
.chat-zone { flex: 1; flex-direction: column; min-height: 0; background-color: #15171b; }
.chat-head { flex-direction: row; align-items: center; height: 60px; padding-left: 12px; padding-right: 10px; background-color: #1b1d22; border-bottom-width: 1px; border-bottom-color: #23262c; }
.conn-badge { flex-direction: row; align-items: center; border-radius: 10px; padding-left: 8px; padding-right: 8px; height: 22px; background-color: #26292f; }
.conn-dot { width: 8px; height: 8px; border-radius: 4px; margin-right: 6px; background-color: #6b7280; }
.dot-connected { background-color: #22c55e; }
.dot-connecting, .dot-reconnecting { background-color: #facc15; }
.dot-auth_error { background-color: #ef4444; }
.dot-network_error { background-color: #f97316; }
.conn-txt { color: #c4cad3; font-size: 11px; }
.session-id-txt { color: #6f7681; font-size: 11px; margin-left: 8px; lines: 1; text-overflow: ellipsis; }
.head-spacer { flex: 1; }

/* FAB 发送/停止 */
.fab-btn { width: 50px; height: 50px; border-radius: 25px; background-color: #2f6fe4; justify-content: center; align-items: center; margin-left: 8px; }
.fab-btn:active { opacity: 0.85; }
.fab-stop { background-color: #ef4444; }
.fab-txt { color: #ffffff; font-size: 13px; font-weight: 700; }

.msg-scroll { flex: 1; min-height: 0; padding: 10px 12px; }
.anchor { height: 1px; font-size: 1px; }

/* 加载更早历史 */
.load-more-wrap { flex-direction: row; justify-content: center; margin-top: 4px; margin-bottom: 8px; }
.load-more-btn { background-color: #2c3036; border-radius: 12px; padding: 5px 14px; }
.load-more-btn:active { background-color: #3a3f47; }
.load-more-txt { color: #8f949d; font-size: 11px; }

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

/* ask 卡片：左侧黄条 */
.ask-card { background-color: #26292f; border-radius: 12px; padding: 12px; margin-bottom: 10px; border-left-width: 3px; border-left-color: #facc15; }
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

.empty-hint { justify-content: center; align-items: center; padding-top: 60px; }
.empty-t { color: #7f858f; font-size: 14px; }

/* ===== 设置弹窗 ===== */
.modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.6); justify-content: center; align-items: center; }
.modal-box { width: 320px; background-color: #1e2126; border-radius: 14px; padding: 16px; }
.modal-title { color: #ffffff; font-size: 16px; font-weight: 700; margin-bottom: 12px; }
.modal-field { margin-bottom: 10px; }
.field-label { color: #9197a1; font-size: 12px; margin-bottom: 4px; }
.field-input { height: 36px; background-color: #2c3036; border-radius: 8px; justify-content: center; padding-left: 10px; padding-right: 10px; }
.field-input:active { background-color: #3a3f47; }
.field-input-txt { color: #f3f4f6; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.field-input-row { flex-direction: row; align-items: center; justify-content: space-between; }
.field-input-switch { color: #facc15; font-size: 12px; font-weight: 600; margin-left: 10px; }
.set-hint { color: #facc15; font-size: 11px; margin-top: 4px; }
.modal-btns { flex-direction: row; margin-top: 12px; }
.modal-btn { flex: 1; border-radius: 8px; height: 34px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn:active { opacity: 0.85; }
.modal-btn-primary { background-color: #2f6fe4; }
.modal-btn-danger { background-color: #ef4444; }
.modal-btn-secondary { background-color: #3a3f47; }
.modal-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.modal-danger-line { margin-top: 14px; align-items: center; }
.modal-danger-line:active { opacity: 0.7; }
.modal-danger-txt { color: #ef4444; font-size: 11px; }
</style>