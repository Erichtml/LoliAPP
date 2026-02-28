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
            <div :class="['dot', wsConnected ? 'dot-on' : 'dot-off']"></div>
          </div>
          <text class="nick-text">{{ selfNick || '未连接' }}</text>
        </div>
        <div class="hdr-btns">
          <div class="hdr-btn" @click="showSettings = true"><text class="hdr-btn-t">[设]</text></div>
          <div class="hdr-btn" @click="refreshData"><text class="hdr-btn-t">[刷]</text></div>
        </div>
      </div>

      <div class="tabs">
        <div :class="['tab-item', activeTab === 'chats' ? 'tab-active' : '']" @click="activeTab = 'chats'">
          <text :class="['tab-txt', activeTab === 'chats' ? 'tab-txt-a' : '']">会话</text>
        </div>
        <div :class="['tab-item', activeTab === 'groups' ? 'tab-active' : '']" @click="activeTab = 'groups'">
          <text :class="['tab-txt', activeTab === 'groups' ? 'tab-txt-a' : '']">群</text>
        </div>
        <div :class="['tab-item', activeTab === 'contacts' ? 'tab-active' : '']" @click="activeTab = 'contacts'">
          <text :class="['tab-txt', activeTab === 'contacts' ? 'tab-txt-a' : '']">友</text>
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
            <text class="empty-t">暂无会话</text>
          </div>
        </div>

        <div v-if="activeTab === 'groups'">
          <div v-for="(g, i) in groupList" :key="'g'+i" class="c-item" @click="openGroup(g)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="'https://p.qlogo.cn/gh/' + g.group_id + '/' + g.group_id + '/640/'"></image>
            </div>
            <div class="c-body">
              <text class="c-name">{{ g.group_name || g.group_id }}</text>
              <text class="c-preview">{{ g.member_count ? g.member_count + '人' : '' }} ID:{{ g.group_id }}</text>
            </div>
          </div>
          <div v-if="groupList.length === 0" class="empty-hint">
            <text class="empty-t">暂无群聊</text>
          </div>
        </div>

        <div v-if="activeTab === 'contacts'">
          <div v-for="(f, i) in friendList" :key="'f'+i" class="c-item" @click="openFriend(f)">
            <div class="c-av-wrap">
              <image class="c-av-img" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + f.user_id + '&s=640'"></image>
            </div>
            <div class="c-body">
              <text class="c-name">{{ f.remark || f.nickname || f.user_id }}</text>
              <text class="c-preview">ID:{{ f.user_id }}</text>
            </div>
          </div>
          <div v-if="friendList.length === 0" class="empty-hint">
            <text class="empty-t">暂无好友</text>
          </div>
        </div>
      </scroller>
    </div>

    <!-- 聊天区 -->
    <div class="chat-zone">
      <div v-if="currentChat" class="chat-main">
        <div class="chat-hdr">
          <div class="chat-hdr-left">
            <image class="chat-hdr-av" :src="getAvatarUrl(currentChat.type, currentChat.id)"></image>
            <text class="chat-hdr-name">{{ currentChat.name }}</text>
          </div>
          <text class="chat-hdr-sub">{{ currentChat.type === 'group' ? '群聊' : '私聊' }} {{ currentChat.id }}</text>
        </div>

        <div class="msg-area">
          <scroller class="msg-scroll" ref="msgScroller">
            <div v-for="(m, i) in messages" :key="'m'+i"
                 :class="['mw', m.isSelf ? 'mw-self' : 'mw-other']">
              <div class="m-av-wrap" v-if="!m.isSelf">
                <image class="m-av-img" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + m.senderId + '&s=640'"></image>
              </div>
              <div :class="['m-body', m.isSelf ? 'm-body-self' : '']">
                <text class="m-nick" v-if="!m.isSelf && currentChat.type === 'group'">{{ m.senderName }}</text>
                <div :class="['m-bubble', m.isSelf ? 'mb-self' : 'mb-other']">
                  <text class="m-text">{{ m.text }}</text>
                </div>
                <text :class="['m-time', m.isSelf ? 'm-time-self' : '']">{{ fmtTime(m.time) }}</text>
              </div>
              <div class="m-av-wrap" v-if="m.isSelf">
                <image class="m-av-img" :src="selfId ? 'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=640' : ''"></image>
              </div>
            </div>
            <div v-if="messages.length === 0" class="empty-hint" style="margin-top:60px;">
              <text class="empty-t">暂无消息</text>
            </div>
            <text ref="msgBottomAnchor" style="height: 1px; font-size: 1px; line-height: 1px;"> </text>
          </scroller>

          <!-- 右下角发送按钮 -->
          <div class="fab-btn" @click="openInputKB">
            <text class="fab-txt">发</text>
          </div>
        </div>
      </div>

      <div v-else class="chat-empty">
        <text class="empty-big">OneBot IM</text>
        <text class="empty-t">{{ wsConnected ? '请选择一个会话' : '请先连接WebSocket' }}</text>
        <div class="empty-btn" @click="showSettings = true" v-if="!wsConnected">
          <text class="empty-btn-t">打开设置</text>
        </div>
      </div>
    </div>

    <!-- 设置弹窗 -->
    <div v-if="showSettings" class="overlay">
      <div class="overlay-box">
        <text class="ov-title">连接设置</text>

        <div class="ov-field">
          <text class="ov-label">WebSocket 地址</text>
          <div class="ov-input" @click="editField('wsUrl')">
            <text class="ov-input-t">{{ wsUrl || '点击输入 ws://...' }}</text>
          </div>
        </div>

        <div class="ov-field">
          <text class="ov-label">Access Token (可选)</text>
          <div class="ov-input" @click="editField('wsToken')">
            <text class="ov-input-t">{{ wsToken || '点击输入' }}</text>
          </div>
        </div>

        <div class="ov-field">
          <text class="ov-label">状态: {{ wsConnected ? '已连接 - ' + selfNick : '未连接' }}</text>
        </div>

        <div class="ov-btns">
          <div class="ov-btn ov-btn-ok" @click="connectWS">
            <text class="ov-btn-t">{{ wsConnected ? '重连' : '连接' }}</text>
          </div>
          <div class="ov-btn ov-btn-warn" @click="disconnectWS">
            <text class="ov-btn-t">断开</text>
          </div>
          <div class="ov-btn ov-btn-cancel" @click="showSettings = false">
            <text class="ov-btn-t">关闭</text>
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

      chatList: [],
      groupList: [],
      friendList: [],

      messageStore: {},
      messages: [],

      echoCounter: 0,
      processedMsgIds: {}
    };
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

      // 从本地数据库读取保存的配置
      this.loadSettings();
    },

    // ========== 本地存储 ==========
    loadSettings: function () {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('ob_ws_config');
        if (saved) {
          if (saved.wsUrl) this.wsUrl = saved.wsUrl;
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.selfId) this.selfId = saved.selfId;
          if (saved.selfNick) this.selfNick = saved.selfNick;

          // 自动连接
          if (this.wsUrl && this.Fetch && this.Fetch.WebSocket) {
            var self = this;
            setTimeout(function () {
              self.connectWS();
            }, 300);
          }
        }
      } catch (e) {
        console.log('Load settings error: ' + e.message);
      }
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
      } catch (e) {
        console.log('Save settings error: ' + e.message);
      }
    },

    getAvatarUrl: function (type, id) {
      if (type === 'group') {
        return 'https://p.qlogo.cn/gh/' + id + '/' + id + '/640/';
      }
      return 'https://q1.qlogo.cn/g?b=qq&nk=' + id + '&s=640';
    },

    isCurrent: function (c) {
      if (!this.currentChat) return false;
      return String(this.currentChat.id) === String(c.id) && this.currentChat.type === c.type;
    },

    // ========== 键盘 ==========
    callKeyboard: function (initVal, callback) {
      var self = this;
      try {
        $falcon.navTo('tools/keyboard', { data: initVal || '' });
        var handler = function (e) {
          $falcon.off('tools/keyboard', handler);
          var val = self.extractKBValue(e.data);
          callback(val);
        };
        $falcon.on('tools/keyboard', handler);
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

    // ========== WebSocket ==========
    connectWS: function () {
      if (!this.Fetch || !this.Fetch.WebSocket) {
        console.log('WebSocket not supported');
        return;
      }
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
        this.wsTimer = setInterval(function () {
          self.pollWS();
        }, 50);
        this.showSettings = false;
      } catch (e) {
        console.log('WS connect error: ' + e.message);
      }
    },

    disconnectWS: function () {
      if (this.wsTimer) {
        clearInterval(this.wsTimer);
        this.wsTimer = null;
      }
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
        if (st === 1 && !this.wsConnected) {
          this.wsConnected = true;
          this.onConnected();
        } else if (st === 3 && this.wsConnected) {
          this.wsConnected = false;
        }
      } catch (e) {
        console.log('Poll error: ' + e.message);
      }
    },

    handleWSEvent: function (evt) {
      if (evt.type === 'message' && evt.data) {
        try {
          var data = JSON.parse(evt.data);
          this.onData(data);
        } catch (e) {
          console.log('JSON parse error');
        }
      }
    },

    wsSend: function (obj) {
      if (this.ws && this.wsConnected) {
        try {
          this.ws.send(JSON.stringify(obj));
        } catch (e) {
          console.log('WS send error: ' + e.message);
        }
      }
    },

    onConnected: function () {
      this.saveSettings();
      this.wsSend({ action: 'get_login_info', echo: 'e_login' });
      this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
      this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
    },

    refreshData: function () {
      if (this.wsConnected) {
        this.onConnected();
      } else {
        if (this.wsUrl) this.connectWS();
        else this.showSettings = true;
      }
    },

    // ========== 数据处理 ==========
    onData: function (data) {
      if (!data) return;
      if (data.post_type === 'meta_event') {
        if (data.meta_event_type === 'lifecycle' && data.self_id) {
          this.selfId = String(data.self_id);
          this.saveSettings();
        }
        return;
      }
      if (data.echo) {
        this.handleEcho(data);
        return;
      }
      if (data.post_type === 'message') {
        this.handleIncomingMsg(data);
        return;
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
      // send echo 响应不需要特殊处理
    },

    handleIncomingMsg: function (data) {
      // 去重：用 message_id 防止重复
      var msgId = data.message_id;
      if (msgId !== undefined && msgId !== null) {
        var idKey = String(msgId);
        if (this.processedMsgIds[idKey]) {
          return; // 跳过已处理的消息
        }
        this.processedMsgIds[idKey] = true;

        // 清理旧的id记录防止内存泄漏（保留最近1000条）
        var keys = Object.keys(this.processedMsgIds);
        if (keys.length > 1000) {
          for (var k = 0; k < keys.length - 500; k++) {
            delete this.processedMsgIds[keys[k]];
          }
        }
      }

      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';
      var chatId = String(isGroup ? data.group_id : data.user_id);

      var senderName = '';
      if (data.sender) {
        senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');
      }
      var senderId = String(data.user_id || '');
      var isSelf = senderId === String(this.selfId);

      // 如果是自己发的消息（echo回来的），跳过
      // 因为我们在 doSend 中已经本地添加过了
      if (isSelf) {
        return;
      }

      var text = this.extractText(data.message);
      var time = data.time || Math.floor(Date.now() / 1000);

      var msgObj = {
        senderName: senderName,
        senderId: senderId,
        text: text,
        time: time,
        isSelf: false
      };

      var key = chatType + '_' + chatId;

      if (!this.messageStore[key]) {
        this.messageStore[key] = [];
      }

      this.messageStore[key].push(msgObj);

      var chatName = '';
      if (isGroup) {
        chatName = this.findGroupName(chatId);
      } else {
        chatName = senderName || this.findFriendName(chatId) || chatId;
      }

      this.touchChat(chatType, chatId, chatName, text, time, false);

      if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
        // messages 和 messageStore[key] 是同一个引用
        // push 已经在上面做过了，Vue 2 的数组变异检测会触发更新
        // 但需要确保引用一致
        if (this.messages !== this.messageStore[key]) {
          this.messages = this.messageStore[key];
        }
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
        if (String(this.groupList[i].group_id) === s) {
          return this.groupList[i].group_name || ('群' + s);
        }
      }
      return '群' + s;
    },

    findFriendName: function (uid) {
      var s = String(uid);
      for (var i = 0; i < this.friendList.length; i++) {
        if (String(this.friendList[i].user_id) === s) {
          return this.friendList[i].remark || this.friendList[i].nickname || s;
        }
      }
      return '';
    },

    // ========== 会话管理 ==========
    touchChat: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) {
          found = i;
          break;
        }
      }

      if (found >= 0) {
        var chat = this.chatList[found];
        if (lastMsg) chat.lastMsg = lastMsg;
        if (lastTime) chat.lastTime = lastTime;
        if (name && name !== sid) chat.name = name;

        var isCurrentChat = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
        if (!isCurrentChat && !isSelf) {
          chat.unread = (chat.unread || 0) + 1;
        }

        if (found > 0) {
          this.chatList.splice(found, 1);
          this.chatList.unshift(chat);
        }
      } else {
        var unread = 0;
        var isCurrentChat2 = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
        if (!isCurrentChat2 && !isSelf) {
          unread = 1;
        }
        this.chatList.unshift({
          id: sid,
          name: name || sid,
          type: type,
          lastMsg: lastMsg || '',
          lastTime: lastTime || 0,
          unread: unread
        });
      }
    },

    clearUnread: function (type, id) {
      var sid = String(id);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) {
          this.chatList[i].unread = 0;
          break;
        }
      }
    },

    // ========== 选择会话 ==========
    selectChat: function (chat) {
      var sid = String(chat.id);
      var type = chat.type;

      this.currentChat = {
        id: sid,
        name: chat.name,
        type: type
      };

      this.clearUnread(type, sid);

      var key = type + '_' + sid;
      if (!this.messageStore[key]) {
        this.messageStore[key] = [];
      }
      this.messages = this.messageStore[key];

      var self = this;
      setTimeout(function () {
        self.scrollToBottom();
      }, 100);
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
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) {
          found = this.chatList[i];
          break;
        }
      }
      if (!found) {
        found = { id: sid, name: name, type: type, lastMsg: '', lastTime: 0, unread: 0 };
        this.chatList.unshift(found);
      }
      this.activeTab = 'chats';
      this.selectChat(found);
    },

    // ========== 发送 ==========
    doSend: function (text) {
      if (!this.currentChat || !this.wsConnected || !text) return;

      var type = this.currentChat.type;
      var id = this.currentChat.id;
      var numId = parseInt(id, 10) || 0;

      var payload = {};
      if (type === 'group') {
        payload = {
          action: 'send_group_msg',
          params: { group_id: numId, message: text },
          echo: 'send_' + (++this.echoCounter)
        };
      } else {
        payload = {
          action: 'send_private_msg',
          params: { user_id: numId, message: text },
          echo: 'send_' + (++this.echoCounter)
        };
      }
      this.wsSend(payload);

      var time = Math.floor(Date.now() / 1000);
      var msgObj = {
        senderName: this.selfNick || this.selfId || 'Me',
        senderId: String(this.selfId),
        text: text,
        time: time,
        isSelf: true
      };

      var key = type + '_' + String(id);
      if (!this.messageStore[key]) {
        this.messageStore[key] = [];
      }

      if (this.messages !== this.messageStore[key]) {
        this.messages = this.messageStore[key];
      }

      this.messages.push(msgObj);

      this.touchChat(type, id, this.currentChat.name, text, time, true);
      this.clearUnread(type, id);

      this.scrollToBottom();
    },

    // ========== 滚动到底部 ==========
    scrollToBottom: function () {
      var self = this;
      if (!self.currentChat) return;
      if (!self.messages || self.messages.length === 0) return;
      var run = function () {
        try {
          var anchor = self.$refs.msgBottomAnchor;

          self.$page.$dom.scrollToElement(anchor, { offset: 0 });
        } catch (e) {
          console.log('Scroll error: ' + e.message);
        }
      };

      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () {
          setTimeout(run, 50);
        });
      } else {
        setTimeout(run, 50);
      }
    },

    // ========== 工具 ==========
    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var h = d.getHours();
      var m = d.getMinutes();
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }
  }
};
</script>

