<template>
  <div class="app">
    <!-- 侧边栏 -->
    <div class="sidebar">
      <div class="side-header">
        <div class="user-row">
          <div class="avatar-wrap">
            <image class="avatar-img-s" v-if="selfId" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=640'"></image>
            <div class="avatar-small" v-else>
              <text class="av-char">?</text>
            </div>
            <div :class="['status-dot', wsConnected ? 'status-online' : 'status-offline']"></div>
          </div>
          <text class="nick-text">{{ selfNick || '未连接' }}</text>
        </div>
        <div class="hdr-btns">
          <div class="hdr-btn" @click="showSettings = true">
            <text class="hdr-btn-t">设</text>
          </div>
          <div class="hdr-btn" @click="refreshData">
            <text class="hdr-btn-t">刷</text>
          </div>
        </div>
      </div>

      <div class="tabs">
        <div :class="['tab-item', activeTab === 'chats' ? 'tab-active' : '']" @click="activeTab = 'chats'">
          <text :class="['tab-txt', activeTab === 'chats' ? 'tab-txt-active' : '']">消息</text>
        </div>
        <div :class="['tab-item', activeTab === 'groups' ? 'tab-active' : '']" @click="activeTab = 'groups'">
          <text :class="['tab-txt', activeTab === 'groups' ? 'tab-txt-active' : '']">群组</text>
        </div>
        <div :class="['tab-item', activeTab === 'contacts' ? 'tab-active' : '']" @click="activeTab = 'contacts'">
          <text :class="['tab-txt', activeTab === 'contacts' ? 'tab-txt-active' : '']">联系人</text>
        </div>
      </div>

      <scroller class="contact-scroller">
        <div v-if="activeTab === 'chats'">
          <div v-for="(c, i) in chatList" :key="'c'+i"
               :class="['c-item', isCurrent(c) ? 'c-active' : '']"
               @click="selectChat(c)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="getAvatarUrl(c.type, c.id)"></image>
            </div>
            <div class="c-body">
              <div class="c-row1">
                <text class="c-name">{{ c.name }}</text>
                <text class="c-time">{{ fmtTime(c.lastTime) }}</text>
              </div>
              <text class="c-preview">{{ c.lastMsg || ' ' }}</text>
            </div>
            <div class="badge" v-if="c.unread > 0">
              <text class="badge-t">{{ c.unread > 99 ? '99+' : c.unread }}</text>
            </div>
          </div>
          <div v-if="chatList.length === 0" class="empty-hint">
            <text class="empty-t">{{ loadingHistory ? '加载中...' : '暂无会话' }}</text>
          </div>
        </div>

        <div v-if="activeTab === 'groups'">
          <div v-for="(g, i) in groupList" :key="'g'+i" class="c-item" @click="openGroup(g)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="'https://p.qlogo.cn/gh/' + g.group_id + '/' + g.group_id + '/640/'"></image>
            </div>
            <div class="c-body">
              <text class="c-name">{{ g.group_name || g.group_id }}</text>
              <text class="c-preview">{{ g.member_count ? g.member_count + ' 位成员' : '' }} · {{ g.group_id }}</text>
            </div>
          </div>
          <div v-if="groupList.length === 0" class="empty-hint">
            <text class="empty-t">暂无群组</text>
          </div>
        </div>

        <div v-if="activeTab === 'contacts'">
          <div v-for="(f, i) in friendList" :key="'f'+i" class="c-item" @click="openFriend(f)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + f.user_id + '&s=640'"></image>
            </div>
            <div class="c-body">
              <text class="c-name">{{ f.remark || f.nickname || f.user_id }}</text>
              <text class="c-preview">{{ f.user_id }}</text>
            </div>
          </div>
          <div v-if="friendList.length === 0" class="empty-hint">
            <text class="empty-t">暂无联系人</text>
          </div>
        </div>
      </scroller>
    </div>

    <!-- 聊天区 - 无顶栏，高度拉满 -->
    <div class="chat-zone">
      <div v-if="currentChat" class="chat-main">
        <scroller class="msg-scroll" ref="msgScroller">
          <div v-if="hasMoreMessages" class="load-more-wrap" @click="loadMoreMessages">
            <div class="load-more-btn">
              <text class="load-more-txt">加载更多 ({{ messages.length - displayCount }})</text>
            </div>
          </div>

          <div v-for="(m, i) in displayedMessages" :key="'m'+i"
               :class="['msg-wrapper', m.isSelf ? 'msg-self' : 'msg-other']">
            <div class="msg-av-wrap" v-if="!m.isSelf">
              <image class="msg-av-img" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + m.senderId + '&s=640'"></image>
            </div>
            <div :class="['msg-content', m.isSelf ? 'msg-content-self' : 'msg-content-other']">
              <text class="msg-sender" v-if="!m.isSelf && currentChat.type === 'group'">{{ m.senderName }}</text>
              <div :class="[
                    'msg-bubble', 
                    isOnlyImage(m) ? 'bubble-image-only' : (m.isSelf ? 'bubble-self' : 'bubble-other'), 
                    isSelectedMsg(m) ? 'bubble-selected' : ''
                  ]"
                  @click="selectMessage(m)">
                <template v-for="(p, pi) in getMsgParts(m)" :key="'p'+pi">
                  <text v-if="p.type === 'text'" :class="['msg-text', m.isSelf ? 'msg-text-self' : 'msg-text-other']">{{ p.text }}</text>
                  <image v-else class="msg-image" :src="p.src" resize="cover"></image>
                </template>
              </div>
              <text class="msg-time">{{ fmtTime(m.time) }}</text>
            </div>
            <div class="msg-av-wrap" v-if="m.isSelf">
              <image class="msg-av-img" :src="selfId ? 'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=640' : ''"></image>
            </div>
          </div>

          <div v-if="displayedMessages.length === 0" class="empty-hint" style="margin-top:80px;">
            <text class="empty-t">暂无消息</text>
          </div>
          <text ref="msgBottomAnchor" style="height: 1px; font-size: 1px; line-height: 1px;"> </text>
        </scroller>
      </div>

      <div v-else class="chat-empty">
        <text class="empty-logo">M</text>
        <text class="empty-title">OneBot IM</text>
        <text class="empty-desc">{{ wsConnected ? '选择一个会话开始聊天' : '请先连接 WebSocket 服务' }}</text>
        <div class="empty-action" @click="showSettings = true" v-if="!wsConnected">
          <text class="empty-action-txt">连接服务</text>
        </div>
      </div>
    </div>

    <!-- 右侧操作栏 -->
    <div class="ops-panel">
      <div v-if="currentChat" class="ops-content">
        <div class="ops-info">
          <image class="ops-av" :src="getAvatarUrl(currentChat.type, currentChat.id)"></image>
          <div class="ops-info-text">
            <text class="ops-name">{{ currentChat.name }}</text>
            <text class="ops-sub">{{ currentChat.type === 'group' ? '群聊' : '私聊' }} · {{ currentChat.id }}</text>
          </div>
        </div>
        <div class="ops-divider"></div>

        <div v-if="!selectedMsg" class="ops-default">
          <div class="ops-send-btn" @click="openInputKB">
            <text class="ops-send-txt">发送</text>
          </div>
        </div>

        <div v-if="selectedMsg" class="ops-selected">
          <div class="ops-sel-info">
            <text class="ops-sel-name">{{ selectedMsg.senderName }}</text>
            <text class="ops-sel-preview">{{ selectedMsg.text }}</text>
          </div>
          <div class="ops-sel-btns">
            <div class="ops-action-btn" @click="copyMessage">
              <text class="ops-action-txt">复制</text>
            </div>
            <div class="ops-action-btn" @click="quoteMessage">
              <text class="ops-action-txt">引用</text>
            </div>
            <div class="ops-action-btn" @click="atUser">
              <text class="ops-action-txt">@</text>
            </div>
          </div>
          <div class="ops-cancel-row" @click="selectedMsg = null">
            <text class="ops-cancel-txt">取消选择</text>
          </div>
        </div>
      </div>

      <div v-else class="ops-empty">
        <text class="ops-empty-icon">L</text>
        <text class="ops-empty-txt">未选择会话</text>
      </div>
    </div>

    <!-- 设置弹窗 -->
    <div v-if="showSettings" class="modal-overlay">
      <div class="modal-box">
        <text class="modal-title">连接设置</text>

        <div class="modal-field">
          <text class="field-label">WebSocket 地址</text>
          <div class="field-input" @click="editField('wsUrl')">
            <text class="field-input-txt">{{ wsUrl || 'ws://...' }}</text>
          </div>
        </div>

        <div class="modal-field">
          <text class="field-label">Access Token</text>
          <div class="field-input" @click="editField('wsToken')">
            <text class="field-input-txt">{{ wsToken || '可选' }}</text>
          </div>
        </div>

        <div class="status-row">
          <div :class="['status-indicator', wsConnected ? 'status-connected' : 'status-disconnected']"></div>
          <text class="status-text">{{ wsConnected ? '已连接 · ' + selfNick : '未连接' }}</text>
        </div>

        <div class="modal-btns">
          <div class="modal-btn modal-btn-primary" @click="connectWS">
            <text class="modal-btn-txt">{{ wsConnected ? '重新连接' : '连接' }}</text>
          </div>
          <div class="modal-btn modal-btn-danger" @click="disconnectWS">
            <text class="modal-btn-txt">断开</text>
          </div>
          <div class="modal-btn modal-btn-secondary" @click="showSettings = false">
            <text class="modal-btn-txt">关闭</text>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      ws: null,
      wsTimer: null,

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
      processedMsgIds: {},

      dbInitialized: false,
      loadingHistory: false,
      historyLoaded: false,
      debugMode: false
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

  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
    }, 500);
  },

  beforeDestroy: function () {
    this.disconnectWS();
  },

  methods: {
    loadMoreMessages: function () {
      this.displayCount += 50;
    },

    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) { }
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
            if (this.Fetch.__update) {
              var F = this.Fetch;
              setInterval(function () { F.__update(); }, 16);
            }
          }
          if (M.Datas) {
            this.Dbase = M.Datas;
          } else if (M.Dbase) {
            this.Dbase = M.Dbase;
          }
        }
      } catch (e) {
        console.log('Bridge init error: ' + e.message);
      }

      this.initDatabase();
      this.loadSettings();
      this.loadAllChatsFromDB();
    },

    initDatabase: function () {
      if (!this.Dbase || this.dbInitialized) return;
      try {
        var testRead = this.Dbase.read('ob_db_init');
        if (!testRead) {
          this.Dbase.write('ob_db_init', { initialized: true, version: 1 });
        }
        this.dbInitialized = true;
      } catch (e) {
        console.log('DB init error: ' + e.message);
      }
    },

    // 修复点1：安全的拉取数据库数据到内存，防止被空数组覆盖
    getMessagesArray: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!this.messageStore[key]) {
        var dbMessages = this.loadMessagesFromDB(chatType, chatId);
        this.messageStore[key] = dbMessages || [];
      }
      return this.messageStore[key];
    },

    loadMessagesFromDB: function (chatType, chatId) {
      if (!this.Dbase || !this.dbInitialized) return [];
      try {
        var key = 'ob_msg_' + chatType + '_' + chatId;
        return this.Dbase.read(key) || [];
      } catch (e) {
        return [];
      }
    },

    // 修复点2：将整个完整数组写回数据库，杜绝数据断层
    saveChatMessagesToDB: function (chatType, chatId) {
      if (!this.Dbase || !this.dbInitialized) return;
      try {
        var key = chatType + '_' + chatId;
        var msgs = this.messageStore[key] || [];
        // 限制最大缓存数量，防止DB爆炸
        if (msgs.length > 500) {
          msgs = msgs.slice(-500);
          this.messageStore[key] = msgs;
        }
        this.Dbase.write('ob_msg_' + key, msgs);
      } catch (e) {
        console.log('Save msg DB error: ' + e.message);
      }
    },

    loadAllChatsFromDB: function () {
      if (!this.Dbase || !this.dbInitialized) return;
      try {
        var chatData = this.Dbase.read('ob_chat_list') || [];
        if (chatData.length > 0) {
          this.chatList = chatData;
        }
      } catch (e) {
        console.log('Load chats DB error: ' + e.message);
      }
    },

    saveChatListToDB: function () {
      if (!this.Dbase || !this.dbInitialized) return;
      try {
        this.Dbase.write('ob_chat_list', this.chatList);
      } catch (e) {
        console.log('Save chats DB error: ' + e.message);
      }
    },

    loadSettings: function () {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('ob_ws_config');
        if (saved) {
          if (saved.wsUrl) this.wsUrl = saved.wsUrl;
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.selfId) this.selfId = saved.selfId;
          if (saved.selfNick) this.selfNick = saved.selfNick;
          if (this.wsUrl && this.Fetch && this.Fetch.WebSocket) {
            var self = this;
            setTimeout(function () { self.connectWS(); }, 300);
          }
        }
      } catch (e) { }
    },

    saveSettings: function () {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('ob_ws_config', {
          wsUrl: this.wsUrl,
          wsToken: this.wsToken,
          selfId: this.selfId,
          selfNick: this.selfNick
        });
      } catch (e) { }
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
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: initVal || '' });
        var handler = function (e) {
          $falcon.off('tools_keyboard', handler);
          var val = self.extractKBValue(e.data);
          callback(val);
        };
        $falcon.on('tools_keyboard', handler);
      } catch (e) {
        console.log('Keyboard error: ' + e.message);
      }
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
        if (val !== undefined && val !== null) {
          self[field] = val;
        }
      });
    },

    openInputKB: function () {
      if (!this.currentChat || !this.wsConnected) return;
      var self = this;
      self.callKeyboard('', function (val) {
        var text = (val || '').trim();
        if (text.length > 0) {
          self.doSend(text);
        }
      });
    },

    /* ========== 消息操作 ========== */

    selectMessage: function (m) {
      if (this.selectedMsg &&
        this.selectedMsg.time === m.time &&
        this.selectedMsg.senderId === m.senderId &&
        this.selectedMsg.text === m.text) {
        this.selectedMsg = null;
      } else {
        this.selectedMsg = m;
      }
    },

    isSelectedMsg: function (m) {
      if (!this.selectedMsg) return false;
      return m.time === this.selectedMsg.time &&
        m.senderId === this.selectedMsg.senderId &&
        m.text === this.selectedMsg.text;
    },

    copyMessage: function () {
      if (!this.selectedMsg || !this.selectedMsg.text) { this.selectedMsg = null; return; }
      var text = String(this.selectedMsg.text);
      try {
        var arr = [];
        if (this.Dbase) {
          var r = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(text);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(text);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.Dbase) this.Dbase.write('tools_clipboard_history', arr);
      } catch(e) {}
      this.selectedMsg = null;
    },

    quoteMessage: function () {
      if (!this.selectedMsg || !this.currentChat || !this.wsConnected) return;
      var prefix = '';
      if (this.selectedMsg.msgId) {
        prefix = '[CQ:reply,id=' + this.selectedMsg.msgId + ']';
      }
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) {
          self.doSend(text);
        }
      });
    },

    atUser: function () {
      if (!this.selectedMsg || !this.currentChat || !this.wsConnected) return;
      var prefix = '[CQ:at,qq=' + this.selectedMsg.senderId + '] ';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) {
          self.doSend(text);
        }
      });
    },

    /* ========== WebSocket ========== */

    connectWS: function () {
      if (!this.Fetch || !this.Fetch.WebSocket) return;
      this.disconnectWS();
      var url = this.wsUrl;
      if (!url) return;
      if (this.wsToken) {
        url += (url.indexOf('?') > -1 ? '&' : '?') + 'access_token=' + this.wsToken;
      }
      try {
        this.ws = new this.Fetch.WebSocket(url, [], { verifySSL: false });
        this.wsConnected = false;
        var self = this;
        this.wsTimer = setInterval(function () { self.pollWS(); }, 50);
        this.showSettings = false;
      } catch (e) {
        console.log('WS connect error: ' + e.message);
      }
    },

    disconnectWS: function () {
      if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
      if (this.ws) {
        try { this.ws.close(); } catch (e) { }
        try { this.ws.destroy(); } catch (e) { }
        this.ws = null;
      }
      this.wsConnected = false;
    },

    pollWS: function () {
      if (!this.ws) return;
      try {
        var events = this.ws.poll();
        if (events && events.length > 0) {
          for (var i = 0; i < events.length; i++) {
            this.handleWSEvent(events[i]);
          }
        }
        var st = this.ws.getReadyState();
        if (st === 1 && !this.wsConnected) { this.wsConnected = true; this.onConnected(); }
        else if (st === 3 && this.wsConnected) { this.wsConnected = false; }
      } catch (e) { }
    },

    handleWSEvent: function (evt) {
      if (evt.type === 'message' && evt.data) {
        try { this.onData(JSON.parse(evt.data)); } catch (e) { }
      }
    },

    wsSend: function (obj) {
      if (this.ws && this.wsConnected) {
        try { this.ws.send(JSON.stringify(obj)); } catch (e) { }
      }
    },

    onConnected: function () {
      this.saveSettings();
      this.wsSend({ action: 'get_login_info', echo: 'e_login' });
      this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
      this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
    },

    refreshData: function () {
      if (this.wsConnected) { this.onConnected(); }
      else if (this.wsUrl) { this.connectWS(); }
      else { this.showSettings = true; }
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
      if (relayType === 'connected') return;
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
        
        // 修复点3：直接在存储前保留原始解析出来的图片/文本格式块
        var parts = this.parseMessageParts(rawMsg);
        var isSelf = senderId === String(this.selfId);

        var msgObj = {
          msgId: msgData.message_id ? String(msgData.message_id) : null,
          senderName: senderName,
          senderId: senderId,
          text: textPreview,
          parts: parts, // 保留图片和表情
          time: time,
          isSelf: isSelf
        };

        var msgArray = this.getMessagesArray(chatType, chatId);

        var exists = false;
        for (var i = 0; i < msgArray.length; i++) {
          var ex = msgArray[i];
          if (ex.time === time && ex.senderId === senderId && ex.text === textPreview) { exists = true; break; }
        }

        if (!exists) {
          msgArray.push(msgObj);
          // 确保按时间顺序排列
          msgArray.sort(function(a, b) { return a.time - b.time; });
          this.saveChatMessagesToDB(chatType, chatId);
          var chatName = chatType === 'group' ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
          this.touchChatSilent(chatType, chatId, chatName, textPreview, time, isSelf);
        }

        if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
          this.messages = msgArray;
        }
      } catch (e) {
        console.log('History msg error: ' + e.message);
      }
    },

    touchChatSilent: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var found = -1;
      
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { 
          found = i; 
          break; 
        }
      }
      var isCur = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      if (found >= 0) {
        var chat = this.chatList[found];
        if (lastMsg && !chat.lastMsg) chat.lastMsg = lastMsg;
        if (lastTime && (!chat.lastTime || lastTime > chat.lastTime)) chat.lastTime = lastTime;
        if (name && name !== sid) chat.name = name;
        if (!isSelf && !isCur) chat.unread = (chat.unread || 0) + 1;
      } else {
        var unread = (!isSelf && !isCur) ? 1 : 0;
        this.chatList.push({ 
          id: sid, 
          name: name || sid, 
          type: type, 
          lastMsg: lastMsg || '', 
          lastTime: lastTime || 0, 
          unread: unread 
        });
      }
    },

    handleEcho: function (data) {
      var d = data.data;
      if (!d) return;
      if (data.echo === 'e_login') {
        this.selfId = String(d.user_id || '');
        this.selfNick = d.nickname || this.selfId;
        this.saveSettings();
      } else if (data.echo === 'e_friends' && Array.isArray(d)) {
        this.friendList = d;
      } else if (data.echo === 'e_groups' && Array.isArray(d)) {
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
      var chatId = String(isGroup ? data.group_id : data.user_id);
      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');
      var senderId = String(data.user_id || '');
      var isSelf = senderId === String(this.selfId);
      if (isSelf) return;

      var rawMsg = data.message;
      var textPreview = this.extractText(rawMsg);
      var parts = this.parseMessageParts(rawMsg);
      var time = data.time || Math.floor(Date.now() / 1000);

      var msgObj = {
        msgId: msgId !== undefined && msgId !== null ? String(msgId) : null,
        senderName: senderName,
        senderId: senderId,
        text: textPreview,
        parts: parts, // 保留图片
        time: time,
        isSelf: false
      };

      var msgArray = this.getMessagesArray(chatType, chatId);
      msgArray.push(msgObj);
      this.saveChatMessagesToDB(chatType, chatId);

      var chatName = isGroup ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
      this.touchChat(chatType, chatId, chatName, textPreview, time, false);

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
          .replace(/\[CQ:at,qq=(\d+)[^\]]*\]/g, '@$1')
          .replace(/\[CQ:reply,[^\]]*\]/g, '[回复]')
          .replace(/\[CQ:record,[^\]]*\]/g, '[语音]')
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
          else if (t === 'at') parts.push('@' + (sd.qq || ''));
          else if (t === 'reply') parts.push('[回复]');
          else if (t === 'record') parts.push('[语音]');
          else if (t === 'video') parts.push('[视频]');
          else parts.push('[' + t + ']');
        }
        return parts.join('');
      }
      return String(message || '');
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

    touchChat: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = i; break; }
      }
      if (found >= 0) {
        var chat = this.chatList[found];
        if (lastMsg) chat.lastMsg = lastMsg;
        if (lastTime) chat.lastTime = lastTime;
        if (name && name !== sid) chat.name = name;
        var isCurrentChat = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
        if (!isCurrentChat && !isSelf) chat.unread = (chat.unread || 0) + 1;
        if (found > 0) { this.chatList.splice(found, 1); this.chatList.unshift(chat); }
      } else {
        var unread = 0;
        var isCur = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
        if (!isCur && !isSelf) unread = 1;
        this.chatList.unshift({ id: sid, name: name || sid, type: type, lastMsg: lastMsg || '', lastTime: lastTime || 0, unread: unread });
      }
      this.saveChatListToDB();
    },

    clearUnread: function (type, id) {
      var sid = String(id);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { this.chatList[i].unread = 0; break; }
      }
      this.saveChatListToDB();
    },

    selectChat: function (chat) {
      var sid = String(chat.id);
      var type = chat.type;

      this.selectedMsg = null;
      this.currentChat = { id: sid, name: chat.name, type: type };
      this.displayCount = 50;
      this.clearUnread(type, sid);

      // 通过统一入口获取，保障DB数据已被读取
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

    ensureChatAndOpen: function (type, id, name) {
      var sid = String(id);
      var found = null;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = this.chatList[i]; break; }
      }
      if (!found) {
        found = { id: sid, name: name, type: type, lastMsg: '', lastTime: 0, unread: 0 };
        this.chatList.unshift(found);
        this.saveChatListToDB();
      }
      this.activeTab = 'chats';
      this.selectChat(found);
    },

    doSend: function (text) {
      if (!this.currentChat || !this.wsConnected || !text) return;
      var type = this.currentChat.type;
      var id = this.currentChat.id;
      var numId = parseInt(id, 10) || 0;
      var payload = {};
      if (type === 'group') {
        payload = { action: 'send_group_msg', params: { group_id: numId, message: text }, echo: 'send_' + (++this.echoCounter) };
      } else {
        payload = { action: 'send_private_msg', params: { user_id: numId, message: text }, echo: 'send_' + (++this.echoCounter) };
      }
      this.wsSend(payload);

      var time = Math.floor(Date.now() / 1000);
      var textPreview = this.extractText(text);
      var parts = this.parseMessageParts(text);

      var msgObj = {
        msgId: null,
        senderName: this.selfNick || this.selfId || 'Me',
        senderId: String(this.selfId),
        text: textPreview,
        parts: parts,
        time: time,
        isSelf: true
      };

      var msgArray = this.getMessagesArray(type, id);
      msgArray.push(msgObj);
      this.saveChatMessagesToDB(type, id);

      this.messages = msgArray; // 更新试图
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
        } catch (e) { }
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
    
    // 修复点4：放开对图片拓展名的强校验，只要标有 type === 'image' 即信任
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
            var u = sd.url || sd.file || '';
            if (u) arr.push({ type: 'image', src: u });
            else arr.push({ type: 'text', text: '[图片]' });
          } else {
            var label = '';
            if (t === 'face') label = '[表情]';
            else if (t === 'record') label = '[语音]';
            else if (t === 'video') label = '[视频]';
            else label = '[' + t + ']';
            arr.push({ type: 'text', text: label });
          }
        }
        return arr;
      }
      var s = String(message || '');
      return this.parseTextParts(s);
    },
    
    // 修复点5：取消对提取出的 CQ码图片URL 进行严格扩展名过滤，直接放行
    parseTextParts: function(s) {
      var parts = [];
      // 容忍没有后缀的图片URL链接 (如 http://c2cpicdw.qpic.cn/...)
      var reCQImg = /\[CQ:image,[^\]]*url=([^\]\s,]+)[^\]]*\]/g;
      var last = 0;
      var m;
      while ((m = reCQImg.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          var mid = s.slice(last, idx);
          var p2 = this.splitUrls(mid);
          for (var k = 0; k < p2.length; k++) parts.push(p2[k]);
        }
        var u = m[1];
        u = u.replace(/&/g, '&'); // 如果有转义符进行还原
        parts.push({ type: 'image', src: u }); // 这里直接插入图片格式，不再校验 isImageUrl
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
    
    getMsgParts: function(m) {
      // 如果该消息自带提取好保留下来的 parts (新消息都会走这里)，直接使用
      if (m && Array.isArray(m.parts) && m.parts.length > 0) return m.parts;
      // 兼容旧数据库只存了纯文本格式的数据
      return this.parseMessageParts(m ? m.text : '');
    },

    isOnlyImage: function(m) {
      var parts = this.getMsgParts(m);
      // 只有当消息解析出来正好只有 1 段，且类型是 image 时，才认定为纯图片
      if (!parts || parts.length !== 1) return false;
      return parts[0].type === 'image';
    }
  }
};
</script>

