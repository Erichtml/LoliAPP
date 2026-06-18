<template>
  <div class="app">
    <!-- 左侧：对话列表 -->
    <div class="sidebar" v-if="!sideCollapsed">
      <div class="side-header">
        <div style="flex-direction: row; align-items: center;">
          <div class="hdr-btn" @click="showSettings = true" style="margin-left: 0; margin-right: 6px; background-color: rgba(124, 77, 255, 0.15);">
            <text class="hdr-btn-t" style="color: #b388ff; font-weight: bold;">设</text>
          </div>
          <div class="hdr-btn" @click="showPresetPanel = true" style="margin-left: 0; margin-right: 6px; background-color: rgba(0, 230, 118, 0.15);">
            <text class="hdr-btn-t" style="color: #00e676; font-weight: bold;">预</text>
          </div>
        </div>
        <div class="side-btns">
          <div class="hdr-btn" @click="createNewChat">
            <text class="hdr-btn-t">+</text>
          </div>
          <div class="hdr-btn" @click="sideCollapsed = true">
            <text class="hdr-btn-t"><</text>
          </div>
        </div>
      </div>

      <!-- 模型选择器 -->
      <div class="model-section">
        <div class="model-cur" @click="showModelPanel = !showModelPanel">
          <div class="model-dot"></div>
          <text class="model-cur-t">{{ currentModelName }}</text>
          <text class="model-arr">{{ showModelPanel ? '▲' : '▼' }}</text>
        </div>
        <div v-if="showModelPanel" class="model-list-wrap">
          <scroller class="model-list-scroll">
            <div v-if="modelLoading" class="model-loading">
              <text class="model-loading-t">扫描节点...</text>
            </div>
            <div v-for="(m, mIdx) in modelList" :key="'mdl-'+mIdx"
                 :class="['mdl-item', m.id === model ? 'mdl-active' : '']"
                 @click="selectModel(m)">
              <text :class="['mdl-name', m.id === model ? 'text-accent' : '']">{{ m.name || m.id }}</text>
            </div>
            <div v-if="!modelLoading && modelList.length === 0" class="model-loading">
              <text class="model-loading-t">无可用模型</text>
            </div>
          </scroller>
          <div class="mdl-refresh" @click="fetchModels">
            <text class="mdl-refresh-t">刷新节点</text>
          </div>
        </div>
      </div>

      <scroller class="side-scroll">
        <div v-for="(chat, ci) in chatList" :key="'cl-'+chat.id"
             :class="['cl-item', isCurrentChat(chat) ? 'cl-active' : '']">
          <div class="cl-body" @click="switchChat(chat)">
            <div class="cl-row1">
              <text :class="['cl-name', isCurrentChat(chat) ? 'text-accent' : '']">{{ chat.name }}</text>
              <text class="cl-time">{{ fmtRelative(chat.lastTime) }}</text>
            </div>
            <text class="cl-preview">{{ chat.lastMsg || '...' }}</text>
          </div>
          <div class="cl-del" @click="deleteChat(chat)">
            <text class="cl-del-t" style="pointer-events: none;">×</text>
          </div>
        </div>
        <div v-if="chatList.length === 0" class="side-empty">
          <text class="side-empty-t">暂无时间线</text>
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
          <text class="top-label">{{ isLoading ? '推演中...' : (Fetch ? '神经连接正常' : '离线') }}</text>
        </div>
        <text class="top-model" @click="showModelPanel = true">{{ currentModelName }}</text>
      </div>

      <div class="chat-main">
        <scroller class="msg-scroll" ref="msgScroll">
          <div v-if="messages.length === 0" class="welcome">
            <text class="welcome-t1">AI 酒馆</text>
            <text class="welcome-t2">准备好开启新的故事了吗？</text>
            <div class="quick-row">
              <div class="quick-btn" @click="quickSend('我们来一场赛博朋克背景的文字冒险吧。')">
                <text class="quick-t">文字冒险</text>
              </div>
              <div class="quick-btn" @click="quickSend('扮演一个傲娇的魔法师，和我打招呼。')">
                <text class="quick-t">角色扮演</text>
              </div>
            </div>
          </div>

          <div class="msg-list">
            <div v-for="(msg, mi) in messages" :key="'m-'+mi+'-'+(getContentLen(msg))"
                 :ref="'msgNode'+mi"
                 :class="['msg-row', msg.role === 'user' ? 'msg-row-r' : 'msg-row-l']">
              <div class="msg-av av-a" v-if="msg.role !== 'user'">
                <text class="av-t">AI</text>
              </div>
              <div :class="['msg-bbl', msg.role === 'user' ? 'bbl-u' : 'bbl-a', selectedMsgIndex === mi ? 'bbl-sel' : '']"
                   @click="onMsgTap(mi)">
                <template v-for="(p, pi) in parseContent(msg.content)">
                  <div v-if="p.type === 'think'" :key="'pk'+pi" class="msg-think">
                    <text class="msg-think-t">{{ p.text }}</text>
                  </div>
                  <text v-else-if="p.type === 'text'" :key="'pt'+pi" :class="['msg-txt', msg.role === 'user' ? 'txt-u' : 'txt-a']">{{ p.text }}</text>
                  <image v-else-if="p.type === 'image'" :key="'pi'+pi" class="msg-img" :src="p.src" resize="cover"></image>
                </template>
              </div>
              <div class="msg-av av-u" v-if="msg.role === 'user'">
                <text class="av-t">Me</text>
              </div>
            </div>

            <div v-if="isLoading && !streamHasContent" class="typing-row">
              <text class="typing-t">正在编织命运的纺线...</text>
            </div>
          </div>
          <div ref="bottomAnchor" style="height:2px;"></div>
        </scroller>
      </div>

      <!-- 输入栏 -->
      <div class="input-bar-wrap">
        <div class="img-preview-bar" v-if="pendingImages.length > 0">
          <div v-for="(img, ii) in pendingImages" :key="'pimg-'+ii" class="img-preview-item">
            <image class="img-preview-thumb" :src="img"></image>
            <div class="img-preview-del" @click="removePendingImage(ii)">
              <text class="img-preview-del-t">×</text>
            </div>
          </div>
        </div>
        <div class="input-bar">
          <div class="inp-field" @click="openKeyboard('input')">
            <text class="inp-ph" v-if="!inputText">{{ editingIndex !== null ? '正在重写命运...' : '输入你的行动或对话...' }}</text>
            <text class="inp-val" v-if="inputText">{{ inputText }}</text>
          </div>
          <div class="inp-btns">
            <div class="ibtn" @click="openGallery">
              <text class="ibtn-t">图片</text>
            </div>
            <div class="ibtn" @click="clearInput" v-if="inputText || pendingImages.length > 0">
              <text class="ibtn-t">清空</text>
            </div>
            <div class="ibtn" @click="regenerate" v-if="canRegenerate && !isLoading">
              <text class="ibtn-t regen-t">重抽</text>
            </div>
            <div class="ibtn" @click="stopStream" v-if="isLoading">
              <text class="ibtn-t stop-t">打断</text>
            </div>
            <div :class="['send-btn', canSend ? 'send-on' : '']" @click="sendMessage">
              <text :class="['send-t', canSend ? 'send-t-on' : '']">发送</text>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：操作面板 -->
    <div class="ops">
      <div class="ops-header">
        <text class="ops-title">控制台</text>
      </div>
      <scroller class="ops-scroll">
        <div class="ops-section" v-if="selectedMsgIndex === null">
          <text class="ops-sec-title">记忆锚点</text>
          <scroller class="nav-scroll">
            <div v-for="(msg, ni) in messages" :key="'nav-'+ni"
                 :class="['nav-item', selectedMsgIndex === ni ? 'nav-active' : '']"
                 @click="scrollToMsg(ni)">
              <div :class="['nav-dot', msg.role === 'user' ? 'nav-dot-u' : 'nav-dot-a']"></div>
              <text class="nav-text">{{ getDisplayText(msg).slice(0, 15) || '...' }}</text>
            </div>
          </scroller>
        </div>

        <div class="ops-section" v-if="selectedMsgIndex !== null && messages[selectedMsgIndex]">
          <text class="ops-sec-title">节点操作 #{{ selectedMsgIndex }}</text>
          <div class="ops-sel-preview">
            <text class="ops-sel-role">{{ messages[selectedMsgIndex].role === 'user' ? '你' : 'AI' }}</text>
            <text class="ops-sel-text">{{ getDisplayText(messages[selectedMsgIndex]).slice(0, 40) }}...</text>
          </div>
          <div class="ops-action-btns">
            <div class="ops-abtn" @click="copyMessage">
              <text class="ops-abtn-t">复制</text>
            </div>
            <div class="ops-abtn" @click="editMessage(selectedMsgIndex)">
              <text class="ops-abtn-t">编辑</text>
            </div>
            <div class="ops-abtn ops-abtn-red" @click="deleteMessage(selectedMsgIndex)">
              <text class="ops-abtn-t-red">抹除</text>
            </div>
          </div>
          <div class="ops-fork-btn" @click="saveAsPreset(selectedMsgIndex)">
            <text class="ops-fork-t">★ 截止到此消息保存为预设</text>
          </div>
          <div class="ops-fork-btn" @click="forkChatAtSelected">
            <text class="ops-fork-t">⑂ 截到此处创建副本</text>
          </div>
          <div class="ops-cancel" @click="selectedMsgIndex = null">
            <text class="ops-cancel-t">取消选中</text>
          </div>
        </div>
        <div style="height: 66px;"></div>
      </scroller>

      <div class="ops-bottom">
        <div class="ops-bbtn" @click="scrollToBottom" v-if="selectedMsgIndex === null">
          <text class="ops-bbtn-t">跃迁至最新</text>
        </div>
        <div class="ops-bbtn" @click="createNewChat">
          <text class="ops-bbtn-t">新建对话</text>
        </div>
      </div>
    </div>

    <!-- 核心设置悬浮卡片 -->
    <div class="modal-mask" v-if="showSettings">
      <div class="modal-card">
        <text class="modal-title">核心设置</text>
        <scroller class="modal-body">
          <text class="modal-label">通信密钥 (API Key)</text>
          <div class="modal-input" @click="openKeyboard('apikey')">
            <text class="modal-input-t">{{ apiKey ? (apiKey.slice(0,6) + '...' + apiKey.slice(-4)) : '点击输入密钥...' }}</text>
          </div>

          <text class="modal-label">API 端点</text>
          <div class="modal-input" @click="openKeyboard('apibase')">
            <text class="modal-input-t">{{ apiBase || '' }}</text>
          </div>

          <div style="flex-direction: row; margin-top: 12px;">
            <div style="flex: 1; margin-right: 10px;">
              <text class="modal-label">总消息保留数</text>
              <div class="modal-input" @click="openKeyboard('totalRetention')">
                <text class="modal-input-t">{{ totalRetention }}</text>
              </div>
            </div>
            <div style="flex: 1;">
              <text class="modal-label">思维链保持数</text>
              <div class="modal-input" @click="openKeyboard('cotRetention')">
                <text class="modal-input-t">{{ cotRetention }}</text>
              </div>
            </div>
          </div>
          <text class="modal-hint" style="text-align: left; color: #4a4f65;">-1 表示不限制。保持数仅限最近 n 条保留思维链。</text>
        </scroller>
        <div class="modal-footer">
          <div class="modal-btn" @click="showSettings = false">
            <text class="modal-btn-t">完 成</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 预设选择悬浮卡片 -->
    <div class="modal-mask" v-if="showPresetPanel">
      <div class="modal-card">
        <text class="modal-title">预设上下文</text>
        <scroller class="modal-body">
          <div :class="['mdl-item', currentPresetName === '' ? 'mdl-active' : '']"
               style="height: 40px;"
               @click="currentPresetName = ''; showPresetPanel = false; scheduleSave();">
            <text :class="['mdl-name', currentPresetName === '' ? 'text-accent' : '']">（空）</text>
          </div>
          <div v-for="(p, pi) in presets" :key="'pre-'+pi"
               :class="['mdl-item', currentPresetName === p.name ? 'mdl-active' : '']"
               style="height: 40px; flex-direction: row; align-items: center; justify-content: space-between;">
            <div style="flex: 1; height: 40px; justify-content: center;" @click="currentPresetName = p.name; showPresetPanel = false; scheduleSave();">
              <text :class="['mdl-name', currentPresetName === p.name ? 'text-accent' : '']">{{ p.name }}</text>
            </div>
            <div class="cl-del" @click="deletePreset(pi)">
              <text class="cl-del-t" style="pointer-events: none;">×</text>
            </div>
          </div>
          <div v-if="presets.length === 0" style="padding: 20px; align-items: center;">
            <text style="color: #4a4f65; font-size: 12px;">暂无预设，选中消息后可保存</text>
          </div>
        </scroller>
        <div class="modal-footer">
          <div class="modal-btn" @click="showPresetPanel = false">
            <text class="modal-btn-t">关 闭</text>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { CHATS_API_URL, createChatImageUrl, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';

export default {
  onShow: function() {
    markDesktopActivity(this, 'apps_chats');
  },
  onHide: function() {
    clearDesktopActivity(this, 'apps_chats');
  },
  onUnload: function() {
    clearDesktopActivity(this, 'apps_chats');
  },
  data: function() {
    return {
      bridge: null,
      Fetch: null,
      fetchUpdateToken: null,
      Dbase: null,
      shell: null,

      // 系统配置
      apiKey: '', // 默认置空
      apiBase: CHATS_API_URL,
      totalRetention: -1,
      cotRetention: -1,
      model: 'deepseek',
      showSettings: false,

      messages: [],
      messageStore: {},
      chatList: [],
      currentChatId: '',
      chatCounter: 0,
      inputText: '',
      pendingImages: [],
      isLoading: false,
      streamHandle: null,
      streamTimer: null,
      streamBuffer: '',
      streamAssistantIndex: null,
      streamStatus: 0,
      streamCleanupTimer: null,
      pendingStreamHandles: [],
      saveTimer: null,
      sideCollapsed: false,
      editingIndex: null,
      selectedMsgIndex: null,

      showModelPanel: false,
      modelList: [],
      modelLoading: false,

      // 预设系统
      presets: [], // [{ name: '', messages: [] }]
      currentPresetName: '',
      showPresetPanel: false
    }
  },

  computed: {
    canSend: function() {
      var hasContent = this.inputText.trim().length > 0 || this.pendingImages.length > 0;
      return hasContent && !this.isLoading;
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

  beforeDestroy: function() {
    clearDesktopActivity(this, 'apps_chats');
    try { this.stopStream(); } catch(e) {}
    if (this.streamCleanupTimer) { clearInterval(this.streamCleanupTimer); this.streamCleanupTimer = null; }
    if (this.fetchUpdateToken) {
      releaseFetchUpdater(this.fetchUpdateToken);
      this.fetchUpdateToken = null;
    }
  },

  methods: {
    // ========== 初始化 ==========
    initBridge: function() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
            this.fetchUpdateToken = acquireFetchUpdater(this.Fetch, 32);
          }
          if (M.Datas) { this.Dbase = M.Datas; }
          else if (M.Dbase) { this.Dbase = M.Dbase; }
          if (M.Shell) { this.shell = M.Shell; }
        }
      } catch (e) {}
      this.loadData();
      this.fetchModels();
    },

    // ========== 模型管理 ==========
    fetchModels: function() {
      if (!this.Fetch) return;
      if (!this.apiKey) {
        this.modelLoading = false;
        return;
      }
      this.modelLoading = true;
      var self = this;
      var p = this.Fetch.fetch(this.apiBase + '/models', {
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

    // ========== 键盘与图库 (带模式隔离的安全软键盘) ==========
    openKeyboard: async function(mode) {
      var self = this;
      if (this.isLoading && this.editingIndex === null && mode !== 'apikey') return;

      var initText = '';
      if (mode === 'edit' && self.editingIndex !== null) {
        initText = self.getDisplayText(self.messages[self.editingIndex]);
      } else if (mode === 'apikey') {
        initText = self.apiKey;
      } else if (mode === 'apibase') {
        initText = self.apiBase;
      } else if (mode === 'totalRetention') {
        initText = String(self.totalRetention);
      } else if (mode === 'cotRetention') {
        initText = String(self.cotRetention);
      } else if (mode === 'presetName') {
        initText = '新预设';
      } else {
        mode = 'input';
        initText = self.inputText;
      }

      var input = await openKeyboard(initText);
      if (input === null) return;

      if (mode === 'edit') {
        self.applyEdit(input);
      } else if (mode === 'presetName') {
        self.applyPresetSave(input);
      } else if (mode === 'apikey') {
        self.apiKey = input.trim();
        self.scheduleSave();
        self.fetchModels();
      } else if (mode === 'apibase') {
        var url = input.trim();
        if (url && url.endsWith('/')) url = url.slice(0, -1);
        self.apiBase = url;
        self.scheduleSave();
      } else if (mode === 'totalRetention') {
        var val = parseInt(input.trim());
        if (!isNaN(val)) {
          self.totalRetention = val;
          self.scheduleSave();
        }
      } else if (mode === 'cotRetention') {
        var val2 = parseInt(input.trim());
        if (!isNaN(val2)) {
          self.cotRetention = val2;
          self.scheduleSave();
        }
      } else {
        self.inputText = input;
      }
    },

    openGallery: function() {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;
      if (typeof $falcon === 'undefined') return;
      try {
        $falcon.navTo('tools_gallery', { from: 'apps_chats' });
        var handler = function(e) {
          $falcon.off('tools_gallery', handler);
          var p = '';
          if (typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          if (!p) return;
          self.uploadImageToPending(p);
        };
        $falcon.on('tools_gallery', handler);
      } catch(e) {}
    },

    uploadImageToPending: function(localPath) {
      var self = this;
      var path = String(localPath || '').replace(/^file:\/\//, '');
      if (!path) return;

      if (this.shell && this.shell.exec) {
        try {
          var cmd = 'base64 -w 0 "' + path + '"';
          var r = this.shell.exec(cmd);
          var base64Data = '';
          if (r && typeof r === 'object' && typeof r.output === 'string') {
            base64Data = r.output.trim();
          } else if (r && typeof r === 'string') {
            base64Data = r.trim();
          }
          if (base64Data && base64Data.length > 0) {
            var ext = path.split('.').pop().toLowerCase();
            var mime = 'image/jpeg';
            if (ext === 'png') mime = 'image/png';
            else if (ext === 'gif') mime = 'image/gif';
            else if (ext === 'webp') mime = 'image/webp';
            var base64Url = 'data:' + mime + ';base64,' + base64Data;
            self.pendingImages.push(base64Url);
            return;
          }
        } catch(e) {}
      }
      self.pendingImages.push('file://' + path);
    },

    removePendingImage: function(index) {
      this.pendingImages.splice(index, 1);
    },

    // ========== 消息操作 ==========
    onMsgTap: function(index) {
      this.selectedMsgIndex = (this.selectedMsgIndex === index) ? null : index;
    },

    copyMessage: function() {
      if (this.selectedMsgIndex === null || !this.messages[this.selectedMsgIndex]) return;
      var text = this.getDisplayText(this.messages[this.selectedMsgIndex]);
      try {
        if (this.Dbase) {
          var arr = [];
          var r = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
          var idx = arr.indexOf(text);
          if (idx >= 0) arr.splice(idx, 1);
          arr.unshift(text);
          if (arr.length > 50) arr = arr.slice(0, 50);
          this.Dbase.write('tools_clipboard_history', arr);
        }
      } catch(e) {}
      this.selectedMsgIndex = null;
    },

    editMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.editingIndex = index;
      this.selectedMsgIndex = null;
      this.openKeyboard('edit'); // 传入 edit 模式，不再污染 inputText
    },

    applyEdit: function(newContent) {
      if (this.editingIndex === null) return;
      if (!newContent || !newContent.trim()) {
        this.editingIndex = null;
        return;
      }
      var index = this.editingIndex;
      this.messages[index].content = newContent.trim();
      if (this.messages[index].role === 'user') {
        this.messages.splice(index + 1);
        this.maybeRenameChat(newContent);
      }
      // 强制刷新
      this.messages = this.messages.slice();
      this.messageStore[this.currentChatId] = this.messages;
      this.editingIndex = null;
      this.scheduleSave();
    },

    deleteMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.messages.splice(index, 1);
      this.messages = this.messages.slice();
      this.messageStore[this.currentChatId] = this.messages;
      this.selectedMsgIndex = null;
      var lastMsg = '';
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].content) {
          lastMsg = this.getDisplayText(this.messages[i]);
          break;
        }
      }
      this.touchChat(this.currentChatId, lastMsg);
      this.scheduleSave();
    },

    // ========== 截到此处创建副本 ==========
    forkChatAtSelected: function() {
      if (this.selectedMsgIndex === null) return;
      var cutIndex = this.selectedMsgIndex;

      var forkedMessages = [];
      for (var i = 0; i <= cutIndex; i++) {
        var original = this.messages[i];
        if (!original) continue;
        var contentCopy;
        if (typeof original.content === 'string') {
          contentCopy = original.content;
        } else if (Array.isArray(original.content)) {
          contentCopy = JSON.parse(JSON.stringify(original.content));
        } else {
          contentCopy = original.content;
        }
        forkedMessages.push({ role: original.role, content: contentCopy });
      }
      if (forkedMessages.length === 0) return;

      var newId = String(Date.now()) + '_' + String(++this.chatCounter);
      var forkName = '分支';
      for (var j = 0; j < forkedMessages.length; j++) {
        if (forkedMessages[j].role === 'user') {
          var t = this.getDisplayText(forkedMessages[j]);
          if (t.length > 12) t = t.slice(0, 12) + '...';
          if (t) forkName = '⑂ ' + t;
          break;
        }
      }

      var lastPreview = this.getDisplayText(forkedMessages[forkedMessages.length - 1]);
      if (lastPreview.length > 30) lastPreview = lastPreview.slice(0, 30);

      this.messageStore[newId] = forkedMessages;
      this.chatList.unshift({
        id: newId,
        name: forkName,
        lastMsg: lastPreview,
        lastTime: Math.floor(Date.now() / 1000)
      });

      this.currentChatId = newId;
      this.messages = this.messageStore[newId];
      this.selectedMsgIndex = null;
      this.pendingImages = [];

      this.chatList = this.chatList.slice();
      this.scheduleSave();
      this.scrollToBottom();
    },

    saveAsPreset: function(index) {
      if (index === null || !this.messages[index]) return;
      this.editingIndex = index;
      this.openKeyboard('presetName');
    },

    applyPresetSave: function(name) {
      if (!name || !name.trim()) return;
      var index = this.editingIndex;
      if (index === null || !this.messages[index]) return;
      
      var presetMessages = [];
      for (var i = 0; i <= index; i++) {
        var original = this.messages[i];
        if (!original) continue;
        var contentCopy;
        if (typeof original.content === 'string') {
          contentCopy = original.content;
        } else if (Array.isArray(original.content)) {
          contentCopy = JSON.parse(JSON.stringify(original.content));
        } else {
          contentCopy = original.content;
        }
        presetMessages.push({ role: original.role, content: contentCopy });
      }

      // 检查是否已存在同名预设
      var found = -1;
      for (var j = 0; j < this.presets.length; j++) {
        if (this.presets[j].name === name) { found = j; break; }
      }
      if (found >= 0) {
        this.presets[found].messages = presetMessages;
      } else {
        this.presets.push({ name: name, messages: presetMessages });
      }
      
      this.editingIndex = null;
      this.selectedMsgIndex = null;
      this.scheduleSave();
    },

    deletePreset: function(index) {
      if (typeof index !== 'number' || !this.presets[index]) return;
      var p = this.presets[index];
      if (p && p.name === this.currentPresetName) {
        this.currentPresetName = '';
      }
      this.presets.splice(index, 1);
      this.presets = JSON.parse(JSON.stringify(this.presets)); // 彻底破坏并重建对象，强制触发所有监听器
      this.scheduleSave();
    },

    // ========== 对话管理 ==========
    createNewChat: function() {
      if (this.isLoading) this.stopStream();
      var id = String(Date.now()) + '_' + String(++this.chatCounter);
      var name = '新对话 ' + this.chatCounter;
      this.chatList.unshift({ id: id, name: name, lastMsg: '', lastTime: Math.floor(Date.now() / 1000) });
      this.chatList = JSON.parse(JSON.stringify(this.chatList));
      this.currentChatId = id;
      if (!this.messageStore[id]) this.messageStore[id] = [];
      this.messages = this.messageStore[id];
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.scheduleSave();
    },

    switchChat: function(chat) {
      if (!chat) return;
      if (this.isLoading) this.stopStream();
      this.currentChatId = String(chat.id);
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
      this.selectedMsgIndex = null;
      this.pendingImages = [];
      this.scheduleSave();
    },

    deleteChat: function(chat) {
      if (!chat) return;
      var sid = String(chat.id);
      var index = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) { index = i; break; }
      }
      if (index === -1) return;

      // 移除对话
      this.chatList.splice(index, 1);
      this.chatList = JSON.parse(JSON.stringify(this.chatList));

      // 清理消息
      if (this.messageStore[sid]) {
        delete this.messageStore[sid];
      }

      // 自动切换
      if (String(this.currentChatId) === sid) {
        if (this.chatList.length > 0) {
          this.currentChatId = String(this.chatList[0].id);
          if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
          this.messages = this.messageStore[this.currentChatId];
        } else {
          this.createNewChat();
        }
      }
      this.selectedMsgIndex = null;
      this.scheduleSave();
    },

    isCurrentChat: function(chat) {
      return chat && String(chat.id) === String(this.currentChatId);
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
        if (lastMsg) c.lastMsg = String(lastMsg).slice(0, 30);
        c.lastTime = time;
        if (found > 0) { this.chatList.splice(found, 1); this.chatList.unshift(c); }
      } else {
        this.chatList.unshift({ id: sid, name: '对话', lastMsg: (lastMsg || '').slice(0, 30), lastTime: time });
      }
      this.chatList = this.chatList.slice();
      this.scheduleSave();
    },

    maybeRenameChat: function(text) {
      var sid = String(this.currentChatId);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) {
          var name = this.chatList[i].name || '';
          if (name.indexOf('对话') === 0 || name.indexOf('新对话') === 0) {
            var t = (text || '').trim();
            if (t.length > 14) t = t.slice(0, 14) + '...';
            if (t.length > 0) this.chatList[i].name = t;
          }
          break;
        }
      }
    },

    // ========== 输入与发送 ==========
    clearInput: function() {
      this.inputText = '';
      this.pendingImages = [];
      this.editingIndex = null;
    },

    quickSend: function(q) {
      this.inputText = q;
      this.sendMessage();
    },

    buildUserContent: function(text, images) {
      var hasText = text && text.trim().length > 0;
      var hasImages = images && images.length > 0;
      if (hasText && !hasImages) return text.trim();
      var parts = [];
      if (hasText) parts.push({ type: 'text', text: text.trim() });
      if (hasImages) {
        for (var i = 0; i < images.length; i++) {
          parts.push({ type: 'image_url', image_url: { url: images[i] } });
        }
      }
      if (!hasText && hasImages) parts.unshift({ type: 'text', text: '请描述这张图片' });
      return parts;
    },

    sendMessage: function() {
      if (!this.Fetch || !this.canSend) return;
      this.ensureState();
      var self = this;

      if (!self.apiKey) {
        self.messages.push({ role: 'assistant', content: '【系统提示】请先点击左上角「设」配置 API Key。' });
        self.scrollToBottom();
        return;
      }

      var text = self.inputText.trim();
      var images = self.pendingImages.slice();
      var content = self.buildUserContent(text, images);

      self.inputText = '';
      self.pendingImages = [];
      self.messages.push({ role: 'user', content: content });
      self.isLoading = true;

      var displayText = text || (images.length > 0 ? '[图片]' : '');
      self.touchChat(self.currentChatId, displayText);
      self.maybeRenameChat(displayText);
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
      
      if (!this.apiKey) {
        this.messages.push({ role: 'assistant', content: '【系统提示】请先点击左上角「设」配置 API Key。' });
        this.scrollToBottom();
        return;
      }

      var last = -1;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].role === 'user') { last = i; break; }
      }
      if (last < 0) return;
      this.messages = this.messages.slice(0, last + 1);
      this.messageStore[this.currentChatId] = this.messages;
      this.isLoading = true;
      this.scheduleSave();
      var api = [];
      for (var j = 0; j < this.messages.length; j++) {
        api.push({ role: this.messages[j].role, content: this.messages[j].content });
      }
      this.doRequest(api);
    },

    // ========== 网络请求 ==========
    doRequest: function(apiMessages) {
      var self = this;

      // 1. 处理总消息保留数 (不计入预设)
      var filtered = apiMessages;
      if (self.totalRetention > 0 && apiMessages.length > self.totalRetention) {
        filtered = apiMessages.slice(-self.totalRetention);
      }

      // 2. 注入预设上下文 (始终保留在最前面，不计入消息数限制)
      if (self.currentPresetName) {
        var p = null;
        for (var i = 0; i < self.presets.length; i++) {
          if (self.presets[i].name === self.currentPresetName) { p = self.presets[i]; break; }
        }
        if (p && Array.isArray(p.messages)) {
          filtered = p.messages.concat(filtered);
        }
      }

      // 3. 处理思维链保持数 (包括预设在内的所有消息)
      if (self.cotRetention >= 0) {
        var cotLimit = self.cotRetention;
        var startCleaningIdx = filtered.length - cotLimit - 1;
        var newFiltered = [];
        for (var j = 0; j < filtered.length; j++) {
          var msg = filtered[j];
          var newMsg = { role: msg.role, content: msg.content };
          if (j <= startCleaningIdx && typeof msg.content === 'string') {
            newMsg.content = msg.content.replace(/<think>[\s\S]*?<\/think>/g, '');
          }
          newFiltered.push(newMsg);
        }
        filtered = newFiltered;
      }

      var hasVision = false;
      for (var k = 0; k < filtered.length; k++) {
        if (Array.isArray(filtered[k].content)) { hasVision = true; break; }
      }
      var body = { model: self.model, messages: filtered, stream: true };
      if (hasVision) body.max_tokens = 4096;

      if (self.Fetch.fetchStream) {
        self.startStream(filtered, body);
        return;
      }

      body.stream = false;
      var p = self.Fetch.fetch(self.apiBase + '/chat/completions', {
        method: 'POST', timeout: 120,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + self.apiKey },
        body: JSON.stringify(body)
      });
      p.then(function(res) {
        if (res.ok) {
          var text = '';
          try { text = res.text ? res.text() : res.body || res._body || ''; } catch(e) { text = ''; }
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
        self.messageStore[self.currentChatId] = self.messages;
        self.scheduleSave();
        self.scrollToBottom();
      }).catch(function(err) {
        self.messages.push({ role: 'assistant', content: '[网络错误: ' + (err.message || String(err)) + ']' });
        self.isLoading = false;
        self.messageStore[self.currentChatId] = self.messages;
        self.scheduleSave();
      });
    },

    // ========== 流式处理 ==========
    startStream: function(apiMessages, body) {
      if (!this.Fetch || !this.Fetch.fetchStream) return;
      this.stopStream();
      this.messages.push({ role: 'assistant', content: '' });
      this.streamAssistantIndex = this.messages.length - 1;
      this.isLoading = true;

      this.streamHandle = this.Fetch.fetchStream(this.apiBase + '/chat/completions', {
        method: 'POST', timeout: 120,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + this.apiKey },
        body: JSON.stringify(body)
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
      this.messageStore[this.currentChatId] = this.messages;
      this.scheduleSave();
    },

    endStreamError: function(err) {
      var idx = this.streamAssistantIndex;
      if (idx !== null && this.messages[idx] && !this.messages[idx].content) {
        this.messages[idx].content = '[错误: ' + (err || '未知') + ']';
      }
      this.cleanStream();
      this.isLoading = false;
      this.messageStore[this.currentChatId] = this.messages;
      this.scheduleSave();
    },

    stopStream: function() {
      if (this.streamHandle) { try { this.streamHandle.abort(); } catch(e) {} }
      this.cleanStream();
      this.isLoading = false;
    },

    enqueueStreamHandleForDestroy: function(handle) {
      if (!handle) return;
      try {
        if (handle.isFinished && handle.isFinished()) {
          try { handle.destroy && handle.destroy(); } catch(e) {}
          return;
        }
      } catch(e) {}

      var id = '';
      try { id = String(handle._sessionId || ''); } catch(e) { id = ''; }
      for (var i = 0; i < this.pendingStreamHandles.length; i++) {
        if (this.pendingStreamHandles[i] && this.pendingStreamHandles[i].id === id && id) return;
      }
      this.pendingStreamHandles.push({ id: id, handle: handle, addedAt: Date.now() });
      this.scheduleStreamHandleCleanup();
    },

    scheduleStreamHandleCleanup: function() {
      var self = this;
      if (self.streamCleanupTimer) return;
      self.streamCleanupTimer = setInterval(function() {
        if (!self.pendingStreamHandles || self.pendingStreamHandles.length === 0) {
          clearInterval(self.streamCleanupTimer);
          self.streamCleanupTimer = null;
          return;
        }

        var keep = [];
        for (var i = 0; i < self.pendingStreamHandles.length; i++) {
          var item = self.pendingStreamHandles[i];
          if (!item || !item.handle) continue;

          var finished = false;
          try { finished = item.handle.isFinished && item.handle.isFinished(); } catch(e) { finished = true; }
          if (finished) {
            try { item.handle.destroy && item.handle.destroy(); } catch(e) {}
            continue;
          }
          keep.push(item);
        }
        self.pendingStreamHandles = keep;
      }, 200);
    },

    cleanStream: function() {
      if (this.streamTimer) { clearInterval(this.streamTimer); this.streamTimer = null; }
      if (this.streamHandle) { this.enqueueStreamHandleForDestroy(this.streamHandle); this.streamHandle = null; }
      this.streamBuffer = '';
      this.streamAssistantIndex = null;
      this.streamStatus = 0;
    },

    // ========== 滚动 ==========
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

    // ========== 工具方法 ==========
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

    getContentLen: function(msg) {
      if (!msg || !msg.content) return 0;
      if (typeof msg.content === 'string') return msg.content.length;
      return JSON.stringify(msg.content).length;
    },

    getDisplayText: function(msg) {
      if (!msg) return '';
      var c = msg.content;
      if (!c) return '';
      if (typeof c === 'string') return c;
      if (Array.isArray(c)) {
        var texts = [];
        for (var i = 0; i < c.length; i++) {
          if (c[i] && c[i].type === 'text' && c[i].text) {
            texts.push(c[i].text);
          } else if (c[i] && c[i].type === 'image_url') {
            texts.push('[图片]');
          }
        }
        return texts.join(' ');
      }
      return String(c);
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      if (/^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u)) return true;
      if (/^file:\/\/.+\.(png|jpe?g|gif|webp|bmp)$/i.test(u)) return true;
      return false;
    },

    parseContent: function(content) {
      if (!content) return [{ type: 'text', text: '' }];
      if (Array.isArray(content)) {
        var parts = [];
        for (var i = 0; i < content.length; i++) {
          var item = content[i];
          if (item.type === 'text' && item.text) {
            parts.push({ type: 'text', text: item.text });
          } else if (item.type === 'image_url' && item.image_url && item.image_url.url) {
            parts.push({ type: 'image', src: item.image_url.url });
          }
        }
        if (parts.length === 0) parts.push({ type: 'text', text: '' });
        return parts;
      }
      var s = String(content);
      if (!s) return [{ type: 'text', text: '' }];
      
      var result = [];
      // 1. 匹配 <image>内容</image> 标签
      // 2. 匹配 <think>内容</think> 标签 (思维链)
      // 3. 匹配普通的 http/https 链接
      var re = /(<image>([\s\S]*?)<\/image>)|(<think>([\s\S]*?)<\/think>)|(https?:\/\/[^\s]+)/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          result.push({ type: 'text', text: s.slice(last, idx) });
        }
        
        if (m[1]) {
          // 匹配到了 <image> 标签
          var tagContent = m[2] || '';
          var imgSrc = createChatImageUrl(tagContent);
          result.push({ type: 'image', src: imgSrc });
        } else if (m[3]) {
          // 匹配到了 <think> 标签
          var thinkContent = m[4] || '';
          result.push({ type: 'think', text: thinkContent.trim() });
        } else if (m[5]) {
          // 匹配到了普通 URL
          var url = m[5];
          if (this.isImageUrl(url)) {
            result.push({ type: 'image', src: url });
          } else {
            result.push({ type: 'text', text: url });
          }
        }
        last = idx + m[0].length;
      }
      if (last < s.length) result.push({ type: 'text', text: s.slice(last) });
      if (result.length === 0) result.push({ type: 'text', text: s });
      return result;
    },

    // ========== 数据持久化 ==========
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
          if (typeof s.apiKey === 'string') this.apiKey = s.apiKey; // 读取保存的 Key
          if (typeof s.apiBase === 'string') this.apiBase = s.apiBase;
          if (typeof s.totalRetention === 'number') this.totalRetention = s.totalRetention;
          if (typeof s.cotRetention === 'number') this.cotRetention = s.cotRetention;
          
          if (Array.isArray(s.presets)) this.presets = s.presets;
          if (typeof s.currentPresetName === 'string') this.currentPresetName = s.currentPresetName;
          
          // 兼容旧版数据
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
      if (this.currentChatId) {
        this.messageStore[this.currentChatId] = this.messages;
      }
      try {
        this.Dbase.write('ai_chat_history', {
          chatList: this.chatList,
          messageStore: this.messageStore,
          currentChatId: this.currentChatId,
          chatCounter: this.chatCounter,
          model: this.model,
          sideCollapsed: this.sideCollapsed,
          apiKey: this.apiKey, // 保存 Key
          apiBase: this.apiBase,
          totalRetention: this.totalRetention,
          cotRetention: this.cotRetention,
          presets: this.presets,
          currentPresetName: this.currentPresetName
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
    }
  }
}
</script>
<style scoped>
/* =========================================
   AI 酒馆 · 深渊主题 v2
   ========================================= */
