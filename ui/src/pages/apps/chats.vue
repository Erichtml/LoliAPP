<template>
  <div class="app">
    <!-- 左侧：对话列表 -->
    <div class="sidebar" v-if="!sideCollapsed">
      <div class="side-header">
        <text class="side-title">对话</text>
        <div class="side-btns">
          <div class="hdr-btn" @click="createNewChat">
            <text class="hdr-btn-t">+</text>
          </div>
          <div class="hdr-btn" @click="sideCollapsed = true">
            <text class="hdr-btn-t"><</text>
          </div>
        </div>
      </div>
      <scroller class="side-scroll">
        <div v-for="(chat, ci) in chatList" :key="'cl-'+ci"
             :class="['cl-item', isCurrentChat(chat) ? 'cl-active' : '']"
             @click="switchChat(chat)">
          <div class="cl-body">
            <div class="cl-row1">
              <text class="cl-name" :style="{color: isCurrentChat(chat) ? '#0a84ff' : '#c7c7cc'}">{{ chat.name }}</text>
              <text class="cl-time">{{ fmtRelative(chat.lastTime) }}</text>
            </div>
            <text class="cl-preview">{{ chat.lastMsg || '...' }}</text>
          </div>
          <div class="cl-del" @click.stop="deleteChat(chat)">
            <text class="cl-del-t">x</text>
          </div>
        </div>
        <div v-if="chatList.length === 0" class="side-empty">
          <text class="side-empty-t">暂无对话</text>
        </div>
      </scroller>
    </div>

    <!-- 中间：聊天主区 -->
    <div class="chat-zone">
      <div class="chat-top">
        <div class="chat-top-left">
          <div class="hdr-btn" @click="sideCollapsed = false" v-if="sideCollapsed">
            <text class="hdr-btn-t">=</text>
          </div>
          <div :class="['dot', isLoading ? 'dot-busy' : (Fetch ? 'dot-on' : 'dot-off')]"></div>
          <text class="top-label">{{ isLoading ? '思考中' : (Fetch ? '就绪' : '离线') }}</text>
        </div>
        <text class="top-model" @click="showModelPanel = true">{{ currentModelName }}</text>
      </div>

      <div class="chat-main">
        <scroller class="msg-scroll" ref="msgScroll">
          <!-- 欢迎 -->
          <div v-if="messages.length === 0" class="welcome">
            <text class="welcome-t1">AI 助手</text>
            <text class="welcome-t2">选择一个话题开始</text>
            <div class="quick-row">
              <div class="quick-btn" @click="quickSend('帮我写一个简单的计算器代码')">
                <text class="quick-t">写代码</text>
              </div>
              <div class="quick-btn" @click="quickSend('解释一下什么是人工智能')">
                <text class="quick-t">问知识</text>
              </div>
              <div class="quick-btn" @click="quickSend('帮我规划今天的日程安排')">
                <text class="quick-t">做规划</text>
              </div>
            </div>
          </div>

          <!-- 消息列表 -->
          <div class="msg-list">
            <div v-for="(msg, mi) in messages" :key="'m-'+mi"
                 :ref="'msgNode'+mi"
                 :class="['msg-row', msg.role === 'user' ? 'msg-row-r' : 'msg-row-l']">
              <div class="msg-av" :class="msg.role === 'user' ? 'av-u' : 'av-a'" v-if="msg.role !== 'user'">
                <text class="av-t">AI</text>
              </div>
              <div :class="['msg-bbl', msg.role === 'user' ? 'bbl-u' : 'bbl-a', selectedMsgIndex === mi ? 'bbl-sel' : '']"
                   @click="onMsgTap(mi)">
                <template v-for="(p, pi) in parseContent(msg.content)" :key="'p'+pi">
                  <text v-if="p.type === 'text'" :class="['msg-txt', msg.role === 'user' ? 'txt-u' : 'txt-a']">{{ p.text }}</text>
                  <image v-else class="msg-img" :src="p.src"></image>
                </template>
              </div>
              <div class="msg-av" :class="'av-u'" v-if="msg.role === 'user'">
                <text class="av-t">Me</text>
              </div>
            </div>

            <div v-if="isLoading && !streamHasContent" class="typing-row">
              <text class="typing-t">AI 正在思考 ...</text>
            </div>
          </div>
          <div ref="bottomAnchor" style="height:2px;"></div>
        </scroller>
      </div>

      <!-- 输入栏 -->
      <div class="input-bar">
        <div class="inp-field" @click="openKeyboard">
          <text class="inp-ph" v-if="!inputText">{{ editingIndex !== null ? '编辑中...' : '输入消息...' }}</text>
          <text class="inp-val" v-if="inputText">{{ inputText }}</text>
        </div>
        <div class="inp-btns">
          <div class="ibtn" @click="clearInput" v-if="inputText">
            <text class="ibtn-t">清空</text>
          </div>
          <div class="ibtn" @click="regenerate" v-if="canRegenerate && !isLoading">
            <text class="ibtn-t regen-t">重新生成</text>
          </div>
          <div class="ibtn" @click="stopStream" v-if="isLoading">
            <text class="ibtn-t stop-t">停止</text>
          </div>
          <div :class="['send-btn', canSend ? 'send-on' : '']" @click="sendMessage">
            <text :class="['send-t', canSend ? 'send-t-on' : '']">发送</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：操作面板 -->
    <div class="ops">
      <div class="ops-header">
        <text class="ops-title">操作</text>
      </div>

      <!-- 中间可滚动内容区 -->
      <scroller class="ops-scroll">
        <!-- 模型选择 -->
        <div class="ops-section">
          <text class="ops-sec-title">当前模型</text>
          <div class="model-cur" @click="showModelPanel = !showModelPanel">
            <text class="model-cur-t">{{ currentModelName }}</text>
            <text class="model-arr">v</text>
          </div>
          <div v-if="showModelPanel" class="model-list-wrap">
            <scroller class="model-list-scroll">
              <div v-if="modelLoading" class="model-loading">
                <text class="model-loading-t">加载中...</text>
              </div>
              <div v-for="(m, mIdx) in modelList" :key="'mdl-'+mIdx"
                   :class="['mdl-item', m.id === model ? 'mdl-active' : '']"
                   @click="selectModel(m)">
                <text :class="['mdl-name', m.id === model ? 'mdl-name-active' : '']">{{ m.name || m.id }}</text>
              </div>
              <div v-if="!modelLoading && modelList.length === 0" class="model-loading">
                <text class="model-loading-t">无可用模型</text>
              </div>
            </scroller>
            <div class="mdl-refresh" @click="fetchModels">
              <text class="mdl-refresh-t">刷新模型列表</text>
            </div>
          </div>
        </div>

        <div class="ops-divider"></div>

        <!-- 消息导航 -->
        <div class="ops-section">
          <text class="ops-sec-title">消息导航</text>
          <scroller class="nav-scroll">
            <div v-for="(msg, ni) in messages" :key="'nav-'+ni"
                 :class="['nav-item', selectedMsgIndex === ni ? 'nav-active' : '']"
                 @click="scrollToMsg(ni)">
              <div :class="['nav-dot', msg.role === 'user' ? 'nav-dot-u' : 'nav-dot-a']"></div>
              <text class="nav-text">{{ (msg.content || '').slice(0, 20) || '...' }}</text>
            </div>
            <div v-if="messages.length === 0" class="nav-empty">
              <text class="nav-empty-t">暂无消息</text>
            </div>
          </scroller>
        </div>

        <div class="ops-divider"></div>

        <!-- 消息操作（选中消息时） -->
        <div class="ops-section" v-if="selectedMsgIndex !== null && messages[selectedMsgIndex]">
          <text class="ops-sec-title">消息操作</text>
          <div class="ops-sel-preview">
            <text class="ops-sel-role">{{ messages[selectedMsgIndex].role === 'user' ? '你' : 'AI' }}</text>
            <text class="ops-sel-text">{{ (messages[selectedMsgIndex].content || '').slice(0, 60) }}{{ messages[selectedMsgIndex].content && messages[selectedMsgIndex].content.length > 60 ? '...' : '' }}</text>
          </div>
          <div class="ops-action-btns">
            <div class="ops-abtn" @click="copyMessage">
              <text class="ops-abtn-t">复制</text>
            </div>
            <div class="ops-abtn" @click="editMessage(selectedMsgIndex)">
              <text class="ops-abtn-t">编辑</text>
            </div>
            <div class="ops-abtn ops-abtn-red" @click="deleteMessage(selectedMsgIndex)">
              <text class="ops-abtn-t-red">删除</text>
            </div>
          </div>
          <div class="ops-cancel" @click="selectedMsgIndex = null">
            <text class="ops-cancel-t">取消选中</text>
          </div>
        </div>

        <!-- 底部占位，防止内容被底部按钮遮挡 -->
        <div style="height: 66px;"></div>
      </scroller>

      <!-- 底部快捷（固定在底部） -->
      <div class="ops-bottom">
        <div class="ops-bbtn" @click="scrollToBottom">
          <text class="ops-bbtn-t">滚到底部</text>
        </div>
        <div class="ops-bbtn ops-bbtn-last" @click="createNewChat">
          <text class="ops-bbtn-t">新建对话</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

