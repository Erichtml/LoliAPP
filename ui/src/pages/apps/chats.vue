<template>
  <div class="app" :class="compactPortrait ? 'y07-portrait-page chats-y07-portrait' : ''">
    <!-- 左侧：对话列表 -->
    <div class="sidebar" v-if="!sideCollapsed" :class="y07Classes('sidebar')">
      <div class="side-header" :class="y07Classes('side-header')">
        <div style="flex-direction: row; align-items: center;">
          <div class="hdr-btn" @click="showSettings = true" style="margin-left: 0; margin-right: 6px; background-color: rgba(124, 77, 255, 0.15);" :class="y07Classes('hdr-btn')">
            <text class="hdr-btn-t" style="color: #b388ff; font-weight: bold;" :class="y07Classes('hdr-btn-t')">设</text>
          </div>
          <div class="hdr-btn" @click="showPresetPanel = true" style="margin-left: 0; margin-right: 6px; background-color: rgba(0, 230, 118, 0.15);" :class="y07Classes('hdr-btn')">
            <text class="hdr-btn-t" style="color: #00e676; font-weight: bold;" :class="y07Classes('hdr-btn-t')">预</text>
          </div>
        </div>
        <div class="side-btns" :class="y07Classes('side-btns')">
          <div class="hdr-btn" @click="createNewChat" :class="y07Classes('hdr-btn')">
            <text class="hdr-btn-t" :class="y07Classes('hdr-btn-t')">+</text>
          </div>
          <div class="hdr-btn" @click="sideCollapsed = true" :class="y07Classes('hdr-btn')">
            <text class="hdr-btn-t" :class="y07Classes('hdr-btn-t')"><</text>
          </div>
        </div>
      </div>

      <!-- 模型选择器 -->
      <div class="model-section" :class="y07Classes('model-section')">
        <div class="model-cur" @click="showModelPanel = !showModelPanel" :class="y07Classes('model-cur')">
          <div class="model-dot" :class="y07Classes('model-dot')"></div>
          <text class="model-cur-t" :class="y07Classes('model-cur-t')">{{ currentModelName }}</text>
          <text class="model-arr" :class="y07Classes('model-arr')">{{ showModelPanel ? '▲' : '▼' }}</text>
        </div>
        <div v-if="showModelPanel" class="model-list-wrap" :class="y07Classes('model-list-wrap')">
          <scroller class="model-list-scroll" :class="y07Classes('model-list-scroll')">
            <div v-if="modelLoading" class="model-loading" :class="y07Classes('model-loading')">
              <text class="model-loading-t" :class="y07Classes('model-loading-t')">扫描节点...</text>
            </div>
            <div v-for="(m, mIdx) in modelList" :key="'mdl-'+mIdx"
                 :class="['mdl-item', m.id === model ? 'mdl-active' : '']"
                 @click="selectModel(m)">
              <text :class="['mdl-name', m.id === model ? 'text-accent' : '']">{{ m.name || m.id }}</text>
            </div>
            <div v-if="!modelLoading && modelList.length === 0" class="model-loading" :class="y07Classes('model-loading')">
              <text class="model-loading-t" :class="y07Classes('model-loading-t')">无可用模型</text>
            </div>
          </scroller>
          <div class="mdl-refresh" @click="fetchModels" :class="y07Classes('mdl-refresh')">
            <text class="mdl-refresh-t" :class="y07Classes('mdl-refresh-t')">刷新节点</text>
          </div>
        </div>
      </div>

      <scroller class="side-scroll" :class="y07Classes('side-scroll')">
        <div v-for="(chat, ci) in chatList" :key="'cl-'+chat.id"
             :class="['cl-item', isCurrentChat(chat) ? 'cl-active' : '']">
          <div class="cl-body" @click="switchChat(chat)" :class="y07Classes('cl-body')">
            <div class="cl-row1" :class="y07Classes('cl-row1')">
              <text :class="['cl-name', isCurrentChat(chat) ? 'text-accent' : '']">{{ chat.name }}</text>
              <text class="cl-time" :class="y07Classes('cl-time')">{{ fmtRelative(chat.lastTime) }}</text>
            </div>
            <text class="cl-preview" :class="y07Classes('cl-preview')">{{ chat.lastMsg || '...' }}</text>
          </div>
          <div class="cl-del" @click="deleteChat(chat)" :class="y07Classes('cl-del')">
            <text class="cl-del-t" :class="y07Classes('cl-del-t')">×</text>
          </div>
        </div>
        <div v-if="chatList.length === 0" class="side-empty" :class="y07Classes('side-empty')">
          <text class="side-empty-t" :class="y07Classes('side-empty-t')">暂无时间线</text>
        </div>
      </scroller>
    </div>

    <!-- 中间：聊天主区 -->
    <div v-if="!compactPortrait || sideCollapsed" class="chat-zone" :class="y07Classes('chat-zone')">
      <div v-if="compactPortrait" class="portrait-ai-appbar" :class="y07Classes('portrait-ai-appbar')">
        <div class="portrait-ai-back" @click="sideCollapsed = false" :class="y07Classes('portrait-ai-back')"><text class="portrait-ai-back-text" :class="y07Classes('portrait-ai-back-text')">‹</text></div>
        <text class="portrait-ai-title" :class="y07Classes('portrait-ai-title')">AI 聊天</text>
      </div>
      <div class="chat-main" :class="y07Classes('chat-main')">
        <scroller class="msg-scroll" ref="msgScroll" :class="y07Classes('msg-scroll')">
          <div v-if="messages.length === 0" class="welcome" :class="y07Classes('welcome')">
            <text class="welcome-t1" :class="y07Classes('welcome-t1')">AI 酒馆</text>
            <text class="welcome-t2" :class="y07Classes('welcome-t2')">准备好开启新的故事了吗？</text>
          </div>

          <div class="msg-list" :class="y07Classes('msg-list')">
            <div v-for="item in messageViews" :key="item.key"
                 :ref="'msgNode'+item.index"
                 :class="['msg-row', item.role === 'user' ? 'msg-row-r' : 'msg-row-l']">
              <div :class="['msg-bbl', item.role === 'user' ? 'bbl-u' : 'bbl-a', selectedMsgIndex === item.index ? 'bbl-sel' : '']"
                   @click="onMsgTap(item.index)">
                <div v-if="item.reasoning" class="msg-think" :class="y07Classes('msg-think')">
                  <template v-if="reasoningDisplayEnabled">
                    <text class="msg-think-label" :class="y07Classes('msg-think-label')">思考</text>
                    <text class="msg-think-t" :class="y07Classes('msg-think-t')">{{ item.reasoning }}</text>
                  </template>
                  <template v-else>
                    <text class="msg-think-summary" :class="y07Classes('msg-think-summary')">{{ item.reasoningSummary }}</text>
                  </template>
                </div>
                <template v-for="(p, pi) in item.parsedParts">
                  <text v-if="p.type === 'text'" :key="'pt'+pi" :class="['msg-txt', item.role === 'user' ? 'txt-u' : 'txt-a']">{{ p.text }}</text>
                  <image v-else-if="p.type === 'image'" :key="'pi'+pi" class="msg-img" :src="p.src" resize="cover" :class="y07Classes('msg-img')"></image>
                </template>
              </div>
            </div>

            <div v-if="isLoading && !streamHasContent" class="typing-row" :class="y07Classes('typing-row')">
              <text class="typing-t" :class="y07Classes('typing-t')">正在编织命运的纺线...</text>
            </div>
          </div>
          <div ref="bottomAnchor" style="height:2px;"></div>
        </scroller>
      </div>

      <!-- 输入栏 -->
      <div class="input-bar-wrap" :class="y07Classes('input-bar-wrap')">
        <div class="img-preview-bar" v-if="pendingImages.length > 0" :class="y07Classes('img-preview-bar')">
          <div v-for="(img, ii) in pendingImages" :key="'pimg-'+ii" class="img-preview-item" :class="y07Classes('img-preview-item')">
            <image class="img-preview-thumb" :src="img" :class="y07Classes('img-preview-thumb')"></image>
            <div class="img-preview-del" @click="removePendingImage(ii)" :class="y07Classes('img-preview-del')">
              <text class="img-preview-del-t" :class="y07Classes('img-preview-del-t')">×</text>
            </div>
          </div>
        </div>
        <div class="input-bar" :class="y07Classes('input-bar')">
          <div class="ibtn" @click="scrollToBottom(true)" :class="y07Classes('ibtn')">
            <text class="ibtn-t" :class="y07Classes('ibtn-t')">置底</text>
          </div>
          <div class="inp-field" @click="openKeyboard('input')" :class="y07Classes('inp-field')">
            <text class="inp-ph" v-if="!inputText" :class="y07Classes('inp-ph')">{{ editingIndex !== null ? '正在重写命运...' : '输入你的行动或对话...' }}</text>
            <text class="inp-val" v-if="inputText" :class="y07Classes('inp-val')">{{ inputText }}</text>
          </div>
          <div class="inp-btns" :class="y07Classes('inp-btns')">
            <div class="ibtn" @click="openGallery" :class="y07Classes('ibtn')">
              <text class="ibtn-t" :class="y07Classes('ibtn-t')">图片</text>
            </div>
            <div class="ibtn" @click="clearInput" v-if="inputText || pendingImages.length > 0" :class="y07Classes('ibtn')">
              <text class="ibtn-t" :class="y07Classes('ibtn-t')">清空</text>
            </div>
            <div class="ibtn" @click="regenerate" v-if="canRegenerate && !isLoading" :class="y07Classes('ibtn')">
              <text class="ibtn-t regen-t" :class="y07Classes('ibtn-t regen-t')">重抽</text>
            </div>
            <div class="ibtn" @click="stopStream" v-if="isLoading" :class="y07Classes('ibtn')">
              <text class="ibtn-t stop-t" :class="y07Classes('ibtn-t stop-t')">打断</text>
            </div>
            <div :class="['send-btn', canSend ? 'send-on' : '']" @click="sendMessage">
              <text :class="['send-t', canSend ? 'send-t-on' : '']">发送</text>
            </div>
          </div>
        </div>
      </div>

      <!-- 侧边栏展开悬浮按钮 -->
      <div v-if="sideCollapsed" class="side-expand-hit" @click="sideCollapsed = false" :class="y07Classes('side-expand-hit')">
        <div class="side-expand-btn" :class="y07Classes('side-expand-btn')">
          <text class="hdr-btn-t" :class="y07Classes('hdr-btn-t')">=</text>
        </div>
      </div>
    </div>

    <!-- 右侧：操作面板 -->
    <div class="ops" :class="y07Classes('ops')">
      <scroller class="ops-scroll" :class="y07Classes('ops-scroll')">
        <div class="ops-section" v-if="selectedMsgIndex === null" :class="y07Classes('ops-section')">
          <text class="ops-sec-title" :class="y07Classes('ops-sec-title')">记忆锚点</text>
          <scroller class="nav-scroll" :class="y07Classes('nav-scroll')">
            <div v-for="item in messageViews" :key="'nav-'+item.index"
                 :class="['nav-item', selectedMsgIndex === item.index ? 'nav-active' : '']"
                 @click="scrollToMsg(item.index)">
              <div :class="['nav-dot', item.role === 'user' ? 'nav-dot-u' : 'nav-dot-a']"></div>
              <text class="nav-text" :class="y07Classes('nav-text')">{{ item.displayText.slice(0, 15) || '...' }}</text>
            </div>
          </scroller>
        </div>

        <div class="ops-section" v-if="selectedMsgIndex !== null && selectedMessageView" :class="y07Classes('ops-section')">
          <text class="ops-sec-title" :class="y07Classes('ops-sec-title')">节点操作 #{{ selectedMsgIndex }}</text>
          <div class="ops-sel-preview" :class="y07Classes('ops-sel-preview')">
            <text class="ops-sel-role" :class="y07Classes('ops-sel-role')">{{ selectedMessageView.role === 'user' ? '你' : 'AI' }}</text>
            <text class="ops-sel-text" :class="y07Classes('ops-sel-text')">{{ selectedMessageView.displayText.slice(0, 40) }}...</text>
          </div>
          <div class="ops-action-btns" :class="y07Classes('ops-action-btns')">
            <div class="ops-abtn" @click="copyMessage" :class="y07Classes('ops-abtn')">
              <text class="ops-abtn-t" :class="y07Classes('ops-abtn-t')">复制</text>
            </div>
            <div class="ops-abtn" @click="editMessage(selectedMsgIndex)" :class="y07Classes('ops-abtn')">
              <text class="ops-abtn-t" :class="y07Classes('ops-abtn-t')">编辑</text>
            </div>
            <div class="ops-abtn ops-abtn-red" @click="deleteMessage(selectedMsgIndex)" :class="y07Classes('ops-abtn ops-abtn-red')">
              <text class="ops-abtn-t-red" :class="y07Classes('ops-abtn-t-red')">抹除</text>
            </div>
          </div>
          <div class="ops-fork-btn" @click="saveAsPreset(selectedMsgIndex)" :class="y07Classes('ops-fork-btn')">
            <text class="ops-fork-t" :class="y07Classes('ops-fork-t')">★ 截止到此消息保存为预设</text>
          </div>
          <div class="ops-fork-btn" @click="forkChatAtSelected" :class="y07Classes('ops-fork-btn')">
            <text class="ops-fork-t" :class="y07Classes('ops-fork-t')">⑂ 截到此处创建副本</text>
          </div>
          <div class="ops-cancel" @click="selectedMsgIndex = null" :class="y07Classes('ops-cancel')">
            <text class="ops-cancel-t" :class="y07Classes('ops-cancel-t')">取消选中</text>
          </div>
        </div>
      </scroller>
    </div>

    <!-- 核心设置悬浮卡片 -->
    <div class="modal-mask" v-if="showSettings" :class="y07Classes('modal-mask')">
      <div class="modal-card" :class="y07Classes('modal-card')">
        <text class="modal-title" :class="y07Classes('modal-title')">核心设置</text>
        <scroller class="modal-body" :class="y07Classes('modal-body')">
          <text class="modal-label" :class="y07Classes('modal-label')">通信密钥 (API Key)</text>
          <div class="modal-input" @click="openKeyboard('apikey')" :class="y07Classes('modal-input')">
            <text class="modal-input-t" :class="y07Classes('modal-input-t')">{{ apiKey ? (apiKey.slice(0,6) + '...' + apiKey.slice(-4)) : '点击输入密钥...' }}</text>
          </div>

          <text class="modal-label" :class="y07Classes('modal-label')">API 端点</text>
          <div class="modal-input" @click="openKeyboard('apibase')" :class="y07Classes('modal-input')">
            <text class="modal-input-t" :class="y07Classes('modal-input-t')">{{ apiBase || '' }}</text>
          </div>

          <div style="flex-direction: row; margin-top: 12px;">
            <div style="flex: 1; margin-right: 10px;">
              <text class="modal-label" :class="y07Classes('modal-label')">总消息保留数</text>
              <div class="modal-input" @click="openKeyboard('totalRetention')" :class="y07Classes('modal-input')">
                <text class="modal-input-t" :class="y07Classes('modal-input-t')">{{ totalRetention }}</text>
              </div>
            </div>
            <div style="flex: 1;">
              <text class="modal-label" :class="y07Classes('modal-label')">思维链保持数</text>
              <div class="modal-input" @click="openKeyboard('cotRetention')" :class="y07Classes('modal-input')">
                <text class="modal-input-t" :class="y07Classes('modal-input-t')">{{ cotRetention }}</text>
              </div>
            </div>
          </div>
          <div class="settings-toggle-row" @click="toggleReasoningDisplay" :class="y07Classes('settings-toggle-row')">
            <div class="settings-toggle-copy" :class="y07Classes('settings-toggle-copy')">
              <text class="settings-toggle-title" :class="y07Classes('settings-toggle-title')">显示思维链</text>
              <text class="settings-toggle-desc" :class="y07Classes('settings-toggle-desc')">{{ reasoningDisplayEnabled ? '已开启，显示当前思维链内容' : '已关闭，仅显示 Thinking 摘要' }}</text>
            </div>
            <div :class="['toggle', reasoningDisplayEnabled ? 'toggle-on' : 'toggle-off']">
              <div :class="['toggle-thumb', reasoningDisplayEnabled ? 'toggle-thumb-on' : '']"></div>
            </div>
          </div>
          <text class="modal-hint" style="text-align: left; color: #4a4f65;" :class="y07Classes('modal-hint')">-1 表示不限制。保持数仅限最近 n 条保留思维链。</text>
        </scroller>
        <div class="modal-footer" :class="y07Classes('modal-footer')">
          <div class="modal-btn" @click="showSettings = false" :class="y07Classes('modal-btn')">
            <text class="modal-btn-t" :class="y07Classes('modal-btn-t')">完 成</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 预设选择悬浮卡片 -->
    <div class="modal-mask" v-if="showPresetPanel" :class="y07Classes('modal-mask')">
      <div class="modal-card" :class="y07Classes('modal-card')">
        <text class="modal-title" :class="y07Classes('modal-title')">预设上下文</text>
        <scroller class="modal-body" :class="y07Classes('modal-body')">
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
            <div class="cl-del" @click="deletePreset(pi)" :class="y07Classes('cl-del')">
              <text class="cl-del-t" :class="y07Classes('cl-del-t')">×</text>
            </div>
          </div>
          <div v-if="presets.length === 0" style="padding: 20px; align-items: center;">
            <text style="color: #4a4f65; font-size: 12px;">暂无预设，选中消息后可保存</text>
          </div>
        </scroller>
        <div class="modal-footer" :class="y07Classes('modal-footer')">
          <div class="modal-btn" @click="showPresetPanel = false" :class="y07Classes('modal-btn')">
            <text class="modal-btn-t" :class="y07Classes('modal-btn-t')">关 闭</text>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { CHATS_API_URL, createChatImageUrl, openKeyboard } from '../../res/base.js';