.app {
  flex: 1;
  height: 100%;
  background-color: #0d0f14;
  flex-direction: row;
}

.text-accent {
  color: #7c4dff;
  font-weight: bold;
}

/* ===== 左侧边栏 ===== */
.sidebar {
  width: 168px;
  height: 100%;
  background-color: #12141c;
  flex-direction: column;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.05);
}

.side-header {
  height: 36px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 8px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.05);
  background-color: #161922;
  flex-shrink: 0;
}

.side-btns {
  flex-direction: row;
}

.hdr-btn {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  background-color: rgba(255,255,255,0.05);
  justify-content: center;
  align-items: center;
  margin-left: 6px;
}

.hdr-btn-t {
  color: #9499b0;
  font-size: 14px;
}

/* ===== 模型选择器（左侧栏内） ===== */
.model-section {
  padding-left: 8px;
  padding-right: 8px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.05);
  flex-shrink: 0;
}

.model-cur {
  height: 30px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  background-color: #1a1d27;
  border-radius: 6px;
  padding-left: 8px;
  padding-right: 8px;
  border-width: 1px;
  border-color: rgba(124,77,255,0.15);
}

.model-dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  background-color: #7c4dff;
  margin-right: 6px;
  flex-shrink: 0;
}

.model-cur-t {
  color: #c0c4d6;
  font-size: 11px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.model-arr {
  color: #62677d;
  font-size: 9px;
  margin-left: 4px;
}

.model-list-wrap {
  margin-top: 6px;
  background-color: #1a1d27;
  border-radius: 6px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
  overflow: hidden;
}

.model-list-scroll {
  max-height: 100px;
}

.model-loading {
  height: 28px;
  justify-content: center;
  align-items: center;
}

.model-loading-t {
  color: #62677d;
  font-size: 10px;
}

.mdl-item {
  height: 28px;
  padding-left: 10px;
  padding-right: 10px;
  justify-content: center;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.02);
}

