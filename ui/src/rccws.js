// rccws.js — Remote CC WebSocket 协议层（连接 64 服务器 cc-bridge，远程对话 Claude Code）
// 协议 v0.2：上行 {action, params, echo}，下行 {post_type, session_id, echo}
// 组织方式跟随 res/qqbot.js 惯例：导出 mixin + 纯函数工具。

const RCCWS_DB_KEY = 'rccws_config';
const RCCWS_RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 16000, 30000];
const RCCWS_PING_INTERVAL_MS = 25000;
// 对齐服务端 cws config（turn_timeout=300s, ask_timeout=120s）：
// 一次 turn 可能含多次 ask 等待 + Claude 思考生成，远长于 30s。
// 2019-30s 实测服务端 turn 60~95s，超时改 360s 否则每次都伪超时。
const RCCWS_REQUEST_TIMEOUT_MS = 360000;
const RCCWS_MAX_HISTORY = 30;

function rcString(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

// 短会话 id：时间戳 base36 + 2 位随机（字母数字-）
function rcShortId(nowMs) {
  var t = Number(nowMs) || Date.now();
  var rand = Math.floor(Math.random() * 1296).toString(36);
  return t.toString(36) + rand;
}

// 压缩 ask.input 为一行摘要（对象/长文本均截断）
function rcSummarizeInput(input) {
  var text = '';
  if (input === undefined || input === null) return '';
  if (typeof input === 'string') text = input;
  else {
    try { text = JSON.stringify(input); } catch (e) { text = ''; }
  }
  text = rcString(text).replace(/\s+/g, ' ').trim();
  if (text.length > 80) text = text.slice(0, 77) + '...';
  return text;
}

// 归一化 ask 事件的 questions 结构（AskUserQuestion）
function rcNormalizeQuestions(questions) {
  if (!Array.isArray(questions)) return [];
  var out = [];
  for (var i = 0; i < questions.length; i++) {
    var q = questions[i] || {};
    if (typeof q !== 'object') continue;
    var options = [];
    var rawOptions = Array.isArray(q.options) ? q.options : [];
    for (var j = 0; j < rawOptions.length; j++) {
      var opt = rawOptions[j];
      if (typeof opt === 'string') { options.push({ label: opt, description: '' }); continue; }
      if (opt && typeof opt === 'object') {
        options.push({ label: rcString(opt.label), description: rcString(opt.description) });
      }
    }
    out.push({
      question: rcString(q.question),
      header: rcString(q.header),
      multiSelect: q.multiSelect === true,
      options: options
    });
  }
  return out;
}

// question 答复负载：answers 的 key 必须是问题原文而非 header（CLI 约定）
function rcBuildQuestionAnswers(questions, selections) {
  var answers = {};
  if (!Array.isArray(questions)) return answers;
  for (var i = 0; i < questions.length; i++) {
    var q = questions[i] || {};
    var key = rcString(q.question);
    if (!key) continue;
    var pick = Array.isArray(selections) ? selections[i] : selections;
    answers[key] = rcString(pick);
  }
  return answers;
}

// 解析 ws 帧文本；非法帧返回 null（防御性，调用方不必再 try）
function rcParseFrame(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    var frame = JSON.parse(raw);
    if (!frame || typeof frame !== 'object') return null;
    return frame;
  } catch (e) {
    return null;
  }
}