export default {
  data: function() {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,

      apiKey: 'sk-57e2a88713ee49e44a5ef323f24ec609',
      apiBase: DEFAULT_API_BASE,
      model: 'deepseek',

      messages: [],
      messageStore: {},
      chatList: [],
      currentChatId: '',
      chatCounter: 0,
      inputText: '',
      isLoading: false,
      streamHandle: null,
      streamTimer: null,
      streamBuffer: '',
      streamAssistantIndex: null,
      streamStatus: 0,
      saveTimer: null,
      sideCollapsed: false,
      editingIndex: null,
      selectedMsgIndex: null,

      showModelPanel: false,
      modelList: [],
      modelLoading: false
    }
  },
  computed: {
    canSend: function() {
      return this.inputText.trim().length > 0 && !this.isLoading;
    },
    canRegenerate: function() {
      if (this.isLoading) return false;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].role === 'user') return true;
      }
      return false;
    },
    currentModelName: function() {
      for (var i = 0; i < this.modelList.length; i++) {
        if (this.modelList[i].id === this.model) return this.modelList[i].name || this.modelList[i].id;
      }
      return this.model || '未选择';
    },
    streamHasContent: function() {
      if (this.streamAssistantIndex === null) return false;
      var m = this.messages[this.streamAssistantIndex];
      return m && m.content && m.content.length > 0;
    }
  },
  mounted: function() {
    var self = this;
    setTimeout(function() { self.initBridge(); }, 600);
  },
  methods: {
    onShow: function() {
      this.applyApiBaseConfig();
    },

    applyApiBaseConfig: function() {
      this.apiBase = loadApiBase(this.Dbase);
    },

    initBridge: function() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
            if (this.Fetch.__update) {
              var F = this.Fetch;
              setInterval(function() { F.__update(); }, 16);
            }
          }
          if (M.Datas) { this.Dbase = M.Datas; }
          else if (M.Dbase) { this.Dbase = M.Dbase; }
          this.applyApiBaseConfig();
        }
      } catch (e) {}
      this.loadData();
      this.fetchModels();
    },

    fetchModels: function() {
      if (!this.Fetch) return;
      this.modelLoading = true;
      var self = this;
      var p = this.Fetch.fetch(this.apiBase + '/v1/models', {
        method: 'GET', timeout: 15,
        headers: { "Authorization": "Bearer " + this.apiKey }
      });
      p.then(function(res) {
        self.modelLoading = false;
        if (res.ok) {
          var text = '';
          try { text = res.text ? res.text() : res.body || res._body || ''; } catch(e) { text = ''; }
          try {
            var data = JSON.parse(text);
            var list = [];
            if (data.data && Array.isArray(data.data)) {
              for (var i = 0; i < data.data.length; i++) {
                var item = data.data[i];
                list.push({ id: item.id || '', name: item.id || '' });
              }
            }
            if (list.length > 0) {
              self.modelList = list;
              var found = false;
              for (var j = 0; j < list.length; j++) {
                if (list[j].id === self.model) { found = true; break; }
              }
              if (!found) {
                self.model = list[0].id;
              }
              self.scheduleSave();
            }
          } catch(e) {}
        }
      }).catch(function() {
        self.modelLoading = false;
      });
    },

    selectModel: function(m) {
      if (!m || !m.id) return;
      this.model = m.id;
      this.showModelPanel = false;
      this.scheduleSave();
    },

    openKeyboard: function() {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;
      $falcon.navTo('tools_keyboard', { data: self.inputText });
      var handler = function(e) {
        $falcon.off('tools_keyboard', handler);
        var input = e.data;
        if (typeof input === 'object') {
          input = input.value || input.text || input.data || '';
        }
        if (self.editingIndex !== null) {
          self.applyEdit(input);
        } else {
          self.inputText = input;
        }
      };
      $falcon.on('tools_keyboard', handler);
    },

    fmtRelative: function(ts) {
      if (!ts) return '';
      var now = Math.floor(Date.now() / 1000);
      var d = now - ts;
      if (d < 60) return '刚刚';
      if (d < 3600) return Math.floor(d / 60) + '分前';
      if (d < 86400) return Math.floor(d / 3600) + '时前';
      var dt = new Date(ts * 1000);
      return (dt.getMonth() + 1) + '/' + dt.getDate();
    },

    clearInput: function() {
      this.inputText = '';
      this.editingIndex = null;
    },

    quickSend: function(q) {
      this.inputText = q;
      this.sendMessage();
    },

    onMsgTap: function(index) {
      this.selectedMsgIndex = (this.selectedMsgIndex === index) ? null : index;
    },

    copyMessage: function() {
      if (this.selectedMsgIndex === null || !this.messages[this.selectedMsgIndex]) return;
      var text = String(this.messages[this.selectedMsgIndex].content || '');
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
      this.selectedMsgIndex = null;
    },

    editMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.editingIndex = index;
      this.inputText = this.messages[index].content;
      this.selectedMsgIndex = null;
      this.openKeyboard();
    },

    applyEdit: function(newContent) {
      if (this.editingIndex === null) return;
      if (!newContent || !newContent.trim()) {
        this.editingIndex = null;
        this.inputText = '';
        return;
      }
      var index = this.editingIndex;
      this.messages[index].content = newContent.trim();
      if (this.messages[index].role === 'user') {
        this.messages.splice(index + 1);
        this.maybeRenameChat(newContent);
      }
      this.editingIndex = null;
      this.inputText = '';
      this.scheduleSave();
    },

    deleteMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.messages.splice(index, 1);
      this.selectedMsgIndex = null;
      var lastMsg = '';
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].content) { lastMsg = this.messages[i].content; break; }
      }
      this.touchChat(this.currentChatId, lastMsg);
      this.scheduleSave();
    },

    scrollToMsg: function(index) {
      this.selectedMsgIndex = index;
      var self = this;
      var run = function() {
        try {
          var refs = self.$refs['msgNode' + index];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (el) {
            self.$page.$dom.scrollToElement(el, { offset: -10 });
          }
        } catch(e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 30); });
      } else {
        setTimeout(run, 60);
      }
    },

    scrollToBottom: function() {
      var self = this;
      var run = function() {
        try {
          var anchor = self.$refs.bottomAnchor;
          if (anchor) {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
          }
        } catch(e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 50); });
      } else {
        setTimeout(run, 80);
      }
    },

    createNewChat: function() {
      if (this.isLoading) this.stopStream();
      var id = String(Date.now()) + '_' + String(++this.chatCounter);
      var name = '对话 ' + this.chatCounter;
      this.chatList.unshift({ id: id, name: name, lastMsg: '', lastTime: 0 });
      this.currentChatId = id;
      if (!this.messageStore[id]) this.messageStore[id] = [];
      this.messages = this.messageStore[id];
      this.inputText = '';
      this.selectedMsgIndex = null;
      this.scheduleSave();
    },

    switchChat: function(chat) {
      if (!chat) return;
      if (this.isLoading) this.stopStream();
      this.currentChatId = chat.id;
      if (!this.messageStore[chat.id]) this.messageStore[chat.id] = [];
      this.messages = this.messageStore[chat.id];
      this.selectedMsgIndex = null;
      this.scheduleSave();
    },

    isCurrentChat: function(chat) {
      return chat && String(chat.id) === String(this.currentChatId);
    },

    clearAllHistory: function () {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('ai_chat_history', []);
        this.chats = [];
        this.currentChat = null;
        this.messages = [];
      } catch (e) {}
    },

    deleteChat: function(chat) {
      if (!chat) return;
      var sid = String(chat.id);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) { this.chatList.splice(i, 1); break; }
      }
      if (this.messageStore[sid]) delete this.messageStore[sid];
      if (String(this.currentChatId) === sid) {
        if (this.chatList.length > 0) {
          this.currentChatId = this.chatList[0].id;
          this.messages = this.messageStore[this.currentChatId] || [];
        } else {
          this.createNewChat();
        }
      }
      this.scheduleSave();
    },

    touchChat: function(id, lastMsg) {
      var sid = String(id);
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) { found = i; break; }
      }
      var time = Math.floor(Date.now() / 1000);
      if (found >= 0) {
        var c = this.chatList[found];
        if (lastMsg) c.lastMsg = lastMsg;
        c.lastTime = time;
        if (found > 0) { this.chatList.splice(found, 1); this.chatList.unshift(c); }
      } else {
        this.chatList.unshift({ id: sid, name: '对话', lastMsg: lastMsg || '', lastTime: time });
      }
      this.scheduleSave();
    },

    maybeRenameChat: function(text) {
      var sid = String(this.currentChatId);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) {
          var name = this.chatList[i].name || '';
          if (name.indexOf('对话') === 0) {
            var t = (text || '').trim();
            if (t.length > 14) t = t.slice(0, 14) + '...';
            if (t.length > 0) this.chatList[i].name = t;
          }
          break;
        }
      }
    },

    loadData: function() {
      if (!this.Dbase) { this.ensureState(); return; }
      try {
        var s = this.Dbase.read('ai_chat_history');
        if (s) {
          if (Array.isArray(s.chatList)) this.chatList = s.chatList;
          if (s.messageStore && typeof s.messageStore === 'object') this.messageStore = s.messageStore;
          if (s.currentChatId) this.currentChatId = s.currentChatId;
          if (typeof s.chatCounter === 'number') this.chatCounter = s.chatCounter;
          if (s.model) this.model = s.model;
          if (typeof s.sideCollapsed === 'boolean') this.sideCollapsed = s.sideCollapsed;
          if (Array.isArray(s.messages) && (!s.chatList || s.chatList.length === 0)) {
            var id = String(Date.now()) + '_1';
            this.chatList = [{ id: id, name: '对话 1', lastMsg: '', lastTime: 0 }];
            this.messageStore = {};
            this.messageStore[id] = s.messages;
            this.currentChatId = id;
            this.chatCounter = 1;
          }
        }
      } catch(e) {}
      this.ensureState();
    },

    saveData: function() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('ai_chat_history', {
          chatList: this.chatList,
          messageStore: this.messageStore,
          currentChatId: this.currentChatId,
          chatCounter: this.chatCounter,
          model: this.model,
          sideCollapsed: this.sideCollapsed
        });
      } catch(e) {}
    },

    scheduleSave: function() {
      var self = this;
      if (self.saveTimer) clearTimeout(self.saveTimer);
      self.saveTimer = setTimeout(function() { self.saveData(); }, 300);
    },

    ensureState: function() {
      if (!this.messageStore || typeof this.messageStore !== 'object') this.messageStore = {};
      if (!Array.isArray(this.chatList)) this.chatList = [];
      if (!this.currentChatId && this.chatList.length > 0) this.currentChatId = this.chatList[0].id;
      if (!this.currentChatId) { this.createNewChat(); return; }
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
    },

    sendMessage: function() {
      if (!this.Fetch || !this.canSend) return;
      this.ensureState();
      var self = this;
      var text = self.inputText.trim();
      self.inputText = '';
      self.messages.push({ role: 'user', content: text });
      self.isLoading = true;
      self.touchChat(self.currentChatId, text);
      self.maybeRenameChat(text);
      self.scheduleSave();
      self.scrollToBottom();
      var api = [];
      for (var i = 0; i < self.messages.length; i++) {
        api.push({ role: self.messages[i].role, content: self.messages[i].content });
      }
      self.doRequest(api);
    },

    regenerate: function() {
      if (!this.canRegenerate || !this.Fetch) return;
      if (this.isLoading) this.stopStream();
      this.ensureState();
      var last = -1;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].role === 'user') { last = i; break; }
      }
      if (last < 0) return;
      this.messageStore[this.currentChatId] = this.messages.slice(0, last + 1);
      this.messages = this.messageStore[this.currentChatId];
      this.isLoading = true;
      this.scheduleSave();
      var api = [];
      for (var j = 0; j < this.messages.length; j++) {
        api.push({ role: this.messages[j].role, content: this.messages[j].content });
      }
      this.doRequest(api);
    },

    doRequest: function(apiMessages) {
      var self = this;
      if (self.Fetch.fetchStream) { self.startStream(apiMessages); return; }
      var p = self.Fetch.fetch(self.apiBase + '/v1/chat/completions', {
        method: 'POST', timeout: 60,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + self.apiKey },
        body: JSON.stringify({ model: self.model, messages: apiMessages, stream: false })
      });
      p.then(function(res) {
        if (res.ok) {
          var text = '';
          try { text = res.text ? res.text() : res.body || res._body || ''; } catch(e) {}
          try {
            var data = JSON.parse(text);
            if (data.choices && data.choices.length > 0) {
              var content = data.choices[0].message.content;
              self.messages.push({ role: 'assistant', content: content });
              self.touchChat(self.currentChatId, content);
            } else {
              self.messages.push({ role: 'assistant', content: '[返回格式异常]' });
            }
          } catch(e) {
            self.messages.push({ role: 'assistant', content: '[解析失败]' });
          }
        } else {
          self.messages.push({ role: 'assistant', content: '[HTTP ' + res.status + ']' });
        }
        self.isLoading = false;
        self.scheduleSave();
        self.scrollToBottom();
      }).catch(function(err) {
        self.messages.push({ role: 'assistant', content: '[网络错误: ' + (err.message || String(err)) + ']' });
        self.isLoading = false;
        self.scheduleSave();
      });
    },

    startStream: function(apiMessages) {
      if (!this.Fetch || !this.Fetch.fetchStream) return;
      this.stopStream();
      this.messages.push({ role: 'assistant', content: '' });
      this.streamAssistantIndex = this.messages.length - 1;
      this.isLoading = true;
      this.streamHandle = this.Fetch.fetchStream(this.apiBase + '/v1/chat/completions', {
        method: 'POST', timeout: 60,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + this.apiKey },
        body: JSON.stringify({ model: this.model, messages: apiMessages, stream: true })
      });
      var self = this;
      this.streamTimer = setInterval(function() { self.pollStream(); }, 30);
    },

    pollStream: function() {
      if (!this.streamHandle) return;
      try {
        var events = this.streamHandle.poll();
        if (events && events.length > 0) {
          for (var i = 0; i < events.length; i++) {
            var evt = events[i];
            if (evt.type === 'header') { this.streamStatus = evt.status || 0; }
            else if (evt.type === 'data') { this.consumeChunk(evt.data || ''); }
            else if (evt.type === 'error') { this.endStreamError(evt.data || 'error'); return; }
            else if (evt.type === 'done') { this.endStream(); return; }
          }
        } else if (this.streamHandle.isFinished && this.streamHandle.isFinished()) {
          this.endStream();
        }
      } catch(e) { this.endStreamError(e.message || String(e)); }
    },

    consumeChunk: function(chunk) {
      if (!chunk) return;
      this.streamBuffer += chunk;
      var lines = this.streamBuffer.split(/\r?\n/);
      this.streamBuffer = lines.pop();
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line) continue;
        if (line.indexOf('data:') === 0) {
          var payload = line.slice(5).trim();
          if (payload === '[DONE]') { this.endStream(); return; }
                    try {
            var data = JSON.parse(payload);
            var t = this.extractDelta(data);
            if (t) this.appendText(t);
          } catch(e) {}
        }
      }
    },

    extractDelta: function(data) {
      if (!data) return '';
      var c = data.choices && data.choices[0] ? data.choices[0] : null;
      if (c) {
        if (c.delta && c.delta.content) return c.delta.content;
        if (c.message && c.message.content) return c.message.content;
        if (c.text) return c.text;
      }
      if (data.delta && data.delta.content) return data.delta.content;
      if (data.message && data.message.content) return data.message.content;
      return '';
    },

    appendText: function(text) {
      var idx = this.streamAssistantIndex;
      if (idx === null || !this.messages[idx]) return;
      this.messages[idx].content += text;
      this.scheduleSave();
      this.scrollToBottom();
    },

    endStream: function() {
      var idx = this.streamAssistantIndex;
      if (this.streamStatus >= 400 && idx !== null && this.messages[idx] && !this.messages[idx].content) {
        this.messages[idx].content = '[HTTP ' + this.streamStatus + ']';
      }
      if (idx !== null && this.messages[idx] && this.messages[idx].content) {
        this.touchChat(this.currentChatId, this.messages[idx].content);
      }
      this.cleanStream();
      this.isLoading = false;
      this.scheduleSave();
    },

    endStreamError: function(err) {
      var idx = this.streamAssistantIndex;
      if (idx !== null && this.messages[idx] && !this.messages[idx].content) {
        this.messages[idx].content = '[网络错误: ' + err + ']';
      }
      this.cleanStream();
      this.isLoading = false;
      this.scheduleSave();
    },

    stopStream: function() {
      if (this.streamHandle) { try { this.streamHandle.abort(); } catch(e) {} }
      this.cleanStream();
      this.isLoading = false;
    },

    cleanStream: function() {
      if (this.streamTimer) { clearInterval(this.streamTimer); this.streamTimer = null; }
      if (this.streamHandle) { try { this.streamHandle.destroy(); } catch(e) {} this.streamHandle = null; }
      this.streamBuffer = '';
      this.streamAssistantIndex = null;
      this.streamStatus = 0;
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    parseContent: function(text) {
      var s = String(text || '');
      if (!s) return [{ type: 'text', text: '' }];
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
      if (parts.length === 0) parts.push({ type: 'text', text: s });
      return parts;
    }
  }
}
</script>

