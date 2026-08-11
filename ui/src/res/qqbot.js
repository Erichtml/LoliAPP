import { openKeyboard, pushDesktopNotification, clearDesktopNotifications } from './base.js';

const QQBOT_DB_KEY_POPUP_NOTICE = 'ob_popup_notice_enabled';

function readQQBotPopupNoticeEnabled(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return false;
  try {
    return dbase.read(QQBOT_DB_KEY_POPUP_NOTICE) === true;
  } catch (e) {
    return false;
  }
}

function readQQBotChatNoticeEnabled(dbase, chatType, chatId) {
  if (!dbase || typeof dbase.read !== 'function') return false;
  var type = String(chatType || '');
  var id = String(chatId || '');
  if (!type || !id) return false;
  try {
    var chatList = dbase.read('ob_chat_list') || [];
    if (!Array.isArray(chatList)) return false;
    for (var i = 0; i < chatList.length; i++) {
      var item = chatList[i];
      if (!item) continue;
      if (item.type === type && String(item.id) === id) {
        return item.noticeEnabled === true;
      }
    }
  } catch (e) {}
  return false;
}

function shouldPushQQBotNotice(dbase, chatType, chatId) {
  if (!readQQBotPopupNoticeEnabled(dbase)) return false;
  return readQQBotChatNoticeEnabled(dbase, chatType, chatId);
}

// qqbot.js - 前后台 QQ 连接逻辑

