<template>
  <div class="app">
    <!-- 中间：聊天主区 -->
    <div class="chat-zone">
      <div class="chat-shell">
        <div class="side-toolbar">
          <div class="side-tool-btn side-tool-btn-history" @click="toggleHistoryPanel">
            <text class="side-tool-btn-t" style="color: #b388ff; font-weight: bold;">历</text>
          </div>
          <div class="side-tool-btn side-tool-btn-guide" @click="openGuideDrawer">
            <text class="side-tool-btn-t" style="color: #b388ff; font-weight: bold;">导</text>
          </div>
          <div class="side-tool-btn side-tool-btn-preset" @click="showPresetPanel = true">
            <text class="side-tool-btn-t" style="color: #00e676; font-weight: bold;">预</text>
          </div>
          <div class="side-tool-btn side-tool-btn-new" @click="createNewChat()">
            <text class="side-tool-btn-t">+</text>
          </div>
        </div>
        <div class="chat-content">
          <div class="chat-main">
            <scroller class="msg-scroll" ref="msgScroll">
              <div v-if="messages.length === 0" class="welcome">
                <text class="welcome-t1">千问助学</text>
                <text class="welcome-t2">拍照答题、梳理知识点，帮你更高效地学习。</text>
                <div class="quick-row">
                  <div class="quick-btn" @click="openGallery">
                    <text class="quick-t">拍照答题</text>
                  </div>
                  <div class="quick-btn" @click="startReview">
                    <text class="quick-t">带我复习</text>
                  </div>
                </div>
              </div>

              <div class="msg-list">
                <div v-for="(msg, mi) in messages" :key="'m-'+mi+'-'+(getContentLen(msg))"
                     :ref="'msgNode'+mi"
                     :class="['msg-row', msg.role === 'user' ? 'msg-row-r' : 'msg-row-l']">
                  <div :class="['msg-bbl', msg.role === 'user' ? 'bbl-u' : 'bbl-a', selectedMsgIndex === mi ? 'bbl-sel' : '']"
                       @click="onMsgTap(mi)">
                    <div v-if="msg.reasoning" class="msg-think">
                      <text class="msg-think-label">思考</text>
                      <div class="msg-think-body">
                        <scroller class="msg-think-scroll" scroll-direction="vertical">
                          <text class="msg-think-t">{{ msg.reasoning }}</text>
                        </scroller>
                      </div>
                    </div>
                    <div class="msg-content">
                      <template v-for="(block, bi) in parseMessageContent(msg)">
                        <div v-if="block.type === 'line'" :key="'bl'+bi"
                             :style="block.indent ? 'padding-left: ' + (block.indent * 16) + 'px;' : ''"
                             :class="['msg-line', 'msg-line-' + block.variant, block.role === 'user' ? 'msg-line-u' : 'msg-line-a']">
                          <text v-if="block.prefix"
                                :class="['msg-prefix', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ block.prefix }}</text>
                          <template v-for="(seg, si) in block.segments">
                            <text v-if="seg.type === 'text'"
                                  :key="'sgt'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-text', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                            <text v-else-if="seg.type === 'bold'"
                                  :key="'sgb'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-bold', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                            <text v-else-if="seg.type === 'bold_italic'"
                                  :key="'sgbi'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-bold-italic', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                            <text v-else-if="seg.type === 'italic'"
                                  :key="'sgi'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-italic', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                            <text v-else-if="seg.type === 'strike'"
                                  :key="'sgs'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-strike', 'msg-variant-' + block.variant, block.role === 'user' ? 'txt-u' : 'txt-a']">{{ seg.text }}</text>
                            <text v-else-if="seg.type === 'mark'"
                                  :key="'sgm'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-mark', 'msg-variant-' + block.variant, block.role === 'user' ? 'msg-seg-mark-u' : 'msg-seg-mark-a']">{{ seg.text }}</text>
                            <text v-else-if="seg.type === 'link'"
                                  :key="'sgl'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-link', 'msg-variant-' + block.variant]"
                                  @click.stop="openLink(seg.url)">{{ seg.text }}</text>
                            <text v-else-if="seg.type === 'code'"
                                  :key="'sgc'+bi+'-'+si"
                                  :class="['msg-seg', 'msg-seg-code', 'msg-variant-' + block.variant, block.role === 'user' ? 'msg-seg-code-u' : 'msg-seg-code-a']">{{ seg.text }}</text>
                            <div v-else-if="seg.type === 'latex'"
                                 :key="'sgx'+bi+'-'+si"
                                 :class="['msg-latex-wrap', seg.display === 'block' ? 'msg-latex-block' : 'msg-latex-inline']">
                              <latex class="msg-latex"
                                     :style="'font-size: ' + (seg.display === 'block' ? '24px' : '19.2px') + '; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
                                     :value="seg.value"></latex>
                            </div>
                          </template>
                        </div>
                        <div v-else-if="block.type === 'hr'" :key="'bh'+bi" class="msg-hr"></div>
                        <div v-else-if="block.type === 'code'" :key="'bc'+bi" class="msg-code-block">
                          <text :class="['msg-code-text', block.role === 'user' ? 'msg-code-text-u' : 'msg-code-text-a']">{{ block.text }}</text>
                        </div>
                        <div v-else-if="block.type === 'latex_block'" :key="'bx'+bi" class="msg-latex-wrap msg-latex-block">
                          <latex class="msg-latex"
                                 :style="'font-size: 24px; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
                                 :value="block.value"></latex>
                        </div>
                        <div v-else-if="block.type === 'spacer'" :key="'bs'+bi" class="msg-block-spacer"></div>
                      </template>
                    </div>
                  </div>
                </div>

                <div v-if="isLoading && !streamHasContent" class="typing-row">
                  <text class="typing-t">正在整理知识点...</text>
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
              <div class="thinking-toggle thinking-toggle-inline" @click="toggleThinking">
                <text class="thinking-toggle-label">思考</text>
                <div :class="['toggle', thinkingEnabled ? 'toggle-on' : 'toggle-off']">
                  <div :class="['toggle-thumb', thinkingEnabled ? 'toggle-thumb-on' : '']"></div>
                </div>
              </div>
              <div class="inp-field" @click="openKeyboard('input')">
                <text class="inp-ph" v-if="!inputText">{{ editingIndex !== null ? '正在修改提问...' : '输入你的问题或教材内容...' }}</text>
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
                  <text class="ibtn-t regen-t">重试</text>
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
      </div>
    </div>

    <div class="ops-mask" v-if="historyExpanded || opsExpanded" @click="closePanels"></div>

    <!-- 左侧：历史悬浮卡片 -->
    <div :class="['history-panel', historyExpanded ? 'history-open' : 'history-closed']">
      <div class="history-header">
        <text class="history-title">历史记录</text>
        <div class="history-header-actions">
          <div class="hdr-btn hdr-btn-new hdr-btn-history-action" @click="createNewChat(); historyExpanded = false">
            <text class="hdr-btn-t">+</text>
          </div>
          <div class="ops-close" @click="historyExpanded = false">
            <text class="ops-close-t">×</text>
          </div>
        </div>
      </div>
      <scroller class="history-scroll">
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

    <!-- 右侧：消息引导抽屉 -->
    <div :class="['ops', opsExpanded ? 'ops-open' : 'ops-closed']">
      <div class="ops-header">
        <text class="ops-title">{{ selectedMsgIndex === null ? '消息引导' : '节点操作' }}</text>
        <div class="ops-close" @click="opsExpanded = false">
          <text class="ops-close-t">×</text>
        </div>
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
            <text class="ops-fork-t">↳ 截到此处创建副本</text>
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
            <text style="color: #4a4f65; font-size: 14.4px;">暂无预设，选中消息后可保存</text>
          </div>
        </scroller>
        <div class="modal-footer">
          <div class="modal-btn" @click="showPresetPanel = false">
            <text class="modal-btn-t">关闭</text>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';