<style scoped>
.app {
  flex: 1;
  height: 260px;
  background-color: #0a0a0a;
  flex-direction: row;
}

/* ===== 左侧对话列表 ===== */
.sidebar {
  width: 180px;
  height: 260px;
  background-color: #111113;
  flex-direction: column;
  border-right-width: 1px;
  border-right-color: #222225;
}

.side-header {
  height: 34px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 10px;
  padding-right: 6px;
  border-bottom-width: 1px;
  border-bottom-color: #222225;
  flex-shrink: 0;
}

.side-title {
  color: #e5e5e7;
  font-size: 15px;
  font-weight: 700;
}

.side-btns {
  flex-direction: row;
}

.hdr-btn {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background-color: #1c1c1e;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
}

.hdr-btn-t {
  color: #8e8e93;
  font-size: 15px;
  font-weight: 500;
}

.side-scroll {
  flex: 1;
}

.cl-item {
  flex-direction: row;
  align-items: center;
  padding-top: 7px;
  padding-bottom: 7px;
  padding-left: 10px;
  padding-right: 6px;
  border-bottom-width: 1px;
  border-bottom-color: #1a1a1c;
}

.cl-active {
  background-color: #1c1c1e;
}

.cl-body {
  flex: 1;
  flex-direction: column;
}