<style scoped>
.app {
  flex: 1;
  height: 260px;
  background-color: #f5f5f7;
  flex-direction: row;
}

/* ========== 侧边栏 ========== */
.sidebar {
  width: 240px;
  height: 260px;
  background-color: #ffffff;
  flex-direction: column;
  border-right-width: 1px;
  border-right-color: #e5e5e7;
}

.side-header {
  height: 50px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 12px;
  border-bottom-width: 1px;
  border-bottom-color: #e5e5e7;
  flex-shrink: 0;
  background-color: #fafafa;
}

.user-row {
  flex-direction: row;
  align-items: center;
  flex: 1;
}

.avatar-wrap {
  width: 32px;
  height: 32px;
  margin-right: 10px;
  position: relative;
}

.avatar-img-s {
  width: 32px;
  height: 32px;
  border-radius: 16px;
}

.avatar-small {
  width: 32px;
  height: 32px;
  border-radius: 16px;
  background-color: #007aff;
  justify-content: center;
  align-items: center;
}

.av-char {
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 5px;
  position: absolute;
  bottom: 0px;
  right: 0px;
  border-width: 2px;
  border-color: #ffffff;
}

.status-online { background-color: #34c759; }
.status-offline { background-color: #ff3b30; }

.nick-text {
  color: #1d1d1f;
  font-size: 15px;
  font-weight: 600;
  width: 100px;
  lines: 1;
  text-overflow: ellipsis;
}

.hdr-btns { flex-direction: row; }

.hdr-btn {
  width: 32px;
  height: 32px;
  border-radius: 16px;
  background-color: #f5f5f7;
  justify-content: center;
  align-items: center;
  margin-left: 6px;
}

.hdr-btn-t {
  color: #007aff;
  font-size: 16px;
  font-weight: 500;
}

.tabs {
  height: 40px;
  flex-direction: row;
  border-bottom-width: 1px;
  border-bottom-color: #e5e5e7;
  flex-shrink: 0;
  background-color: #fafafa;
}

.tab-item {
  flex: 1;
  justify-content: center;
  align-items: center;
  border-bottom-width: 2px;
  border-bottom-color: transparent;
}

.tab-active {
  border-bottom-color: #007aff;
  background-color: #ffffff;
}

.tab-txt {
  color: #8e8e93;
  font-size: 14px;
  font-weight: 500;
}

.tab-txt-active {
  color: #007aff;
  font-weight: 600;
}

.contact-scroller {
  flex: 1;
  background-color: #ffffff;
}

.c-item {
  flex-direction: row;
  align-items: center;
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 12px;
  padding-right: 12px;
  border-bottom-width: 1px;
  border-bottom-color: #f5f5f7;
}

.c-active { background-color: #e5f3ff; }

.c-av-wrap {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  margin-right: 12px;
  flex-shrink: 0;
  overflow: hidden;
}

.c-av-img {
  width: 40px;
  height: 40px;
  border-radius: 20px;
}

.c-body {
  flex: 1;
  justify-content: center;
}

.c-row1 {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.c-name {
  color: #1d1d1f;
  font-size: 15px;
  font-weight: 500;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.c-time {
  color: #8e8e93;
  font-size: 12px;
}

.c-preview {
  color: #8e8e93;
  font-size: 13px;
  lines: 1;
  text-overflow: ellipsis;
}

.badge {
  background-color: #ff3b30;
  border-radius: 10px;
  padding-left: 6px;
  padding-right: 6px;
  height: 20px;
  justify-content: center;
  align-items: center;
  margin-left: 6px;
  min-width: 20px;
}

.badge-t {
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
}

.empty-hint {
  justify-content: center;
  align-items: center;
  padding-top: 40px;
}

.empty-t {
  color: #8e8e93;
  font-size: 14px;
}

/* ========== 聊天区 ========== */
.chat-zone {
  flex: 1;
  height: 260px;
  flex-direction: column;
  background-color: #f5f5f7;
}

.chat-main {
  flex: 1;
  flex-direction: column;
  position: relative;
}

.msg-scroll {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 16px;
  padding-right: 16px;
}

.load-more-wrap {
  justify-content: center;
  align-items: center;
  padding-top: 6px;
  padding-bottom: 12px;
}

.load-more-btn {
  background-color: #ffffff;
  border-width: 1px;
  border-color: #e5e5e7;
  border-radius: 16px;
  padding-left: 16px;
  padding-right: 16px;
  height: 32px;
  justify-content: center;
  align-items: center;
}

.load-more-txt {
  color: #007aff;
  font-size: 13px;
  font-weight: 500;
}

.msg-wrapper {
  flex-direction: row;
  margin-bottom: 12px;
}

.msg-self {
  justify-content: flex-end;
  align-items: flex-start;
}

.msg-other {
  align-items: flex-start;
}

.msg-av-wrap {
  width: 32px;
  height: 32px;
  border-radius: 16px;
  margin-top: 4px;
  flex-shrink: 0;
  overflow: hidden;
}

.msg-av-img {
  width: 32px;
  height: 32px;
  border-radius: 16px;
}

.msg-content {
  margin-left: 8px;
  margin-right: 8px;
  max-width: 260px;
}

.msg-content-self {
  align-items: flex-end;
}

.msg-content-other {
  align-items: flex-start;
}

.msg-sender {
  color: #8e8e93;
  font-size: 12px;
  margin-bottom: 4px;
}

.msg-bubble {
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 12px;
  padding-right: 12px;
  /* 删除了这里的 border-radius: 18px; 避免引擎冲突 */
  border-width: 2px;
  border-color: transparent;
}

.bubble-other {
  background-color: #ffffff;
  /* 别人发的消息：左上直角，其余圆角 */
  border-top-left-radius: 0px;    
  border-top-right-radius: 18px;
  border-bottom-right-radius: 18px;
  border-bottom-left-radius: 18px;
}

.bubble-self {
  background-color: #007aff;
  /* 自己发的消息：右上直角，其余圆角 */
  border-top-left-radius: 18px;
  border-top-right-radius: 0px;
  border-bottom-right-radius: 18px;
  border-bottom-left-radius: 18px;
}
.bubble-selected {
  border-color: #ff9500;
}
/* 纯图片消息去除背景色和内边距 */
.bubble-image-only {
  background-color: transparent;
  border-width: 0px;
  padding-top: 0px;
  padding-bottom: 0px;
  padding-left: 0px;
  padding-right: 0px;
}

.msg-text {
  font-size: 15px;
  line-height: 20px;
}

.msg-text-other {
  color: #1d1d1f;
}

.msg-text-self {
  color: #ffffff;
}

.msg-image {
  max-width: 240px;
  max-height: 200px;
  border-radius: 8px;
  margin-top: 6px;
}

.msg-time {
  color: #8e8e93;
  font-size: 11px;
  margin-top: 4px;
}

.chat-empty {
  flex: 1;
  justify-content: center;
  align-items: center;
  background-color: #f5f5f7;
}

.empty-logo {
  font-size: 48px;
  margin-bottom: 12px;
}

.empty-title {
  color: #1d1d1f;
  font-size: 24px;
  font-weight: 700;
  margin-bottom: 8px;
}

.empty-desc {
  color: #8e8e93;
  font-size: 14px;
  margin-bottom: 20px;
}

.empty-action {
  padding-left: 24px;
  padding-right: 24px;
  height: 36px;
  background-color: #007aff;
  border-radius: 18px;
  justify-content: center;
  align-items: center;
}

.empty-action-txt {
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
}

/* ========== 右侧操作栏 ========== */
.ops-panel {
  width: 280px;
  height: 260px;
  background-color: #ffffff;
  flex-direction: column;
  border-left-width: 1px;
  border-left-color: #e5e5e7;
}

.ops-content {
  flex: 1;
  flex-direction: column;
}

.ops-info {
  flex-direction: row;
  align-items: center;
  padding-top: 16px;
  padding-bottom: 16px;
  padding-left: 16px;
  padding-right: 16px;
}

.ops-av {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  margin-right: 12px;
  flex-shrink: 0;
}

.ops-info-text {
  flex: 1;
  flex-direction: column;
  justify-content: center;
}

.ops-name {
  color: #1d1d1f;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 3px;
  lines: 1;
  text-overflow: ellipsis;
}

.ops-sub {
  color: #8e8e93;
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}

.ops-divider {
  height: 1px;
  background-color: #e5e5e7;
  margin-left: 16px;
  margin-right: 16px;
}

.ops-default {
  flex: 1;
  justify-content: center;
  align-items: center;
  padding-left: 16px;
  padding-right: 16px;
}

.ops-send-btn {
  width: 200px;
  height: 40px;
  background-color: #f0f0f2;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}

.ops-send-txt {
  color: #007aff;
  font-size: 16px;
  font-weight: 600;
}

.ops-selected {
  flex: 1;
  flex-direction: column;
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 12px;
}

.ops-sel-info {
  margin-bottom: 12px;
}

.ops-sel-name {
  color: #1d1d1f;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 4px;
}

.ops-sel-preview {
  color: #8e8e93;
  font-size: 13px;
  lines: 2;
  text-overflow: ellipsis;
}

.ops-sel-btns {
  flex-direction: row;
  margin-bottom: 12px;
}

.ops-action-btn {
  flex: 1;
  height: 36px;
  background-color: #f0f0f2;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  margin-right: 8px;
}

.ops-action-txt {
  color: #007aff;
  font-size: 14px;
  font-weight: 600;
}

.ops-cancel-row {
  height: 32px;
  justify-content: center;
  align-items: center;
}

.ops-cancel-txt {
  color: #8e8e93;
  font-size: 13px;
}

.ops-empty {
  flex: 1;
  justify-content: center;
  align-items: center;
}

.ops-empty-icon {
  font-size: 32px;
  margin-bottom: 8px;
}

.ops-empty-txt {
  color: #8e8e93;
  font-size: 14px;
}

/* ========== 设置弹窗 ========== */
.modal-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 640px;
  height: 260px;
  background-color: #000000;
  justify-content: center;
  align-items: center;
  z-index: 999;
}

.modal-box {
  width: 480px;
  background-color: #ffffff;
  border-radius: 16px;
  padding-top: 20px;
  padding-bottom: 20px;
  padding-left: 24px;
  padding-right: 24px;
}

.modal-title {
  color: #1d1d1f;
  font-size: 20px;
  font-weight: 700;
  margin-bottom: 16px;
}

.modal-field {
  margin-bottom: 12px;
}

.field-label {
  color: #8e8e93;
  font-size: 13px;
  margin-bottom: 6px;
  font-weight: 500;
}

.field-input {
  height: 36px;
  background-color: #f5f5f7;
  border-radius: 8px;
  justify-content: center;
  padding-left: 12px;
  padding-right: 12px;
}

.field-input-txt {
  color: #1d1d1f;
  font-size: 14px;
}

.status-row {
  flex-direction: row;
  align-items: center;
  margin-top: 12px;
  margin-bottom: 16px;
  padding-top: 12px;
  padding-bottom: 12px;
  background-color: #f5f5f7;
  border-radius: 8px;
  padding-left: 12px;
}

.status-indicator {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-right: 8px;
}

.status-connected { background-color: #34c759; }
.status-disconnected { background-color: #ff3b30; }

.status-text {
  color: #1d1d1f;
  font-size: 14px;
  font-weight: 500;
}

.modal-btns {
  flex-direction: row;
  margin-top: 16px;
}

.modal-btn {
  flex: 1;
  height: 40px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  margin-right: 8px;
}

.modal-btn-primary { background-color: #007aff; }
.modal-btn-danger { background-color: #ff3b30; }

.modal-btn-secondary {
  background-color: #8e8e93;
  margin-right: 0;
}

.modal-btn-txt {
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
}

.msg-image {
  /* 必须指定明确的宽和高，否则引擎无法渲染出占位空间 */
  width: 160px;       
  height: 160px;      
  
  border-radius: 8px;
  margin-top: 6px;
  margin-bottom: 6px;
  
  /* 建议加个底色，在图片加载出来之前有个良好的占位效果 */
  background-color: #e5e5e7; 
}
</style>
