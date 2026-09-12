<template>
  <div class="app">
    <div v-if="linkToast" class="link-toast">
      <text class="link-toast-t">链接已复制</text>
    </div>
    <!-- 抽屉开关按钮 -->
    <div class="sidebar-toggle" @click="sidebarVisible = true" v-show="!sidebarVisible">
      <text class="sidebar-toggle-txt">☰</text>
    </div>
    <!-- 抽屉遮罩 -->
    <div class="drawer-overlay" v-show="sidebarVisible" @click="sidebarVisible = false"></div>
    <!-- 左侧：对话列表 -->
    <div class="sidebar" v-show="sidebarVisible">
      <div class="side-header">
        <div style="flex-direction: row; align-items: center;">
          <div class="hdr-btn" @click="showSettings = true" style="margin-left: 0; margin-right: 8px; background-color: rgba(124, 77, 255, 0.15);">
            <text class="hdr-btn-t" style="color: #b388ff; font-weight: bold;">设</text>
          </div>
          <div class="hdr-btn" @click="showPresetPanel = true" style="margin-left: 0; margin-right: 8px; background-color: rgba(0, 230, 118, 0.15);">
            <text class="hdr-btn-t" style="color: #00e676; font-weight: bold;">预</text>
          </div>
        </div>
        <div class="side-btns">
          <div class="hdr-btn" @click="createNewChat">
            <text class="hdr-btn-t">+</text>
          </div>
          <div class="hdr-btn" @click="sidebarVisible = false">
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
            <text class="cl-del-t">×</text>
          </div>
        </div>
        <div v-if="chatList.length === 0" class="side-empty">
          <text class="side-empty-t">暂无时间线</text>
        </div>
      </scroller>
    </div>

    <!-- 中间：聊天主区 -->
    <div class="chat-zone" :style="{ marginLeft: chatZoneMargin }">
      <div class="chat-main">
        <scroller class="msg-scroll" ref="msgScroll">
          <div v-if="messages.length === 0" class="welcome">
            <text class="welcome-t1">AI 酒馆</text>
            <text class="welcome-t2">准备好开启新的故事了吗？</text>
          </div>

          <div class="msg-list">
            <div v-for="item in messageViews" :key="item.key"
                 :ref="'msgNode'+item.index"
                 :class="['msg-row', item.role === 'user' ? 'msg-row-r' : 'msg-row-l']">
              <div :class="['msg-bbl', item.role === 'user' ? 'bbl-u' : 'bbl-a', selectedMsgIndex === item.index ? 'bbl-sel' : '']"
                   @click="onMsgTap(item.index)">
                <div v-if="item.reasoning" class="msg-think">
                  <template v-if="reasoningDisplayEnabled">
                    <text class="msg-think-label">思考</text>
                    <text class="msg-think-t">{{ item.reasoning }}</text>
                  </template>
                  <template v-else>
                    <text class="msg-think-summary">{{ item.reasoningSummary }}</text>
                  </template>
                </div>
                <div class="msg-content">
                  <template v-for="(block, bi) in item.parsedBlocks">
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
                              :class="['msg-seg', 'msg-seg-bold', 'msg-variant-' + block.variant]">{{ seg.text }}</text>
                        <text v-else-if="seg.type === 'bold_italic'"
                              :key="'sgbi'+bi+'-'+si"
                              :class="['msg-seg', 'msg-seg-bold-italic', 'msg-variant-' + block.variant]">{{ seg.text }}</text>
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
                             :key="'sgx'+bi+'-'+si+'-'+getLatexRenderKey(seg.value, seg.display)"
                             :class="['msg-latex-wrap', seg.display === 'block' ? 'msg-latex-block' : 'msg-latex-inline']">
                          <latex class="msg-latex"
                                 :key="getLatexRenderKey(seg.value, seg.display)"
                                 :style="'font-size: ' + (seg.display === 'block' ? '22px' : '17px') + '; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
                                 :value="seg.value"></latex>
                        </div>
                        <image v-else-if="seg.type === 'image_url'"
                               :key="'sgiu'+bi+'-'+si"
                               class="msg-img"
                               :src="seg.url"></image>
                      </template>
                    </div>
                    <div v-else-if="block.type === 'hr'" :key="'bh'+bi" class="msg-hr"></div>
                    <div v-else-if="block.type === 'code'" :key="'bc'+bi" class="msg-code-block">
                      <text v-if="block.lang" class="msg-code-lang">{{ block.lang }}</text>
                      <text :class="['msg-code-text', block.role === 'user' ? 'msg-code-text-u' : 'msg-code-text-a']">{{ block.text }}</text>
                    </div>
                    <div v-else-if="block.type === 'table'" :key="'bt'+bi" class="msg-table">
                      <div v-for="(row, ri) in block.allRows" :key="'tr'+ri" :class="['msg-table-row', ri === 0 ? 'msg-table-head' : '']">
                        <text v-for="(cell, ci) in row" :key="'tc'+ri+'-'+ci" :class="['msg-table-cell', ri === 0 ? 'msg-table-cell-h' : 'msg-table-cell-b']">{{ cell }}</text>
                      </div>
                    </div>
                    <div v-else-if="block.type === 'latex_block'" :key="'bx'+bi+'-'+getLatexRenderKey(block.value, 'block')" class="msg-latex-wrap msg-latex-block">
                      <latex class="msg-latex"
                             :key="getLatexRenderKey(block.value, 'block')"
                             :style="'font-size: 22px; color: ' + (block.role === 'user' ? '#e2e4e9' : '#c0c4d6') + ';'"
                             :value="block.value"></latex>
                    </div>
                    <image v-else-if="block.type === 'image'" :key="'bi'+bi" class="msg-img" :src="block.src" resize="cover"></image>
                    <div v-else-if="block.type === 'spacer'" :key="'bs'+bi" class="msg-block-spacer"></div>
                  </template>
                </div>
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
          <div class="ibtn" @click="scrollToBottom(true)">
            <text class="ibtn-t">置底</text>
          </div>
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
      <scroller class="ops-scroll">
        <div class="ops-section" v-if="selectedMsgIndex === null">
          <text class="ops-sec-title">记忆锚点</text>
          <scroller class="nav-scroll">
            <div v-for="item in messageViews" :key="'nav-'+item.index"
                 :class="['nav-item', selectedMsgIndex === item.index ? 'nav-active' : '']"
                 @click="scrollToMsg(item.index)">
              <div :class="['nav-dot', item.role === 'user' ? 'nav-dot-u' : 'nav-dot-a']"></div>
              <text class="nav-text">{{ item.displayText.slice(0, 15) || '...' }}</text>
            </div>
          </scroller>
        </div>

        <div class="ops-section" v-if="selectedMsgIndex !== null && selectedMessageView">
          <text class="ops-sec-title">节点操作 #{{ selectedMsgIndex }}</text>
          <div class="ops-sel-preview">
            <text class="ops-sel-role">{{ selectedMessageView.role === 'user' ? '你' : 'AI' }}</text>
            <text class="ops-sel-text">{{ selectedMessageView.displayText.slice(0, 40) }}...</text>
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
      </scroller>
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
            <div style="flex: 1; margin-right: 8px;">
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
          <div class="settings-toggle-row" @click="toggleReasoningDisplay">
            <div class="settings-toggle-copy">
              <text class="settings-toggle-title">显示思维链</text>
              <text class="settings-toggle-desc">{{ reasoningDisplayEnabled ? '已开启，显示当前思维链内容' : '已关闭，仅显示 Thinking 摘要' }}</text>
            </div>
            <div :class="['toggle', reasoningDisplayEnabled ? 'toggle-on' : 'toggle-off']">
              <div :class="['toggle-thumb', reasoningDisplayEnabled ? 'toggle-thumb-on' : '']"></div>
            </div>
          </div>
          <text class="modal-hint" style="text-align: left; color: #8e8e93;">-1 表示不限制。保持数仅限最近 n 条保留思维链。</text>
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
              <text class="cl-del-t">×</text>
            </div>
          </div>
          <div v-if="presets.length === 0" style="padding: 20px; align-items: center;">
            <text style="color: #8e8e93; font-size: 12px;">暂无预设，选中消息后可保存</text>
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
import { chatSharedMixin } from '../../res/chat-shared.js';
import { CHATS_API_URL, openKeyboard } from '../../res/base.js';
import { parseMdContent } from '../../res/md-blocks.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