<style scoped>
.app {
  width: 960px;
  height: 266px;
  background-color: #111827;
  flex-direction: row;
  position: relative;
}

.sidebar {
  width: 220px;
  height: 266px;
  background-color: #1e293b;
  flex-direction: column;
  border-right-width: 1px;
  border-right-color: #334155;
}

.side-header {
  height: 38px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 8px;
  padding-right: 6px;
  border-bottom-width: 1px;
  border-bottom-color: #334155;
  flex-shrink: 0;
}

.user-row {
  flex-direction: row;
  align-items: center;
}

.avatar-wrap {
  width: 26px;
  height: 26px;
  margin-right: 6px;
  position: relative;
}

.avatar-img-s {
  width: 26px;
  height: 26px;
  border-radius: 13px;
}

.avatar-small {
  width: 26px;
  height: 26px;
  border-radius: 13px;
  background-color: #3b82f6;
  justify-content: center;
  align-items: center;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
  position: absolute;
  bottom: 0;
  right: 0;
}
.dot-on { background-color: #22c55e; }
.dot-off { background-color: #ef4444; }

.nick-text {
  color: #e2e8f0;
  font-size: 12px;
  width: 80px;
  lines: 1;
  text-overflow: ellipsis;
}

.av-char {
  color: #fff;
  font-size: 12px;
  font-weight: bold;
}

.hdr-btns {
  flex-direction: row;
}

.hdr-btn {
  width: 26px;
  height: 24px;
  border-radius: 4px;
  background-color: #334155;
  justify-content: center;
  align-items: center;
  margin-left: 3px;
}

.hdr-btn-t {
  color: #94a3b8;
  font-size: 10px;
}

.tabs {
  height: 28px;
  flex-direction: row;
  border-bottom-width: 1px;
  border-bottom-color: #334155;
  flex-shrink: 0;
}

.tab-item {
  flex: 1;
  justify-content: center;
  align-items: center;
  border-bottom-width: 2px;
  border-bottom-color: transparent;
}
.tab-active {
  border-bottom-color: #3b82f6;
}

.tab-txt {
  color: #64748b;
  font-size: 12px;
}
.tab-txt-a {
  color: #e2e8f0;
}

.contact-scroller {
  flex: 1;
  width: 220px;
}

.c-item {
  flex-direction: row;
  align-items: center;
  padding-top: 5px;
  padding-bottom: 5px;
  padding-left: 8px;
  padding-right: 6px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.04);
}
.c-active {
  background-color: rgba(59,130,246,0.15);
}

.c-av-wrap {
  width: 30px;
  height: 30px;
  border-radius: 15px;
  margin-right: 8px;
  flex-shrink: 0;
  overflow: hidden;
}

.c-av-img {
  width: 30px;
  height: 30px;
  border-radius: 15px;
}

.c-body {
  flex: 1;
  justify-content: center;
}

.c-row1 {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
}

.c-name {
  color: #e2e8f0;
  font-size: 12px;
  width: 100px;
  lines: 1;
  text-overflow: ellipsis;
}

.c-time {
  color: #64748b;
  font-size: 9px;
}

.c-preview {
  color: #64748b;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  margin-top: 1px;
  width: 130px;
}

.badge {
  background-color: #ef4444;
  border-radius: 8px;
  padding-left: 4px;
  padding-right: 4px;
  height: 14px;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
}

.badge-t {
  color: #fff;
  font-size: 9px;
  font-weight: bold;
}

.empty-hint {
  justify-content: center;
  align-items: center;
  padding-top: 20px;
}

.empty-t {
  color: #475569;
  font-size: 12px;
}

/* ====== 聊天区 ====== */
.chat-zone {
  flex: 1;
  height: 266px;
  flex-direction: column;
  background-color: #111827;
}

.chat-main {
  flex: 1;
  flex-direction: column;
}

.chat-hdr {
  height: 32px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 10px;
  padding-right: 14px;
  border-bottom-width: 1px;
  border-bottom-color: #334155;
  flex-shrink: 0;
}

.chat-hdr-left {
  flex-direction: row;
  align-items: center;
}

.chat-hdr-av {
  width: 22px;
  height: 22px;
  border-radius: 11px;
  margin-right: 8px;
}

.chat-hdr-name {
  color: #e2e8f0;
  font-size: 13px;
  font-weight: bold;
}

.chat-hdr-sub {
  color: #64748b;
  font-size: 10px;
}

/* 消息区域容器，包含 scroller 和 fab */
.msg-area {
  flex: 1;
  position: relative;
}

.msg-scroll {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 740px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 10px;
  padding-right: 10px;
}

/* 消息行 */
.mw {
  flex-direction: row;
  margin-bottom: 8px;
  width: 700px;
}
.mw-self {
  justify-content: flex-end;
  align-items: flex-start;
}
.mw-other {
  align-items: flex-start;
}

.m-av-wrap {
  width: 26px;
  height: 26px;
  border-radius: 13px;
  margin-top: 2px;
  flex-shrink: 0;
  overflow: hidden;
}

.m-av-img {
  width: 26px;
  height: 26px;
  border-radius: 13px;
}

.m-body {
  margin-left: 6px;
  margin-right: 6px;
  max-width: 500px;
}

.m-body-self {
  align-items: flex-end;
}

.m-nick {
  color: #3b82f6;
  font-size: 10px;
  margin-bottom: 1px;
}

.m-bubble {
  padding-top: 5px;
  padding-bottom: 5px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 8px;
  border-width: 1px;
}

.mb-other {
  background-color: #1e293b;
  border-color: #334155;
  border-top-left-radius: 2px;
}

.mb-self {
  background-color: #1e3a5f;
  border-color: #2563eb;
  border-top-right-radius: 2px;
}

.m-text {
  color: #e2e8f0;
  font-size: 12px;
  line-height: 18px;
}

.m-time {
  color: #475569;
  font-size: 9px;
  margin-top: 2px;
}

.m-time-self {
  text-align: right;
}

/* 右下角圆形发送按钮 */
.fab-btn {
  position: absolute;
  bottom: 8px;
  right: 12px;
  width: 36px;
  height: 36px;
  border-radius: 18px;
  background-color: #3b82f6;
  justify-content: center;
  align-items: center;
  z-index: 10;
}

.fab-txt {
  color: #fff;
  font-size: 15px;
  font-weight: bold;
}

/* 空状态 */
.chat-empty {
  flex: 1;
  justify-content: center;
  align-items: center;
}

.empty-big {
  color: #334155;
  font-size: 24px;
  font-weight: bold;
  margin-bottom: 6px;
}

.empty-btn {
  margin-top: 10px;
  padding-left: 16px;
  padding-right: 16px;
  height: 28px;
  background-color: #3b82f6;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}

.empty-btn-t {
  color: #fff;
  font-size: 12px;
}

/* 设置弹窗 */
.overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 960px;
  height: 266px;
  background-color: rgba(0,0,0,0.85);
  justify-content: center;
  align-items: center;
  z-index: 999;
}

.overlay-box {
  width: 500px;
  background-color: #1e293b;
  border-width: 1px;
  border-color: #334155;
  border-radius: 10px;
  padding-top: 14px;
  padding-bottom: 14px;
  padding-left: 18px;
  padding-right: 18px;
}

.ov-title {
  color: #e2e8f0;
  font-size: 15px;
  font-weight: bold;
  margin-bottom: 10px;
}

.ov-field {
  margin-bottom: 8px;
}

.ov-label {
  color: #94a3b8;
  font-size: 11px;
  margin-bottom: 3px;
}

.ov-input {
  height: 28px;
  background-color: #111827;
  border-width: 1px;
  border-color: #334155;
  border-radius: 6px;
  justify-content: center;
  padding-left: 10px;
}

.ov-input-t {
  color: #94a3b8;
  font-size: 12px;
}

.ov-btns {
  flex-direction: row;
  margin-top: 8px;
}

.ov-btn {
  flex: 1;
  height: 30px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-right: 6px;
}

.ov-btn-ok { background-color: #3b82f6; }
.ov-btn-warn { background-color: #dc2626; }
.ov-btn-cancel { background-color: #334155; margin-right: 0; }

.ov-btn-t {
  color: #fff;
  font-size: 13px;
  font-weight: bold;
}
</style>