// ============================================================================
// 1. 前台 UI 交互 Mixin (给 qqbot.vue 使用)
// ★★★ 前台 UI 交互 Mixin ★★★
// ============================================================================
export const qqbotMixin = {
  data: function () {
    return {
      wsUrl: '',
      wsToken: '',
      wsConnected: false,
      selfId: '',
      selfNick: '',

      showSettings: false,
      activeTab: 'chats',

      currentChat: null,
      selectedMsg: null,

      chatList: [],
      groupList: [],
      friendList: [],

      messageStore: {},
      messages: [],

      displayCount: 50,
      echoCounter: 0,
      localMessageSeed: 0,
      pendingOutgoingByEcho: {},
      processedMsgIds: {},

      dbInitialized: false,
      loadingHistory: false,
      historyLoaded: false,

      backgroundMode: false,
      
      _bgSyncActive: false,
      pendingImages: [],
      _wsPollMs: 0,
      _wsIdleTicks: 0
    };
  },

  computed: {
    displayedMessages: function () {
      if (!this.messages || this.messages.length === 0) return [];
      if (this.messages.length <= this.displayCount) return this.messages;
      return this.messages.slice(this.messages.length - this.displayCount);
    },
    hasMoreMessages: function () {
      return this.messages && this.messages.length > this.displayCount;
    }
  },

  beforeDestroy: function () {
    this._stopBgSync();
    if (!this.backgroundMode) {
      this.disconnectWS();
    }
  },

  methods: {
    loadMoreMessages: function () {
      this.displayCount += 50;
    },

    initQQBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;

      if (M) {
        var actualM = M.default ? M.default : M;
        this.$qqBridge = actualM;
        this.$qqFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        this.$qqDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                      : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      }

      this.initDatabase();
      this.loadSettings();
      this.loadAllChatsFromDB();
    },

    initDatabase: function () {
      if (!this.$qqDbase || this.dbInitialized) return;
      try {
        var testRead = this.$qqDbase.read('ob_db_init');
        if (!testRead) {
          this.$qqDbase.write('ob_db_init', { initialized: true, version: 1 });
        }
        this.dbInitialized = true;
      } catch (e) {}
    },

    saveBackgroundMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write('ob_background_mode', this.backgroundMode); } catch(e) {}
    },

    loadBackgroundMode: function () {
      if (!this.$qqDbase) return;
      try {
        var val = this.$qqDbase.read('ob_background_mode');
        this.backgroundMode = (val === true);
      } catch(e) {}
    },

    loadSettings: function () {
      if (!this.$qqDbase) return;
      this.loadBackgroundMode();
      try {
        var saved = this.$qqDbase.read('ob_ws_config');
        if (saved) {
          if (saved.wsUrl) this.wsUrl = saved.wsUrl;
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.selfId) this.selfId = saved.selfId;
          if (saved.selfNick) this.selfNick = saved.selfNick;

          if (this.backgroundMode) {
            this._startBgSync();
          } else if (this.wsUrl && this.$qqFetch && this.$qqFetch.WebSocket) {
            var self = this;
            setTimeout(function () { self.connectWS(); }, 300);
          }
        }
      } catch (e) {}
    },

    saveSettings: function () {
      if (!this.$qqDbase) return;
      try {
        this.$qqDbase.write('ob_ws_config', {
          wsUrl: this.wsUrl, wsToken: this.wsToken,
          selfId: this.selfId, selfNick: this.selfNick
        });
      } catch (e) {}
    },

    _startBgSync: function () {
      if (this._bgSyncActive) return;
      this._bgSyncActive = true;
      var self = this;

      this._fullSyncFromDB();

      this._bgMsgHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._handleBgPush(payload);
      };

      this._bgStateHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._handleBgStateChange(payload);
      };

      if (typeof $falcon !== 'undefined') {
        $falcon.on('qqbot_bg_msg', this._bgMsgHandler);
        $falcon.on('qqbot_bg_state', this._bgStateHandler);
      }

      this._notifyBgEngine('fg_opened', {});
    },

    _stopBgSync: function () {
      if (!this._bgSyncActive) return;
      this._bgSyncActive = false;

      if (typeof $falcon !== 'undefined') {
        if (this._bgMsgHandler) {
          try { $falcon.off('qqbot_bg_msg', this._bgMsgHandler); } catch(e) {}
          this._bgMsgHandler = null;
        }
        if (this._bgStateHandler) {
          try { $falcon.off('qqbot_bg_state', this._bgStateHandler); } catch(e) {}
          this._bgStateHandler = null;
        }
      }

      this._notifyBgEngine('fg_closed', {});
    },

    _notifyBgEngine: function (action, data) {
      if (typeof $falcon !== 'undefined') {
        $falcon.trigger('qqbot_bg_command', {
          action: action,
          data: data || {}
        });
      }
    },

    _fullSyncFromDB: function () {
      if (!this.$qqDbase) return;
      try {
        var bgState = this.$qqDbase.read('ob_bg_state');
        if (bgState) {
          this.wsConnected = bgState.connected || false;
          this.selfNick = bgState.nick || this.selfNick;
        }

        var config = this.$qqDbase.read('ob_ws_config');
        if (config) {
          this.selfId = config.selfId || this.selfId;
          this.selfNick = config.selfNick || this.selfNick;
        }

        var chatData = this.$qqDbase.read('ob_chat_list') || [];
        if (chatData.length > 0) this.chatList = chatData;

        var friends = this.$qqDbase.read('ob_bg_friends');
        if (Array.isArray(friends)) this.friendList = friends;
        var groups = this.$qqDbase.read('ob_bg_groups');
        if (Array.isArray(groups)) this.groupList = groups;

        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          this.messageStore[key] = this.loadMessagesFromDB(this.currentChat.type, this.currentChat.id);
          this.messages = this.messageStore[key];
        }
      } catch (e) {}
    },

    _handleBgPush: function (payload) {
      var type = payload.type;

      if (type === 'new_message') {
        var msg = payload.message;
        var chatType = payload.chatType;
        var chatId = String(payload.chatId);
        var chatName = payload.chatName || chatId;

        if (!msg) return;

        var msgArray = this.getMessagesArray(chatType, chatId);
        
        var isDup = false;
        if (msg.msgId) {
          for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 50); i--) {
            if (msgArray[i].msgId === msg.msgId) { isDup = true; break; }
          }
        }

        if (!isDup) {
          msgArray.push(msg);
        }

        this.touchChat(chatType, chatId, chatName, msg.text, msg.time, msg.isSelf);

        if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
          this.messages = msgArray;
          this.clearUnread(chatType, chatId);
          this.scrollToBottom();
        }

        return;
      }

      if (type === 'send_ack' && payload.packet) {
        this.handleEcho(payload.packet);
        return;
      }

      if (type === 'chat_list_update') {
        if (Array.isArray(payload.chatList)) {
          this.chatList = payload.chatList;
        }
        return;
      }

      if (type === 'friend_list') {
        if (Array.isArray(payload.data)) this.friendList = payload.data;
        return;
      }

      if (type === 'group_list') {
        if (Array.isArray(payload.data)) this.groupList = payload.data;
        return;
      }

      if (type === 'custom_face_list' && payload.packet) {
        if (typeof this.handleCustomFaceListResult === 'function') {
          this.handleCustomFaceListResult(payload.packet);
        }
        return;
      }

      if (type === 'forward_msg_list' && payload.packet) {
        if (typeof this.handleForwardResult === 'function') {
          this.handleForwardResult(payload.packet);
        }
        return;
      }
    },

    _handleBgStateChange: function (payload) {
      if (payload.connected !== undefined) {
        this.wsConnected = payload.connected;
      }
      if (payload.nick) {
        this.selfNick = payload.nick;
      }
      if (payload.selfId) {
        this.selfId = payload.selfId;
      }
    },

    getMessagesArray: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!Array.isArray(this.messageStore[key])) {
        var dbMessages = this.loadMessagesFromDB(chatType, chatId);
        this.messageStore[key] = dbMessages || [];
      }
      return this.messageStore[key];
    },

    loadMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return [];
      try {
        var stored = this.$qqDbase.read('ob_msg_' + chatType + '_' + chatId);
        if (!Array.isArray(stored)) return [];
        var messages = [];
        for (var i = 0; i < stored.length; i++) {
          var message = this.normalizeStoredMessage(stored[i]);
          if (message) messages.push(message);
        }
        return messages;
      } catch (e) { return []; }
    },

    normalizeStoredMessage: function (message) {
      if (!message || typeof message !== 'object' || Array.isArray(message)) return null;
      var normalized = {
        senderName: this.qqSafeString(message.senderName || message.senderId || ''),
        senderId: this.qqSafeString(message.senderId || ''),
        text: this.qqSafeString(message.text || ''),
        msgId: message.msgId === undefined || message.msgId === null ? null : this.qqSafeString(message.msgId),
        localId: this.qqSafeString(message.localId || ''),
        sendStatus: this.qqSafeString(message.sendStatus || ''),
        time: Number(message.time) || 0,
        isSelf: message.isSelf === true
      };
      if (Array.isArray(message.parts)) {
        var parts = [];
        for (var j = 0; j < message.parts.length && j < 200; j++) {
          var part = this.normalizeMessagePart(message.parts[j]);
          if (part) parts.push(part);
        }
        normalized.parts = parts;
      } else {
        normalized.parts = [];
      }
      if (this.qqIsSafeRawPayload(message.rawMessage)) normalized.rawMessage = message.rawMessage;
      if (this.qqIsSafeRawPayload(message.rawPacket)) normalized.rawPacket = message.rawPacket;
      return normalized;
    },

    saveChatMessagesToDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var key = chatType + '_' + chatId;
        var msgs = this.messageStore[key] || [];
        if (msgs.length > 500) { msgs = msgs.slice(-500); this.messageStore[key] = msgs; }
        this.$qqDbase.write('ob_msg_' + key, msgs);
      } catch (e) {}
    },

    loadAllChatsFromDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var chatData = this.$qqDbase.read('ob_chat_list') || [];
        if (chatData.length > 0) this.chatList = chatData;
      } catch (e) {}
    },

    saveChatListToDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try { this.$qqDbase.write('ob_chat_list', this.chatList); } catch (e) {}
    },

    getAvatarUrl: function (type, id) {
      if (type === 'group') return 'https://p.qlogo.cn/gh/' + id + '/' + id + '/640/';
      return 'https://q1.qlogo.cn/g?b=qq&nk=' + id + '&s=640';
    },

    isCurrent: function (c) {
      if (!this.currentChat) return false;
      return String(this.currentChat.id) === String(c.id) && this.currentChat.type === c.type;
    },

    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },

    extractKBValue: function (data) {
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        if (typeof data.value === 'string') return data.value;
        if (typeof data.text === 'string') return data.text;
        if (typeof data.data === 'string') return data.data;
        if (typeof data.key === 'string') return data.key;
      }
      return '';
    },

    editField: function (field) {
      var self = this;
      self.callKeyboard(self[field], function (val) {
        if (val !== undefined && val !== null) self[field] = val;
      });
    },

    openInputKB: function () {
      if (!this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var self = this;
      self.callKeyboard('', function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    selectMessage: function (m) {
      if (this.selectedMsg && this.selectedMsg.time === m.time && this.selectedMsg.senderId === m.senderId && this.selectedMsg.text === m.text) {
        this.selectedMsg = null;
      } else {
        this.selectedMsg = m;
      }
    },

    isSelectedMsg: function (m) {
      if (!this.selectedMsg) return false;
      return m.time === this.selectedMsg.time && m.senderId === this.selectedMsg.senderId && m.text === this.selectedMsg.text;
    },

    copyMessage: function () {
      if (!this.selectedMsg || !this.selectedMsg.text) { this.selectedMsg = null; return; }
      var text = String(this.selectedMsg.text);
      try {
        var arr = [];
        if (this.$qqDbase) {
          var r = this.$qqDbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(text);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(text);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.$qqDbase) this.$qqDbase.write('tools_clipboard_history', arr);
      } catch(e) {}
      this.selectedMsg = null;
    },

    quoteMessage: function () {
      if (!this.selectedMsg || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var prefix = this.selectedMsg.msgId ? '[CQ:reply,id=' + this.selectedMsg.msgId + ']' : '';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    atUser: function () {
      if (!this.selectedMsg || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var prefix = '[CQ:at,qq=' + this.selectedMsg.senderId + '] ';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    connectWS: function () {
      if (this.backgroundMode) {
        this._notifyBgEngine('connect', {
          wsUrl: this.wsUrl,
          wsToken: this.wsToken
        });
        this.saveSettings();
        this.showSettings = false;
        return;
      }
      
      if (!this.$qqFetch || !this.$qqFetch.WebSocket) return;
      this.disconnectWS();
      var url = this.wsUrl;
      if (!url) return;
      if (this.wsToken) url += (url.indexOf('?') > -1 ? '&' : '?') + 'access_token=' + this.wsToken;
      try {
        this.ws = new this.$qqFetch.WebSocket(url, [], { verifySSL: false });
        this.wsConnected = false;
        this._wsIdleTicks = 0;
        this._attachWsEvents();
        this.showSettings = false;
      } catch (e) {}
    },

    _attachWsEvents: function () {
      if (!this.ws) return;
      var self = this;
      // 旧版 libjsapi_bridge.so 没有 setEventCallback，退回原来的轮询
      if (typeof this.ws.setEventCallback === 'function') {
        this.ws.setEventCallback(function (events) { self._consumeWsEvents(events); });
        return;
      }
      this._resetWsLoop(80);
    },

    _consumeWsEvents: function (events) {
      if (!this.ws) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          this.handleWSEvent(events[i]);
        }
        // 沿用轮询时的判定，不依赖 open/close 事件与 readyState 的先后顺序
        var st = this.ws.getReadyState();
        if (st === 1 && !this.wsConnected) { this.wsConnected = true; this.onConnected(); }
        else if (st === 3 && this.wsConnected) { this.wsConnected = false; }
      } catch (e) {}
    },

    _resetWsLoop: function (pollMs) {
      if (!this.ws) return;
      var nextMs = pollMs || 80;
      if (this.wsTimer && this._wsPollMs === nextMs) return;
      if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
      this._wsPollMs = nextMs;
      var self = this;
      this.wsTimer = setInterval(function () { self.pollWS(); }, nextMs);
    },

    disconnectWS: function () {
      if (this.backgroundMode) {
        this._notifyBgEngine('disconnect', {});
        return;
      }
      
      if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
      this._wsPollMs = 0;
      this._wsIdleTicks = 0;
      if (this.ws) {
        try { this.ws.close(); } catch (e) {}
        try { this.ws.destroy(); } catch (e) {}
        this.ws = null;
      }
      this.wsConnected = false;
    },

    pollWS: function () {
      if (!this.ws) return;
      try {
        var events = this.ws.poll() || [];
        if (events && events.length > 0) {
          this._wsIdleTicks = 0;
          if (this._wsPollMs !== 80) this._resetWsLoop(80);
          for (var i = 0; i < events.length; i++) this.handleWSEvent(events[i]);
        } else {
          this._wsIdleTicks += 1;
          if (this.wsConnected && this._wsIdleTicks >= 10 && this._wsPollMs !== 180) {
            this._resetWsLoop(180);
          }
        }
        var shouldCheckState = events.length > 0 || !this.wsConnected || (this._wsIdleTicks % 4 === 0);
        if (!shouldCheckState) return;
        var st = this.ws.getReadyState();
        if (st === 1 && !this.wsConnected) { this.wsConnected = true; this.onConnected(); }
        else if (st === 3 && this.wsConnected) { this.wsConnected = false; }
      } catch (e) {}
    },

    handleWSEvent: function (evt) {
      if (evt.type === 'message' && evt.data) {
        try { this.onData(JSON.parse(evt.data)); } catch (e) {}
      }
    },

    wsSend: function (obj) {
      if (this.backgroundMode) {
        this._notifyBgEngine('ws_send', obj);
        return;
      }
      if (this.ws && this.wsConnected) {
        try { this.ws.send(JSON.stringify(obj)); } catch (e) {}
      }
    },

    onConnected: function () {
      this.saveSettings();
      this.wsSend({ action: 'get_login_info', echo: 'e_login' });
      this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
      this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
    },

    refreshData: function () {
      if (this.backgroundMode) {
        this._fullSyncFromDB();
        this._notifyBgEngine('refresh', {});
        return;
      }
      if (this.wsConnected) this.onConnected();
      else if (this.wsUrl) this.connectWS();
      else this.showSettings = true;
    },

    onData: function (data) {
      if (!data) return;
      if (data.post_type === 'relay') { this.handleRelayMessage(data); return; }
      if (data.post_type === 'meta_event') {
        if (data.meta_event_type === 'lifecycle' && data.self_id) {
          this.selfId = String(data.self_id);
          this.saveSettings();
        }
        return;
      }
      if (data.echo) { this.handleEcho(data); return; }
      if (data.post_type === 'message') { this.handleIncomingMsg(data); return; }
    },

    handleRelayMessage: function (data) {
      var relayType = data.relay_type;
      if (relayType === 'login_info' && data.data) {
        this.selfId = String(data.data.user_id || '');
        this.selfNick = data.data.nickname || this.selfId;
        this.saveSettings();
        return;
      }
      if (relayType === 'history_summary') { this.loadingHistory = true; return; }
      if (relayType === 'history_message' && data.data) { this.handleHistoryMessage(data.data); return; }
      if (relayType === 'history_complete') {
        this.loadingHistory = false;
        this.historyLoaded = true;
        this.saveChatListToDB();
        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[key]) {
            this.messages = this.messageStore[key];
            var self = this;
            setTimeout(function () { self.scrollToBottom(); }, 100);
          }
        }
        return;
      }
    },

    handleHistoryMessage: function (msgData) {
      try {
        var chatType = msgData.chat_type;
        var chatId = String(msgData.chat_id);
        var senderId = String(msgData.sender_id);
        var senderName = msgData.sender_name || senderId;
        var time = msgData.time;
        var rawMsg = msgData.message;
        var textPreview = this.extractText(rawMsg);
        var parts = this.parseMessageParts(rawMsg, msgData);
        var isSelf = senderId === String(this.selfId);

        var msgObj = {
          msgId: msgData.message_id ? String(msgData.message_id) : null,
          senderName: senderName, senderId: senderId,
          text: textPreview, parts: parts, time: time, isSelf: isSelf,
          rawMessage: rawMsg, rawPacket: msgData
        };

        var msgArray = this.getMessagesArray(chatType, chatId);
        var exists = false;
        for (var i = 0; i < msgArray.length; i++) {
          var ex = msgArray[i];
          if (ex.time === time && ex.senderId === senderId && ex.text === textPreview) { exists = true; break; }
        }

        if (!exists) {
          msgArray.push(msgObj);
          msgArray.sort(function(a, b) { return a.time - b.time; });
          this.saveChatMessagesToDB(chatType, chatId);
          var chatName = chatType === 'group' ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
          this.touchChatSilent(chatType, chatId, chatName, textPreview, time, isSelf);
        }

        if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
          this.messages = msgArray;
        }
      } catch (e) {}
    },

    touchChatSilent: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var isCur = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        incrementUnread: !isSelf && !isCur,
        moveToTop: false
      });
    },

    handleEcho: function (data) {
      var echo = String(data.echo || '');
      if (echo.indexOf('send_') === 0) {
        this.handleSendAck(data);
        return;
      }
      if (echo.indexOf('custom_faces_') === 0) {
        if (typeof this.handleCustomFaceListResult === 'function') {
          this.handleCustomFaceListResult(data);
        }
        return;
      }
      if (echo.indexOf('forward_msgs_') === 0) {
        if (typeof this.handleForwardResult === 'function') {
          this.handleForwardResult(data);
        }
        return;
      }
      if (echo.indexOf('file_url_') === 0) {
        // 文件 CDN 直链换取结果（get_group_file_url / get_private_file_url / get_file）
        if (typeof this.handleFileUrlResult === 'function') {
          this.handleFileUrlResult(data);
        }
        return;
      }
      var d = data.data;
      if (!d) return;
      if (echo === 'e_login') {
        this.selfId = String(d.user_id || '');
        this.selfNick = d.nickname || this.selfId;
        this.saveSettings();
      } else if (echo === 'e_friends' && Array.isArray(d)) {
        this.friendList = d;
      } else if (echo === 'e_groups' && Array.isArray(d)) {
        this.groupList = d;
      }
    },

    handleIncomingMsg: function (data) {
      var msgId = data.message_id;
      if (msgId !== undefined && msgId !== null) {
        var idKey = String(msgId);
        if (this.processedMsgIds[idKey]) return;
        this.processedMsgIds[idKey] = true;
        var keys = Object.keys(this.processedMsgIds);
        if (keys.length > 1000) {
          for (var k = 0; k < keys.length - 500; k++) delete this.processedMsgIds[keys[k]];
        }
      }

      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';
      var senderId = String(data.user_id || '');
      var isSelf = senderId === String(this.selfId);
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));
      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var rawMsg = data.message;
      var textPreview = this.extractText(rawMsg);
      var parts = this.parseMessageParts(rawMsg, data);
      var time = data.time || Math.floor(Date.now() / 1000);

      var msgObj = {
        msgId: msgId !== undefined && msgId !== null ? String(msgId) : null,
        senderName: senderName, senderId: senderId,
        text: textPreview, parts: parts, time: time, isSelf: isSelf,
        rawMessage: rawMsg, rawPacket: data
      };

      var msgArray = this.getMessagesArray(chatType, chatId);
      msgArray.push(msgObj);
      this.saveChatMessagesToDB(chatType, chatId);

      var chatName = isGroup ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
      this.touchChat(chatType, chatId, chatName, textPreview, time, isSelf);

      if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
        this.messages = msgArray;
        this.clearUnread(chatType, chatId);
        this.scrollToBottom();
      }
    },

    extractText: function (message) {
      if (typeof message === 'string') {
        return message
          .replace(/\[CQ:image,[^\]]*\]/g, '[图片]')
          .replace(/\[CQ:face,[^\]]*\]/g, '[表情]')
          .replace(/\[CQ:mface,[^\]]*\]/g, '[表情包]')
          .replace(/\[CQ:at,qq=(\d+)[^\]]*\]/g, '@$1')
          .replace(/\[CQ:reply,[^\]]*\]/g, '[回复]')
          .replace(/\[CQ:record,[^\]]*\]/g, '[语音]')
          .replace(/\[CQ:file,[^\]]*\]/g, '[文件]')
          .replace(/\[CQ:video,[^\]]*\]/g, '[视频]')
          .replace(/\[CQ:forward,[^\]]*\]/g, '[转发]')
          .replace(/\[CQ:json,[^\]]*\]/g, '[JSON]')
          .replace(/\[CQ:\w+,[^\]]*\]/g, '[消息]');
      }
      if (Array.isArray(message)) {
        var parts = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '';
          var sd = seg.data || {};
          if (t === 'text') parts.push(sd.text || '');
          else if (t === 'image') parts.push('[图片]');
          else if (t === 'face') parts.push('[表情]');
          else if (t === 'mface') parts.push('[表情包]');
          else if (t === 'at') parts.push('@' + (sd.qq || ''));
          else if (t === 'reply') parts.push('[回复]');
          else if (t === 'record') parts.push('[语音]');
          else if (t === 'file') parts.push('[文件]');
          else if (t === 'forward') parts.push('[转发]');
          else if (t === 'video') parts.push('[视频]');
          else parts.push('[' + t + ']');
        }
        return parts.join('');
      }
      return String(message || '');
    },

    findMessageIndexById: function (msgArray, msgId) {
      if (!msgId || !Array.isArray(msgArray)) return -1;
      var idStr = String(msgId);
      for (var i = msgArray.length - 1; i >= 0; i--) {
        if (String((msgArray[i] && msgArray[i].msgId) || '') === idStr) return i;
      }
      return -1;
    },

    nextLocalMessageId: function () {
      this.localMessageSeed += 1;
      return 'qq_local_' + Date.now() + '_' + this.localMessageSeed;
    },

    extractSendAckMessageId: function (payload) {
      if (!payload || typeof payload !== 'object') return '';
      var msgId = payload.message_id;
      if (msgId === undefined || msgId === null) msgId = payload.messageId;
      if (msgId === undefined || msgId === null) msgId = payload.id;
      return (msgId === undefined || msgId === null) ? '' : String(msgId);
    },

    handleSendAck: function (packet) {
      var echo = String((packet && packet.echo) || '');
      if (echo.indexOf('send_') !== 0) return false;

      var pending = this.pendingOutgoingByEcho[echo];
      if (!pending) return true;

      var ok = !packet || packet.status === undefined || packet.status === 'ok' || packet.status === 'success';
      if (packet && packet.retcode !== undefined && packet.retcode !== 0) ok = false;

      var payload = (packet && packet.data) ? packet.data : {};
      var messageId = this.extractSendAckMessageId(payload);
      var msgArray = this.getMessagesArray(pending.chatType, pending.chatId);

      for (var i = msgArray.length - 1; i >= 0; i--) {
        var item = msgArray[i];
        if (!item || String(item.localId || '') !== String(pending.localId || '')) continue;
        if (messageId) {
          item.msgId = messageId;
          this.processedMsgIds[messageId] = true;
        }
        if (payload.time) item.time = payload.time;
        item.sendStatus = ok ? 'sent' : 'failed';
        if (ok) delete item.sendError;
        else item.sendError = packet && (packet.wording || packet.message) ? String(packet.wording || packet.message) : '发送失败';
        item.senderName = this.selfNick || item.senderName || this.selfId || 'Me';
        item.senderId = String(this.selfId || item.senderId || '');
        msgArray.splice(i, 1, item);
        this.saveChatMessagesToDB(pending.chatType, pending.chatId);
        if (this.currentChat && String(this.currentChat.id) === String(pending.chatId) && this.currentChat.type === pending.chatType) {
          this.messages = msgArray;
        }
        break;
      }

      if (!ok && this.toast) this.toast('发送失败');
      delete this.pendingOutgoingByEcho[echo];
      return true;
    },

    getChatLastPreview: function (msgArray) {
      if (!Array.isArray(msgArray)) return '';
      for (var i = msgArray.length - 1; i >= 0; i--) {
        var item = msgArray[i];
        if (!item) continue;
        var text = String(item.text || '').trim();
        if (text) return text;
      }
      return '';
    },

    markMessageRecalled: function (chatType, chatId, msgId) {
      var msgArray = this.getMessagesArray(chatType, chatId);
      var idx = this.findMessageIndexById(msgArray, msgId);
      if (idx < 0) return false;

      var item = msgArray[idx] || {};
      item.text = '[已撤回]';
      item.parts = [{ type: 'text', text: '[已撤回]' }];
      item.isRecalled = true;
      item.sendStatus = 'sent';
      delete item.sendError;
      msgArray.splice(idx, 1, item);
      this.saveChatMessagesToDB(chatType, chatId);

      var preview = this.getChatLastPreview(msgArray);
      this.updateChatEntry(chatType, String(chatId), {
        lastMsg: preview,
        lastTime: item.time || Math.floor(Date.now() / 1000),
        moveToTop: false,
        forcePreviewUpdate: true,
        createIfMissing: false
      });
      this.saveChatListToDB();

      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = msgArray;
      }
      if (this.selectedMsg && String(this.selectedMsg.msgId || '') === String(msgId)) {
        this.selectedMsg = item;
      }
      return true;
    },

    findGroupName: function (gid) {
      var s = String(gid);
      for (var i = 0; i < this.groupList.length; i++) {
        if (String(this.groupList[i].group_id) === s) return this.groupList[i].group_name || ('群' + s);
      }
      return '群' + s;
    },

    findFriendName: function (uid) {
      var s = String(uid);
      for (var i = 0; i < this.friendList.length; i++) {
        if (String(this.friendList[i].user_id) === s) return this.friendList[i].remark || this.friendList[i].nickname || s;
      }
      return '';
    },

    updateChatEntry: function (type, id, options) {
      var sid = String(id);
      var opts = options || {};
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = i; break; }
      }
      if (found < 0 && opts.createIfMissing === false) return null;

      var prev = found >= 0 ? (this.chatList[found] || {}) : {};
      var chat = {
        id: sid,
        name: prev.name || sid,
        type: type,
        lastMsg: prev.lastMsg || '',
        lastTime: prev.lastTime || 0,
        unread: prev.unread || 0,
        noticeEnabled: prev.noticeEnabled === true
      };

      if (opts.name && opts.name !== sid) chat.name = opts.name;

      var nextTime = opts.lastTime || 0;
      var shouldRefreshPreview = false;
      if (opts.forcePreviewUpdate) {
        shouldRefreshPreview = true;
      } else if (!chat.lastTime) {
        shouldRefreshPreview = !!(opts.lastMsg || nextTime);
      } else if (nextTime && nextTime >= chat.lastTime) {
        shouldRefreshPreview = true;
      }

      if (shouldRefreshPreview) {
        if (opts.lastMsg !== undefined && opts.lastMsg !== null) chat.lastMsg = opts.lastMsg;
        if (nextTime) chat.lastTime = nextTime;
      }

      if (opts.incrementUnread) chat.unread = (chat.unread || 0) + 1;
      if (opts.resetUnread) chat.unread = 0;

      if (found >= 0) {
        if (opts.moveToTop && found > 0) {
          this.chatList.splice(found, 1);
          this.chatList.unshift(chat);
        } else {
          this.chatList.splice(found, 1, chat);
        }
      } else if (opts.moveToTop) {
        this.chatList.unshift(chat);
      } else {
        this.chatList.push(chat);
      }

      return chat;
    },

    touchChat: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var isCurrentChat = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        incrementUnread: !isCurrentChat && !isSelf,
        moveToTop: true,
        forcePreviewUpdate: true
      });
      this.saveChatListToDB();
    },

    clearUnread: function (type, id) {
      var sid = String(id);
      this.updateChatEntry(type, sid, { resetUnread: true, createIfMissing: false });
      this.saveChatListToDB();
    },

    selectChat: function (chat) {
      var sid = String(chat.id);
      var type = chat.type;
      this.selectedMsg = null;
      this.pendingImages = [];
      this.currentChat = { id: sid, name: chat.name, type: type };
      this.displayCount = 50;
      this.clearUnread(type, sid);
      this.messages = this.getMessagesArray(type, sid);
      var self = this;
      setTimeout(function () { self.scrollToBottom(); }, 100);
    },

    openGroup: function (g) {
      var id = String(g.group_id);
      var name = g.group_name || ('群' + id);
      this.ensureChatAndOpen('group', id, name);
    },

    openFriend: function (f) {
      var id = String(f.user_id);
      var name = f.remark || f.nickname || id;
      this.ensureChatAndOpen('private', id, name);
    },

    openPrivateChatFromMessage: function (msg) {
      if (!msg || !msg.senderId) return;
      var uid = String(msg.senderId);
      if (!uid) return;
      if (this.selfId && uid === String(this.selfId)) return;
      var name = msg.senderName || this.findFriendName(uid) || uid;
      this.ensureChatAndOpen('private', uid, name);
    },

    ensureChatAndOpen: function (type, id, name) {
      var sid = String(id);
      var found = null;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = this.chatList[i]; break; }
      }
      if (!found) {
        found = { id: sid, name: name, type: type, lastMsg: '', lastTime: 0, unread: 0, noticeEnabled: false };
        this.chatList.unshift(found);
        this.saveChatListToDB();
      }
      this.activeTab = 'chats';
      this.selectChat(found);
    },

    doSend: function (text) {
      if (!this.currentChat || !text) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var type = this.currentChat.type;
      var id = this.currentChat.id;
      var numId = parseInt(id, 10) || 0;
      var echo = 'send_' + (++this.echoCounter);
      var localId = this.nextLocalMessageId();
      var payload = {};
      if (type === 'group') {
        payload = { action: 'send_group_msg', params: { group_id: numId, message: text }, echo: echo, client_msg_id: localId };
      } else {
        payload = { action: 'send_private_msg', params: { user_id: id, message: text }, echo: echo, client_msg_id: localId };
      }
      this.wsSend(payload);

      var time = Math.floor(Date.now() / 1000);
      var textPreview = this.extractText(text);
      var parts = this.parseMessageParts(text);

      var msgObj = {
        msgId: null,
        localId: localId,
        senderName: this.selfNick || this.selfId || 'Me',
        senderId: String(this.selfId),
        text: textPreview, parts: parts, raw: text, time: time, isSelf: true,
        sendStatus: 'sending'
      };

      var msgArray = this.getMessagesArray(type, id);
      msgArray.push(msgObj);
      this.pendingOutgoingByEcho[echo] = {
        chatType: type,
        chatId: String(id),
        localId: localId
      };
      this.saveChatMessagesToDB(type, id);
      this.messages = msgArray;
      this.touchChat(type, id, this.currentChat.name, textPreview, time, true);
      this.clearUnread(type, id);
      this.selectedMsg = null;
      this.scrollToBottom();
    },

    scrollToBottom: function () {
      var self = this;
      if (!self.currentChat || !self.messages || self.messages.length === 0) return;
      var run = function () {
        try {
          var anchor = self.$refs.msgBottomAnchor;
          self.$page.$dom.scrollToElement(anchor, { offset: 0 });
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () { setTimeout(run, 50); });
      } else {
        setTimeout(run, 50);
      }
    },

    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var h = d.getHours();
      var m = d.getMinutes();
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    parseMessageParts: function(message) {
      if (Array.isArray(message)) {
        var arr = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '';
          var sd = seg.data || {};
          if (t === 'text') {
            var ts = String(sd.text || '');
            if (!ts) continue;
            var ps = this.parseTextParts(ts);
            for (var j = 0; j < ps.length; j++) arr.push(ps[j]);
          } else if (t === 'image') {
            var u = this.qqSafeMediaUrl(sd.url || sd.file || '');
            if (u) {
              if (u.indexOf('base64://') === 0) {
                u = 'data:image/jpeg;base64,' + u.slice(9);
              }
              arr.push({ type: 'image', src: u });
            } else arr.push({ type: 'text', text: '[图片]' });
          } else if (t === 'at') {
            arr.push({ type: 'at', qq: String(sd.qq || ''), name: sd.name || sd.text || '' });
          } else if (t === 'reply') {
            arr.push({ type: 'reply', id: String(sd.id || ''), text: sd.text || '' });
          } else {
            var label = (t === 'face') ? '[表情]' : (t === 'record') ? '[语音]' : (t === 'video') ? '[视频]' : (t === 'file') ? '[文件]' : (t === 'forward') ? '[转发]' : (t === 'mface') ? '[表情包]' : '[' + t + ']';
            arr.push({ type: 'text', text: label });
          }
        }
        return arr;
      }
      var s = String(message || '');
      return this.parseTextParts(s);
    },

    parseTextParts: function(s) {
      var parts = [];
      var reCQ = /\[CQ:(image|at|reply),([^\]]+)\]/g;
      var last = 0;
      var m;
      while ((m = reCQ.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          var mid = s.slice(last, idx);
          var p2 = this.splitUrls(mid);
          for (var k = 0; k < p2.length; k++) parts.push(p2[k]);
        }
        
        var type = m[1];
        var paramsStr = m[2];
        var params = {};
        paramsStr.split(',').forEach(function(kv) {
          var arr = kv.split('=');
          if(arr.length >= 2) params[arr[0]] = arr.slice(1).join('=');
        });

        if (type === 'image') {
          var u = (params.url || params.file || '').replace(/&/g, '&');
          if (u.indexOf('base64://') === 0) {
            u = 'data:image/jpeg;base64,' + u.slice(9);
          }
          parts.push({ type: 'image', src: u });
        } else if (type === 'at') {
          parts.push({ type: 'at', qq: params.qq || '', name: params.name || params.text || '' });
        } else if (type === 'reply') {
          parts.push({ type: 'reply', id: params.id || '', text: params.text || '' });
        }
        
        last = idx + m[0].length;
      }
      if (last < s.length) {
        var tail = s.slice(last);
        var p3 = this.splitUrls(tail);
        for (var t = 0; t < p3.length; t++) parts.push(p3[t]);
      }
      return parts;
    },

    splitUrls: function(s) {
      var parts = [];
      var re = /https?:\/\/[^\s]+/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) parts.push({ type: 'text', text: s.slice(last, idx) });
        var url = m[0];
        if (this.isImageUrl(url)) parts.push({ type: 'image', src: url });
        else parts.push({ type: 'text', text: url });
        last = idx + url.length;
      }
      if (last < s.length) parts.push({ type: 'text', text: s.slice(last) });
      return parts;
    },

    qqSafeString: function (value) {
      if (value === undefined || value === null) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'number' || typeof value === 'boolean') return String(value);
      return '';
    },

    qqSafeMediaUrl: function (value) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        value = value.url || value.src || value.file || value.path || '';
      }
      var url = this.qqSafeString(value).replace(/[\r\n]/g, ' ').trim();
      if (url.length > 2097152) return '';
      if (url.length > 8192 && url.indexOf('data:') !== 0 && url.indexOf('base64://') !== 0) return '';
      return url;
    },

    qqIsSafeRawPayload: function (value) {
      if (value === undefined || value === null) return false;
      try {
        return JSON.stringify(value).length <= 262144;
      } catch (e) {
        return false;
      }
    },

    normalizeMessagePart: function (part) {
      if (!part || typeof part !== 'object' || Array.isArray(part)) return null;
      var type = this.qqSafeString(part.type);
      if (type === 'text') {
        var text = this.qqSafeString(part.text);
        return text ? { type: 'text', text: text } : null;
      }
      if (type === 'at') return { type: 'at', qq: this.qqSafeString(part.qq), name: this.qqSafeString(part.name || part.text) };
      if (type === 'reply') return { type: 'reply', id: this.qqSafeString(part.id), text: this.qqSafeString(part.text) };
      if (type === 'image' || type === 'mface' || type === 'video' || type === 'record') {
        var src = this.qqSafeMediaUrl(part.src || part.url || part.file || part.path);
        if (!src) {
          var labels = { image: '[图片解析失败]', mface: '[表情包解析失败]', video: '[视频解析失败]', record: '[语音解析失败]' };
          return { type: 'text', text: labels[type] };
        }
        var mediaPart = { type: type, src: src };
        if (type === 'mface') mediaPart.summary = this.qqSafeString(part.summary);
        if (type === 'record') {
          mediaPart.name = this.qqSafeString(part.name || '语音消息');
          mediaPart.durationMs = Number(part.durationMs) || 0;
        }
        return mediaPart;
      }
      if (type === 'file') {
        return {
          type: 'file',
          src: this.qqSafeMediaUrl(part.src || part.url || part.file || part.path),
          name: this.qqSafeString(part.name || '文件'),
          size: Number(part.size) || 0,
          fileId: this.qqSafeString(part.fileId || part.file_id),
          busid: this.qqSafeString(part.busid),
          groupId: this.qqSafeString(part.groupId || part.group_id),
          userId: this.qqSafeString(part.userId || part.user_id)
        };
      }
      if (type === 'forward') {
        return {
          type: 'forward',
          forwardId: this.qqSafeString(part.forwardId || part.forward_id || part.id),
          altForwardId: this.qqSafeString(part.altForwardId),
          title: this.qqSafeString(part.title || '转发聊天记录'),
          previewText: this.qqSafeString(part.previewText || part.preview || part.text)
        };
      }
      return { type: 'text', text: type ? '[' + type + ']' : '[消息解析失败]' };
    },

    getMsgParts: function(m) {
      try {
        if (m && Array.isArray(m.parts) && m.parts.length > 0) {
          var validParts = [];
          var needsReparse = false;
          for (var i = 0; i < m.parts.length; i++) {
            var part = m.parts[i];
            if (!part || typeof part !== 'object') continue;
            var normalizedPart = this.normalizeMessagePart(part);
            if (normalizedPart) validParts.push(normalizedPart);
            if (part.type === 'forward' && !part.previewText && !part.altForwardId && m.rawPacket) {
              needsReparse = true;
              break;
            }
            if (part.type === 'text' && part.text && /^\[(video|file|forward|mface|record)\]$/.test(part.text) && (m.rawPacket || m.rawMessage)) {
              needsReparse = true;
              break;
            }
          }
          if (!needsReparse && validParts.length > 0) return validParts;
        }
        var rawMsg = m ? (m.rawPacket && m.rawPacket.message !== undefined ? m.rawPacket.message : (m.rawMessage !== undefined ? m.rawMessage : m.text)) : '';
        var parsed = this.parseMessageParts(rawMsg, m && m.rawPacket ? m.rawPacket : null);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
      var fallback = m && m.text !== undefined && m.text !== null ? String(m.text) : '[消息解析失败]';
      if (!fallback) fallback = '[消息解析失败]';
      return [{ type: 'text', text: fallback }];
    },

    isOnlyImage: function(m) {
      var parts = this.getMsgParts(m);
      if (!parts || parts.length !== 1) return false;
      return parts[0].type === 'image';
    }
  }
};