import { compactPortraitPageMixin } from '../../res/compact_portrait_page.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

export default {
  mixins: [compactPortraitPageMixin],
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
      sideCollapsed: false,
      editingIndex: null,
      selectedMsgIndex: null,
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
          parsedParts: this.parseContent(renderableContent),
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

      this.currentChatId = newId;
      this.messages = this.messageStore[newId];
      this.selectedMsgIndex = null;
      this.pendingImages = [];

      this.chatList = this.chatList.slice();
      this.scheduleSave();
      this.scrollToBottom(true);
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
      this.currentChatId = id;
      if (!this.messageStore[id]) this.messageStore[id] = [];
      this.messages = this.messageStore[id];
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.scheduleSave();
      if (this.compactPortrait) this.sideCollapsed = true;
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
      if (this.compactPortrait) this.sideCollapsed = true;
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

    estimateReasoningTokens: function(reasoning) {
      var text = String(reasoning || '').replace(/\s+/g, '');
      if (!text) return 0;
      var cjkChars = (text.match(/[\u3400-\u9fff]/g) || []).length;
      var otherChars = text.length - cjkChars;
      return Math.max(1, Math.round(cjkChars + otherChars / 4));
    },

    formatThinkingTokens: function(count) {
      var num = Math.max(0, Number(count) || 0);
      if (num >= 1000) {
        var kilo = Math.round((num / 1000) * 10) / 10;
        return kilo + 'k tokens';
      }
      return num + ' tokens';
    },

    formatThinkingDuration: function(sec) {
      var total = Math.max(0, Math.floor(Number(sec) || 0));
      var h = Math.floor(total / 3600);
      var m = Math.floor((total % 3600) / 60);
      var s = total % 60;
      if (h > 0) return h + 'h ' + m + 'm ' + s + 's';
      if (m > 0) return m + 'm ' + s + 's';
      return s + 's';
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
      if (this.streamTimer) { clearInterval(this.streamTimer); this.streamTimer = null; }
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
      // 2. 匹配普通的 http/https 链接
      var re = /(<image>([\s\S]*?)<\/image>)|(https?:\/\/[^\s]+)/g;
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
          // 匹配到了普通 URL
          var url = m[3];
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
          reasoningDisplayEnabled: this.reasoningDisplayEnabled,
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
@import "../../styles/y07-portrait.css";

.chats-y07-portrait { width:936px; height:1994px; }
.y07-sidebar { width:936px; height:1994px; flex-direction:column; padding:0; border-right-width:0; }
.y07-side-header { width:936px; height:208px; padding-top:83px; padding-left:42px; padding-right:42px; }
.y07-hdr-btn { width:125px; height:104px; border-radius:22px; }
.y07-hdr-btn-t { font-size:34px; }
.y07-model-section { width:852px; margin-left:42px; margin-right:42px; min-height:125px; }
.y07-side-scroll { width:936px; flex:1; padding-left:42px; padding-right:42px; padding-bottom:83px; }
.y07-cl-item { width:852px; min-height:146px; border-radius:24px; }
.y07-cl-name { font-size:34px; }
.y07-cl-preview { font-size:28px; }
.y07-chat-zone { width:936px; height:1994px; flex-direction:column; }
.y07-portrait-ai-appbar { width:936px; height:208px; padding-top:83px; padding-left:42px; padding-right:42px; flex-direction:row; align-items:center; background-color:#18181b; }
.y07-portrait-ai-back { width:125px; height:104px; border-radius:52px; align-items:center; justify-content:center; margin-right:18px; }
.y07-portrait-ai-back-text { color:#ffffff; font-size:76px; }
.y07-portrait-ai-title { color:#ffffff; font-size:44px; }
.y07-chat-main { width:936px; flex:1; }
.y07-msg-scroll { width:936px; flex:1; padding-left:30px; padding-right:30px; padding-bottom:310px; }
.y07-msg-bbl { max-width:750px; border-radius:28px; padding:20px 24px; }
.y07-msg-txt { font-size:34px; line-height:48px; }
.y07-msg-img { max-width:680px; max-height:680px; border-radius:24px; }
.y07-input-bar-wrap { position:absolute; left:30px; right:30px; bottom:83px; min-height:166px; }
.y07-input-bar { width:876px; min-height:146px; border-radius:32px; padding:12px; }
.y07-inp-field { min-height:104px; border-radius:22px; }
.y07-inp-ph { font-size:30px; }
.y07-inp-val { font-size:32px; }
.y07-ibtn { min-width:104px; min-height:104px; border-radius:22px; }
.y07-ibtn-t { font-size:28px; }
.y07-send-btn { min-width:125px; min-height:104px; border-radius:24px; }
.y07-send-t { font-size:31px; }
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
  width: 20%;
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
  width: 32px;
  height: 32px;
  border-radius: 6px;
  background-color: rgba(255,255,255,0.05);
  justify-content: center;
  align-items: center;
  margin-left: 6px;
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
  position: relative;
}

.side-expand-hit {
  position: absolute;
  top: 12px;
  left: 12px;
  width: 44px;
  height: 44px;
  z-index: 999;
}

.side-expand-btn {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  background-color: #1a1d27;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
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
  margin-bottom: 6px;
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
  margin-bottom: 14px;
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
  font-size: 15px;
  line-height: 23px;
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
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}

.send-on {
  background-color: #7c4dff;
}

.send-t {
  color: #4a4f65;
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
  font-size: 10px;
  font-weight: bold;
  margin-bottom: 6px;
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
  font-size: 14px;
  lines: 1;
  text-overflow: ellipsis;
}

.settings-toggle-row {
  margin-top: 14px;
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
  border-radius: 10px;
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