.mdl-active {
  background-color: rgba(124, 77, 255, 0.12);
  border-left-width: 2px;
  border-left-color: #7c4dff;
}

.mdl-name {
  color: #9499b0;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.mdl-refresh {
  height: 28px;
  justify-content: center;
  align-items: center;
  border-top-width: 1px;
  border-top-color: rgba(255,255,255,0.05);
}

.mdl-refresh-t {
  color: #7c4dff;
  font-size: 10px;
  font-weight: bold;
}

/* ===== 对话列表 ===== */
.side-scroll {
  flex: 1;
}

.cl-item {
  flex-direction: row;
  align-items: center;
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 10px;
  padding-right: 8px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.02);
}

.cl-active {
  background-color: rgba(124, 77, 255, 0.08);
  border-left-width: 2px;
  border-left-color: #7c4dff;
}

.cl-body {
  flex: 1;
  flex-direction: column;
}

.cl-row1 {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.cl-name {
  color: #c0c4d6;
  font-size: 12px;
  font-weight: 500;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-time {
  color: #62677d;
  font-size: 9px;
  margin-left: 4px;
}

.cl-preview {
  color: #4a4f65;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-del {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
  background-color: rgba(255,255,255,0.05);
}

.cl-del:active {
  background-color: rgba(255, 23, 68, 0.2);
}

.cl-del-t {
  color: #62677d;
  font-size: 14px;
}

.side-empty {
  justify-content: center;
  align-items: center;
  padding-top: 40px;
}

.side-empty-t {
  color: #4a4f65;
  font-size: 11px;
}

/* ===== 中间聊天区 ===== */
.chat-zone {
  flex: 1;
  height: 100%;
  flex-direction: column;
  background-color: #0d0f14;
}

.chat-top {
  height: 36px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 12px;
  background-color: #12141c;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.05);
  flex-shrink: 0;
}

.chat-top-left {
  flex-direction: row;
  align-items: center;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  margin-right: 6px;
  margin-left: 4px;
}

.dot-on {
  background-color: #00e676;
}

.dot-off {
  background-color: #ff1744;
}

.dot-busy {
  background-color: #ff9100;
}

.top-label {
  color: #9499b0;
  font-size: 10px;
  letter-spacing: 1px;
}

.top-model {
  color: #7c4dff;
  font-size: 10px;
  padding-left: 8px;
  padding-right: 8px;
  padding-top: 4px;
  padding-bottom: 4px;
  background-color: rgba(124, 77, 255, 0.1);
  border-radius: 4px;
  font-weight: bold;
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

/* 欢迎页 */
.welcome {
  height: 180px;
  justify-content: center;
  align-items: center;
}

.welcome-t1 {
  color: #7c4dff;
  font-size: 18px;
  font-weight: bold;
  margin-bottom: 6px;
  letter-spacing: 2px;
}

.welcome-t2 {
  color: #62677d;
  font-size: 11px;
  margin-bottom: 16px;
}

.quick-row {
  flex-direction: row;
}

.quick-btn {
  height: 28px;
  padding-left: 14px;
  padding-right: 14px;
  background-color: rgba(255,255,255,0.04);
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  margin-left: 6px;
  margin-right: 6px;
  border-width: 1px;
  border-color: rgba(124, 77, 255, 0.2);
}

.quick-t {
  color: #c0c4d6;
  font-size: 11px;
  font-weight: 500;
}

/* 消息列表 */
.msg-list {
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 12px;
  padding-right: 12px;
}

.msg-row {
  flex-direction: row;
  margin-bottom: 14px;
  align-items: flex-start;
}

.msg-row-r {
  justify-content: flex-end;
}

.msg-row-l {
  justify-content: flex-start;
}

/* 头像 */
.msg-av {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-top: 2px;
  flex-shrink: 0;
}

.av-u {
  background-color: #2a2d3d;
  margin-left: 8px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.av-a {
  background-color: rgba(124, 77, 255, 0.15);
  margin-right: 8px;
  border-width: 1px;
  border-color: rgba(124, 77, 255, 0.3);
}

.av-t {
  color: #e2e4e9;
  font-size: 9px;
  font-weight: bold;
}

/* 气泡 */
.msg-bbl {
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 6px;
  border-width: 1px;
  border-color: transparent;
  flex-shrink: 1;
}

.bbl-u {
  background-color: #2a2d3d;
  border-color: rgba(255,255,255,0.06);
  border-top-left-radius: 12px;
  border-top-right-radius: 4px;
  border-bottom-right-radius: 12px;
  border-bottom-left-radius: 12px;
}

.bbl-a {
  background-color: rgba(255,255,255,0.02);
  border-left-width: 3px;
  border-left-color: #7c4dff;
  border-top-left-radius: 0px;
  border-top-right-radius: 8px;
  border-bottom-right-radius: 8px;
  border-bottom-left-radius: 0px;
}

.bbl-sel {
  background-color: rgba(124, 77, 255, 0.12);
  border-color: rgba(124, 77, 255, 0.5);
  border-width: 1px;
  border-left-width: 3px;
  border-left-color: #b388ff;
}

.msg-txt {
  font-size: 13px;
  line-height: 20px;
}

.txt-u {
  color: #e2e4e9;
}

.txt-a {
  color: #c0c4d6;
}

.msg-think {
  background-color: rgba(255, 255, 255, 0.03);
  border-left-width: 2px;
  border-left-color: rgba(124, 77, 255, 0.3);
  padding-left: 10px;
  padding-top: 6px;
  padding-bottom: 6px;
  margin-top: 4px;
  margin-bottom: 8px;
  border-radius: 4px;
}

.msg-think-t {
  color: #62677d;
  font-size: 11px;
  font-style: italic;
  line-height: 16px;
}

.msg-img {
  width: 180px;
  height: 180px;
  border-radius: 6px;
  margin-top: 6px;
  background-color: #161922;
}

/* 打字指示器 */
.typing-row {
  padding-left: 42px;
  padding-top: 4px;
}

.typing-t {
  color: #7c4dff;
  font-size: 11px;
}

/* ===== 输入栏 ===== */
.input-bar-wrap {
  flex-shrink: 0;
  flex-direction: column;
  background-color: #12141c;
  border-top-width: 1px;
  border-top-color: rgba(255,255,255,0.05);
}

/* 图片预览条 */
.img-preview-bar {
  flex-direction: row;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 8px;
  padding-bottom: 2px;
}

.img-preview-item {
  width: 44px;
  height: 44px;
  margin-right: 8px;
  border-radius: 6px;
  overflow: hidden;
  position: relative;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.img-preview-thumb {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  background-color: #161922;
}

.img-preview-del {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 16px;
  height: 16px;
  border-radius: 8px;
  background-color: #ff1744;
  justify-content: center;
  align-items: center;
}

.img-preview-del-t {
  color: #ffffff;
  font-size: 11px;
  font-weight: bold;
}

/* 输入栏主体 */
.input-bar {
  height: 44px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 12px;
  flex-shrink: 0;
}

.inp-field {
  flex: 1;
  height: 32px;
  background-color: #1a1d27;
  border-radius: 6px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
  margin-right: 8px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}

.inp-ph {
  color: #4a4f65;
  font-size: 12px;
}

.inp-val {
  color: #e2e4e9;
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}

.inp-btns {
  flex-direction: row;
}

.ibtn {
  height: 32px;
  padding-left: 10px;
  padding-right: 10px;
  background-color: transparent;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
}

.ibtn-t {
  color: #9499b0;
  font-size: 11px;
  font-weight: bold;
}

.regen-t {
  color: #00e676;
}

.stop-t {
  color: #ff1744;
}

.send-btn {
  height: 32px;
  padding-left: 16px;
  padding-right: 16px;
  background-color: #2a2d3d;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}

.send-on {
  background-color: #7c4dff;
}

.send-t {
  color: #4a4f65;
  font-size: 12px;
  font-weight: bold;
}

.send-t-on {
  color: #ffffff;
}

/* ===== 右侧操作面板 ===== */
.ops {
  width: 180px;
  height: 100%;
  background-color: #12141c;
  flex-direction: column;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.05);
}

.ops-header {
  height: 36px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 12px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.05);
  background-color: #161922;
  flex-shrink: 0;
}

.ops-title {
  color: #e2e4e9;
  font-size: 13px;
  font-weight: bold;
  letter-spacing: 1px;
}

.ops-scroll {
  flex: 1;
}

.ops-section {
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 8px;
}

.ops-sec-title {
  color: #62677d;
  font-size: 10px;
  font-weight: bold;
  margin-bottom: 6px;
  letter-spacing: 1px;
}

/* 消息导航 */
.nav-scroll {
  max-height: 140px;
}

.nav-item {
  flex-direction: row;
  align-items: center;
  padding-top: 5px;
  padding-bottom: 5px;
  padding-left: 6px;
  padding-right: 6px;
  border-radius: 4px;
  margin-bottom: 2px;
}

.nav-active {
  background-color: rgba(124, 77, 255, 0.1);
}

.nav-dot {
  width: 5px;
  height: 5px;
  border-radius: 3px;
  margin-right: 8px;
  flex-shrink: 0;
}

.nav-dot-u {
  background-color: #9499b0;
}

.nav-dot-a {
  background-color: #7c4dff;
}

.nav-text {
  color: #62677d;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  flex: 1;
}

/* 消息操作面板 */
.ops-sel-preview {
  margin-bottom: 8px;
  background-color: rgba(255,255,255,0.02);
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 6px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.04);
}

.ops-sel-role {
  color: #7c4dff;
  font-size: 10px;
  font-weight: bold;
  margin-bottom: 4px;
}

.ops-sel-text {
  color: #9499b0;
  font-size: 10px;
  line-height: 14px;
  lines: 3;
  text-overflow: ellipsis;
}

.ops-action-btns {
  flex-direction: row;
  margin-bottom: 6px;
}

.ops-abtn {
  flex: 1;
  height: 28px;
  background-color: #1a1d27;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}

.ops-abtn-t {
  color: #c0c4d6;
  font-size: 11px;
  font-weight: bold;
}

.ops-abtn-red {
  margin-right: 0;
  border-color: rgba(255, 23, 68, 0.15);
}

.ops-abtn-t-red {
  color: #ff1744;
  font-size: 11px;
  font-weight: bold;
}

/* 截到此处创建副本按钮 */
.ops-fork-btn {
  height: 30px;
  flex-direction: row;
  justify-content: center;
  align-items: center;
  background-color: rgba(124, 77, 255, 0.08);
  border-radius: 4px;
  margin-bottom: 6px;
  border-width: 1px;
  border-color: rgba(124, 77, 255, 0.2);
}

.ops-fork-t {
  color: #b388ff;
  font-size: 10px;
  font-weight: bold;
  letter-spacing: 0.5px;
}

/* 取消选中 */
.ops-cancel {
  height: 26px;
  justify-content: center;
  align-items: center;
  border-radius: 4px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}

.ops-cancel-t {
  color: #4a4f65;
  font-size: 10px;
}

/* 底部固定按钮 */
.ops-bottom {
  flex-shrink: 0;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-top-width: 1px;
  border-top-color: rgba(255,255,255,0.05);
}

.ops-bbtn {
  height: 28px;
  background-color: #1a1d27;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-bottom: 4px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}

.ops-bbtn-t {
  color: #9499b0;
  font-size: 11px;
  font-weight: bold;
}

/* ===== 设置卡片弹窗 ===== */
.modal-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.6);
  justify-content: center;
  align-items: center;
}

.modal-card {
  display: flex;
  width: 300px;
  height: 80%;
  max-height: 80%;
  background-color: #161922;
  border-radius: 12px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.1);
  padding: 20px;
  box-sizing: border-box;
  flex-direction: column;
}

.modal-title {
  flex-shrink: 0;
  color: #e2e4e9;
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 12px;
  text-align: center;
}

.modal-body {
  flex: 1;
  min-height: 0;
  margin-bottom: 16px;
}

.modal-label {
  color: #9499b0;
  font-size: 12px;
  margin-bottom: 8px;
}

.modal-input {
  height: 40px;
  background-color: #1a1d27;
  border-radius: 6px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
  border-width: 1px;
  border-color: rgba(124, 77, 255, 0.3);
}

.modal-input-t {
  color: #e2e4e9;
  font-size: 13px;
  lines: 1;
  text-overflow: ellipsis;
}

.modal-hint {
  color: #7c4dff;
  font-size: 11px;
  margin-top: 8px;
  text-align: right;
}

.modal-footer {
  flex-direction: row;
  justify-content: center;
  flex-shrink: 0;
}

.modal-btn {
  height: 36px;
  width: 120px;
  background-color: #7c4dff;
  border-radius: 18px;
  justify-content: center;
  align-items: center;
}

.modal-btn-t {
  color: #ffffff;
  font-size: 14px;
  font-weight: bold;
}
</style>