// ============================================================================
// 2. 后台引擎 Mixin (给 desktop.vue 使用)
// ★★★ 后台引擎 Mixin ★★★
// ============================================================================
export const qqBgMixin = {
  data: function () {
    return {
      qqBgEnabled: false,
      qqBgConnected: false,
      qqBgNick: '',
      qqBgUnread: 0,
      
      _qqFgActive: false,
      _qqBgPollMs: 0,
      _qqBgIdleTicks: 0
    };
  },
  beforeDestroy: function () {
    this.stopQQBackground();
    if (typeof $falcon !== 'undefined' && this._qqBgCmdHandler) {
      try { $falcon.off('qqbot_bg_command', this._qqBgCmdHandler); } catch(e) {}
      this._qqBgCmdHandler = null;
    }
  },
  methods: {
    initQQBackground: function (bridgeModule) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_init_background_begin');
      if (!bridgeModule) return;
      var actualM = bridgeModule.default ? bridgeModule.default : bridgeModule;

      this.$qqBgDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                       : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      this.$qqBgFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;

      if (!this.$qqBgDbase) return;

      try {
        var val = this.$qqBgDbase.read('ob_background_mode');
        this.qqBgEnabled = val === true;
      } catch(e) {}

      // ★★★ 新增：未开启后台模式时，强制重置连接状态，防止 DB 残留 ★★★
      if (!this.qqBgEnabled) {
        this.qqBgConnected = false;
      }

      // 恢复持久化桌面消息
      try {
        var saved = this.$qqBgDbase.read('ob_desktop_messages');
        if (Array.isArray(saved) && saved.length > 0) this.desktopMessages = saved;
      } catch(e) {}

      if (this.qqBgEnabled) {
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_start_background_begin');
        this.startQQBackground();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_start_background_end');
      }

      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._qqBgCmdHandler = function (e) {
          self.handleQQBgCommand(e);
        };
        $falcon.on('qqbot_bg_command', this._qqBgCmdHandler);
      }
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_init_background_finish', 'enabled=' + this.qqBgEnabled);
    },

    handleQQBgCommand: function (e) {
      var payload = e.data || e;
      if (!payload || !payload.action) return;

      if (payload.action === 'enable_bg') {
        this.qqBgEnabled = true;
        if (this.$qqBgDbase) this.$qqBgDbase.write('ob_background_mode', true);
        this.startQQBackground();
      } else if (payload.action === 'disable_bg') {
        this.qqBgEnabled = false;
        if (this.$qqBgDbase) this.$qqBgDbase.write('ob_background_mode', false);
        this.stopQQBackground();
      } else if (payload.action === 'refresh_bg' || payload.action === 'refresh') {
        if (this.qqBgWs && this.qqBgConnected) {
          try {
            this.qqBgWs.send(JSON.stringify({ action: 'get_friend_list', echo: 'e_friends' }));
            this.qqBgWs.send(JSON.stringify({ action: 'get_group_list', echo: 'e_groups' }));
          } catch(e) {}
        }
        this.syncQQBgState();
      } else if (payload.action === 'ws_send') {
        if (this.qqBgWs && this.qqBgConnected && payload.data) {
          try { this.qqBgWs.send(JSON.stringify(payload.data)); } catch(e) {}
        }
      } else if (payload.action === 'fg_opened') {
        this._qqFgActive = true;
        // ★改动2: 前台打开时清桌面通知
        this.clearQQDesktopMessages();
        this._resetQQBgLoopTimers();
        this._pushStateToFg();
      } else if (payload.action === 'fg_closed') {
        this._qqFgActive = false;
        this._resetQQBgLoopTimers();
      } else if (payload.action === 'connect') {
        this.qqBgEnabled = true;
        if (this.$qqBgDbase) {
          try { this.$qqBgDbase.write('ob_background_mode', true); } catch(e) {}
        }
        if (payload.data) {
          if (this.$qqBgDbase) {
            try {
              var config = this.$qqBgDbase.read('ob_ws_config') || {};
              if (payload.data.wsUrl) config.wsUrl = payload.data.wsUrl;
              if (payload.data.wsToken !== undefined) config.wsToken = payload.data.wsToken;
              this.$qqBgDbase.write('ob_ws_config', config);
            } catch(e) {}
          }
        }
        this.startQQBackground();
      } else if (payload.action === 'disconnect') {
        this.stopQQBackground();
      }
    },

    // ★改动3: 清除桌面QQ通知
    clearQQDesktopMessages: function () {
      this.qqBgUnread = 0;
      this.syncQQBgState();
      clearDesktopNotifications(this, 'qq');
    },

    _pushStateToFg: function () {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('qqbot_bg_state', {
        connected: this.qqBgConnected,
        nick: this.qqBgNick,
        selfId: this.$qqBgDbase ? (this.$qqBgDbase.read('ob_ws_config') || {}).selfId || '' : ''
      });
    },

    _pushMsgToFg: function (chatType, chatId, chatName, msgObj) {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('qqbot_bg_msg', {
        type: 'new_message',
        chatType: chatType,
        chatId: chatId,
        chatName: chatName,
        message: msgObj
      });
    },

    _pushListToFg: function (listType, data) {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('qqbot_bg_msg', {
        type: listType,
        data: data
      });
    },

    startQQBackground: function () {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_startQQBackground_enter');
      if (!this.$qqBgFetch || !this.$qqBgDbase) return;
      this.stopQQBackground();

      try {
        var config = this.$qqBgDbase.read('ob_ws_config');
        if (!config || !config.wsUrl) return;

        var url = config.wsUrl;
        if (config.wsToken) {
          url += (url.indexOf('?') > -1 ? '&' : '?') + 'access_token=' + config.wsToken;
        }

        if (!this.$qqBgFetch.WebSocket) return;
        this.qqBgWs = new this.$qqBgFetch.WebSocket(url, [], { verifySSL: false });
        this.qqBgConnected = false;
        this.qqBgNick = config.selfNick || '';
        this._qqBgIdleTicks = 0;
        this._qqBgPushBound = false;
        this._resetQQBgLoopTimers();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_startQQBackground_socket_created');
      } catch(e) {}
    },

    _resetQQBgLoopTimers: function () {
      if (this.qqBgWsTimer) { clearInterval(this.qqBgWsTimer); this.qqBgWsTimer = null; }
      if (!this.qqBgWs) {
        this._qqBgPollMs = 0;
        this._qqBgIdleTicks = 0;
        this._qqBgPushBound = false;
        return;
      }

      // 原生推送下前后台不再需要区分间隔，这里整个调用退化成空操作
      if (typeof this.qqBgWs.setEventCallback === 'function') {
        if (this._qqBgPushBound) return;
        var that = this;
        this.qqBgWs.setEventCallback(function (events) { that._consumeQQBgEvents(events); });
        this._qqBgPushBound = true;
        this._qqBgPollMs = 0;
        return;
      }

      var pollMs = this._qqFgActive ? 120 : 400;
      this._qqBgPollMs = pollMs;
      var self = this;
      this.qqBgWsTimer = setInterval(function() { self.pollQQBg(); }, pollMs);
    },

    stopQQBackground: function () {
      if (this.qqBgWsTimer) { clearInterval(this.qqBgWsTimer); this.qqBgWsTimer = null; }
      this._qqBgPollMs = 0;
      this._qqBgIdleTicks = 0;
      this._qqBgPushBound = false;
      if (this.qqBgWs) {
        try { this.qqBgWs.close(); } catch(e) {}
        try { this.qqBgWs.destroy(); } catch(e) {}
        this.qqBgWs = null;
      }
      this.qqBgConnected = false;
      this.syncQQBgState();
      this._pushStateToFg();
    },

    pollQQBg: function () {
      if (!this.qqBgWs) return;
      var events = [];
      try { events = this.qqBgWs.poll() || []; } catch (e) { return; }
      if (events.length > 0) this._qqBgIdleTicks = 0;
      else this._qqBgIdleTicks += 1;
      var shouldCheckState = events.length > 0 || !this.qqBgConnected || (this._qqBgIdleTicks % 4 === 0);
      this._consumeQQBgEvents(events, shouldCheckState);
    },

    _consumeQQBgEvents: function (events, checkState) {
      if (!this.qqBgWs) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          this.handleQQBgEvent(events[i]);
        }
        if (checkState === false) return;
        var st = this.qqBgWs.getReadyState();
        if (st === 1 && !this.qqBgConnected) {
          this.qqBgConnected = true;
          try {
            this.qqBgWs.send(JSON.stringify({ action: 'get_login_info', echo: 'bg_login' }));
            this.qqBgWs.send(JSON.stringify({ action: 'get_friend_list', echo: 'e_friends' }));
            this.qqBgWs.send(JSON.stringify({ action: 'get_group_list', echo: 'e_groups' }));
          } catch(e) {}
          this.syncQQBgState();
          this._pushStateToFg();
          // ★改动: 不再推送连接通知到桌面
        } else if (st === 3 && this.qqBgConnected) {
          this.qqBgConnected = false;
          this.syncQQBgState();
          this._pushStateToFg();
          // ★改动: 不再推送断开通知，改为自动重连
          var self = this;
          setTimeout(function() {
            if (self.qqBgEnabled && !self.qqBgConnected) self.startQQBackground();
          }, 5000);
        }
      } catch(e) {}
    },

    handleQQBgEvent: function (evt) {
      if (evt.type !== 'message' || !evt.data) return;
      try {
        var data = JSON.parse(evt.data);
        if (data.echo === 'bg_login' && data.data) {
          this.qqBgNick = data.data.nickname || '';
          var selfId = String(data.data.user_id || '');
          if (this.$qqBgDbase) {
            try {
              var config = this.$qqBgDbase.read('ob_ws_config') || {};
              config.selfId = selfId;
              config.selfNick = this.qqBgNick;
              this.$qqBgDbase.write('ob_ws_config', config);
            } catch(e) {}
          }
          this.syncQQBgState();
          this._pushStateToFg();
          return;
        }
        if (data.echo && String(data.echo).indexOf('send_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', {
              type: 'send_ack',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('custom_faces_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', {
              type: 'custom_face_list',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('forward_msgs_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', {
              type: 'forward_msg_list',
              packet: data
            });
          }
          return;
        }
        if (data.post_type === 'message') { this.handleQQBgMessage(data); return; }
        if (data.post_type === 'relay') { this.handleQQBgRelay(data); return; }
        if (data.echo) { this.handleQQBgEcho(data); return; }
      } catch(e) {}
    },

    handleQQBgMessage: function (data) {
      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';

      var selfId = '';
      if (this.$qqBgDbase) {
        try {
          var config = this.$qqBgDbase.read('ob_ws_config') || {};
          selfId = config.selfId || '';
        } catch(e) {}
      }

      var senderId = String(data.user_id || '');
      var isSelf = senderId === selfId;
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));

      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var textPreview = this.qqExtractText(data.message);
      var parts = this.qqParseMessageParts(data.message, data);

      var chatName = '';
      if (isGroup) {
        try {
          var groups = this.$qqBgDbase.read('ob_bg_groups') || [];
          for (var i = 0; i < groups.length; i++) {
            if (String(groups[i].group_id) === chatId) { chatName = groups[i].group_name || ''; break; }
          }
        } catch(e) {}
        if (!chatName) chatName = '群' + chatId;
      } else {
        try {
          var friends = this.$qqBgDbase.read('ob_bg_friends') || [];
          for (var j = 0; j < friends.length; j++) {
            if (String(friends[j].user_id) === chatId) { chatName = friends[j].remark || friends[j].nickname || ''; break; }
          }
        } catch(e) {}
        if (!chatName) chatName = senderName || chatId;
      }

      var msgId = data.message_id;
      var time = data.time || Math.floor(Date.now() / 1000);
      var rawMsg = data.raw_message || '';

      var msgObj = {
        msgId: msgId !== undefined ? String(msgId) : null,
        senderName: senderName,
        senderId: senderId,
        text: textPreview,
        parts: parts,
        time: time,
        isSelf: isSelf,
        rawMessage: rawMsg,
        rawPacket: data
      };

      if (this.$qqBgDbase) {
        try {
          var msgKey = 'ob_msg_' + chatType + '_' + chatId;
          var msgs = this.$qqBgDbase.read(msgKey) || [];

          var isDup = false;
          if (msgId !== undefined && msgId !== null) {
            for (var k = msgs.length - 1; k >= Math.max(0, msgs.length - 50); k--) {
              if (msgs[k].msgId === String(msgId)) { isDup = true; break; }
            }
          }

          if (!isDup) {
            msgs.push(msgObj);
            if (msgs.length > 500) msgs = msgs.slice(-500);
            this.$qqBgDbase.write(msgKey, msgs);
          }

          var chatList = this.$qqBgDbase.read('ob_chat_list') || [];
          var found = -1;
          for (var n = 0; n < chatList.length; n++) {
            if (String(chatList[n].id) === chatId && chatList[n].type === chatType) { found = n; break; }
          }

          if (found >= 0) {
            chatList[found].lastMsg = textPreview;
            chatList[found].lastTime = time;
            chatList[found].name = chatName;
            chatList[found].unread = isSelf ? (chatList[found].unread || 0) : (chatList[found].unread || 0) + 1;
            if (found > 0) {
              var item = chatList.splice(found, 1)[0];
              chatList.unshift(item);
            }
          } else {
            chatList.unshift({
              id: chatId, name: chatName, type: chatType,
              lastMsg: textPreview, lastTime: time, unread: isSelf ? 0 : 1, noticeEnabled: false
            });
          }
          this.$qqBgDbase.write('ob_chat_list', chatList);

          if (!isSelf) this.qqBgUnread++;

          if (!isDup) {
            this._pushMsgToFg(chatType, chatId, chatName, msgObj);
          }

          if (!isSelf) {
            var noticeDesc = isGroup ? (senderName + ': ' + textPreview) : textPreview;
            this.pushDesktopNotice('💬', '#38bdf8', chatName, noticeDesc, chatType, chatId);
          }

        } catch(e) {}
      }
    },

    handleQQBgRelay: function (data) {
      if (data.relay_type === 'login_info' && data.data && this.$qqBgDbase) {
        try {
          var config = this.$qqBgDbase.read('ob_ws_config') || {};
          config.selfId = String(data.data.user_id || '');
          config.selfNick = data.data.nickname || '';
          this.qqBgNick = config.selfNick;
          this.$qqBgDbase.write('ob_ws_config', config);
        } catch(e) {}
        this._pushStateToFg();
      }
    },

    handleQQBgEcho: function (data) {
      if (!this.$qqBgDbase || !data.data) return;
      try {
        if (data.echo === 'bg_login') {
          // handled
        } else if (data.echo === 'e_friends' && Array.isArray(data.data)) {
          this.$qqBgDbase.write('ob_bg_friends', data.data);
          this._pushListToFg('friend_list', data.data);
        } else if (data.echo === 'e_groups' && Array.isArray(data.data)) {
          this.$qqBgDbase.write('ob_bg_groups', data.data);
          this._pushListToFg('group_list', data.data);
        }
      } catch(e) {}
    },

    syncQQBgState: function () {
      if (!this.$qqBgDbase) return;
      try {
        var newState = {
          enabled: this.qqBgEnabled,
          connected: this.qqBgConnected,
          nick: this.qqBgNick,
          unread: this.qqBgUnread
        };
        var newStateStr = JSON.stringify(newState);
        if (this._qqLastSavedStateStr === newStateStr) return;
        this._qqLastSavedStateStr = newStateStr;
        this.$qqBgDbase.write('qqbot_bg_state', newState);
      } catch(e) {}
    },

    getQQAvatarUrl: function (type, id) {
      if (type === 'group') return 'https://p.qlogo.cn/gh/' + id + '/' + id + '/640/';
      return 'https://q1.qlogo.cn/g?b=qq&nk=' + id + '&s=640';
    },

    pushDesktopNotice: function (icon, color, title, desc, chatType, chatId) {
      // ★★★ 新增：前台QQ页面打开时，不往桌面推送通知 ★★★
      if (this._qqFgActive) return;
      if (!shouldPushQQBotNotice(this.$qqBgDbase, chatType, chatId)) return;

      pushDesktopNotification(this, {
        icon: icon,
        color: color,
        title: title,
        desc: desc,
        route: 'qq',
        avatarUrl: this.getQQAvatarUrl(chatType, chatId),
        _mergeKey: chatType && chatId ? chatType + '_' + chatId : ''
      });
    },


    qqExtractText: function (message) {
      if (typeof message === 'string') {
        return message
          .replace(/\[CQ:image,[^\]]*\]/g, '[图片]')
          .replace(/\[CQ:face,[^\]]*\]/g, '[表情]')
          .replace(/\[CQ:mface,[^\]]*\]/g, '[表情包]')
          .replace(/\[CQ:at,qq=(\d+)[^\]]*\]/g, '@$1')
          .replace(/\[CQ:reply,[^\]]*\]/g, '[回复]')
          .replace(/\[CQ:record,[^\]]*\]/g, '[语音]')
          .replace(/\[CQ:file,[^\]]*\]/g, '[文件]')
          .replace(/\[CQ:video,[^\]]*\]/g, '[视频]')
          .replace(/\[CQ:forward,[^\]]*\]/g, '[转发]')
          .replace(/\[CQ:\w+,[^\]]*\]/g, '[消息]');
      }
      if (Array.isArray(message)) {
        return message.map(function(seg) {
          if (!seg) return '';
          var t = seg.type || '', sd = seg.data && typeof seg.data === 'object' ? seg.data : {};
          if (t === 'text') return sd.text || '';
          if (t === 'image') return '[图片]';
          if (t === 'face') return '[表情]';
          if (t === 'mface') return '[表情包]';
          if (t === 'at') return '@' + (sd.qq || '');
          if (t === 'record') return '[语音]';
          if (t === 'file') return '[文件]';
          if (t === 'forward') return '[转发]';
          if (t === 'video') return '[视频]';
          return '[' + t + ']';
        }).join('');
      }
      return String(message || '');
    },

    qqParseMessageParts: function (message, packet) {
      if (Array.isArray(message)) {
        var arr = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '', sd = seg.data || {};
          if (t === 'text') { arr.push({ type: 'text', text: sd.text || '' }); }
          else if (t === 'image') {
            var rawImageUrl = sd.url || sd.file || '';
            if (rawImageUrl && typeof rawImageUrl === 'object' && !Array.isArray(rawImageUrl)) {
              rawImageUrl = rawImageUrl.url || rawImageUrl.src || rawImageUrl.file || rawImageUrl.path || '';
            }
            var u = typeof rawImageUrl === 'string' ? rawImageUrl.replace(/[\r\n]/g, ' ').trim() : '';
            if (u.indexOf('base64://') === 0) u = 'data:image/jpeg;base64,' + u.slice(9);
            if (u) arr.push({ type: 'image', src: u });
            else arr.push({ type: 'text', text: '[图片]' });
          }
          else if (t === 'at') {
            arr.push({ type: 'at', qq: String(sd.qq || ''), name: sd.name || sd.text || '' });
          }
          else if (t === 'reply') {
            arr.push({ type: 'reply', id: String(sd.id || ''), text: sd.text || '' });
          }
          else if (t === 'video') {
            var rawVideoUrl = sd.url || sd.file || sd.path || sd.video || '';
            if (rawVideoUrl && typeof rawVideoUrl === 'object' && !Array.isArray(rawVideoUrl)) {
              rawVideoUrl = rawVideoUrl.url || rawVideoUrl.src || rawVideoUrl.file || rawVideoUrl.path || '';
            }
            var v = typeof rawVideoUrl === 'string' ? rawVideoUrl.replace(/[\r\n]/g, ' ').trim() : '';
            if (v) arr.push({ type: 'video', src: v });
            else arr.push({ type: 'text', text: '[视频]' });
          }
          else if (t === 'file') {
            arr.push({
              type: 'file',
              name: String(sd.name || sd.file_name || sd.filename || '文件'),
              size: sd.size || sd.file_size || sd.filesize || '',
              fileId: String(sd.file_id || sd.fileId || ''),
              src: sd.url || sd.download_url || sd.downloadUrl || sd.file_url || sd.fileUrl || sd.file || sd.path || '',
              busid: sd.busid !== undefined && sd.busid !== null ? String(sd.busid) : '',
              groupId: packet && packet.group_id !== undefined && packet.group_id !== null ? String(packet.group_id) : '',
              userId: packet && packet.user_id !== undefined && packet.user_id !== null ? String(packet.user_id) : ''
            });
          }
          else if (t === 'forward') {
            var fid = sd.id || sd.forward_id || sd.forwardId || sd.resid || sd.res_id || '';
            arr.push({
              type: 'forward',
              forwardId: String(fid || ''),
              title: String(sd.title || sd.name || sd.summary || '转发聊天记录'),
              previewText: String(sd.content || sd.preview || sd.desc || sd.text || '')
            });
          }
          else if (t === 'mface') { arr.push({ type: 'text', text: '[表情包]' }); }
          else if (t === 'face') { arr.push({ type: 'text', text: '[表情]' }); }
          else if (t === 'record') { arr.push({ type: 'text', text: '[语音]' }); }
          else { arr.push({ type: 'text', text: '[' + t + ']' }); }
        }
        return arr;
      }
      // 字符串直接返回文本part，不调用前台的parseTextParts
      return [{ type: 'text', text: this.qqExtractText(message) }];
    }
  }
};