.cl-row1 {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 2px;
}

.cl-name {
  color: #c7c7cc;
  font-size: 13px;
  font-weight: 500;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-time {
  color: #3a3a3c;
  font-size: 10px;
  margin-left: 4px;
}

.cl-preview {
  color: #3a3a3c;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-del {
  width: 20px;
  height: 20px;
  border-radius: 10px;
  background-color: #2c2c2e;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
}

.cl-del-t {
  color: #636366;
  font-size: 12px;
}

.side-empty {
  justify-content: center;
  align-items: center;
  padding-top: 30px;
}

.side-empty-t {
  color: #3a3a3c;
  font-size: 12px;
}

/* ===== 中间聊天区 ===== */
.chat-zone {
  flex: 1;
  height: 260px;
  flex-direction: column;
  background-color: #0a0a0a;
}

.chat-top {
  height: 30px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 10px;
  padding-right: 10px;
  background-color: #111113;
  border-bottom-width: 1px;
  border-bottom-color: #222225;
  flex-shrink: 0;
}

.chat-top-left {
  flex-direction: row;
  align-items: center;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
  margin-right: 5px;
  margin-left: 4px;
}

.dot-on { background-color: #30d158; }
.dot-off { background-color: #ff453a; }
.dot-busy { background-color: #ff9f0a; }

.top-label {
  color: #636366;
  font-size: 11px;
}

.top-model {
  color: #48484a;
  font-size: 11px;
  padding-left: 8px;
  padding-right: 8px;
  padding-top: 2px;
  padding-bottom: 2px;
  background-color: #1c1c1e;
  border-radius: 4px;
}

/* ===== 消息主体 ===== */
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
}

.welcome {
  height: 200px;
  justify-content: center;
  align-items: center;
}

.welcome-t1 {
  color: #e5e5e7;
  font-size: 18px;
  font-weight: 700;
  margin-bottom: 4px;
}

.welcome-t2 {
  color: #48484a;
  font-size: 12px;
  margin-bottom: 14px;
}

.quick-row {
  flex-direction: row;
}

.quick-btn {
  height: 26px;
  padding-left: 12px;
  padding-right: 12px;
  background-color: #1c1c1e;
  border-radius: 13px;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
  margin-right: 4px;
  border-width: 1px;
  border-color: #2c2c2e;
}

.quick-t {
  color: #0a84ff;
  font-size: 11px;
  font-weight: 500;
}

.msg-list {
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 10px;
  padding-right: 10px;
}

.msg-row {
  flex-direction: row;
  margin-bottom: 8px;
  align-items: flex-start;
}

.msg-row-r {
  justify-content: flex-end;
}

.msg-row-l {
  justify-content: flex-start;
}

.msg-av {
  width: 24px;
  height: 24px;
  border-radius: 12px;
  justify-content: center;
  align-items: center;
  margin-top: 1px;
  flex-shrink: 0;
}

.av-u {
  background-color: #0a84ff;
  margin-left: 6px;
}

.av-a {
  background-color: #ff9f0a;
  margin-right: 6px;
}

.av-t {
  color: #ffffff;
  font-size: 9px;
  font-weight: 700;
}

/* ====== 修复1：消息气泡宽度约束 ====== */
.msg-bbl {
  padding-top: 7px;
  padding-bottom: 7px;
  padding-left: 10px;
  padding-right: 10px;
  border-width: 1px;
  border-color: transparent;
  /* 关键修复：移除固定 max-width: 600px，改用 flex-shrink 让气泡自适应 */
  flex-shrink: 1;
}

.bbl-u {
  background-color: #0a84ff;
  border-top-left-radius: 14px;
  border-top-right-radius: 4px;
  border-bottom-right-radius: 14px;
  border-bottom-left-radius: 14px;
}

.bbl-a {
  background-color: #1c1c1e;
  border-color: #2c2c2e;
  border-top-left-radius: 4px;
  border-top-right-radius: 14px;
  border-bottom-right-radius: 14px;
  border-bottom-left-radius: 14px;
}

.bbl-sel {
  border-color: #ff9f0a;
}

.msg-txt {
  font-size: 13px;
  line-height: 19px;
}

.txt-u { color: #ffffff; }
.txt-a { color: #e5e5e7; }

.msg-img {
  width: 180px;
  height: 130px;
  border-radius: 6px;
  margin-top: 4px;
  background-color: #2c2c2e;
}

.typing-row {
  padding-left: 36px;
  padding-top: 4px;
}

.typing-t {
  color: #48484a;
  font-size: 12px;
}

/* ===== 输入栏 ===== */
.input-bar {
  height: 36px;
  flex-direction: row;
  align-items: center;
  padding-left: 10px;
  padding-right: 10px;
  background-color: #111113;
  border-top-width: 1px;
  border-top-color: #222225;
  flex-shrink: 0;
}

.inp-field {
  flex: 1;
  height: 28px;
  background-color: #1c1c1e;
  border-radius: 14px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
  margin-right: 6px;
  border-width: 1px;
  border-color: #2c2c2e;
}

.inp-ph {
  color: #3a3a3c;
  font-size: 12px;
}

.inp-val {
  color: #e5e5e7;
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}

.inp-btns {
  flex-direction: row;
}

.ibtn {
  height: 28px;
  padding-left: 10px;
  padding-right: 10px;
  background-color: #1c1c1e;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
}

.ibtn-t {
  color: #636366;
  font-size: 11px;
  font-weight: 500;
}

.regen-t { color: #ff9f0a; }
.stop-t { color: #ff453a; }

.send-btn {
  height: 28px;
  padding-left: 14px;
  padding-right: 14px;
  background-color: #1c1c1e;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
}

.send-on { background-color: #0a84ff; }

.send-t {
  color: #3a3a3c;
  font-size: 12px;
  font-weight: 600;
}

.send-t-on { color: #ffffff; }

/* ====== 修复2：右侧操作面板布局重构 ====== */
.ops {
  width: 200px;
  height: 260px;
  background-color: #111113;
  flex-direction: column;
  border-left-width: 1px;
  border-left-color: #222225;
}

.ops-header {
  height: 30px;
  flex-direction: row;
  align-items: center;
  padding-left: 10px;
  padding-right: 10px;
  border-bottom-width: 1px;
  border-bottom-color: #222225;
  flex-shrink: 0;
}

.ops-title {
  color: #c7c7cc;
  font-size: 13px;
  font-weight: 600;
}

/* 中间可滚动区域，占满剩余空间 */
.ops-scroll {
  flex: 1;
}

.ops-section {
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 6px;
  padding-bottom: 6px;
}

.ops-sec-title {
  color: #636366;
  font-size: 10px;
  font-weight: 600;
  margin-bottom: 4px;
}

.ops-divider {
  height: 1px;
  background-color: #222225;
  margin-left: 10px;
  margin-right: 10px;
}

/* 模型选择 */
.model-cur {
  height: 26px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  background-color: #1c1c1e;
  border-radius: 6px;
  padding-left: 8px;
  padding-right: 8px;
  border-width: 1px;
  border-color: #2c2c2e;
}

.model-cur-t {
  color: #e5e5e7;
  font-size: 12px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.model-arr {
  color: #636366;
  font-size: 11px;
  margin-left: 4px;
}

.model-list-wrap {
  margin-top: 4px;
  background-color: #1c1c1e;
  border-radius: 6px;
  border-width: 1px;
  border-color: #2c2c2e;
}

.model-list-scroll {
  max-height: 70px;
}

.model-loading {
  height: 28px;
  justify-content: center;
  align-items: center;
}

.model-loading-t {
  color: #48484a;
  font-size: 11px;
}

.mdl-item {
  height: 24px;
  padding-left: 8px;
  padding-right: 8px;
  justify-content: center;
  border-bottom-width: 1px;
  border-bottom-color: #222225;
}

.mdl-active {
  background-color: #0a3d6e;
}

.mdl-name {
  color: #c7c7cc;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.mdl-name-active {
  color: #0a84ff;
  font-weight: 600;
}

.mdl-refresh {
  height: 26px;
  justify-content: center;
  align-items: center;
  border-top-width: 1px;
  border-top-color: #2c2c2e;
}

.mdl-refresh-t {
  color: #0a84ff;
  font-size: 11px;
  font-weight: 500;
}

/* 消息导航 */
.nav-scroll {
  max-height: 70px;
}

.nav-item {
  flex-direction: row;
  align-items: center;
  padding-top: 3px;
  padding-bottom: 3px;
}

.nav-active {
  background-color: #1c1c1e;
  border-radius: 4px;
}

.nav-dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  margin-right: 6px;
  flex-shrink: 0;
}

.nav-dot-u { background-color: #0a84ff; }
.nav-dot-a { background-color: #ff9f0a; }

.nav-text {
  color: #636366;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  flex: 1;
}

.nav-empty {
  height: 24px;
  justify-content: center;
  align-items: center;
}

.nav-empty-t {
  color: #3a3a3c;
  font-size: 10px;
}

/* 消息操作 */
.ops-sel-preview {
  margin-bottom: 4px;
}

.ops-sel-role {
  color: #8e8e93;
  font-size: 10px;
  font-weight: 500;
  margin-bottom: 2px;
}

.ops-sel-text {
  color: #48484a;
  font-size: 10px;
  line-height: 14px;
  lines: 3;
  text-overflow: ellipsis;
}

.ops-action-btns {
  flex-direction: row;
  margin-bottom: 4px;
}

.ops-abtn {
  flex: 1;
  height: 24px;
  background-color: #1c1c1e;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
}

.ops-abtn-t {
  color: #0a84ff;
  font-size: 11px;
  font-weight: 500;
}

.ops-abtn-red {
  margin-right: 0;
}

.ops-abtn-t-red {
  color: #ff453a;
  font-size: 11px;
  font-weight: 500;
}

.ops-cancel {
  height: 22px;
  justify-content: center;
  align-items: center;
}

.ops-cancel-t {
  color: #48484a;
  font-size: 10px;
}

/* 关键修复：底部按钮改为 flex-shrink: 0 的普通流式布局，不再使用 absolute 定位 */
.ops-bottom {
  flex-shrink: 0;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 6px;
  padding-bottom: 8px;
  border-top-width: 1px;
  border-top-color: #222225;
}

.ops-bbtn {
  height: 26px;
  background-color: #1c1c1e;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-bottom: 4px;
}

.ops-bbtn-last {
  margin-bottom: 0;
}

.ops-bbtn-t {
  color: #8e8e93;
  font-size: 11px;
  font-weight: 500;
}
.clear-all-btn { padding: 2px 6px; background-color: #2c1010; border-radius: 4px; justify-content: center; align-items: center; }
.clear-all-txt { color: #ff3b30; font-size: 11px; }
</style>