const rccwsMixin = {
  data: function () {
    return {
      rcToken: '',
      rcWsUrl: '',
      rcWsConnected: false,
      rcWsState: 'idle', // idle | connecting | connected | reconnecting | auth_error | network_error | stopped
      rcStatusMessage: '',
      rcSessionId: '',
      rcSessionHistory: [],
      rcWs: null,
      rcGeneration: 0,
      rcManualStop: true,
      rcRetryIndex: 0,
      rcConnectTimer: null,
      rcReconnectTimer: null,
      rcPollTimer: null,
      rcPingTimer: null,
      rcEchoSeq: 0,
      rcPendingEcho: {},
      $rccwsBridge: null,
      $rccwsFetch: null,
      $rccwsDbase: null
    };
  },

  methods: {
    initRccwsBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (M) {
        var actualM = M.default ? M.default : M;
        this.$rccwsBridge = actualM;
        this.$rccwsFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        this.$rccwsDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                          : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      }
    },

    loadRccwsSettings: function () {
      if (!this.$rccwsDbase) return;
      try {
        var saved = this.$rccwsDbase.read(RCCWS_DB_KEY);
        if (saved && typeof saved === 'object') {
          if (saved.token) this.rcToken = rcString(saved.token);
          if (saved.wsUrl) this.rcWsUrl = rcString(saved.wsUrl) || '';
          if (saved.currentSession) this.rcSessionId = rcString(saved.currentSession);
          if (Array.isArray(saved.history)) this.rcSessionHistory = saved.history.slice(0, RCCWS_MAX_HISTORY);
        }
      } catch (e) {}
    },

    saveRccwsSettings: function () {
      if (!this.$rccwsDbase) return;
      try {
        this.$rccwsDbase.write(RCCWS_DB_KEY, {
          token: this.rcToken,
          wsUrl: this.rcWsUrl,
          currentSession: this.rcSessionId,
          history: (this.rcSessionHistory || []).slice(0, RCCWS_MAX_HISTORY)
        });
      } catch (e) {}
    },

    rcToast: function (msg) {
      try {
        var falcon = typeof $falcon === 'undefined' ? null : $falcon;
        if (falcon && typeof falcon.toast === 'function') falcon.toast(rcString(msg));
        else if (this.rcModal && typeof this.rcModal.toast === 'function') this.rcModal.toast({ message: rcString(msg) });
      } catch (e) {}
    },

    // ===== 连接管理 =====

    rcConnect: function () {
      var url = rcString(this.rcWsUrl).trim();
      if (!/^wss?:\/\//i.test(url)) {
        this.rcWsState = 'stopped';
        this.rcStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
        return;
      }
      if (!rcString(this.rcToken).trim()) {
        this.rcWsState = 'stopped';
        this.rcStatusMessage = '请先填写 token';
        return;
      }
      this.rcWsUrl = url;
      this.saveRccwsSettings();
      if (!this.$rccwsFetch || !this.$rccwsFetch.WebSocket) {
        this.rcWsState = 'network_error';
        this.rcStatusMessage = 'WebSocket 组件不可用';
        return;
      }
      if (!this.$rccwsFetch || !this.$rccwsFetch.WebSocket) {
        this.initRccwsBridge();
      }
      this.rcDisconnect(false);
      var fullUrl = url + (url.indexOf('?') > -1 ? '&' : '?') + 'token=' + encodeURIComponent(rcString(this.rcToken).trim());
      this.rcManualStop = false;
      this.rcWsState = this.rcRetryIndex > 0 ? 'reconnecting' : 'connecting';
      this.rcStatusMessage = '';
      var generation = ++this.rcGeneration;
      try {
        this.rcWs = new this.$rccwsFetch.WebSocket(fullUrl, [], { verifySSL: false });
        this.rcWsConnected = false;
        this.rcAttachWsEvents();
        var self = this;
        this.rcConnectTimer = setTimeout(function () {
          self.rcConnectTimer = null;
          if (generation !== self.rcGeneration || self.rcWsConnected) return;
          self.rcStatusMessage = '连接超时';
          self.rcDisconnect(false);
          self.rcScheduleReconnect();
        }, 10000);
      } catch (e) {
        this.rcWsState = 'network_error';
        this.rcStatusMessage = '无法创建连接';
        this.rcScheduleReconnect();
      }
    },

    rcAttachWsEvents: function () {
      if (!this.rcWs) return;
      var self = this;
      if (typeof this.rcWs.setEventCallback === 'function') {
        this.rcWs.setEventCallback(function (events) { self.rcConsumeWsEvents(events); });
        return;
      }
      // 旧版桥无 setEventCallback 时退回轮询（跟随 qqbot 惯例）
      this.rcPollTimer = setInterval(function () { self.rcPollWs(); }, 80);
    },

    rcConsumeWsEvents: function (events) {
      if (!this.rcWs) return;
      try {
        var list = events || [];
        for (var i = 0; i < list.length; i++) this.rcHandleWsEvent(list[i]);
        var st = this.rcWs.getReadyState();
        if (st === 1 && !this.rcWsConnected) this.rcMarkConnected();
        else if (st === 3 && this.rcWsConnected) { this.rcWsConnected = false; this.rcHandleClosed(); }
      } catch (e) {}
    },

    rcPollWs: function () {
      if (!this.rcWs) return;
      try {
        var events = this.rcWs.poll() || [];
        for (var i = 0; i < events.length; i++) this.rcHandleWsEvent(events[i]);
        var st = this.rcWs.getReadyState();
        if (st === 1 && !this.rcWsConnected) this.rcMarkConnected();
        else if (st === 3 && this.rcWsConnected) { this.rcWsConnected = false; this.rcHandleClosed(); }
      } catch (e) {}
    },

    rcMarkConnected: function () {
      if (this.rcConnectTimer) { clearTimeout(this.rcConnectTimer); this.rcConnectTimer = null; }
      this.rcWsConnected = true;
      this.rcWsState = 'connected';
      this.rcStatusMessage = '';
      this.rcRetryIndex = 0;
      this.rcStartPing();
      this.onRccwsConnected();
    },

    rcHandleWsEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.rcWsConnected) this.rcMarkConnected(); return; }
      if (evt.type === 'error') {
        this.rcStatusMessage = 'WebSocket 握手或网络错误';
        return;
      }
      if (evt.type === 'close') {
        this.rcWsConnected = false;
        var code = Number(evt.code) || 0;
        if (code === 1008 || code === 4001 || code === 4003 || code === 401 || code === 403) {
          this.rcWsState = 'auth_error';
          this.rcStatusMessage = '服务端拒绝令牌';
          this.rcManualStop = true;
          this.rcDisconnect(false);
        } else {
          this.rcHandleClosed();
        }
        return;
      }
      if (evt.type === 'message' && evt.data) {
        var frame = rcParseFrame(evt.data);
        if (!frame) { console.log('[rccws] bad frame ignored'); return; }
        this.handleRccwsFrame(frame);
      }
    },

    rcHandleClosed: function () {
      if (this.rcManualStop) return;
      if (this.rcWsState !== 'auth_error') this.rcWsState = 'network_error';
      this.rcStopPing();
      this.rcScheduleReconnect();
    },

    rcScheduleReconnect: function () {
      if (this.rcManualStop || !this.rcWsUrl || this.rcReconnectTimer) return;
      var delay = RCCWS_RECONNECT_DELAYS[Math.min(this.rcRetryIndex, RCCWS_RECONNECT_DELAYS.length - 1)];
      this.rcRetryIndex += 1;
      this.rcWsState = 'reconnecting';
      this.rcStatusMessage = Math.round(delay / 1000) + 's 后重连';
      var generation = this.rcGeneration;
      var self = this;
      this.rcReconnectTimer = setTimeout(function () {
        self.rcReconnectTimer = null;
        if (generation !== self.rcGeneration || self.rcManualStop) return;
        self.rcConnect();
      }, delay);
    },

    rcDisconnect: function (manual) {
      if (manual !== false) {
        this.rcManualStop = true;
        this.rcWsState = 'stopped';
        this.rcGeneration++;
      }
      if (this.rcConnectTimer) { clearTimeout(this.rcConnectTimer); this.rcConnectTimer = null; }
      if (this.rcReconnectTimer) { clearTimeout(this.rcReconnectTimer); this.rcReconnectTimer = null; }
      this.rcStopPing();
      if (this.rcPollTimer) { clearInterval(this.rcPollTimer); this.rcPollTimer = null; }
      if (this.rcWs) {
        try { this.rcWs.close(); } catch (e) {}
        try { if (typeof this.rcWs.destroy === 'function') this.rcWs.destroy(); } catch (e) {}
        this.rcWs = null;
      }
      this.rcWsConnected = false;
      if (manual !== false) this.onRccwsDisconnected();
    },

    // ===== 心跳 =====

    rcStartPing: function () {
      this.rcStopPing();
      var self = this;
      this.rcPingTimer = setInterval(function () {
        if (self.rcWsConnected) self.rcSend('ping', {});
      }, RCCWS_PING_INTERVAL_MS);
    },

    rcStopPing: function () {
      if (this.rcPingTimer) { clearInterval(this.rcPingTimer); this.rcPingTimer = null; }
    },

    // ===== 帧收发（echo 关联）=====

    rcSend: function (action, params) {
      if (!this.rcWs || !this.rcWsConnected) return '';
      this.rcEchoSeq += 1;
      var echo = 'e' + this.rcEchoSeq;
      try {
        this.rcWs.send(JSON.stringify({ action: action, params: params || {}, echo: echo }));
      } catch (e) {
        return '';
      }
      if (action !== 'ping') {
        var self = this;
        this.rcPendingEcho[echo] = {
          action: action,
          timer: setTimeout(function () {
            delete self.rcPendingEcho[echo];
            self.onRccwsRequestTimeout(action, echo);
          }, RCCWS_REQUEST_TIMEOUT_MS)
        };
      }
      return echo;
    },

    rcClearPendingEcho: function (echo) {
      var entry = this.rcPendingEcho[echo];
      if (entry) {
        if (entry.timer) clearTimeout(entry.timer);
        delete this.rcPendingEcho[echo];
      }
    },

    rcClearAllPending: function () {
      var keys = Object.keys(this.rcPendingEcho || {});
      for (var i = 0; i < keys.length; i++) this.rcClearPendingEcho(keys[i]);
    }
  }
};

export {
  rccwsMixin,
  rcString,
  rcShortId,
  rcSummarizeInput,
  rcNormalizeQuestions,
  rcBuildQuestionAnswers,
  rcParseFrame,
  RCCWS_DB_KEY,
  RCCWS_MAX_HISTORY
};