export default {
  mixins: [chatSharedMixin],
  onShow: function() {
    markDesktopActivity(this, 'apps_chats');
    this.cleanupGallerySelection();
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
      Dbase: null,
      shell: null,

      // 系统配置
      apiKey: '', // 默认置空
      apiBase: CHATS_API_URL,
      totalRetention: -1,
      cotRetention: -1,
      reasoningDisplayEnabled: true,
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
      streamRawText: '',
      streamAssistantIndex: null,
      streamStatus: 0,
      streamCleanupTimer: null,
      pendingStreamHandles: [],
      saveTimer: null,
      sidebarVisible: false,
      editingIndex: null,
      selectedMsgIndex: null,
      linkToast: false,
      _galleryHandler: null,
      _lastGalleryClick: 0,

      showModelPanel: false,
      modelList: [],
      modelLoading: false,
      reasoningSummaryNowSec: Math.floor(Date.now() / 1000),
      reasoningSummaryTimer: null,

      // 预设系统
      presets: [], // [{ name: '', messages: [] }]
      currentPresetName: '',
      showPresetPanel: false
    }
  },

  computed: {
    chatZoneMargin: function () {
      return this.sidebarVisible ? '200px' : '44px';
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
      return !!(m && ((m.content && m.content.length > 0) || (m.reasoning && m.reasoning.length > 0)));
    },
    messageViews: function() {
      var list = [];
      for (var i = 0; i < this.messages.length; i++) {
        var msg = this.messages[i];
        var renderableContent = this.getRenderableContent(msg);
        var reasoning = this.getMessageReasoning(msg);
        list.push({
          key: 'm-' + i + '-' + this.getContentLen(msg),
          index: i,
          role: msg && msg.role === 'user' ? 'user' : 'assistant',
          reasoning: reasoning,
          reasoningSummary: (reasoning && !this.reasoningDisplayEnabled) ? this.buildReasoningSummary(reasoning, msg, i) : '',
          parsedBlocks: this.getParsedMessageBlocks(msg),
          displayText: this.buildDisplayTextFromRenderable(renderableContent)
        });
      }
      return list;
    },
    selectedMessageView: function() {
      if (this.selectedMsgIndex === null) return null;
      return this.messageViews[this.selectedMsgIndex] || null;
    },
    shouldRunReasoningSummaryTimer: function() {
      return !this.reasoningDisplayEnabled
        && this.isLoading
        && this.streamAssistantIndex !== null
        && !!this.messages[this.streamAssistantIndex];
    }
  },

  watch: {
    shouldRunReasoningSummaryTimer: function() {
      this.updateReasoningSummaryTimer();
    }
  },

  mounted: function() {
    var self = this;
    this._pageAlive = true;
    this.updateReasoningSummaryTimer();
    this._bridgeInitTimer = setTimeout(function() {
      self._bridgeInitTimer = null;
      if (self._pageAlive) self.initBridge();
    }, 600);
  },

  beforeDestroy: function() {
    this._pageAlive = false;
    clearDesktopActivity(this, 'apps_chats');
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    this._bridgeInitTimer = null;
    try { this.stopStream(); } catch(e) {}
    this.stopReasoningSummaryTimer();
    if (this.streamCleanupTimer) { clearInterval(this.streamCleanupTimer); this.streamCleanupTimer = null; }
    this.cleanupGallerySelection();
  },

  methods: {
    // ========== 初始化 ==========
    updateReasoningSummaryTimer: function() {
      if (this.shouldRunReasoningSummaryTimer) {
        if (this.reasoningSummaryTimer) return;
        var self = this;
        this.reasoningSummaryNowSec = Math.floor(Date.now() / 1000);
        this.reasoningSummaryTimer = setInterval(function() {
          self.reasoningSummaryNowSec = Math.floor(Date.now() / 1000);
        }, 1000);
        return;
      }
      this.stopReasoningSummaryTimer();
    },

    stopReasoningSummaryTimer: function() {
      if (this.reasoningSummaryTimer) {
        clearInterval(this.reasoningSummaryTimer);
        this.reasoningSummaryTimer = null;
      }
    },

    initBridge: function() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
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

    toggleReasoningDisplay: function() {
      this.reasoningDisplayEnabled = !this.reasoningDisplayEnabled;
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

    cleanupGallerySelection: function() {
      if (typeof $falcon !== 'undefined' && this._galleryHandler) {
        try { $falcon.off('tools_gallery', this._galleryHandler); } catch (e) {}
      }
      this._galleryHandler = null;
    },

    openGallery: function() {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;
      if (typeof $falcon === 'undefined') return;

      var now = Date.now();
      if (this._lastGalleryClick && (now - this._lastGalleryClick < 1000)) return;
      this._lastGalleryClick = now;

      try {
        this.cleanupGallerySelection();
        this._galleryHandler = function(e) {
          self.cleanupGallerySelection();
          var p = '';
          if (typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          if (!p) return;
          self.uploadImageToPending(p);
        };
        $falcon.on('tools_gallery', this._galleryHandler);
        $falcon.navTo('tools_gallery', { from: 'apps_chats' });
      } catch(e) {
        this.cleanupGallerySelection();
      }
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


    // ========== 消息操作 ==========
    onMsgTap: function(index) {
      this.selectedMsgIndex = (this.selectedMsgIndex === index) ? null : index;
    },



    applyEdit: function(newContent) {
      if (this.editingIndex === null) return;
      if (!newContent || !newContent.trim()) {
        this.editingIndex = null;
        return;
      }
      var index = this.editingIndex;
      this.messages[index].content = newContent.trim();
      if (this.messages[index].role === 'assistant') {
        this.messages[index].reasoning = '';
        this.messages[index]._thinkingStartedAt = 0;
        this.messages[index]._thinkingEndedAt = 0;
      }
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
        if (this.messages[i] && (this.messages[i].content || this.messages[i].reasoning)) {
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
        forkedMessages.push({
          role: original.role,
          content: contentCopy,
          reasoning: original.reasoning || '',
          _thinkingStartedAt: original._thinkingStartedAt || 0,
          _thinkingEndedAt: original._thinkingEndedAt || 0
        });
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

      this._flushCurrentShard(); // 切走前落盘旧会话
      this.currentChatId = newId;
      this._loadShardIntoCache(newId);
      this.messages = this.messageStore[newId];
      this.selectedMsgIndex = null;
      this.pendingImages = [];

      this.chatList = this.chatList.slice();
      this.scheduleSave();
      this.scrollToBottom(true);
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
        presetMessages.push({
          role: original.role,
          content: contentCopy,
          reasoning: original.reasoning || '',
          _thinkingStartedAt: original._thinkingStartedAt || 0,
          _thinkingEndedAt: original._thinkingEndedAt || 0
        });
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
      this._flushCurrentShard(); // 切走前落盘旧会话
      this.currentChatId = id;
      this._loadShardIntoCache(id);
      this.messages = this.messageStore[id];
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.scheduleSave();
    },

    switchChat: function(chat) {
      if (!chat) return;
      if (this.isLoading) this.stopStream();
      this._flushCurrentShard(); // 切走前落盘旧会话
      this.currentChatId = String(chat.id);
      this._loadShardIntoCache(this.currentChatId);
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

      // 清理消息（连同其存储分片）
      if (String(this.currentChatId) !== sid) this._flushCurrentShard();
      if (this.messageStore[sid]) {
        delete this.messageStore[sid];
      }
      try {
        if (this.Dbase && typeof this.Dbase.remove === 'function') this.Dbase.remove('ai_chat_msg_' + sid);
        else if (this.Dbase) this.Dbase.write('ai_chat_msg_' + sid, []);
      } catch (e) {}

      // 自动切换
      if (String(this.currentChatId) === sid) {
        if (this.chatList.length > 0) {
          this.currentChatId = String(this.chatList[0].id);
          this._loadShardIntoCache(this.currentChatId);
          this.messages = this.messageStore[this.currentChatId];
        } else {
          this.createNewChat();
        }
      }
      this.selectedMsgIndex = null;
      this.scheduleSave();
    },




    // ========== 输入与发送 ==========


    buildAssistantMessage: function(content, reasoning) {
      return {
        role: 'assistant',
        content: content || '',
        reasoning: reasoning || '',
        _thinkingStartedAt: 0,
        _thinkingEndedAt: 0
      };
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
          else if (item && typeof item.content === 'string') texts.push(item.content);
          else if (item && typeof item.value === 'string') texts.push(item.value);
          else if (item && item.text && typeof item.text.value === 'string') texts.push(item.text.value);
        }
        return texts.join('');
      }
      if (value && typeof value.text === 'string') return value.text;
      if (value && value.text && typeof value.text.value === 'string') return value.text.value;
      if (value && typeof value.content === 'string') return value.content;
      if (value && typeof value.value === 'string') return value.value;
      return String(value);
    },

    extractReasoningDelta: function(delta) {
      if (!delta) return '';
      if (typeof delta.reasoning_content === 'string') return delta.reasoning_content;
      if (Array.isArray(delta.reasoning_content)) return this.normalizeReasoningText(delta.reasoning_content);
      if (typeof delta.reasoning === 'string') return delta.reasoning;
      if (Array.isArray(delta.reasoning)) return this.normalizeReasoningText(delta.reasoning);
      if (delta.reasoning && typeof delta.reasoning.text === 'string') return delta.reasoning.text;
      if (delta.reasoning && delta.reasoning.text && typeof delta.reasoning.text.value === 'string') return delta.reasoning.text.value;
      if (Array.isArray(delta.content)) {
        var texts = [];
        for (var i = 0; i < delta.content.length; i++) {
          var item = delta.content[i];
          if (item && (item.type === 'reasoning' || item.type === 'reasoning_content' || item.type === 'reasoning_text')) {
            texts.push(this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item.summary || item));
          }
        }
        return texts.join('');
      }
      return '';
    },

    extractContentDelta: function(delta) {
      if (!delta) return '';
      if (typeof delta.content === 'string') return delta.content;
      if (Array.isArray(delta.content)) {
        var texts = [];
        for (var i = 0; i < delta.content.length; i++) {
          var item = delta.content[i];
          if (!item) continue;
          if (!item.type || item.type === 'text' || item.type === 'output_text' || item.type === 'input_text') {
            texts.push(this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item));
          }
        }
        return texts.join('');
      }
      if (typeof delta.text === 'string') return delta.text;
      if (delta.text && typeof delta.text.value === 'string') return delta.text.value;
      return '';
    },

    extractMessageParts: function(message) {
      var content = '';
      var reasoning = '';
      if (!message) return { content: '', reasoning: '' };

      if (Array.isArray(message.content)) {
        for (var i = 0; i < message.content.length; i++) {
          var item = message.content[i];
          if (!item) continue;
          if (item.type === 'reasoning' || item.type === 'reasoning_content' || item.type === 'reasoning_text') {
            reasoning += this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item.summary || item);
          } else if (item.type === 'text' || item.type === 'output_text' || item.type === 'input_text' || !item.type) {
            content += this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item);
          }
        }
      } else {
        content = this.normalizeReasoningText(message.content);
      }

      if (!reasoning) reasoning = this.normalizeReasoningText(message.reasoning_content || message.reasoning);
      return { content: content, reasoning: reasoning };
    },

    extractResponseParts: function(data) {
      if (!data) return { content: '', reasoning: '' };

      if (typeof data.type === 'string') {
        if (data.type === 'response.output_text.delta') {
          return { content: this.normalizeReasoningText(data.delta || data.text || ''), reasoning: '' };
        }
        if (data.type === 'response.reasoning.delta' || data.type === 'response.reasoning_text.delta') {
          return { content: '', reasoning: this.normalizeReasoningText(data.delta || data.text || data.summary || '') };
        }
        if ((data.type === 'response.output_item.added' || data.type === 'response.output_item.done') && data.item) {
          return this.extractMessageParts(data.item);
        }
        if (data.type === 'response.completed' && data.response && Array.isArray(data.response.output)) {
          var completedContent = '';
          var completedReasoning = '';
          for (var i = 0; i < data.response.output.length; i++) {
            var outputItem = data.response.output[i];
            var outputParts = this.extractMessageParts(outputItem);
            completedContent += outputParts.content;
            completedReasoning += outputParts.reasoning;
          }
          return { content: completedContent, reasoning: completedReasoning };
        }
      }

      var c = data.choices && data.choices[0] ? data.choices[0] : null;
      if (c) {
        if (c.delta) {
          return {
            content: this.extractContentDelta(c.delta),
            reasoning: this.extractReasoningDelta(c.delta)
          };
        }
        if (c.message) return this.extractMessageParts(c.message);
        if (typeof c.text === 'string') return { content: c.text, reasoning: '' };
      }

      if (data.delta) {
        return {
          content: this.extractContentDelta(data.delta),
          reasoning: this.extractReasoningDelta(data.delta)
        };
      }
      if (data.message) return this.extractMessageParts(data.message);
      return { content: '', reasoning: '' };
    },

    splitThinkFromText: function(text) {
      var s = String(text || '');
      if (!s) return { content: '', reasoning: '' };
      var lower = s.toLowerCase();
      var content = '';
      var reasoning = '';
      var pos = 0;
      while (pos < s.length) {
        var openIdx = lower.indexOf('<think>', pos);
        if (openIdx === -1) {
          content += s.slice(pos);
          break;
        }
        content += s.slice(pos, openIdx);
        pos = openIdx + 7;
        var closeIdx = lower.indexOf('</think>', pos);
        if (closeIdx === -1) {
          reasoning += s.slice(pos);
          break;
        }
        reasoning += s.slice(pos, closeIdx);
        pos = closeIdx + 8;
      }
      return { content: content, reasoning: reasoning };
    },

    mergeReasoningText: function(primary, fallback) {
      var a = this.normalizeReasoningText(primary);
      var b = this.normalizeReasoningText(fallback);
      if (!a) return b;
      if (!b) return a;
      if (a === b) return a;
      if (a.indexOf(b) >= 0) return a;
      if (b.indexOf(a) >= 0) return b;
      return a + '\n' + b;
    },

    getMessageReasoning: function(msg) {
      if (!msg) return '';
      var split = (typeof msg.content === 'string') ? this.splitThinkFromText(msg.content) : { content: '', reasoning: '' };
      return this.mergeReasoningText(msg.reasoning, split.reasoning).trim();
    },

    getRenderableContent: function(msg) {
      if (!msg) return '';
      if (Array.isArray(msg.content)) return msg.content;
      if (typeof msg.content === 'string') return this.splitThinkFromText(msg.content).content;
      return msg.content || '';
    },

    buildApiMessage: function(msg, includeReasoning) {
      if (!msg) return null;
      var content = this.getRenderableContent(msg);
      if (msg.role === 'assistant' && includeReasoning) {
        var reasoning = this.getMessageReasoning(msg);
        if (typeof content === 'string') {
          if (reasoning) content = '<think>' + reasoning + '</think>' + (content ? '\n' + content : '');
        }
      }
      return { role: msg.role, content: content };
    },




    buildReasoningSummary: function(reasoning, msg, index) {
      if (!reasoning) return '';
      var isStreamingCurrent = !!(this.isLoading && this.streamAssistantIndex === index);
      var startAt = Number(msg._thinkingStartedAt || 0);
      var endAt = Number(msg._thinkingEndedAt || 0);
      if (!endAt && isStreamingCurrent) endAt = this.reasoningSummaryNowSec;
      if (!endAt && startAt) endAt = startAt;
      var durationSec = startAt && endAt ? Math.max(0, endAt - startAt) : 0;
      var tokenText = this.formatThinkingTokens(this.estimateReasoningTokens(reasoning));
      return 'Thinking · ' + this.formatThinkingDuration(durationSec) + ' · ' + tokenText;
    },

    getReasoningSummary: function(msg, index) {
      return this.buildReasoningSummary(this.getMessageReasoning(msg), msg, index);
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
        self.scrollToBottom(true);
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
      self.scrollToBottom(true);

      var api = [];
      for (var i = 0; i < self.messages.length; i++) {
        var apiMsg = self.buildApiMessage(self.messages[i], true);
        if (apiMsg) api.push(apiMsg);
      }
      self.doRequest(api);
    },

    regenerate: function() {
      if (!this.canRegenerate || !this.Fetch) return;
      if (this.isLoading) this.stopStream();
      this.ensureState();

      if (!this.apiKey) {
        this.messages.push({ role: 'assistant', content: '【系统提示】请先点击左上角「设」配置 API Key。' });
        this.scrollToBottom(true);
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
        var apiMsg = this.buildApiMessage(this.messages[j], true);
        if (apiMsg) api.push(apiMsg);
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
          var keepReasoning = !(j <= startCleaningIdx);
          var newMsg = self.buildApiMessage(msg, keepReasoning);
          if (!newMsg) continue;
          if (j <= startCleaningIdx && typeof newMsg.content === 'string') {
            newMsg.content = self.splitThinkFromText(newMsg.content).content;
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
            var parts = self.extractResponseParts(data);
            if (parts.content || parts.reasoning || (data.choices && data.choices.length > 0)) {
              var split = self.splitThinkFromText(parts.content);
              var reasoning = self.mergeReasoningText(parts.reasoning, split.reasoning);
              var content = split.content;
              var assistantMsg = self.buildAssistantMessage(content, reasoning);
              if (reasoning) {
                assistantMsg._thinkingStartedAt = Math.floor(Date.now() / 1000);
                assistantMsg._thinkingEndedAt = assistantMsg._thinkingStartedAt;
              }
              self.messages.push(assistantMsg);
              self.touchChat(self.currentChatId, content || '[思考完成]');
            } else {
              self.messages.push({ role: 'assistant', content: '[返回格式异常]' });
            }
          } catch(e) {
            self._netLog('chats parse fail chat=' + self.currentChatId);
            self.messages.push({ role: 'assistant', content: '[解析失败]' });
          }
        } else {
          self._netLog('chats http fail chat=' + self.currentChatId + ' status=' + res.status);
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
      var assistantMsg = this.buildAssistantMessage('', '');
      assistantMsg._thinkingStartedAt = Math.floor(Date.now() / 1000);
      this.messages.push(assistantMsg);
      this.streamAssistantIndex = this.messages.length - 1;
      this.streamRawText = '';
      this.isLoading = true;

      this.streamHandle = this.Fetch.fetchStream(this.apiBase + '/chat/completions', {
        method: 'POST', timeout: 120,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + this.apiKey },
        body: JSON.stringify(body)
      });
      var self = this;
      this.scheduleStreamPoll(30);
    },

    scheduleStreamPoll: function(delay) {
      var self = this;
      if (this.streamTimer) { clearTimeout(this.streamTimer); }
      this.streamTimer = setTimeout(function() { self.pollStream(); }, delay);
    },
    pollStream: function() {
      if (!this.streamHandle) return;
      var gotData = false;
      try {
        var events = this.streamHandle.poll();
        if (events && events.length > 0) {
          gotData = true;
          for (var i = 0; i < events.length; i++) {
            var evt = events[i];
            if (evt.type === 'header') { this.streamStatus = evt.status || 0; }
            else if (evt.type === 'data') { this.consumeChunk(evt.data || ''); }
            else if (evt.type === 'error') { this.endStreamError(evt.data || 'error'); return; }
            else if (evt.type === 'done') { this.endStream(); return; }
          }
        } else if (this.streamHandle.isFinished && this.streamHandle.isFinished()) {
          this.endStream();
          return;
        }
      } catch(e) { this.endStreamError(e.message || String(e)); return; }
      if (!this.isLoading || !this.streamHandle) return;
      this.scheduleStreamPoll(gotData ? 30 : 200);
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
            if (data.type === 'response.completed' || data.type === 'response.output_item.done' || data.type === 'response.output_item.added') continue;
            var parts = this.extractResponseParts(data);
            if (parts.reasoning) this.appendReasoningText(parts.reasoning);
            if (parts.content) this.appendText(parts.content);
          } catch(e) {}
        }
      }
    },

    appendText: function(text) {
      var idx = this.streamAssistantIndex;
      if (idx === null || !this.messages[idx]) return;
      this.streamRawText += text;
      var split = this.splitThinkFromText(this.streamRawText);
      this.messages[idx].content = split.content;
      if (split.reasoning) {
        this.messages[idx].reasoning = this.mergeReasoningText(this.messages[idx].reasoning, split.reasoning);
      }
      this.scheduleSave();
      this.scrollToBottom();
    },

    appendReasoningText: function(text) {
      var idx = this.streamAssistantIndex;
      if (idx === null || !this.messages[idx] || !text) return;
      this.messages[idx].reasoning = this.mergeReasoningText(this.messages[idx].reasoning, text);
      this.scheduleSave();
      this.scrollToBottom();
    },

    endStream: function() {
      var idx = this.streamAssistantIndex;
      if (this.streamStatus >= 400 && idx !== null && this.messages[idx] && !this.messages[idx].content) {
        this.messages[idx].content = '[HTTP ' + this.streamStatus + ']';
      }
      if (idx !== null && this.messages[idx]) {
        this.messages[idx]._thinkingEndedAt = Math.floor(Date.now() / 1000);
      }
      if (idx !== null && this.messages[idx] && (this.messages[idx].content || this.messages[idx].reasoning)) {
        this.touchChat(this.currentChatId, this.getDisplayText(this.messages[idx]) || '[思考完成]');
      }
      this.cleanStream();
      this.isLoading = false;
      this.messageStore[this.currentChatId] = this.messages;
      this.scheduleSave();
    },

    endStreamError: function(err) {
      var idx = this.streamAssistantIndex;
      if (idx !== null && this.messages[idx]) {
        this.messages[idx]._thinkingEndedAt = Math.floor(Date.now() / 1000);
      }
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
      if (this.streamTimer) { clearTimeout(this.streamTimer); this.streamTimer = null; }
      if (this.streamHandle) { this.enqueueStreamHandleForDestroy(this.streamHandle); this.streamHandle = null; }
      this.streamBuffer = '';
      this.streamRawText = '';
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

    scrollToBottom: function(force) {
      if (force !== true) {
        var now = Date.now();
        if (this._scrollTl && now < this._scrollTl) return;
        this._scrollTl = now + 180;
      }
      var self = this;
      var run = function() {
        try {
          var anchor = self.$refs.bottomAnchor;
          if (!anchor) return;

          if (force === true) {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
            return;
          }

          if (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) {
            var scrollerRef = self.$refs.msgScroll;
            self.$page.$dom.getComponentRect(scrollerRef, function(scrollRect) {
              if (!scrollRect || !scrollRect.size) {
                self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                return;
              }
              self.$page.$dom.getComponentRect(anchor, function(anchorRect) {
                if (!anchorRect || !anchorRect.size) {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                  return;
                }
                var dist = anchorRect.size.top - scrollRect.size.bottom;
                if (dist > 150) {
                  // User scrolled up, do not auto scroll
                } else {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                }
              });
            });
          } else {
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
      if (!msg) return 0;
      var len = 0;
      if (msg.content) {
        if (typeof msg.content === 'string') len += msg.content.length;
        else len += JSON.stringify(msg.content).length;
      }
      if (msg.reasoning) len += String(msg.reasoning).length;
      return len;
    },

    buildDisplayTextFromRenderable: function(c) {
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

    getDisplayText: function(msg) {
      if (!msg) return '';
      return this.buildDisplayTextFromRenderable(this.getRenderableContent(msg));
    },

    // ========== Markdown + LaTeX 手动渲染 ==========



    // ========== 数据持久化 ==========
    loadData: function() {
      if (!this.Dbase) { this.ensureState(); return; }
      try {
        var s = this.Dbase.read('ai_chat_history');
        if (s) {
          if (Array.isArray(s.chatList)) this.chatList = s.chatList;
          // 消息不随索引整体读取：旧格式在下方迁移成分片，当前会话按需加载
          if (s.currentChatId) this.currentChatId = s.currentChatId;
          if (typeof s.chatCounter === 'number') this.chatCounter = s.chatCounter;
          if (s.model) this.model = s.model;
          if (typeof s.sidebarVisible === 'boolean') this.sidebarVisible = s.sidebarVisible;
          if (typeof s.apiKey === 'string') this.apiKey = s.apiKey; // 读取保存的 Key
          if (typeof s.apiBase === 'string') this.apiBase = s.apiBase;
          if (typeof s.totalRetention === 'number') this.totalRetention = s.totalRetention;
          if (typeof s.cotRetention === 'number') this.cotRetention = s.cotRetention;
          if (typeof s.reasoningDisplayEnabled === 'boolean') this.reasoningDisplayEnabled = s.reasoningDisplayEnabled;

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

          // 分片迁移：旧版把所有会话消息都存在主键里，拆成每会话一个独立 key
          if (s.messageStore && typeof s.messageStore === 'object') {
            for (var mId in s.messageStore) {
              if (Object.prototype.hasOwnProperty.call(s.messageStore, mId)) {
                try { this.Dbase.write('ai_chat_msg_' + mId, s.messageStore[mId]); } catch (e2) {}
              }
            }
          }
        }
      } catch(e) {}
      // 只把当前会话的消息载入内存缓存，其余会话在切换时按需从分片读取
      this.messageStore = {};
      if (this.currentChatId && this.Dbase) {
        var curArr = null;
        try { curArr = this.Dbase.read('ai_chat_msg_' + this.currentChatId); } catch (e3) {}
        this.messageStore[this.currentChatId] = Array.isArray(curArr) ? curArr : [];
      }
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
          currentChatId: this.currentChatId,
          chatCounter: this.chatCounter,
          model: this.model,
          sidebarVisible: this.sidebarVisible,
          apiKey: this.apiKey, // 保存 Key
          apiBase: this.apiBase,
          totalRetention: this.totalRetention,
          cotRetention: this.cotRetention,
          reasoningDisplayEnabled: this.reasoningDisplayEnabled,
          presets: this.presets,
          currentPresetName: this.currentPresetName
        });
        // 消息分片：只写当前会话，避免每次保存整体序列化全部历史
        if (this.currentChatId) {
          this.Dbase.write('ai_chat_msg_' + this.currentChatId, this.messages);
        }
      } catch(e) {}
    },

    _flushCurrentShard: function() {
      var sid = String(this.currentChatId || '');
      if (!sid || !this.Dbase || typeof this.Dbase.write !== 'function') return;
      this.messageStore[sid] = this.messages;
      try { this.Dbase.write('ai_chat_msg_' + sid, this.messages); } catch (e) {}
      // 性能：已落盘即从内存释放，防止浏览过的大量历史会话常驻内存（嵌入式设备 RAM 有限）
      delete this.messageStore[sid];
    },

    _loadShardIntoCache: function(sid) {
      sid = String(sid || '');
      if (!sid) return [];
      if (!this.messageStore[sid]) {
        var arr = null;
        try { arr = this.Dbase ? this.Dbase.read('ai_chat_msg_' + sid) : null; } catch (e) {}
        this.messageStore[sid] = Array.isArray(arr) ? arr : [];
      }
      return this.messageStore[sid];
    },

    _netLog: function(msg) {
      try { if (this.Dbase && typeof this.Dbase.appendLog === 'function') this.Dbase.appendLog('chats', String(msg || '')); } catch (e) {}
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
  position: relative;
}

.text-accent {
  color: #7c4dff;
  font-weight: bold;
}

/* ===== 左侧边栏 ===== */
.drawer-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.4); z-index: 99; }
.sidebar-toggle { position: fixed; top: 50%; left: 0; width: 44px; height: 64px; background-color: #2a2d33; border-top-right-radius: 8px; border-bottom-right-radius: 8px; justify-content: center; align-items: center; z-index: 200; transform: translateY(-32px); }
.sidebar-toggle:active { background-color: #3a3d45; }
.sidebar-toggle-txt { color: #d7d9de; font-size: 18px; }
.sidebar {
  position: absolute;
  top: 0;
  left: 0;
  width: 200px;
  height: 100%;
  background-color: #12141c;
  flex-direction: column;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.05);
  z-index: 100;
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
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background-color: rgba(255,255,255,0.05);
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}

.hdr-btn-t {
  color: #9499b0;
  font-size: 16px;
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
  border-radius: 8px;
  padding-left: 8px;
  padding-right: 8px;
  border-width: 1px;
  border-color: rgba(124,77,255,0.15);
}

.model-dot {
  width: 6px;
  height: 6px;
  border-radius: 4px;
  background-color: #7c4dff;
  margin-right: 8px;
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
  font-size: 11px;
  margin-left: 4px;
}

.model-list-wrap {
  margin-top: 8px;
  background-color: #1a1d27;
  border-radius: 8px;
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
  font-size: 11px;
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
  font-size: 11px;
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
  font-size: 11px;
  margin-left: 4px;
}

.cl-preview {
  color: #8e8e93;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-del {
  width: 32px;
  height: 32px;
  border-radius: 8px;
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
  color: #8e8e93;
  font-size: 11px;
}

/* ===== 中间聊天区 ===== */
.chat-zone {
  flex: 1;
  height: 100%;
  flex-direction: column;
  background-color: #0d0f14;
  position: relative;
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
  font-size: 21px;
  font-weight: bold;
  margin-bottom: 8px;
  letter-spacing: 2px;
}

.welcome-t2 {
  color: #62677d;
  font-size: 13px;
  margin-bottom: 16px;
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
  margin-bottom: 12px;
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
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 8px;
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
  font-size: 15px;
  line-height: 23px;
}

.msg-content { flex-direction: column; }
.msg-line { flex-direction: row; flex-wrap: wrap; align-items: center; margin-bottom: 4px; }
.msg-line:last-child { margin-bottom: 0; }
.msg-line-heading1 { margin-bottom: 8px; }
.msg-line-heading2, .msg-line-heading3 { margin-bottom: 8px; }
.msg-line-heading4, .msg-line-heading5, .msg-line-heading6 { margin-bottom: 8px; }

.msg-prefix { font-size: 15px; line-height: 23px; margin-right: 4px; }
.msg-seg { font-size: 15px; line-height: 23px; }
.msg-variant-heading1 { font-size: 19px; line-height: 27px; font-weight: bold; }
.msg-variant-heading2 { font-size: 18px; line-height: 26px; font-weight: bold; }
.msg-variant-heading3 { font-size: 17px; line-height: 25px; font-weight: bold; }
.msg-variant-heading4 { font-size: 16px; line-height: 24px; font-weight: bold; }
.msg-variant-heading5 { font-size: 15px; line-height: 23px; font-weight: bold; }
.msg-variant-heading6 { font-size: 15px; line-height: 23px; font-weight: bold; }

.msg-line-quote {
  padding-left: 8px;
  border-left-width: 2px;
  border-left-color: rgba(179, 136, 255, 0.35);
  background-color: rgba(179, 136, 255, 0.06);
  border-radius: 8px;
  align-items: flex-start;
}

.msg-seg-bold { color: #ffffff; }
.msg-seg-bold-italic { color: #ffffff; font-style: italic; }
.msg-seg-italic { font-style: italic; }
.msg-seg-strike { text-decoration: line-through; }
.msg-seg-mark { background-color: rgba(179, 136, 255, 0.18); border-radius: 4px; }
.msg-seg-mark-u { color: #e2e4e9; }
.msg-seg-mark-a { color: #d9c9ff; }
.msg-seg-link { color: #b388ff; text-decoration: underline; }

.msg-seg-code {
  font-size: 13px;
  line-height: 21px;
  font-family: monospace;
  padding-left: 4px;
  padding-right: 4px;
  border-radius: 4px;
}
.msg-seg-code-u { color: #e2e4e9; background-color: rgba(255,255,255,0.1); }
.msg-seg-code-a { color: #cbb6f7; background-color: rgba(124,77,255,0.14); }

.msg-latex-wrap { flex-direction: row; justify-content: center; flex-grow: 0; flex-shrink: 0; }
.msg-latex-inline { width: auto; margin-left: 2px; margin-right: 2px; margin-top: 2px; margin-bottom: 0px; transform: translateY(1px); align-self: center; }
.msg-latex-block { width: 100%; margin-top: 4px; margin-bottom: 8px; }
.msg-latex { min-height: 22px; flex-grow: 0; flex-shrink: 0; }

.msg-hr { height: 1px; width: 100%; background-color: rgba(255,255,255,0.10); margin-top: 8px; margin-bottom: 8px; }

.msg-code-block {
  margin-top: 4px;
  margin-bottom: 8px;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 10px;
  padding-bottom: 10px;
  border-radius: 12px;
  background-color: #141218;
  border-width: 1px;
  border-color: rgba(255,255,255,0.06);
}
.msg-code-text { font-size: 13px; line-height: 20px; font-family: monospace; }
.msg-code-text-u { color: #e2e4e9; }
.msg-code-text-a { color: #c0c4d6; }
.msg-code-lang { font-size: 11px; line-height: 16px; color: #8a7fb5; font-family: monospace; margin-bottom: 4px; }

.msg-block-spacer { height: 8px; }

.link-toast { position: absolute; left: 0; right: 0; bottom: 96px; align-items: center; z-index: 300; }
.link-toast-t { color: #ffffff; font-size: 13px; background-color: rgba(20,18,24,0.92); border-radius: 8px; padding-left: 16px; padding-right: 16px; padding-top: 8px; padding-bottom: 8px; }

.msg-table { margin-top: 4px; margin-bottom: 8px; border-width: 1px; border-color: rgba(179,136,255,0.25); border-radius: 8px; overflow: hidden; }
.msg-table-row { flex-direction: row; }
.msg-table-head { background-color: rgba(179,136,255,0.12); }
.msg-table-cell { flex: 1; font-size: 13px; line-height: 20px; padding-left: 6px; padding-right: 6px; padding-top: 4px; padding-bottom: 4px; border-right-width: 1px; border-right-color: rgba(179,136,255,0.15); }
.msg-table-cell-h { color: #e8dfff; font-weight: bold; }
.msg-table-cell-b { color: #c0c4d6; }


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
  padding-right: 10px;
  padding-top: 6px;
  padding-bottom: 6px;
  margin-top: 4px;
  margin-bottom: 8px;
  border-radius: 4px;
}

.msg-think-label {
  color: #b8b0c7;
  font-size: 12px;
  font-weight: bold;
  margin-bottom: 4px;
}

.msg-think-t {
  color: #62677d;
  font-size: 13px;
  font-style: italic;
  line-height: 19px;
}

.msg-think-summary {
  color: #b8b0c7;
  font-size: 13px;
  line-height: 18px;
}

.msg-img {
  width: 180px;
  height: 180px;
  border-radius: 8px;
  margin-top: 8px;
  background-color: #161922;
}

/* 打字指示器 */
.typing-row {
  padding-left: 42px;
  padding-top: 4px;
}

.typing-t {
  color: #7c4dff;
  font-size: 12px;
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
  border-radius: 8px;
  overflow: hidden;
  position: relative;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}

.img-preview-thumb {
  width: 44px;
  height: 44px;
  border-radius: 8px;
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
  border-radius: 8px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
  margin-right: 8px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}

.inp-ph {
  color: #8e8e93;
  font-size: 13px;
}

.inp-val {
  color: #e2e4e9;
  font-size: 13px;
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
  font-size: 12px;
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
  border-radius: 8px;
  justify-content: center;
  align-items: center;
}

.send-on {
  background-color: #7c4dff;
}

.send-t {
  color: #8e8e93;
  font-size: 13px;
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

.ops-scroll {
  flex: 1;
  height: 100%;
}

.ops-section {
  flex: 1;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 8px;
}

.ops-sec-title {
  color: #62677d;
  font-size: 11px;
  font-weight: bold;
  margin-bottom: 8px;
  letter-spacing: 1px;
}

/* 消息导航 */
.nav-scroll {
  flex: 1;
  height: 100%;
  min-height: 0;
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
  border-radius: 4px;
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
  font-size: 11px;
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
  border-radius: 8px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.04);
}

.ops-sel-role {
  color: #7c4dff;
  font-size: 11px;
  font-weight: bold;
  margin-bottom: 4px;
}

.ops-sel-text {
  color: #9499b0;
  font-size: 11px;
  line-height: 14px;
  lines: 3;
  text-overflow: ellipsis;
}

.ops-action-btns {
  flex-direction: row;
  margin-bottom: 8px;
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
  margin-bottom: 8px;
  border-width: 1px;
  border-color: rgba(124, 77, 255, 0.2);
}

.ops-fork-t {
  color: #b388ff;
  font-size: 11px;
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
  color: #8e8e93;
  font-size: 11px;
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
  border-radius: 8px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
  border-width: 1px;
  border-color: rgba(124, 77, 255, 0.3);
}

.modal-input-t {
  color: #e2e4e9;
  font-size: 14px;
  lines: 1;
  text-overflow: ellipsis;
}

.settings-toggle-row {
  margin-top: 12px;
  min-height: 46px;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 10px;
  padding-bottom: 10px;
  border-radius: 8px;
  background-color: #1a1d27;
  border-width: 1px;
  border-color: rgba(124, 77, 255, 0.18);
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.settings-toggle-copy {
  flex: 1;
  padding-right: 12px;
}

.settings-toggle-title {
  color: #e2e4e9;
  font-size: 14px;
  font-weight: bold;
  margin-bottom: 4px;
}

.settings-toggle-desc {
  color: #9499b0;
  font-size: 12px;
  line-height: 17px;
}

.toggle {
  width: 36px;
  height: 20px;
  border-radius: 8px;
  padding-left: 2px;
  padding-right: 2px;
  justify-content: center;
}

.toggle-on {
  background-color: #d0bcff;
}

.toggle-off {
  background-color: #303034;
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
  border-radius: 16px;
  justify-content: center;
  align-items: center;
}

.modal-btn-t {
  color: #ffffff;
  font-size: 14px;
  font-weight: bold;
}

/* auto-added press states */
.drawer-overlay:active { opacity: 0.65; }
.hdr-btn:active { opacity: 0.65; }
.model-cur:active { opacity: 0.65; }
.mdl-item:active { opacity: 0.65; }
.mdl-active:active { opacity: 0.65; }
.mdl-refresh:active { opacity: 0.65; }
.cl-body:active { opacity: 0.65; }
.msg-bbl:active { opacity: 0.65; }
.bbl-u:active { opacity: 0.65; }
.bbl-a:active { opacity: 0.65; }
.bbl-sel:active { opacity: 0.65; }
.msg-seg:active { opacity: 0.65; }
.msg-seg-link:active { opacity: 0.65; }
.img-preview-del:active { opacity: 0.65; }
.ibtn:active { opacity: 0.65; }
.inp-field:active { opacity: 0.65; }
.send-btn:active { opacity: 0.65; }
.send-on:active { opacity: 0.65; }
.nav-item:active { opacity: 0.65; }
.nav-active:active { opacity: 0.65; }
.ops-abtn:active { opacity: 0.65; }
.ops-abtn-red:active { opacity: 0.65; }
.ops-fork-btn:active { opacity: 0.65; }
.ops-cancel:active { opacity: 0.65; }
.modal-input:active { opacity: 0.65; }
.settings-toggle-row:active { opacity: 0.65; }
.modal-btn:active { opacity: 0.65; }
</style>