export default {
  onShow: function() {
    markDesktopActivity(this, 'apps_assis');
    this._selectingImage = false;
  },
  onHide: function() {
    clearDesktopActivity(this, 'apps_assis');
  },
  onUnload: function() {
    clearDesktopActivity(this, 'apps_assis');
  },
  data: function() {
    return {
      storageKey: 'ai_assis_history',
      loginSessionKey: 'sys_login_session',
      fixedApiBase: 'https://api.loliyc.com/v1',
      flashModel: 'qwen3.6-plus',
      plusModel: 'qwen3.7-plus',
      bridge: null,
      Fetch: null,
      fetchUpdateToken: null,
      Dbase: null,
      shell: null,

      // 系统配置
      apiKey: '',
      apiBase: 'https://api.loliyc.com/v1',
      totalRetention: -1,
      cotRetention: -1,
      thinkingEnabled: false,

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
      _selectingImage: false,
      streamBuffer: '',
      streamAssistantIndex: null,
      streamStatus: 0,
      saveTimer: null,
      historyExpanded: false,
      opsExpanded: false,
      editingIndex: null,
      selectedMsgIndex: null,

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
      return this.thinkingEnabled ? this.plusModel : this.flashModel;
    },
    streamHasContent: function() {
      if (this.streamAssistantIndex === null) return false;
      var m = this.messages[this.streamAssistantIndex];
      return m && ((m.content && m.content.length > 0) || (m.reasoning && m.reasoning.length > 0));
    }
  },

  mounted: function() {
    var self = this;
    setTimeout(function() { self.initBridge(); }, 600);
  },
  beforeDestroy: function() {
    clearDesktopActivity(this, 'apps_assis');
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
      this.createNewChat(true);
      this.syncApiAuth();
    },

    toggleThinking: function() {
      if (this.isLoading) return;
      this.thinkingEnabled = !this.thinkingEnabled;
      this.scheduleSave();
    },

    openGuideDrawer: function() {
      var self = this;
      this.historyExpanded = false;
      this.opsExpanded = true;
      if (this.selectedMsgIndex === null) {
        this.$nextTick(function() { self.scrollToBottom(); });
      }
    },

    toggleHistoryPanel: function() {
      this.historyExpanded = !this.historyExpanded;
      if (this.historyExpanded) {
        this.opsExpanded = false;
        this.selectedMsgIndex = null;
      }
    },

    closePanels: function() {
      this.historyExpanded = false;
      this.opsExpanded = false;
    },

    hasChatRecord: function(id) {
      var sid = String(id || '');
      if (!sid) return false;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) return true;
      }
      return false;
    },

    discardEmptyDraft: function(id) {
      var sid = String(id || '');
      if (!sid || this.hasChatRecord(sid)) return;
      if (this.messageStore && Array.isArray(this.messageStore[sid]) && this.messageStore[sid].length === 0) {
        delete this.messageStore[sid];
      }
    },

    // ========== 键盘与图库 (带模式隔离的安全软键盘) ==========
    openKeyboard: async function(mode) {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;

      var initText = '';
      if (mode === 'edit' && self.editingIndex !== null) {
        initText = self.getDisplayText(self.messages[self.editingIndex]);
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
      if (this._selectingImage) return;

      this._selectingImage = true;
      try {
        $falcon.navTo('tools_gallery', { from: 'apps_assis' });
        var handler = function(e) {
          self._selectingImage = false;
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
      } catch(e) {
        this._selectingImage = false;
      }
    },

    uploadImageToPending: function(localPath) {
      var self = this;
      var path = String(localPath || '').replace(/^file:\/\//, '');
      if (!path) return;

      // 路径查重，避免重复添加
      var fullPath = 'file://' + path;
      for (var i = 0; i < self.pendingImages.length; i++) {
        if (self.pendingImages[i] === fullPath || self.pendingImages[i].indexOf(path) > -1) {
          return;
        }
      }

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

    // ========== 娑堟伅鎿嶄綔 ==========
    onMsgTap: function(index) {
      this.selectedMsgIndex = (this.selectedMsgIndex === index) ? null : index;
      if (this.selectedMsgIndex !== null) {
        this.historyExpanded = false;
        this.opsExpanded = true;
      }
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
        var reasoningCopy = '';
        if (typeof original.content === 'string') {
          contentCopy = original.content;
        } else if (Array.isArray(original.content)) {
          contentCopy = JSON.parse(JSON.stringify(original.content));
        } else {
          contentCopy = original.content;
        }
        if (typeof original.reasoning === 'string') reasoningCopy = original.reasoning;
        forkedMessages.push({ role: original.role, content: contentCopy, reasoning: reasoningCopy });
      }
      if (forkedMessages.length === 0) return;

      var newId = String(Date.now()) + '_' + String(++this.chatCounter);
      var forkName = '分支';
      for (var j = 0; j < forkedMessages.length; j++) {
        if (forkedMessages[j].role === 'user') {
          var t = this.getDisplayText(forkedMessages[j]);
          if (t.length > 12) t = t.slice(0, 12) + '...';
          if (t) forkName = '↳ ' + t;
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
        var reasoningCopy = '';
        if (typeof original.content === 'string') {
          contentCopy = original.content;
        } else if (Array.isArray(original.content)) {
          contentCopy = JSON.parse(JSON.stringify(original.content));
        } else {
          contentCopy = original.content;
        }
        if (typeof original.reasoning === 'string') reasoningCopy = original.reasoning;
        presetMessages.push({ role: original.role, content: contentCopy, reasoning: reasoningCopy });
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
      this.opsExpanded = false;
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
    createNewChat: function(skipHistoryInsert) {
      if (this.isLoading) this.stopStream();
      if (typeof skipHistoryInsert === 'undefined') skipHistoryInsert = true;
      this.discardEmptyDraft(this.currentChatId);
      var id = String(Date.now()) + '_' + String(++this.chatCounter);
      var name = '新对话 ' + this.chatCounter;
      if (!skipHistoryInsert) {
        this.chatList.unshift({ id: id, name: name, lastMsg: '', lastTime: Math.floor(Date.now() / 1000) });
        this.chatList = JSON.parse(JSON.stringify(this.chatList));
      }
      this.currentChatId = id;
      if (!this.messageStore[id]) this.messageStore[id] = [];
      this.messages = this.messageStore[id];
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.editingIndex = null;
      this.historyExpanded = false;
      this.opsExpanded = false;
      this.scheduleSave();
    },

    switchChat: function(chat) {
      if (!chat) return;
      if (this.isLoading) this.stopStream();
      this.discardEmptyDraft(this.currentChatId);
      this.currentChatId = String(chat.id);
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
      this.selectedMsgIndex = null;
      this.pendingImages = [];
      this.historyExpanded = false;
      this.opsExpanded = false;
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
          this.createNewChat(true);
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

    startReview: async function() {
      if (this.isLoading && this.editingIndex === null) return;
      var reviewPrompt = '现在帮我梳理知识点，以问答形式带我复习，我的教材：';
      var input = await openKeyboard(reviewPrompt);
      if (input === null) return;
      this.inputText = input;
    },

    quickSend: function(q) {
      this.inputText = q;
      this.sendMessage();
    },

    readLoginSession: function() {
      if (!this.Dbase) return null;
      try {
        var session = this.Dbase.read(this.loginSessionKey);
        if (session && typeof session === 'object') return session;
      } catch (e) {}
      return null;
    },

    syncApiAuth: function() {
      this.apiBase = this.fixedApiBase;
      var session = this.readLoginSession();
      var cookie = session && session.cookie ? String(session.cookie).trim() : '';
      this.apiKey = cookie;
      return !!cookie;
    },

    buildAuthHeaders: function() {
      return {
        "Authorization": "Bearer " + this.apiKey
      };
    },

    appendLoginRequiredMessage: function() {
      this.messages.push({ role: 'assistant', content: '【系统提示】请先在设置中登录砂糖账号。' });
      this.messageStore[this.currentChatId] = this.messages;
      this.scheduleSave();
      this.scrollToBottom();
    },

    buildAssistantMessage: function(content, reasoning) {
      return {
        role: 'assistant',
        content: content || '',
        reasoning: reasoning || ''
      };
    },

    getActiveModel: function() {
      return this.thinkingEnabled ? this.plusModel : this.flashModel;
    },

    normalizeReasoningText: function(value) {
      if (value === undefined || value === null) return '';
      if (typeof value === 'string') return value;
      if (Array.isArray(value)) {
        var texts = [];
        for (var i = 0; i < value.length; i++) {
          var item = value[i];
          if (typeof item === 'string') texts.push(item);
          else if (item && typeof item.text === 'string') texts.push(item.text);
          else if (item && item.type === 'text' && typeof item.content === 'string') texts.push(item.content);
        }
        return texts.join('');
      }
      if (value && typeof value.text === 'string') return value.text;
      return String(value);
    },

    extractReasoningDelta: function(delta) {
      if (!delta) return '';
      if (typeof delta.reasoning_content === 'string') return delta.reasoning_content;
      if (Array.isArray(delta.reasoning_content)) return this.normalizeReasoningText(delta.reasoning_content);
      if (typeof delta.reasoning === 'string') return delta.reasoning;
      if (Array.isArray(delta.reasoning)) return this.normalizeReasoningText(delta.reasoning);
      if (delta.reasoning && typeof delta.reasoning.text === 'string') return delta.reasoning.text;
      if (Array.isArray(delta.content)) {
        var texts = [];
        for (var i = 0; i < delta.content.length; i++) {
          var item = delta.content[i];
          if (item && (item.type === 'reasoning' || item.type === 'reasoning_content')) {
            texts.push(this.normalizeReasoningText(item.text || item.content || item));
          }
        }
        return texts.join('');
      }
      return '';
    },

    appendReasoningText: function(text) {
      var idx = this.streamAssistantIndex;
      if (idx === null || !this.messages[idx] || !text) return;
      if (!this.messages[idx].reasoning) this.messages[idx].reasoning = '';
      this.messages[idx].reasoning += text;
      this.scheduleSave();
      this.scrollToBottom();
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
      if (!hasText && hasImages) parts.unshift({ type: 'text', text: '如图' });
      return parts;
    },

    sendMessage: function() {
      if (!this.Fetch || !this.canSend) return;
      this.ensureState();
      var self = this;

      if (!self.syncApiAuth()) {
        self.appendLoginRequiredMessage();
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
      
      if (!this.syncApiAuth()) {
        this.appendLoginRequiredMessage();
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
    doRequest: function(apiMessages, isRetry) {
      var self = this;
      if (!self.syncApiAuth()) {
        self.isLoading = false;
        self.appendLoginRequiredMessage();
        return;
      }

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

      var hasVision = false;
      for (var k = 0; k < filtered.length; k++) {
        if (Array.isArray(filtered[k].content)) { hasVision = true; break; }
      }
      var body = { model: self.getActiveModel(), messages: filtered, stream: true };
      if (self.thinkingEnabled) {
        body.reasoning = { enabled: true };
      }
      if (hasVision) body.max_tokens = 4096;

      if (self.Fetch.fetchStream) {
        self.startStream(filtered, body, isRetry);
        return;
      }

      body.stream = false;
      var p = self.Fetch.fetch(self.apiBase + '/chat/completions', {
        method: 'POST', timeout: 120,
        headers: Object.assign({ "Content-Type": "application/json" }, self.buildAuthHeaders()),
        body: JSON.stringify(body)
      });
      p.then(function(res) {
        if (res.ok) {
          var text = '';
          try { text = res.text ? res.text() : res.body || res._body || ''; } catch(e) { text = ''; }
          try {
            var data = JSON.parse(text);
            if (data.choices && data.choices.length > 0) {
              var message = data.choices[0].message || {};
              var content = self.normalizeReasoningText(message.content);
              var reasoning = self.normalizeReasoningText(message.reasoning_content || message.reasoning);
              self.messages.push(self.buildAssistantMessage(content, reasoning));
              self.touchChat(self.currentChatId, content);
            } else {
              self.messages.push(self.buildAssistantMessage('[返回格式异常]', ''));
            }
          } catch(e) {
            self.messages.push(self.buildAssistantMessage('[解析失败]', ''));
          }
        } else if (res.status === 401 && !isRetry && self.$page && self.$page.doAutoLogin) {
          // 401 自动重连一次
          self.$page.doAutoLogin().then(function(newCookie) {
            if (newCookie) {
              self.apiKey = newCookie;
              self.doRequest(apiMessages, true);
            } else {
              self.messages.push(self.buildAssistantMessage('[HTTP 401] 登录已过期，请重新登录', ''));
              self.isLoading = false;
            }
          });
          return;
        } else {
          self.messages.push(self.buildAssistantMessage('[HTTP ' + res.status + ']', ''));
        }
        self.isLoading = false;
        self.messageStore[self.currentChatId] = self.messages;
        self.scheduleSave();
        self.scrollToBottom();
      }).catch(function(err) {
        self.messages.push(self.buildAssistantMessage('[网络错误: ' + (err.message || String(err)) + ']', ''));
        self.isLoading = false;
        self.messageStore[self.currentChatId] = self.messages;
        self.scheduleSave();
      });
    },

    // ========== 流式处理 ==========
    startStream: function(apiMessages, body, isRetry) {
      if (!this.Fetch || !this.Fetch.fetchStream) return;
      if (!this.syncApiAuth()) {
        this.isLoading = false;
        this.appendLoginRequiredMessage();
        return;
      }
      this.stopStream();
      this.messages.push(this.buildAssistantMessage('', ''));
      this.streamAssistantIndex = this.messages.length - 1;
      this.isLoading = true;
      this.isRetryStream = !!isRetry; // 记录是否是重试

      this.streamHandle = this.Fetch.fetchStream(this.apiBase + '/chat/completions', {
        method: 'POST', timeout: 120,
        headers: Object.assign({ "Content-Type": "application/json" }, this.buildAuthHeaders()),
        body: JSON.stringify(body)
      });
      var self = this;
      this.streamTimer = setInterval(function() { self.pollStream(apiMessages, body); }, 30);
    },

    pollStream: function(apiMessages, body) {
      if (!this.streamHandle) return;
      try {
        var events = this.streamHandle.poll();
        if (events && events.length > 0) {
          for (var i = 0; i < events.length; i++) {
            var evt = events[i];
            if (evt.type === 'header') { 
              this.streamStatus = evt.status || 0; 
              // 处理 401 自动重连
              if (this.streamStatus === 401 && !this.isRetryStream && this.$page && this.$page.doAutoLogin) {
                var self = this;
                this.stopStream(); // 停止当前流
                // 移除刚才添加的空消息
                if (this.messages.length > 0) this.messages.pop();
                
                this.$page.doAutoLogin().then(function(newCookie) {
                  if (newCookie) {
                    self.apiKey = newCookie;
                    self.startStream(apiMessages, body, true);
                  } else {
                    self.messages.push(self.buildAssistantMessage('[HTTP 401] 登录已过期，请重新登录', ''));
                    self.isLoading = false;
                  }
                });
                return;
              }
            }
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
            var parts = this.extractDelta(data);
            if (parts.reasoning) this.appendReasoningText(parts.reasoning);
            if (parts.content) this.appendText(parts.content);
          } catch(e) {}
        }
                }
    },

    extractDelta: function(data) {
      if (!data) return { content: '', reasoning: '' };
      var c = data.choices && data.choices[0] ? data.choices[0] : null;
      var reasoning = '';
      var content = '';
      if (c) {
        if (c.delta) {
          reasoning = this.extractReasoningDelta(c.delta);
          content = this.normalizeReasoningText(c.delta.content);
        }
        if (!reasoning && c.message) {
          reasoning = this.normalizeReasoningText(c.message.reasoning_content || c.message.reasoning);
        }
        if (!content && c.message) {
          content = this.normalizeReasoningText(c.message.content);
        }
        if (!content && c.text) content = c.text;
      }
      if (!reasoning && data.delta) reasoning = this.extractReasoningDelta(data.delta);
      if (!content && data.delta) content = this.normalizeReasoningText(data.delta.content);
      if (!reasoning && data.message) reasoning = this.normalizeReasoningText(data.message.reasoning_content || data.message.reasoning);
      if (!content && data.message) content = this.normalizeReasoningText(data.message.content);
      return { content: content, reasoning: reasoning };
    },

    appendText: function(text) {
      var idx = this.streamAssistantIndex;
      if (idx === null || !this.messages[idx] || !text) return;
      this.messages[idx].content += text;
      this.scheduleSave();
      this.scrollToBottom();
    },

    endStream: function() {
      var idx = this.streamAssistantIndex;
      if (this.streamStatus >= 400 && idx !== null && this.messages[idx] && !this.messages[idx].content && !this.messages[idx].reasoning) {
        this.messages[idx].content = '[HTTP ' + this.streamStatus + ']';
      }
      if (idx !== null && this.messages[idx] && (this.messages[idx].content || this.messages[idx].reasoning)) {
        this.touchChat(this.currentChatId, this.messages[idx].content || this.messages[idx].reasoning);
      }
      this.cleanStream();
      this.isLoading = false;
      this.messageStore[this.currentChatId] = this.messages;
      this.scheduleSave();
    },

    endStreamError: function(err) {
      var idx = this.streamAssistantIndex;
      if (idx !== null && this.messages[idx] && !this.messages[idx].content && !this.messages[idx].reasoning) {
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

    cleanStream: function() {
      if (this.streamTimer) { clearInterval(this.streamTimer); this.streamTimer = null; }
      if (this.streamHandle) { try { this.streamHandle.destroy(); } catch(e) {} this.streamHandle = null; }
      this.streamBuffer = '';
      this.streamAssistantIndex = null;
      this.streamStatus = 0;
    },

    // ========== 滚动 ==========
    scrollToMsg: function(index) {
      this.selectedMsgIndex = index;
      this.historyExpanded = false;
      this.opsExpanded = true;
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
      if (d < 3600) return Math.floor(d / 60) + '分钟前';
      if (d < 86400) return Math.floor(d / 3600) + '小时前';
      var dt = new Date(ts * 1000);
      return (dt.getMonth() + 1) + '/' + dt.getDate();
    },

    getContentLen: function(msg) {
      if (!msg) return 0;
      var total = 0;
      if (msg.content) {
        if (typeof msg.content === 'string') total += msg.content.length;
        else total += JSON.stringify(msg.content).length;
      }
      if (msg.reasoning) total += String(msg.reasoning).length;
      return total;
    },

    getDisplayText: function(msg) {
      if (!msg) return '';
      var c = msg.content;
      if (!c) return msg.reasoning || '';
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

    parseMessageContent: function(msg) {
      if (!msg) return [{ type: 'line', variant: 'paragraph', role: 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      // 允许用户消息也渲染 Markdown 和 LaTeX
      return this.parseContent(msg.content, true, msg.role || 'assistant');
    },

    isLikelyLatex: function(text) {
      var source = String(text || '').trim();
      return !!source && /\\[a-zA-Z]+|[_^{}]|=|\+|-|\*|\/|<|>/.test(source);
    },

    isSimpleInlineMath: function(text) {
      var s = String(text || '').trim();
      if (!s) return false;
      if (/^[0-9]$/.test(s)) return true;
      if (/^[a-zA-Z]$/.test(s)) return true;
      if (/^[a-zA-Z]{2,3}$/.test(s)) return true;
      return false;
    },

    parseInlineSegments: function(text, enableLatex) {
      var source = String(text || '');
      var parts = [];
      var regex = /\\\(([\s\S]+?)\\\)|\$([^\$\n]+?)\$|\*\*\*([^\n*][\s\S]*?)\*\*\*|___([^\n_][\s\S]*?)___|\*\*([^\n*][\s\S]*?)\*\*|__([^\n_][\s\S]*?)__|==([^\n=][\s\S]*?)==|\*([^\n*][\s\S]*?)\*|_([^\n_][\s\S]*?)_|~~([^\n~][\s\S]*?)~~|\[([^\]]+)\]\(([^)]+)\)|`([^`\n]+?)`/g;
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(source))) {
        if (match.index > lastIndex) {
          parts.push({ type: 'text', text: source.slice(lastIndex, match.index) });
        }
        if (match[1]) {
          if (enableLatex) parts.push({ type: 'latex', value: match[1].trim(), display: 'inline' });
          else parts.push({ type: 'text', text: '\\(' + match[1] + '\\)' });
        } else if (match[2]) {
          var inner = match[2].trim();
          if (enableLatex && (this.isLikelyLatex(inner) || this.isSimpleInlineMath(inner))) parts.push({ type: 'latex', value: inner, display: 'inline' });
          else parts.push({ type: 'text', text: '$' + match[2] + '$' });
        } else if (match[3] || match[4]) {
          parts.push({ type: 'bold_italic', text: match[3] || match[4] });
        } else if (match[5] || match[6]) {
          parts.push({ type: 'bold', text: match[5] || match[6] });
        } else if (match[7]) {
          parts.push({ type: 'mark', text: match[7] });
        } else if (match[8] || match[9]) {
          parts.push({ type: 'italic', text: match[8] || match[9] });
        } else if (match[10]) {
          parts.push({ type: 'strike', text: match[10] });
        } else if (match[11] && match[12]) {
          parts.push({ type: 'link', text: match[11], url: match[12] });
        } else if (match[13]) {
          parts.push({ type: 'code', text: match[13] });
        }
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < source.length) {
        parts.push({ type: 'text', text: source.slice(lastIndex) });
      }
      if (parts.length === 0) parts.push({ type: 'text', text: source });
      return parts;
    },

    buildLineBlock: function(role, variant, text, prefix, enableLatex, indent) {
      var segments = [];
      var source = String(text || '');
      var blockLatex = source.trim().match(/^\$\$([\s\S]+)\$\$$|^\\\[([\s\S]+)\\\]$/);
      if (enableLatex && blockLatex) {
        var formula = (blockLatex[1] || blockLatex[2] || '').trim();
        if (formula) segments.push({ type: 'latex', value: formula, display: 'block' });
      } else {
        segments = this.parseInlineSegments(source, enableLatex);
      }
      return {
        type: 'line',
        role: role,
        variant: variant || 'paragraph',
        prefix: prefix || '',
        segments: segments,
        indent: indent || 0
      };
    },

    appendMarkdownBlocks: function(blocks, text, enableLatex, role) {
      var source = String(text || '').replace(/\r\n/g, '\n');
      var lines = source.split('\n');
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var trimmed = line.trim();
        if (!trimmed) {
          if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'spacer') blocks.push({ type: 'spacer' });
          continue;
        }

        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
          blocks.push({ type: 'hr', role: role });
          continue;
        }

        var headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
        if (headingMatch) {
          var level = headingMatch[1].length;
          if (level > 6) level = 6;
          blocks.push(this.buildLineBlock(role, 'heading' + level, headingMatch[2], '', enableLatex));
          continue;
        }

        var quoteMatch = line.match(/^(\s*)(>+)\s?(.*)$/);
        if (quoteMatch) {
          var quoteIndent = Math.floor((quoteMatch[1] || '').length / 2) + Math.max(0, quoteMatch[2].length - 1) * 2;
          blocks.push(this.buildLineBlock(role, 'quote', quoteMatch[3], '', enableLatex, quoteIndent));
          continue;
        }

        var unorderedMatch = line.match(/^(\s*)[-*]\s+(.+)$/);
        if (unorderedMatch) {
          var indent1 = Math.floor(unorderedMatch[1].length / 2);
          blocks.push(this.buildLineBlock(role, 'list', unorderedMatch[2], '•', enableLatex, indent1));
          continue;
        }

        var orderedMatch = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
        if (orderedMatch) {
          var indent2 = Math.floor(orderedMatch[1].length / 2);
          blocks.push(this.buildLineBlock(role, 'list', orderedMatch[3], orderedMatch[2] + '. ', enableLatex, indent2));
          continue;
        }

        blocks.push(this.buildLineBlock(role, 'paragraph', line, '', enableLatex));
      }
    },

    appendParsedBlocks: function(blocks, text, enableLatex, role) {
      var source = String(text || '');
      var regex = /```([a-zA-Z0-9_\-\+]+)?\n?([\s\S]*?)```|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]/g;
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(source))) {
        if (match.index > lastIndex) {
          this.appendMarkdownBlocks(blocks, source.slice(lastIndex, match.index), enableLatex, role);
        }
        if (match[2] !== undefined) {
          blocks.push({ type: 'code', role: role, text: match[2] || '' });
        } else if (match[3] !== undefined && enableLatex) {
          blocks.push({ type: 'latex_block', role: role, value: match[3].trim() });
        } else if (match[4] !== undefined && enableLatex) {
          blocks.push({ type: 'latex_block', role: role, value: match[4].trim() });
        } else {
          this.appendMarkdownBlocks(blocks, match[0], enableLatex, role);
        }
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < source.length) {
        this.appendMarkdownBlocks(blocks, source.slice(lastIndex), enableLatex, role);
      }
    },

    openLink: function(url) {
      if (!url || typeof $falcon === 'undefined' || !$falcon.navTo) return;
      $falcon.navTo('apps_browser', { url: url });
    },

    parseContent: function(content, enableLatex, role) {
      if (!content) return [{ type: 'line', variant: 'paragraph', role: role || 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      if (Array.isArray(content)) {
        var parts = [];
        for (var i = 0; i < content.length; i++) {
          var item = content[i];
          if (item.type === 'text' && item.text) {
            this.appendParsedBlocks(parts, item.text, enableLatex, role || 'assistant');
          } else if (item.type === 'image_url' && item.image_url && item.image_url.url) {
            parts.push(this.buildLineBlock(role || 'assistant', 'paragraph', '[图片]', '', false));
          }
        }
        if (parts.length === 0) parts.push(this.buildLineBlock(role || 'assistant', 'paragraph', '', '', false));
        return parts;
      }
      var textParts = [];
      this.appendParsedBlocks(textParts, String(content), enableLatex, role || 'assistant');
      return textParts;
    },

    // ========== 数据持久化 ==========
    loadData: function() {
      if (!this.Dbase) { this.ensureState(); return; }
      try {
        var s = this.Dbase.read(this.storageKey);
        if (s) {
          if (Array.isArray(s.chatList)) this.chatList = s.chatList;
          if (s.messageStore && typeof s.messageStore === 'object') this.messageStore = s.messageStore;
          if (s.currentChatId) this.currentChatId = s.currentChatId;
          if (typeof s.chatCounter === 'number') this.chatCounter = s.chatCounter;
          if (typeof s.totalRetention === 'number') this.totalRetention = s.totalRetention;
          if (typeof s.cotRetention === 'number') this.cotRetention = s.cotRetention;
          if (typeof s.thinkingEnabled === 'boolean') this.thinkingEnabled = s.thinkingEnabled;
          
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
        this.Dbase.write(this.storageKey, {
          chatList: this.chatList,
          messageStore: this.messageStore,
          currentChatId: this.currentChatId,
          chatCounter: this.chatCounter,
          totalRetention: this.totalRetention,
          cotRetention: this.cotRetention,
          thinkingEnabled: this.thinkingEnabled,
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
      if (!this.currentChatId) { this.createNewChat(true); return; }
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
      this.apiBase = this.fixedApiBase;
    }
  }
}
</script>
<style scoped>
/* =========================================
   千问助学 · 深色主题
   ========================================= */
.app {
  flex: 1;
  height: 100%;
  background-color: #0d0f14;
  flex-direction: row;
  position: relative;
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

.side-header-hdr-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.side-header-hdr-btn-t {
  font-size: 19.2px;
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

.hdr-btn-guide {
  margin-left: 0;
  margin-right: 6px;
  background-color: rgba(124, 77, 255, 0.16);
}

.hdr-btn-t {
  color: #9499b0;
  font-size: 16.8px;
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
  font-size: 13.2px;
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
  font-size: 12px;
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
  font-size: 16.8px;
  font-weight: 500;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-time {
  color: #62677d;
  font-size: 13.2px;
  margin-left: 4px;
}

.cl-preview {
  color: #4a4f65;
  font-size: 14.4px;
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
  font-size: 16.8px;
}

.side-empty {
  justify-content: center;
  align-items: center;
  padding-top: 40px;
}

.side-empty-t {
  color: #4a4f65;
  font-size: 13.2px;
}

.chat-zone {
  flex: 1;
  height: 100%;
  position: relative;
  background-color: #0d0f14;
}

.chat-shell {
  flex: 1;
  height: 100%;
  flex-direction: row;
}

.side-toolbar {
  width: 80px;
  height: 100%;
  padding-top: 14px;
  padding-bottom: 14px;
  flex-direction: column;
  align-items: center;
  background-color: #12141c;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.05);
  flex-shrink: 0;
}

.side-tool-btn {
  width: 52px;
  height: 52px;
  margin-top: 0;
  margin-right: 0;
  margin-bottom: 14px;
  margin-left: 0;
  border-radius: 14px;
  background-color: rgba(22, 25, 34, 0.95);
  border-width: 1px;
  border-color: rgba(255,255,255,0.06);
  justify-content: center;
  align-items: center;
  align-self: center;
}

.side-tool-btn:last-child {
  margin-bottom: 0;
}

.side-tool-btn-t {
  color: #9499b0;
  font-size: 24px;
  font-weight: bold;
}

.side-tool-btn-history {
  background-color: rgba(124, 77, 255, 0.18);
}

.side-tool-btn-guide {
  background-color: rgba(124, 77, 255, 0.16);
}

.side-tool-btn-preset {
  background-color: rgba(0, 230, 118, 0.15);
}

.side-tool-btn-new {
  background-color: rgba(255,255,255,0.05);
}

.chat-content {
  flex: 1;
  height: 100%;
  flex-direction: column;
}

.hdr-btn-history {
  background-color: rgba(124, 77, 255, 0.18);
}

.hdr-btn-preset {
  background-color: rgba(0, 230, 118, 0.15);
}

.hdr-btn-new {
  background-color: rgba(255,255,255,0.05);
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
  font-size: 26.4px;
  font-weight: bold;
  margin-bottom: 6px;
  letter-spacing: 2px;
}

.welcome-t2 {
  color: #62677d;
  font-size: 16.8px;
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
  font-size: 15.6px;
  font-weight: 500;
}

/* 消息列表 */
.msg-list {
  padding-top: 16px;
  padding-bottom: 14px;
  padding-left: 16px;
  padding-right: 16px;
}

.msg-row {
  flex-direction: row;
  margin-bottom: 18px;
  align-items: flex-start;
}

.msg-row-r {
  justify-content: flex-end;
}

.msg-row-l {
  justify-content: flex-start;
}

/* 气泡 */
.msg-bbl {
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 16px;
  padding-right: 16px;
  border-radius: 10px;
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

.msg-content {
  flex-direction: column;
}

.msg-line {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 4px;
}

.msg-line:last-child {
  margin-bottom: 0;
}

.msg-line-heading1 {
  margin-bottom: 8px;
}

.msg-line-heading2,
.msg-line-heading3 {
  margin-bottom: 6px;
}

.msg-line-heading4,
.msg-line-heading5,
.msg-line-heading6 {
  margin-bottom: 6px;
}

.msg-prefix,
.msg-seg {
  font-size: 19.2px;
  line-height: 28.8px;
}

.msg-variant-heading1 {
  font-size: 24px;
  line-height: 33.6px;
  font-weight: bold;
}

.msg-variant-heading2 {
  font-size: 21.6px;
  line-height: 31.2px;
  font-weight: bold;
}

.msg-variant-heading3 {
  font-size: 20.4px;
  line-height: 28.8px;
  font-weight: bold;
}

.msg-variant-heading4 {
  font-size: 19.2px;
  line-height: 28.8px;
  font-weight: bold;
}

.msg-variant-heading5 {
  font-size: 18px;
  line-height: 26.4px;
  font-weight: bold;
}

.msg-variant-heading6 {
  font-size: 16.8px;
  line-height: 26.4px;
  font-weight: bold;
}

.msg-line-quote {
  padding-left: 8px;
  border-left-width: 2px;
  border-left-color: rgba(124, 77, 255, 0.35);
  background-color: rgba(124, 77, 255, 0.06);
  border-radius: 6px;
  align-items: flex-start;
}

.msg-seg-bold {
  font-weight: bold;
}

.msg-seg-bold-italic {
  font-weight: bold;
  font-style: italic;
}

.msg-seg-italic {
  font-style: italic;
}

.msg-seg-strike {
  text-decoration: line-through;
}

.msg-seg-link {
  color: #73a7ff;
  text-decoration: underline;
}

.msg-seg-mark {
  line-height: 26.4px;
  padding-left: 4px;
  padding-right: 4px;
  border-radius: 4px;
}

.msg-seg-mark-u {
  color: #fff4c2;
  background-color: rgba(255, 214, 10, 0.18);
}

.msg-seg-mark-a {
  color: #1b1400;
  background-color: rgba(255, 214, 10, 0.72);
}

.msg-seg-code {
  font-size: 16.8px;
  line-height: 26.4px;
  padding-left: 6px;
  padding-right: 6px;
  padding-top: 2px;
  padding-bottom: 2px;
  border-radius: 4px;
}

.msg-seg-code-u {
  color: #f4f5f9;
  background-color: rgba(255,255,255,0.12);
}

.msg-seg-code-a {
  color: #d9c8ff;
  background-color: rgba(124, 77, 255, 0.14);
}

.msg-latex-wrap {
  flex-direction: row;
  justify-content: center;
  flex-grow: 0;
  flex-shrink: 0;
}

.msg-latex-inline {
  width: auto;
  margin-left: 2px;
  margin-right: 2px;
  margin-top: 2px;
  margin-bottom: 0px;
  transform: translateY(1px);
  align-self: center;
}

.msg-latex-block {
  width: 100%;
  margin-top: 4px;
  margin-bottom: 6px;
}

.msg-latex {
  min-height: 22px;
  flex-grow: 0;
  flex-shrink: 0;
}

.msg-hr {
  height: 1px;
  width: 100%;
  background-color: rgba(255,255,255,0.10);
  margin-top: 6px;
  margin-bottom: 6px;
}

.msg-code-block {
  margin-top: 4px;
  margin-bottom: 8px;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-radius: 8px;
  background-color: rgba(0, 0, 0, 0.22);
  border-width: 1px;
  border-color: rgba(255,255,255,0.06);
}

.msg-code-text {
  font-size: 15.6px;
  line-height: 24px;
}

.msg-code-text-u {
  color: #f1f3f8;
}

.msg-code-text-a {
  color: #d6daf0;
}

.msg-block-spacer {
  height: 8px;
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

.msg-think-body {
  max-height: 140px;
}

.msg-think-scroll {
  height: 140px;
}

.msg-think-label {
  color: #b388ff;
  font-size: 14.4px;
  font-weight: bold;
  margin-bottom: 4px;
}

.msg-think-t {
  color: #62677d;
  font-size: 15.6px;
  font-style: italic;
  line-height: 24px;
  padding-right: 4px;
}

/* 打字指示器 */
.typing-row {
  padding-left: 16px;
  padding-top: 4px;
}

.typing-t {
  color: #7c4dff;
  font-size: 16.8px;
}

/* ===== 输入栏 ===== */
.input-bar-wrap {
  flex-shrink: 0;
  flex-direction: column;
  padding-top: 8px;
  background-color: #12141c;
  border-top-width: 1px;
  border-top-color: rgba(255,255,255,0.05);
}

/* 图片预览栏 */
.img-preview-bar {
  flex-direction: row;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 0;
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
  font-size: 13.2px;
  font-weight: bold;
}

/* 输入栏主体 */
.input-bar {
  height: 44px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 12px;
  padding-bottom: 10px;
  flex-shrink: 0;
}

.thinking-toggle {
  height: 32px;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
}

.thinking-toggle-inline {
  margin-right: 10px;
}

.thinking-toggle-label {
  color: #9499b0;
  font-size: 15.6px;
  margin-right: 6px;
}

.toggle {
  width: 36px;
  height: 20px;
  border-radius: 10px;
  padding-left: 2px;
  padding-right: 2px;
  justify-content: center;
}

.toggle-on {
  background-color: #7c4dff;
}

.toggle-off {
  background-color: #2a2d3d;
}

.toggle-thumb {
  width: 16px;
  height: 16px;
  border-radius: 8px;
  background-color: #ffffff;
}

.toggle-thumb-on {
  margin-left: 16px;
}

.inp-field {
  flex: 1;
  height: 32px;
  background-color: #1a1d27;
  border-radius: 6px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}

.inp-ph {
  color: #4a4f65;
  font-size: 16.8px;
}

.inp-val {
  color: #e2e4e9;
  font-size: 16.8px;
  lines: 1;
  text-overflow: ellipsis;
}

.inp-btns {
  flex-direction: row;
  align-items: center;
  margin-left: 10px;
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
  font-size: 15.6px;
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
  font-size: 16.8px;
  font-weight: bold;
}

.send-t-on {
  color: #ffffff;
}

/* ===== 左右悬浮面板 ===== */
.history-panel,
.ops {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 220px;
  background-color: #12141c;
  flex-direction: column;
  z-index: 30;
  transition-property: transform;
  transition-duration: 0.22s;
}

.history-panel {
  left: 0;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.05);
}

.ops {
  right: 0;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.05);
}

.ops-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.38);
  z-index: 25;
}

.ops-open {
  transform: translateX(0);
}

.history-open {
  transform: translateX(0);
}

.history-closed {
  transform: translateX(-100%);
}

.ops-closed {
  transform: translateX(100%);
}

.history-header,
.ops-header {
  height: 36px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 12px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.05);
  background-color: #161922;
  flex-shrink: 0;
}

.history-title,
.ops-title {
  color: #e2e4e9;
  font-size: 15.6px;
  font-weight: bold;
  letter-spacing: 1px;
}

.history-header-actions {
  flex-direction: row;
  align-items: center;
}

.hdr-btn-history-action {
  width: 24px;
  height: 24px;
  margin-left: 0;
  margin-right: 6px;
  border-radius: 6px;
}

.ops-close {
  width: 24px;
  height: 24px;
  justify-content: center;
  align-items: center;
  border-radius: 6px;
  background-color: rgba(255,255,255,0.05);
}

.ops-close-t {
  color: #9499b0;
  font-size: 16.8px;
}

.history-scroll,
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
  font-size: 12px;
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
  font-size: 12px;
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
  font-size: 12px;
  font-weight: bold;
  margin-bottom: 4px;
}

.ops-sel-text {
  color: #9499b0;
  font-size: 12px;
  line-height: 16.8px;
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
  font-size: 13.2px;
  font-weight: bold;
}

.ops-abtn-red {
  margin-right: 0;
  border-color: rgba(255, 23, 68, 0.15);
}

.ops-abtn-t-red {
  color: #ff1744;
  font-size: 13.2px;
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
  font-size: 12px;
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
  font-size: 12px;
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
  font-size: 13.2px;
  font-weight: bold;
}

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
  font-size: 19.2px;
  font-weight: bold;
  margin-bottom: 12px;
  text-align: center;
}

.modal-body {
  flex: 1;
  min-height: 0;
  margin-bottom: 16px;
}

.modal-footer {
  flex-direction: row;
  justify-content: center;
  flex-shrink: 0;
}
</style>

