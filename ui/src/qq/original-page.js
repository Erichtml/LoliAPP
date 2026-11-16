import {saveDraft,chatKey,loadDrafts} from './mobile-state';

import { openHostGallery, openHostTool, copyHostText } from './res/loli-host.js';
import { setTimeout, clearTimeout, clearInterval } from './res/runtime-timers.js';
import {
  qqbotMixin,
  normalizeMessageParts,
  normalizeForwardResponse,
  normalizeCustomFaceResponse,
  buildCustomFaceSendSegment,
  isOneBotSuccess,
  isOneBotParameterError,
  oneBotMessageFingerprint,
  qqFaceEmoji,
  QQ_CLASSIC_FACE_PICKS,
  qqPersistChatMessages
} from './res/qqbot.js';
import {
  flushStored,
  isOwnServerUrl,
  isStoreErrorEnvelope,
  loadHostModules,
  readConnectionConfig,
  readStored,
} from './res/qq-account.js';
import {
  buildDirectWsUrl,
  clearDirectConfig,
  directStateText,
  normalizeDirectEndpoint,
  readDirectConfig,
  readLegacyDirectFromWsConfig,
  saveDirectConfig,
} from './res/qq-direct.js';
import { openGallery, openKeyboard, registerChunkBridge } from './res/base.js';
import { MEDIA_CACHE_DIR, mediaCacheFileName, videoThumbPathFromOrigin, mediaOriginalSiblingPath, mediaInstanceFileUrl } from './res/qq-media.js';

const ALBUM_DIR = '/userdisk/Pictures';
const QQBOT_DOWNLOAD_DIR = '/userdisk/Favorite/Down';
const QQBOT_AUDIO_CACHE_DIR = QQBOT_DOWNLOAD_DIR + '/QQBotAudio';
const QQBOT_DB_KEY_POPUP_NOTICE = 'ob_popup_notice_enabled';
const QQBOT_DB_KEY_SIDE_COLLAPSED = 'ob_side_collapsed';
const DEFAULT_SCREEN_WIDTH = 960;
// 侧栏列表渐进渲染：初始 30 行，@loadmore 每次追加 40 行
const QQBOT_CONTACT_RENDER_STEP = 30;
const QQBOT_CONTACT_LOAD_MORE_STEP = 40;
const DEFAULT_SCREEN_HEIGHT = 266;
const VIEWER_SCALE_STEP = 0.5;
const VIEWER_SCALE_MIN = 1;
const VIEWER_SCALE_MAX = 3;

export default {
  name: 'qqbot',
  mixins: [qqbotMixin],
  data() {
    return {
      showSettings: false,
      searchText: '',
      showAddCard: false,
      directEndpoint: '',
      directToken: '',
      directSaveText: '',
      directBusy: false,
      directRemoveConfirm: false,
      directProbeText: '',
      showChatSettings: false,
      showHistoryChatPicker: false,
      viewerVisible: false,
      viewerImageUrl: '',
      screenWidth: DEFAULT_SCREEN_WIDTH,
      screenHeight: DEFAULT_SCREEN_HEIGHT,
      viewerScale: VIEWER_SCALE_MIN,
      Fetch: null,
      modal: null,
      shell: null,
      _savingViewerImage: false,
      _saveHandle: null,
      _savePollTimer: null,
      _fileDlHandle: null,
      _fileDlPollTimer: null,
      _audioDlHandle: null,
      _audioDlPollTimer: null,
      _audioStateTimer: null,
      _lastGalleryClick: 0,
      messageContextMenu: { visible: false, msg: null, left: 280, top: 120 },
      _suppressMsgMenuUntil: 0,
      popupNoticeEnabled: false,
      replyPreviewVisible: false,
      replyPreviewText: '',
      forwardPreviewVisible: false,
      forwardPreviewLoading: false,
      forwardPreviewError: '',
      forwardPreviewTitle: '',
      forwardPreviewItems: [],
      _pendingForwardEcho: '',
      _pendingForwardAltId: '',
      _pendingForwardId: '',
      _pendingForwardParam: 'message_id',
      _forwardGeneration: 0,
      _forwardAttemptKeys: {},
      _forwardTimeoutTimer: null,
      _forwardStartedAt: 0,
      loadingForwardKey: '',
      showMemePicker: false,
      memeList: [],
      memePickerTab: 'custom',
      classicFacePicks: QQ_CLASSIC_FACE_PICKS,
      memePickerLoading: false,
      memePickerError: '',
      _pendingCustomFaceEcho: '',
      _customFaceGeneration: 0,
      _customFaceTimeoutTimer: null,
      _customFaceStartedAt: 0,
      _pendingMemeSendEcho: '',
      fileDownloadKey: '',
      fileDownloadProgress: 0,
      fileDownloadName: '',
      fileDownloadStatus: '',
      _fileDlResetTimer: null,
      _fileDlLastLoggedPercent: -1,
      _pendingFileResolve: null,
      _fileResolveTriedFallback: false,
      _fileResolveSeq: 0,
      _fileResolveFallbackTimer: null,
      _fileResolveTimeoutTimer: null,
      fileExistsCache: {},
      playingRecordKey: '',
      loadingRecordKey: '',
      // 启动罩子永久禁用：它占用并可能残留一个全屏原生层名额（导致第3个
      // 悬浮视图永不绘制的疑似元凶之一），不值得为一个开机动画冒险
      showCover: false, coverOpacity: 1, iconScale: 0.5,
      // 用户是否停在消息列表底部（2026-09-24「滑动不跟手」修复）：
      // 不在底部时一律不做非强制回底，否则新消息 / 图片加载会把人反复拽回底部。
      msgAtBottom: true,
    }
  },
  watch: {
    activeTab: function () { this.resetContactRenderCounts(); },
    searchText: function () { this.resetContactRenderCounts(); }
  },
  computed: {
    qqConnectionReady: function () { return this.wsConnected && !this.qqServiceError; },
    connectionLabel: function () {
      if (this.wsConnected) return this.qqServiceError ? 'QQ 暂不可用' : '已连接';
      return this.wsStatusText;
    },
    connectionNotice: function () {
      if (this.wsConnected) return this.qqServiceError;
      return this.wsState === 'connecting' || this.wsState === 'reconnecting'
        ? '正在连接，已有消息仍可查看' : '连接已断开，已有消息仍可查看';
    },
    currentHistoryLoading: function () {
      var target = this._histPull && this._histPull.target;
      return !!(this.historyPulling && target && this.currentChat &&
        target.chatType === this.currentChat.type && target.chatId === String(this.currentChat.id));
    },
    emptyMessageTitle: function () {
      if (!this.wsConnected) return '等待连接';
      if (this.qqServiceError) return 'QQ 暂时不可用';
      return this.currentHistoryLoading ? '正在加载消息' : '这里还没有消息';
    },
    emptyMessageHint: function () {
      if (!this.wsConnected) return '连接恢复后可重新加载聊天记录';
      if (this.qqServiceError) return '请检查电脑上的 QQ 登录状态，恢复后会自动重试';
      if (this.currentHistoryLoading) return this.histPullNote || '正在获取这个会话的聊天记录';
      return this.histPullStatus || '发送第一条消息，或加载已有的聊天记录';
    },

    // 指定会话拉取：最近活跃的 15 个会话（群/友都在）
    historyPickChats: function () {
      var list = (this.chatList || []).slice();
      list.sort(function (a, b) { return (Number(b.lastTime) || 0) - (Number(a.lastTime) || 0); });
      return list.slice(0, 15);
    },
    // 单槽位弹层：笔原生层最多同时渲染 ~2 个全屏悬浮视图，所有卡片
    // 共用一个 overlay 槽位，任何时刻只激活一张（优先级：卡片在上者）
    activeModal: function () {
      if (this.selectedMember) return 'member';
      if (this.showMemberList && this.currentChat) return 'memberList';
      if (this.replyPreviewVisible) return 'reply';
      if (this.forwardPreviewVisible) return 'forward';
      if (this.showChatSettings && this.currentChat) return 'chatSettings';
      if (this.showAddCard) return 'add';
      if (this.showMemePicker) return 'meme';
      if (this.showSettings) return 'settings';
      return null;
    },
    // 设置卡里的连接状态行：保存后不再用 toast 一闪而过，失败原因一直可见。
    directStatusLine: function () {
      return this.qqServiceError || directStateText(this.wsState, this.wsStatusMessage);
    },
    canRecallContextMessage: function () {
      var message = this.messageContextMenu.msg;
      if (!message || !message.isSelf || !message.msgId || message.recalled) return false;
      // QQ 撤回通常限制在 2 分钟内
      return Math.floor(Date.now() / 1000) - Number(message.time || 0) <= 120;
    },
    // 未读分界线的文字：有未读才显示（空串=不画）
    unreadDividerText: function () {
      var n = Number(this.unreadDividerCount) || 0;
      return n > 0 ? ('以下为未读消息（共 ' + n + ' 条）') : '';
    },
    // 「展开全文/收起」原来挂在文字上点不出来，现在放进长按任务栏里，
    // 所以这里要判断当前长按的这条消息是否真的有可折叠的长文本。
    contextCollapsiblePartIndex: function () {      var message = this.messageContextMenu.msg;
      if (!message || typeof this.getBodyParts !== 'function') return -1;
      var parts = this.getBodyParts(message);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (p && p.type === 'text' && typeof this.isTextCollapsible === 'function' && this.isTextCollapsible(p)) return i;
      }
      return -1;
    },
    canExpandContextMessage: function () {
      return this.contextCollapsiblePartIndex >= 0;
    },
    contextMessageExpanded: function () {
      var idx = this.contextCollapsiblePartIndex;
      if (idx < 0 || !this.messageContextMenu.msg) return false;
      return !!(this.textExpanded && this.textExpanded[this._imgKey(this.messageContextMenu.msg, idx)]);
    },
    isSearching: function () {
      return String(this.searchText || '').trim().length > 0;
    },
    filteredChatList: function () {
      var self = this;
      // 「关闭会话」只隐藏会话本身：联系人/群列表里仍能找到它，重新点开会自动恢复。
      var visible = this.chatList.filter(function (c) {
        return !(c && typeof self.isChatHidden === 'function' && self.isChatHidden(c.type, c.id));
      });
      var kw = String(this.searchText || '').trim().toLowerCase();
      if (!kw) return visible;
      return visible.filter(function (c) {
        var name = String((c && c.name) || '').toLowerCase();
        var id = String((c && c.id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    filteredGroupList: function () {
      var kw = String(this.searchText || '').trim().toLowerCase();
      if (!kw) return this.groupList;
      return this.groupList.filter(function (g) {
        var name = String((g && g.group_name) || '').toLowerCase();
        var id = String((g && g.group_id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    filteredFriendList: function () {
      var kw = String(this.searchText || '').trim().toLowerCase();
      if (!kw) return this.friendList;
      return this.friendList.filter(function (f) {
        var name = String((f && (f.remark || f.nickname)) || '').toLowerCase();
        var id = String((f && f.user_id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    // 渐进渲染（配合 @loadmore）：counts 为 0 时按初始步长起步，
    // 切 tab / 改搜索词时由 watcher 归零回到初始量。
    renderChatList: function () {
      var n = Math.max(Number(this.contactRenderCounts.chats) || 0, QQBOT_CONTACT_RENDER_STEP);
      var list = this.filteredChatList;
      return list.length > n ? list.slice(0, n) : list;
    },
    renderGroupList: function () {
      var n = Math.max(Number(this.contactRenderCounts.groups) || 0, QQBOT_CONTACT_RENDER_STEP);
      var list = this.filteredGroupList;
      return list.length > n ? list.slice(0, n) : list;
    },
    renderFriendList: function () {
      var n = Math.max(Number(this.contactRenderCounts.friends) || 0, QQBOT_CONTACT_RENDER_STEP);
      var list = this.filteredFriendList;
      return list.length > n ? list.slice(0, n) : list;
    },
    contactListMoreCount: function () {
      var total = this.activeTab === 'groups' ? this.filteredGroupList.length
        : this.activeTab === 'contacts' ? this.filteredFriendList.length
        : this.filteredChatList.length;
      var shown = this.activeTab === 'groups' ? this.renderGroupList.length
        : this.activeTab === 'contacts' ? this.renderFriendList.length
        : this.renderChatList.length;
      return Math.max(0, total - shown);
    },
    viewerViewportWidth: function () {
      return Math.max(Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH, 1);
    },
    viewerViewportHeight: function () {
      return Math.max(Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT, 1);
    },
    // 弹窗卡片统一高度上限：笔屏矮（约 266px CSS 高），不裁内容改内滚
    modalCardH: function () {
      var h = Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT;
      return Math.max(180, Math.round(h - 24));
    },
    viewerViewportStyle: function () {
      return {
        width: this.viewerViewportWidth + 'px',
        height: this.viewerViewportHeight + 'px'
      };
    },
    viewerImageWidth: function () {
      return this.viewerViewportWidth;
    },
    viewerImageHeight: function () {
      return Math.max(Math.floor(this.viewerViewportHeight * this.viewerScale), 1);
    },
    viewerCanvasHeight: function () {
      return Math.max(this.viewerViewportHeight, this.viewerImageHeight);
    },
    viewerScrollerStyle: function () {
      return {
        width: this.viewerViewportWidth + 'px',
        height: this.viewerViewportHeight + 'px'
      };
    },
    viewerCanvasStyle: function () {
      return {
        width: this.viewerViewportWidth + 'px',
        height: this.viewerCanvasHeight + 'px'
      };
    },
    viewerImageStyle: function () {
      return {
        width: this.viewerImageWidth + 'px',
        height: this.viewerImageHeight + 'px'
      };
    }
  },
  mounted: function () {
    var self = this;
    // 启动动画（参考 bilis）：图标弹出；背后继续跑初始化，完成后淡出罩子
    var bootT0 = Date.now();
    // 启动诊断：记录本页确实以新代码启动，并测量到"初始化完成"的耗时
    self.recordQQPayload('boot', 'app', { status: 'mounted', elapsed: 0 });
    setTimeout(function () { self.iconScale = 1; }, 350);
    self._coverRevealTimer = setTimeout(function () { self.queueCoverReveal(bootT0); }, 3500);
    try { self.modal = weex.requireModule('modal'); } catch (e) {}
    if (!self.modal && typeof modal !== 'undefined') self.modal = modal;
    // 2026-10-25：语音播放状态轮询不再常驻（旧实现进页就起 200ms setInterval，
    // 不播放也每秒醒 5 次）。改成 playAudioPath 时注册、停止/播完自动注销。
    setTimeout(async function () {
      var M = null;
      try { M = globalThis.__frameLabQQBridge || require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      // 2026-10-25：base.js 是共享 chunk，其内部 require('bridge') 拿不到原生模块
      // （见 base.js 顶部 2026-10-07 教训）——所以本页裸调 openGallery 时会拿不到
      // Shell/Fetch，在第 497 行直接 resolve(null)，相册按钮点了毫无反应。
      // 必须像 chats.vue 一样把页面作用域 bridge 显式注册给共享模块。
      if (M) { try { registerChunkBridge(M); } catch (eR) {} }

      self.initQQBridge(M);
      // 账号流程优先使用 Falcon storage/net；原生 Dbase 可能只是兼容存根。
      var accountModules = loadHostModules([globalThis.__frameLabQQBridge, self]);
      self._hydrateStore = accountModules && accountModules.hydrate ? accountModules.hydrate : null;
      if (self._hydrateStore) {
        // ob_msg_cursor 一并预热：不预热时开机瞬间的存储读取会拿不到游标，
        // 导致每次进应用都从"最新 100 条"重拉一遍。
        await self._hydrateStore(['ob_ws_config', 'ob_msg_cursor', 'ob_chat_list', 'ob_custom_channel']);
      }
      // 旧版本可能把自定义地址或 [object Object] 写进配置；账号通道恢复前先丢弃运行时副本。
      self.wsUrl = '';
      self.wsToken = '';
      if (accountModules) {
        if (accountModules.Dbase) self.$qqDbase = accountModules.Dbase;
        if (accountModules.Fetch) { self.$qqFetch = accountModules.Fetch; self.Fetch = accountModules.Fetch; }
        // 原生 Dbase 是直连配置最耐久的一层（更新/清 Falcon 存储都不掉）。
        // 旧代码一路传 `this.$qqNative` 却从没赋值，等于原生层一直是空。
        self.$qqNative = accountModules.Native || null;
      }
      if (!self.$qqNative) {
        var rawM = M && (M.default ? M.default : M);
        self.$qqNative = rawM && ((rawM.Datas && typeof rawM.Datas.read === 'function') ? rawM.Datas
          : (rawM.Dbase && typeof rawM.Dbase.read === 'function') ? rawM.Dbase : null);
      }
      // 回迁句柄必须在这里建立：上面这一行才把 $qqDbase 换成真正的 Falcon 存储，
      // 早于它装回退读会被整个丢掉（2026-09-20 真机实测：作用域与迁移都没生效）。
      self.migrateAccountScopedStoreBack();
      // 先把 acct_<qq>_ 历史键预热完，再读会话列表/消息；否则 Falcon 同步 read
      // 看不到没 hydrate 的旧键，回退读会静默 miss（用户就"看不到旧数据"）。
      if (self._legacyHydratePromise) { try { await self._legacyHydratePromise; } catch (e) {} }
      // 兜底：宿主 WebSocket 构造器只挂在原始 bridge 的 Fetch 模块上。
      if (self.$qqFetch && !self.$qqFetch.WebSocket) {
        var rawFetchModule = M && M.Fetch;
        if (rawFetchModule && typeof rawFetchModule.WebSocket === 'function') {
          self.$qqFetch.WebSocket = rawFetchModule.WebSocket;
        }
      }
      self.applyOwnServerConnection();
      self.bootstrapOwnConnection();
      self.scheduleOwnConnectionRetry();
      if (M && M.Shell) {
        self.shell = M.Shell;
      }
      if (M && M.Fetch) {
        self.Fetch = M.Fetch;
      }
      self.loadPopupNoticeMode();
      self.loadRelayPushRule();
      self.loadSideCollapsedState();
      // 宿主存储同步读只对 hydrate 过的键可见：先把会话列表与消息键预热，
      // 否则进应用会把本地聊天记录读成空表，紧接着写短覆盖。
      self.loadAllChatsFromDB();
      try { await self.hydrateAllChatMessages(); } catch (e) {}
      try { self.reloadCurrentChatFromStore(); } catch (e) {}

      self.recordQQPayload('boot', 'app', { status: 'ready', elapsed: Date.now() - bootT0 });
      // 初始化完成 → 排队淡出启动罩子（罩子至少展示 900ms）
      self.queueCoverReveal(bootT0);
      // 存量清扫：把缓存里几十张 MB 级大图后台挨个换成屏宽显示副本。
      // 被动降采样只在图片被渲染时才发生，主人会一张张撞上「第一次打开就卡」。
      if (typeof self._startMediaDownscaleSweep === 'function') self._startMediaDownscaleSweep();
    }, 500);
  },
  onHide: function () {
    // 诊断是「内存缓冲 + 节流落盘」：离开页面时立刻落盘，保证真机上随时读得到证据。
    if (typeof this.flushQQDiag === 'function') this.flushQQDiag();
    // 离开页面停掉存量清扫（ffmpeg/批量 shell），回页面再继续
    if (typeof this._stopMediaSweep === 'function') this._stopMediaSweep();
  },
  onShow: function () {
    // 兜底：回到页面时罩子还在（任何原因卡住）立即拆除，绝不让它拦点击
    if (this.showCover) { this.showCover = false; }
    if (typeof this._resumeMediaSweep === 'function') this._resumeMediaSweep();
    // 桌面往返（onHide/onShow 保活）后原生层可能重绘丢掉滚动位置：此时没有
    // 任何数据变化、selectChat 不会跑（也无日志），这里对已打开会话补一次回底
    if (this.currentChat && this.messages && this.messages.length > 0) {
      var self = this;
      setTimeout(function () { self.scrollToBottom(true); }, 300);
    }
  },
  beforeDestroy: function () {
    this._directProbeGeneration = (this._directProbeGeneration || 0) + 1;
    this._qqSchedRemove('directProbe');
    if (this._coverRevealTimer) { clearTimeout(this._coverRevealTimer); this._coverRevealTimer = null; }
    if (this._ownConnTimer) { clearTimeout(this._ownConnTimer); this._ownConnTimer = null; }
    // 存量大图清扫要停：页面没了还在跑 ffmpeg 会白烧 CPU
    if (this._unreadOverlayTimer) { clearTimeout(this._unreadOverlayTimer); this._unreadOverlayTimer = null; }
    if (typeof this._stopMediaSweep === 'function') this._stopMediaSweep();
    this.stopAudioPlaybackWatch();
    this.cleanupFileDownload();
    this.cleanupAudioDownload();
    this.stopRecordPlayback();
    this.cleanupSaveHandle();
    this.cancelForwardRequest();
    this.cancelCustomFaceRequest();
    // 阶段 5 D6：退出页面释放会话级图片/文本缓存，别把整棵聊天数据留在内存里
    if (typeof this.releaseChatResources === 'function') this.releaseChatResources();
    // 诊断是内存缓冲：销毁前落盘一次，不让最后的证据随页面一起消失。
    if (typeof this.flushQQDiag === 'function') this.flushQQDiag();
  },

  methods: {
    // 侧栏渐进渲染：scroller @loadmore 或点提示条追加一批；
    // 切 tab / 搜索词变化时 watcher 归零（回到初始 30 行，别越滚越多常驻）。
    onContactListLoadMore: function () {
      var key = this.activeTab === 'groups' ? 'groups'
        : this.activeTab === 'contacts' ? 'friends' : 'chats';
      var cur = Math.max(Number(this.contactRenderCounts[key]) || 0, QQBOT_CONTACT_RENDER_STEP);
      this.contactRenderCounts[key] = cur + QQBOT_CONTACT_LOAD_MORE_STEP;
    },
    resetContactRenderCounts: function () {
      this.contactRenderCounts = { chats: 0, groups: 0, friends: 0 };
    },
    // 启动罩子：初始化完成后排队淡出；罩子至少展示 900ms，避免闪屏
    queueCoverReveal: function (t0) {
      var self = this;
      if (self._coverQueued || self._coverRevealed) return;
      self._coverQueued = true;
      var wait = Math.max(0, 900 - (Date.now() - (t0 || 0)));
      setTimeout(function () { self.revealCover(); }, wait);
    },
    revealCover: function () {
      var self = this;
      if (self._coverRevealed) return;
      self._coverRevealed = true;
      if (self._coverRevealTimer) { clearTimeout(self._coverRevealTimer); self._coverRevealTimer = null; }
      // 不用 CSS transition：笔端 Weex 移除“正处于过渡中的全屏视图”会留下
      // 看不见的原生残影层，继续拦截点击（设置/头像/按钮全点不动的根源）。
      // 改两步手写降透明度，随后 v-if 拆除；再叠多重冗余兜底
      self.coverOpacity = 0.5;
      setTimeout(function () { self.showCover = false; }, 130);
      setTimeout(function () { self.showCover = false; }, 1500);
      setTimeout(function () { self.showCover = false; }, 4000);
    },
    forceHideCover: function () {
      // 点罩子任意处立即拆除（当“跳过动画”用）；同时是兜底自愈入口
      this._coverQueued = true;
      this._coverRevealed = true;
      this.showCover = false;
    },
    probeLayers: function () {
      // 诊断：把所有悬浮层标志的真实状态写进剪贴板历史（toast 坏了，走剪贴板）
      try {
        var f = this;
        var on = [];
        if (f.showCover) on.push('cover');
        if (f.messageContextMenu && f.messageContextMenu.visible) on.push('menu');
        if (f.profileOpen) on.push('profile');
        if (f.showSettings) on.push('set');
        if (f.showChatSettings) on.push('chatSet');
        if (f.showMemberList) on.push('members');
        if (f.selectedMember) on.push('member');
        if (f.showAddCard) on.push('add');
        if (f.showMemePicker) on.push('meme');
        if (f.replyPreviewVisible) on.push('reply');
        if (f.forwardPreviewVisible) on.push('fwd');
        if (f.viewerVisible) on.push('viewer');
        var report = 'QQDIAG v1.13.72 骨架=chaty 命中=' + (on.length ? on.join(',') : '无') +
          ' | 槽=' + (f.activeModal || '空') +
          ' | modal=' + (f.modal ? 'ok' : 'NULL') +
          ' | chat=' + (f.currentChat ? f.currentChat.name.slice(0, 8) : '无') +
          ' | msg数=' + (f.messages ? f.messages.length : -1);
        // 复位全部
        f.showCover = false;
        f.messageContextMenu.visible = false;
        f.profileOpen = false;
        f.showSettings = false;
        f.showChatSettings = false;
        f.showMemberList = false;
        f.selectedMember = null;
        f.showAddCard = false;
        f.showMemePicker = false;
        f.replyPreviewVisible = false;
        f.forwardPreviewVisible = false;
        f.viewerVisible = false;
        copyHostText(report).then(ok => { if (f.toast) f.toast(ok ? '诊断已复制' : '复制失败，请确认 LoliAPP 已启动'); });
      } catch (e) { try { this.toast('诊断崩:' + ((e && e.message) || e)); } catch (e2) {} }
    },
    quoteShellSingle: function (value) {
      return "'" + String(value || '').replace(/'/g, "'\\''") + "'";
    },
    appendLocalDebugEvent: function (payload) {
      // Production builds intentionally do not persist message or download payloads.
    },
    reportDebugEvent: function (hypothesisId, location, msg, data) {
      // Kept as a compatibility hook for old call sites; never records payload data.
    },
    recordQQPayload: function (stage, action, detail) {
      if (!this.$qqDbase) return;
      try {
        var records = this.$qqDbase.read('qqbot_payload');
        if (!Array.isArray(records)) records = [];
        var raw = detail && typeof detail === 'object' ? detail : {};
        records.push({
          stage: String(stage || '').slice(0, 32),
          action: String(action || '').slice(0, 24),
          channel: this.backgroundMode ? 'background' : 'foreground',
          status: String(raw.status === undefined ? '' : raw.status).slice(0, 16),
          code: String(raw.code === undefined ? '' : raw.code).slice(0, 16),
          error: String(raw.error || '').slice(0, 24),
          path: String(raw.path || '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 48),
          input: Math.max(0, Number(raw.input) || 0),
          output: Math.max(0, Number(raw.output) || 0),
          filtered: Math.max(0, Number(raw.filtered) || 0),
          retry: Math.max(0, Number(raw.retry) || 0),
          elapsed: Math.max(0, Number(raw.elapsed) || 0)
        });
        this.$qqDbase.write('qqbot_payload', records.slice(-80));
      } catch (e) {}
    },
    getVideoModule: function () {
      if (typeof bridge !== 'undefined' && bridge && bridge.Video) return bridge.Video;
      try {
        var M = globalThis.__frameLabQQBridge || require('bridge');
        if (M && M.Video) return M.Video;
      } catch (e) {}
      return null;
    },
    updateScreenSize: function () {
      try {
        if (this.shell && this.shell.getScreenSize) {
          var size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            var w = Number(size.width) || 0;
            var h = Number(size.height) || 0;
            var r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) {
              var t = w; w = h; h = t;
            }
            this.screenWidth = Math.max(w, h) || DEFAULT_SCREEN_WIDTH;
            this.screenHeight = Math.min(w, h) || DEFAULT_SCREEN_HEIGHT;
            return;
          }
        }
      } catch (e) {}
      this.screenWidth = DEFAULT_SCREEN_WIDTH;
      this.screenHeight = DEFAULT_SCREEN_HEIGHT;
    },
    eatImageViewerEvent: function () {},
    zoomInViewer: function () {
      this.viewerScale = Math.min(this.viewerScale + VIEWER_SCALE_STEP, VIEWER_SCALE_MAX);
    },
    zoomOutViewer: function () {
      this.viewerScale = Math.max(this.viewerScale - VIEWER_SCALE_STEP, VIEWER_SCALE_MIN);
    },
    // 消息列表滚动位置感知（2026-09-24「上下滑动不跟手」修复）。
    // 主人反馈四种表现同时存在：响应发涩、被拽回底部、滑动中跳一下、只在消息多/有图时犯。
    // 「被拽回去」的根因是原先只靠「锚点距视口 >150px」这个启发式判断用户是否在上翻，
    // 在底部附近（<150px）时任何新消息 / 图片加载都会立刻回底，群聊里就变成"拽回去"。
    // 这里用 Weex scroll 事件自带的 contentOffset/contentSize 精确判断：只做两次加法和
    // 一次比较，且只在状态**变化**时才写响应式字段，滚动过程中不产生额外重渲染。
    onMsgScroll: function (event) {
      var e = event || {};
      var offset = e.contentOffset || {};
      var size = e.contentSize || {};
      var y = Number(offset.y);
      var height = Number(size.height);
      if (!isFinite(y) || !isFinite(height) || height <= 0) return;
      var viewport = Number(this._msgViewportH) || 0;
      if (!(viewport > 0)) return; // 还没量到视口高度：保守处理，不改变跟随状态
      this._msgScrollY = y;
      this._msgContentH = height;
      var atBottom = (y + viewport) >= (height - 24);
      if (atBottom !== this.msgAtBottom) this.msgAtBottom = atBottom;
      // 滚动时浮动操作卡跟着内容跑偏，直接收起（只在可见时才碰响应式字段，零滚动开销）
      if (this.messageContextMenu.visible) this.closeMessageMenu();
    },

    // 语音播放状态只在这段时间轮询（走统一调度器），不播放时页面上没有这个任务。
    startAudioPlaybackWatch: function () {
      var self = this;
      this._qqSchedAdd('audioState', 250, function () { self.handleAudioPlaybackTick(); });
    },
    stopAudioPlaybackWatch: function () {
      if (this._qqSched) this._qqSchedRemove('audioState');
      // 兜底：极旧路径可能还留着独立 interval
      if (this._audioStateTimer) {
        clearInterval(this._audioStateTimer);
        this._audioStateTimer = null;
      }
    },
    handleAudioPlaybackTick: function () {
      if (!this.playingRecordKey) { this.stopAudioPlaybackWatch(); return; }
      var video = this.getVideoModule();
      if (!video || typeof video.isAudioPlaying !== 'function') { this.stopAudioPlaybackWatch(); return; }
      try {
        if (!video.isAudioPlaying()) {
          this.playingRecordKey = '';
          this.stopAudioPlaybackWatch();
        }
      } catch (e) {
        this.playingRecordKey = '';
        this.stopAudioPlaybackWatch();
      }
    },
    loadPopupNoticeMode: function () {
      if (!this.$qqDbase) { this.popupNoticeEnabled = false; return; }
      try {
        this.popupNoticeEnabled = (this.$qqDbase.read(QQBOT_DB_KEY_POPUP_NOTICE) === true);
      } catch (e) {
        this.popupNoticeEnabled = false;
      }
      this.loadCachedCustomFaceList();
    },
    savePopupNoticeMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write(QQBOT_DB_KEY_POPUP_NOTICE, this.popupNoticeEnabled === true); } catch (e) {}
    },
    togglePopupNotice: function () {
      this.popupNoticeEnabled = !this.popupNoticeEnabled;
      this.savePopupNoticeMode();
    },
    findChatEntry: function (chatType, chatId) {
      var type = String(chatType || '');
      var id = String(chatId || '');
      for (var i = 0; i < this.chatList.length; i++) {
        var item = this.chatList[i];
        if (!item) continue;
        if (item.type === type && String(item.id) === id) return item;
      }
      return null;
    },
    isChatNoticeEnabled: function (chatType, chatId) {
      var entry = this.findChatEntry(chatType, chatId);
      return !!(entry && entry.noticeEnabled === true);
    },
    isCurrentChatNoticeEnabled: function () {
      if (!this.currentChat) return false;
      return this.isChatNoticeEnabled(this.currentChat.type, this.currentChat.id);
    },
    getCurrentChatNoticeText: function () {
      return this.isCurrentChatNoticeEnabled() ? '已开启 (仅此会话允许灵动岛提示)' : '已关闭 (默认不提示，需要手动开启)';
    },
    toggleCurrentChatNotice: function () {
      if (!this.currentChat) return;
      var entry = this.findChatEntry(this.currentChat.type, this.currentChat.id);
      if (!entry) return;
      entry.noticeEnabled = !(entry.noticeEnabled === true);
      this.saveChatListToDB();
      this.toast(entry.noticeEnabled ? '已开启当前会话灵动岛提示' : '已关闭当前会话灵动岛提示');
    },
    isCurrentChatRelayPushOff: function () {
      if (!this.currentChat) return false;
      return this.isRelayPushOff(this.currentChat.type, this.currentChat.id);
    },
    getCurrentChatRelayPushText: function () {
      if (!this.wsConnected) return '未连接服务器';
      return this.isCurrentChatRelayPushOff() ? '已关闭 (服务器不再推送该会话)' : '已开启 (服务器正常推送)';
    },
    toggleCurrentChatRelayPush: function () {
      if (!this.currentChat) return;
      this.toggleRelayPushForChat(this.currentChat.type, this.currentChat.id);
    },
    // ===== 指定会话拉取聊天记录（点开选会话 → 服务器拉最近记录合并本地 → 自动切过去） =====
    toggleHistoryChatPicker: function () {
      if (this.historyPulling) { this.toast('正在拉取，请稍候'); return; }
      this.showHistoryChatPicker = !this.showHistoryChatPicker;
    },
    pullHistoryForPickedChat: function (c) {
      if (!c || this.historyPulling) return;
      if (!this.wsConnected) { this.histPullStatus = '当前未连接服务器'; return; }
      this.showHistoryChatPicker = false;
      var ok = this.backfillChatHistory(c.type, c.id, false);
      if (ok) this.histPullStatus = '正在拉取 ' + (c.name || c.id) + ' …';
    },
    histPickRowState: function (c) {
      var t = this._histPull && this._histPull.target;
      if (this.historyPulling && t && String(t.chatId) === String(c.id) && t.chatType === c.type) return '拉取中';
      return '';
    },
    // 群成员列表（角色 / 头衔 / 管理操作入口）
    openGroupMemberList: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      this.showChatSettings = false;
      this.memberListFilter = 'all';
      this.showMemberList = true;
      this.ensureGroupMembers(this.currentChat.id);
    },
    closeGroupMemberList: function () {
      this.showMemberList = false;
      this.memberListFilter = 'all';
    },
    // rail 选项卡开关：点一下打开对应列表，再点同一个收起
    onRailTabTap: function (tab) {
      this.profileOpen = false; // 个人主页与消息页同级：切导航即切走
      if (this.sideCollapsed || this.activeTab !== tab) {
        this.activeTab = tab;
        this.setSideCollapsed(false);
      } else {
        this.setSideCollapsed(true);
      }
    },
    // 展开状态持久化：下次打开恢复上一次的收起/展开
    setSideCollapsed: function (v) {
      v = v === true;
      if (this.sideCollapsed === v) return;
      this.sideCollapsed = v;
      try { if (this.$qqDbase) this.$qqDbase.write(QQBOT_DB_KEY_SIDE_COLLAPSED, v); } catch (e) {}
    },
    loadSideCollapsedState: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read(QQBOT_DB_KEY_SIDE_COLLAPSED);
        if (saved === true || saved === false) this.sideCollapsed = saved;
      } catch (e) {}
    },
    openProfilePage: function () {
      this.profileOpen = true;
      this.profileTab = 'profile';
    },
    openProfileRequests: function () {
      this.profileTab = 'requests';
      this.loadAddRequestsFromDB();
    },
    closeProfilePage: function () {
      this.profileOpen = false;
    },
    openRequestPanel: function () {
      this.showChatSettings = false;
      this.profileOpen = true;
      this.profileTab = 'requests';
      this.loadAddRequestsFromDB();
    },
    editSelfNick: function () {
      var self = this;
      self.callKeyboard(self.selfNick || '', function (val) {
        if (val === undefined || val === null) return;
        var next = String(val).trim();
        if (!next || next === self.selfNick) return;
        self.selfNick = next;
        self.saveSettings();
      });
    },
    formatCurrentChatSubtext: function (chat) {
      if (!chat) return '';
      var typeText = chat.type === 'group' ? '群聊' : '私聊';
      return typeText + ' · 灵动岛提示' + (this.isChatNoticeEnabled(chat.type, chat.id) ? '已开启' : '已关闭');
    },
    handleQQBgMessage: function (data) {
      var ctx = this.resolveRealtimeMessageContext(data);
      if (!ctx.chatType || !ctx.chatId) return;
      if (ctx.isSelf && ctx.selfOrigin === 'same_client') return;

      var textPreview = this.qqExtractText(data.message);
      var parts = this.qqParseMessageParts(data.message, data);
      var msgId = data.message_id;
      var time = data.time || Math.floor(Date.now() / 1000);

      var chatName = '';
      if (ctx.chatType === 'group') {
        try {
          var groups = this.$qqBgDbase.read('ob_bg_groups') || [];
          for (var i = 0; i < groups.length; i++) {
            if (String(groups[i].group_id) === ctx.chatId) { chatName = groups[i].group_name || ''; break; }
          }
        } catch(e) {}
        if (!chatName) chatName = '群' + ctx.chatId;
      } else {
        try {
          var friends = this.$qqBgDbase.read('ob_bg_friends') || [];
          for (var j = 0; j < friends.length; j++) {
            if (String(friends[j].user_id) === ctx.chatId) { chatName = friends[j].remark || friends[j].nickname || ''; break; }
          }
        } catch(e) {}
        if (!chatName) chatName = !ctx.isSelf && ctx.senderName ? ctx.senderName : ctx.chatId;
      }

      var msgObj = {
        schemaVersion: 2,
        msgId: msgId !== undefined ? String(msgId) : null,
        senderName: ctx.senderName,
        senderId: ctx.senderId,
        text: textPreview,
        parts: parts,
        time: time,
        isSelf: ctx.isSelf,
        rawMessage: data.message,
        rawPacket: data,
        fingerprint: oneBotMessageFingerprint(data.message)
      };

      if (this.$qqBgDbase) {
        try {
          var msgKey = 'ob_msg_' + ctx.chatType + '_' + ctx.chatId;
          // readStored：宿主可能返回原始 JSON 字符串，按字符串处理会写空整段历史
          var msgsRaw = this.$qqBgDbase.read(msgKey);
          var msgs = readStored(this.$qqBgDbase, msgKey) || [];
          if (!Array.isArray(msgs)) msgs = [];
          var isDup = this.findRecentDuplicateMessage(msgs, msgObj);

          if (!isDup && !isStoreErrorEnvelope(msgsRaw)) {
            msgs.push(msgObj);
            // 热窗口 + 归档分页：不再丢弃 500 条以前的历史
            var compStats = qqPersistChatMessages(this.$qqBgDbase, ctx.chatType, ctx.chatId, msgs);
            this._storeDiag('write_comp', { key: ctx.chatType + '_' + ctx.chatId, n: msgs.length, rawType: typeof msgsRaw, hot: compStats && compStats.hot, archived: compStats && compStats.archived });
          } else if (!isDup) {
            // 读取失败时不落盘，避免把历史覆盖成刚收到的这一条
            this._storeDiag('write_skip_comp', { key: ctx.chatType + '_' + ctx.chatId, n: msgs.length });
          }

          var chatList = this.$qqBgDbase.read('ob_chat_list') || [];
          var found = -1;
          for (var n = 0; n < chatList.length; n++) {
            if (String(chatList[n].id) === ctx.chatId && chatList[n].type === ctx.chatType) { found = n; break; }
          }

          var unreadInc = ctx.isSelf ? 0 : 1;
          if (found >= 0) {
            chatList[found].lastMsg = textPreview;
            chatList[found].lastTime = time;
            chatList[found].name = chatName;
            chatList[found].unread = (chatList[found].unread || 0) + unreadInc;
            if (found > 0) {
              var item = chatList.splice(found, 1)[0];
              chatList.unshift(item);
            }
          } else {
            chatList.unshift({
              id: ctx.chatId,
              name: chatName,
              type: ctx.chatType,
              lastMsg: textPreview,
              lastTime: time,
              unread: unreadInc,
              noticeEnabled: false
            });
          }
          this.$qqBgDbase.write('ob_chat_list', chatList);

          if (!ctx.isSelf) this.qqBgUnread++;

          if (!isDup) {
            this._pushMsgToFg(ctx.chatType, ctx.chatId, chatName, msgObj);
          }

          var noticeDesc = ctx.chatType === 'group' ? (ctx.senderName + ': ' + textPreview) : textPreview;
          if (!ctx.isSelf) {
            this.pushDesktopNotice('💬', '#38bdf8', chatName, noticeDesc, ctx.chatType, ctx.chatId);
          }
        } catch(e) {}
      }
    },
    noop: function () {},
    // 点遮罩关闭当前弹层（暴力复位全部卡片标志，顺带自愈卡死状态）
    closeActiveModal: function () {
      this.showSettings = false;
      this.showChatSettings = false;
      this.showHistoryChatPicker = false;
      this.showMemberList = false;
      this.selectedMember = null;
      this.showAddCard = false;
      if (this.showMemePicker) this.closeMemePicker();
      if (this.replyPreviewVisible) this.closeReplyPreview();
      if (this.forwardPreviewVisible) this.closeForwardPreview();
    },
    toast: function (msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: String(msg || ''), duration: 1.5 });
      }
    },
    // ========== 顶部搜索 / 添加 ==========
    openSearchKeyboard: function () {
      var self = this;
      self.callKeyboard(self.searchText, function (val) {
        if (val === undefined || val === null) return; // 取消则保持现状
        self.searchText = String(val).trim();
      });
    },
    clearSearchFilter: function () {
      this.searchText = '';
    },
    onAddBtnTap: function () {
      if (this.isSearching) {
        this.clearSearchFilter();
        return;
      }
      this.showAddCard = true;
    },
    closeAddCard: function () {
      this.showAddCard = false;
    },
    promptAddFriend: function () {
      var self = this;
      self.closeAddCard();
      self.callKeyboard('', function (val) {
        var id = String(val === undefined || val === null ? '' : val).trim();
        if (!id) return;
        if (!/^\d{4,11}$/.test(id)) { self.toast('请输入正确的 QQ 号'); return; }
        if (!self.wsConnected && !self.backgroundMode) { self.toast('当前未连接'); return; }
        self.wsSend({
          action: 'send_friend_add_request',
          params: { user_id: id },
          echo: 'add_req_friend_' + id
        });
        self.toast('正在发送好友请求: ' + id);
      });
    },
    promptAddGroup: function () {
      var self = this;
      self.closeAddCard();
      self.callKeyboard('', function (val) {
        var id = String(val === undefined || val === null ? '' : val).trim();
        if (!id) return;
        if (!/^\d{4,13}$/.test(id)) { self.toast('请输入正确的群号'); return; }
        if (!self.wsConnected && !self.backgroundMode) { self.toast('当前未连接'); return; }
        self.wsSend({
          action: 'join_group',
          params: { group_id: id },
          echo: 'add_req_group_' + id
        });
        self.toast('正在发送加群请求: ' + id);
      });
    },
    handleAddRequestResult: function (data) {
      var echo = String((data && data.echo) || '');
      var label = echo.indexOf('add_req_friend_') === 0 ? '好友请求' : '加群请求';
      var status = data && data.status;
      if (status === 'ok' || status === 'async') {
        this.toast(label + '已发送');
        return;
      }
      var msg = (data && (data.message || data.wording)) || '';
      this.toast(label + '发送失败' + (msg ? '：' + msg : ''));
    },
    openSettings: function () {
      this.directRemoveConfirm = false;
      this.loadDirectConfig();
      this.applyOwnServerConnection();
      this.showSettings = true;
    },
    // 会话设置卡片：开/关都走方法（内联赋值 @click="x = true" 在 falcon
    // 编译器下不可靠，且空会话时静默无声——这里明确提示）
    openChatSettings: function () {
      try {
        if (!this.currentChat) { this.toast && this.toast('请先选择会话'); return; }
        this.showChatSettings = true;
      } catch (e) {
        if (this.toast) this.toast('会话设置出错:' + ((e && e.message) || e));
      }
    },
    closeChatSettings: function () {
      this.showChatSettings = false;
    },
    isRelayWsUrl: function () {
      // 只认自有控制面：第三方中转地址不再被识别为有效连接。
      return isOwnServerUrl(this.wsUrl);
    },
    // 直连配置读取（设置卡打开时回填输入框）。
    // 2026-11-08 重写：只有一条读取链（原生 → 组合存储 → 持久文件），
    // 不再“命中后把四层全部回写”，避免读写时序互相踩。
    loadDirectConfig: function () {
      var self = this;
      var direct = readDirectConfig({ store: this.$qqDbase, native: this.$qqNative || null, shell: this.shell })
        || readLegacyDirectFromWsConfig(this.$qqDbase);
      if (direct) {
        this.directEndpoint = direct.endpoint;
        this.directToken = direct.token || '';
        return;
      }
      // 固件存储服务启动慢时首次读会落空：hydrate 一次再读（仅一次，不回写）。
      if (typeof this._hydrateStore === 'function') {
        this._hydrateStore(['ob_custom_channel', 'ob_ws_config']).then(function () {
          var again = readDirectConfig({ store: self.$qqDbase, native: self.$qqNative || null, shell: self.shell })
            || readLegacyDirectFromWsConfig(self.$qqDbase);
          if (again) {
            self.directEndpoint = again.endpoint;
            self.directToken = again.token || '';
          }
        }).catch(function () {});
      }
    },
    editDirectField: function (initial, options, apply) {
      openKeyboard(initial || '', options || {}).then(function (value) { apply(value); }).catch(function () {});
    },
    editDirectEndpoint: function () {
      var self = this;
      this.editDirectField(this.directEndpoint, {}, function (value) {
        if (value !== null && value !== undefined) self.directEndpoint = String(value).trim();
      });
    },
    editDirectToken: function () {
      var self = this;
      this.editDirectField('', { loadOptions: { inputMode: 'password' } }, function (value) {
        if (value !== null && value !== undefined) self.directToken = String(value).trim();
      });
    },
    async saveDirectConfig() {
      var ep = normalizeDirectEndpoint(this.directEndpoint);
      if (!ep) { this.toast('请填写合法地址，例如 ws://1.2.3.4:3001'); return; }
      if (this.directBusy) return;
      this.directBusy = true;
      this.directSaveText = '';
      try {
        // 空 token + 同地址会沿用旧 token（qq-direct.js 里做），
        // 不会因为设置卡回填失败而把已存的令牌洗掉。
        var saved = saveDirectConfig(
          { store: this.$qqDbase, native: this.$qqNative || null, shell: this.shell },
          ep,
          this.directToken
        );
        if (!saved || !saved.config) { this.toast('地址格式不对，请检查'); return; }
        this.directEndpoint = saved.config.endpoint;
        this.directToken = saved.config.token;
        // 宿主存储写入是异步的：不 flush 就重连，可能读到旧值。
        try { await flushStored(this.$qqDbase); } catch (_) {}
        this.wsManualStop = false;
        this._directEngineSynced = false;
        this.applyOwnServerConnection();
        this.connectWS();
        // 设置卡不自动关闭：下面的状态行会持续显示连接结果，失败也能看到原因。
        this.directSaveText = '已保存';
        if (!saved.persisted.file) {
          this.toast('已保存；本机持久备份没写成，更新后可能需要重配');
        }
      } catch (e) {
        this.toast('保存失败，请重试');
      } finally {
        this.directBusy = false;
      }
    },
    // 网络自检（2026-11-09）：把当前地址的 ws(s) 换成 http(s) 发一个普通请求。
    // 笔端 WS 引擎连不上时无法区分“网络不通”和“握手被拒”，这一步只验网络：
    // 网关对普通 HTTP 固定回 426（Upgrade Required），能拿到响应就说明地址可达。
    testDirectEndpoint: function () {
      var self = this;
      var ep = normalizeDirectEndpoint(this.directEndpoint || this.wsUrl);
      if (!ep) { this.directProbeText = '先填地址'; return; }
      if (!this.$qqFetch || typeof this.$qqFetch.fetch !== 'function') {
        this.directProbeText = '自检不可用'; return;
      }
      var generation = (this._directProbeGeneration || 0) + 1;
      this._directProbeGeneration = generation;
      var probe = ep.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
      var started = Date.now();
      this.directProbeText = '自检中…';
      var finish = function (label) {
        if (self._directProbeGeneration !== generation) return;
        self._directProbeGeneration++;
        self._qqSchedRemove('directProbe');
        self.directProbeText = label;
      };
      this._qqSchedAdd('directProbe', 8000, function () { finish('自检超时'); });
      try {
        Promise.resolve(this.$qqFetch.fetch(probe, { method: 'GET' })).then(function () {
          finish('网络可达 ' + (Date.now() - started) + 'ms');
        }, function () { finish('网络请求失败'); });
      } catch (e) { finish('自检失败'); }
    },
    removeDirectConfig: function () {
      var self = this;
      if (!this.directRemoveConfirm) {
        this.directRemoveConfirm = true;
        setTimeout(function () { self.directRemoveConfirm = false; }, 3000);
        return;
      }
      this.directRemoveConfirm = false;
      try {
        clearDirectConfig({ store: this.$qqDbase, native: this.$qqNative || null, shell: this.shell });
      } catch (e) {}
      this.directEndpoint = '';
      this.directToken = '';
      this._isDirectConnection = false;
      this._directEngineSynced = false;
      this.wsUrl = '';
      this.wsToken = '';
      // 无参调用 = 手动断开：置停重连，直到用户保存新配置为止。
      this.disconnectWS();
      this.toast('已删除直连配置');
    },
    applyOwnServerConnection: function () {
      // 只留直连（2026-10-08）：有合法 endpoint 就是直连，token 由
      // connectWS 拼到 URL 的 access_token 上，不经过任何控制面。
      var direct = null;
      try {
        direct = readDirectConfig({ store: this.$qqDbase, native: this.$qqNative || null, shell: this.shell })
          || readLegacyDirectFromWsConfig(this.$qqDbase);
      } catch (e) { direct = null; }
      if (direct && direct.endpoint) {
        this._isDirectConnection = true;
        this.wsUrl = direct.endpoint;
        this.wsToken = direct.token || '';
        return direct.endpoint;
      }
      this._isDirectConnection = false;
      this.wsUrl = '';
      this.wsToken = '';
      return '';
    },
    async bootstrapOwnConnection() {
      if (!this.$qqDbase || !this.$qqFetch || !this.$qqFetch.WebSocket) return;
      if (this.applyOwnServerConnection()) { this.connectWS(); return; }
      // 固件存储服务启动较慢时首次读会落空：hydrate 一次再决定，
      // 避免首屏直接落到“请先配置 NapCat 直连”。
      if (typeof this._hydrateStore === 'function') {
        try {
          await this._hydrateStore(['ob_custom_channel', 'ob_ws_config']);
          if (this.applyOwnServerConnection()) { this.connectWS(); return; }
        } catch (_) {}
      }
    },
    // 连接参数依赖本地会话；存储/服务就绪时间不确定，因此按退避节奏重试，
    // 直到连上或用户手动断开。
    scheduleOwnConnectionRetry: function () {
      var self = this;
      if (this._ownConnTimer) return;
      var delays = [1500, 3000, 6000, 10000, 15000, 20000];
      var index = 0;
      var tick = function () {
        self._ownConnTimer = null;
        if (self.wsConnected || self.wsManualStop || (self.backgroundMode && self._isDirectConnection !== true)) return;
        // 旧版残留配置里已经有 wsUrl，但 WebSocket 模块要等 bridge 就绪；
        // 每一轮都重新解析一次模块，不能因为 wsUrl 存在就直接放弃重试。
        if (!self.$qqFetch || !self.$qqFetch.WebSocket) {
          var refreshed = loadHostModules([globalThis.__frameLabQQBridge, self]);
          if (refreshed && refreshed.Fetch) {
            self.$qqFetch = refreshed.Fetch;
            self.Fetch = refreshed.Fetch;
            if (refreshed.Dbase && !self.$qqDbase) self.$qqDbase = refreshed.Dbase;
          }
        }
        var moduleReady = !!(self.$qqFetch && self.$qqFetch.WebSocket);
        if (self.wsUrl && /^wss?:\/\//i.test(self.wsUrl) && moduleReady) {
          if (self.wsState !== 'connecting' && self.wsState !== 'reconnecting') self.connectWS();
        } else {
          self.bootstrapOwnConnection();
        }
        if (index < delays.length - 1) {
          index += 1;
          self._ownConnTimer = setTimeout(tick, delays[index]);
        }
      };
      this._ownConnTimer = setTimeout(tick, delays[0]);
    },
    getTimestampParts: function () {
      var n = new Date();
      var date = '' + n.getFullYear() + String(n.getMonth() + 1).padStart(2, '0') + String(n.getDate()).padStart(2, '0');
      var time = String(n.getHours()).padStart(2, '0') + String(n.getMinutes()).padStart(2, '0') + String(n.getSeconds()).padStart(2, '0');
      var ms = String(n.getMilliseconds()).padStart(3, '0');
      return { date: date, time: time, ms: ms };
    },
    guessImageExt: function (url) {
      var u = String(url || '');
      if (u.indexOf('data:') === 0) {
        if (u.indexOf('image/png') > -1) return '.PNG';
        if (u.indexOf('image/webp') > -1) return '.WEBP';
        if (u.indexOf('image/gif') > -1) return '.GIF';
        return '.JPG';
      }
      var q = u.indexOf('?');
      if (q >= 0) u = u.substring(0, q);
      var h = u.indexOf('#');
      if (h >= 0) u = u.substring(0, h);
      var dot = u.lastIndexOf('.');
      if (dot >= 0 && dot > u.lastIndexOf('/')) {
        var ext = u.substring(dot + 1).toLowerCase();
        if (ext === 'jpg' || ext === 'jpeg') return '.JPG';
        if (ext === 'png') return '.PNG';
        if (ext === 'gif') return '.GIF';
        if (ext === 'bmp') return '.BMP';
        if (ext === 'webp') return '.WEBP';
      }
      return '.JPG';
    },
    normalizeDownloadUrl: function (url) {
      var u = String(url || '').trim();
      if (u.indexOf('//') === 0) return 'https:' + u;
      return u;
    },
    decodePartName: function (name) {
      var s = String(name || '');
      if (!s) return '';
      try { return decodeURIComponent(s); } catch (e) {}
      return s;
    },
    getPathBaseName: function (value) {
      var s = String(value || '');
      if (!s) return '';
      s = s.replace(/[?#].*$/, '');
      var parts = s.split('/');
      var tail = parts[parts.length - 1] || '';
      if (!tail && parts.length > 1) tail = parts[parts.length - 2] || '';
      return this.decodePartName(tail);
    },
    sanitizeFileName: function (name, fallback) {
      var s = this.decodePartName(name || '').replace(/[\\/:*?"<>|]/g, '_').trim();
      if (!s) s = fallback || 'file.bin';
      return s;
    },
    guessFileExt: function (value, fallback) {
      var base = this.getPathBaseName(value || '');
      var idx = base.lastIndexOf('.');
      if (idx > -1 && idx < base.length - 1) return base.slice(idx);
      return fallback || '';
    },
    stripFilePrefix: function (url) {
      return String(url || '').replace(/^file:\/\//, '');
    },
    execShell: function (cmd) {
      if (!this.shell || !this.shell.exec) return null;
      try { return this.shell.exec(cmd); } catch (e) { return null; }
    },
    ensureDir: function (path) {
      // 2026-09-25：mkdir -p 是**同步 fork**，而下载/缩略图/抽帧都会调它 ——
      // 图片多的时候就是几十次多余 fork。同一路径只建一次。
      var p = String(path || '');
      if (!p) return;
      var done = this._dirEnsured || (this._dirEnsured = {});
      if (done[p]) return;
      done[p] = 1;
      this.execShell('mkdir -p "' + p + '"');
    },
    ensureAlbumDir: function () {
      this.execShell('mkdir -p "' + ALBUM_DIR + '"');
    },
    parseSizeValue: function (value) {
      var n = parseInt(value, 10);
      return isNaN(n) || n < 0 ? 0 : n;
    },
    formatFileSize: function (bytes) {
      var size = this.parseSizeValue(bytes);
      if (!size) return '未知大小';
      if (size < 1024) return size + ' B';
      if (size < 1024 * 1024) return (size / 1024).toFixed(size < 10 * 1024 ? 1 : 0) + ' KB';
      if (size < 1024 * 1024 * 1024) return (size / (1024 * 1024)).toFixed(size < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
      return (size / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
    },
    formatMediaDuration: function (ms) {
      var totalMs = Math.max(0, parseInt(ms || 0, 10));
      if (!totalMs) return '未知时长';
      var totalSeconds = Math.floor(totalMs / 1000);
      var minutes = Math.floor(totalSeconds / 60);
      var seconds = totalSeconds % 60;
      return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
    },
    stopSavePoll: function () {
      if (this._savePollTimer) { clearInterval(this._savePollTimer); this._savePollTimer = null; }
      if (this._qqSched) this._qqSchedRemove('savePoll');
    },
    cleanupSaveHandle: function () {
      if (this._saveHandle) {
        try { this._saveHandle.destroy(); } catch (e) {}
        this._saveHandle = null;
      }
      this.stopSavePoll();
    },
    stopFileDownloadPoll: function () {
      if (this._fileDlPollTimer) { clearInterval(this._fileDlPollTimer); this._fileDlPollTimer = null; }
      if (this._qqSched) this._qqSchedRemove('fileDl');
    },
    cleanupFileDownload: function () {
      // #region debug-point C:file-download-cleanup
      this.reportDebugEvent('C', 'qqbot.vue:cleanupFileDownload', 'cleanup file download state', {
        fileDownloadKey: this.fileDownloadKey,
        fileDownloadName: this.fileDownloadName,
        fileDownloadProgress: this.fileDownloadProgress,
        hasHandle: !!this._fileDlHandle
      });
      // #endregion
      if (this._fileDlResetTimer) {
        clearTimeout(this._fileDlResetTimer);
        this._fileDlResetTimer = null;
      }
      if (this._fileDlHandle) {
        try { this._fileDlHandle.destroy(); } catch (e) {}
        this._fileDlHandle = null;
      }
      this.stopFileDownloadPoll();
      if (this._fileResolveFallbackTimer) {
        clearTimeout(this._fileResolveFallbackTimer);
        this._fileResolveFallbackTimer = null;
      }
      if (this._fileResolveTimeoutTimer) {
        clearTimeout(this._fileResolveTimeoutTimer);
        this._fileResolveTimeoutTimer = null;
      }
      this._pendingFileResolve = null;
      this._fileResolveTriedFallback = false;
      this.fileDownloadKey = '';
      this.fileDownloadProgress = 0;
      this.fileDownloadName = '';
      this.fileDownloadStatus = '';
      this._fileDlLastLoggedPercent = -1;
    },
    finishFileDownloadFailure: function (reason) {
      var self = this;
      self.stopFileDownloadPoll();
      if (self._fileDlHandle) {
        try { self._fileDlHandle.destroy(); } catch (e) {}
        self._fileDlHandle = null;
      }
      self.fileDownloadStatus = 'failed';
      if (self._fileDlResetTimer) {
        clearTimeout(self._fileDlResetTimer);
        self._fileDlResetTimer = null;
      }
      self._fileDlResetTimer = setTimeout(function () {
        self.cleanupFileDownload();
      }, 1200);
      self.toast(reason || '文件下载失败');
    },
    finishFileDownloadSuccess: function (savePath) {
      var self = this;
      self.stopFileDownloadPoll();
      if (self._fileDlHandle) {
        try { self._fileDlHandle.destroy(); } catch (e) {}
        self._fileDlHandle = null;
      }
      self.fileDownloadStatus = 'done';
      self.fileDownloadProgress = 100;
      if (savePath) self.fileExistsCache[savePath] = true;
      if (self._fileDlResetTimer) {
        clearTimeout(self._fileDlResetTimer);
        self._fileDlResetTimer = null;
      }
      // #region debug-point C:file-download-success
      self.reportDebugEvent('C', 'qqbot.vue:finishFileDownloadSuccess', 'file download finished', {
        savePath: savePath,
        fileDownloadKey: self.fileDownloadKey,
        fileDownloadName: self.fileDownloadName
      });
      // #endregion
      self._fileDlResetTimer = setTimeout(function () {
        self.cleanupFileDownload();
      }, 1200);
      self.toast('文件已保存到 ' + savePath);
    },
    stopAudioDownloadPoll: function () {
      if (this._audioDlPollTimer) { clearInterval(this._audioDlPollTimer); this._audioDlPollTimer = null; }
      if (this._qqSched) this._qqSchedRemove('audioDl');
    },
    cleanupAudioDownload: function () {
      if (this._audioDlHandle) {
        try { this._audioDlHandle.destroy(); } catch (e) {}
        this._audioDlHandle = null;
      }
      this.stopAudioDownloadPoll();
      this.loadingRecordKey = '';
    },
    stopRecordPlayback: function () {
      var video = this.getVideoModule();
      var shouldStop = false;
      // 只在 qqbot 自己正在播放录音时才停全局播放器，
      // 避免退出页面/断开时误停桌面播放器正在播放的音乐（bridge.Video 是全局共享对象）。
      if (this.playingRecordKey) {
        if (video && typeof video.isAudioPlaying === 'function') {
          try { shouldStop = !!video.isAudioPlaying(); } catch (e) { shouldStop = true; }
        } else {
          shouldStop = true;
        }
      }
      if (shouldStop && video && typeof video.stopAudio === 'function') {
        try { video.stopAudio(); } catch (e) {}
      }
      this.playingRecordKey = '';
      this.stopAudioPlaybackWatch();
    },
    getRecordPartKey: function (part) {
      if (!part) return '';
      return String(part.src || '') + '|' + String(part.name || '');
    },
    getFilePartKey: function (part) {
      if (!part) return '';
      return [part.name || '', part.size || 0, part.src || '', part.fileId || ''].join('|');
    },
    isPlayingRecordPart: function (part) {
      return this.getRecordPartKey(part) === this.playingRecordKey;
    },
    isLoadingRecordPart: function (part) {
      return this.getRecordPartKey(part) === this.loadingRecordKey;
    },
    isDownloadingFilePart: function (part) {
      return this.getFilePartKey(part) === this.fileDownloadKey;
    },
    getFileDownloadStatusText: function () {
      if (this.fileDownloadStatus === 'failed') return '下载失败';
      if (this.fileDownloadStatus === 'pending') return '准备下载...';
      if (this.fileDownloadStatus === 'done') return '下载完成 100%';
      return '下载中 ' + this.fileDownloadProgress + '%';
    },
    getFileDownloadActionText: function () {
      if (this.fileDownloadStatus === 'failed') return '失败';
      if (this.fileDownloadStatus === 'done') return '完成';
      return '...';
    },
    getFileSavePath: function (part) {
      if (!part) return '';
      var fileName = this.sanitizeFileName(part.name, '文件' + this.guessFileExt(part.src, '.bin'));
      return QQBOT_DOWNLOAD_DIR + '/' + fileName;
    },
    fileExistsOnDevice: function (path) {
      if (!path) return false;
      if (this.fileExistsCache[path] !== undefined) return this.fileExistsCache[path];
      var r = this.execShell('test -f "' + String(path).replace(/"/g, '\\"') + '" && echo 1 || echo 0');
      var exists = String(r || '').indexOf('1') === 0;
      this.fileExistsCache[path] = exists;
      return exists;
    },
    getFileActionText: function (part) {
      if (!part) return '下载';
      if (this.isDownloadingFilePart(part)) return this.getFileDownloadActionText();
      var savePath = this.getFileSavePath(part);
      if (savePath && this.fileExistsOnDevice(savePath)) return '重下';
      return '下载';
    },
    formatFileMeta: function (part) {
      var meta = [];
      if (part && part.size) meta.push(this.formatFileSize(part.size));
      else meta.push('未知大小');
      if (part && part.src && (String(part.src).indexOf('file://') === 0 || String(part.src).indexOf('/userdisk/') === 0)) {
        meta.push('本地文件');
      }
      return meta.join(' · ');
    },
    getForwardPartKey: function (part) {
      if (!part) return '';
      return String(part.forwardId || '') + '|' + String(part.title || '');
    },
    isLoadingForwardPart: function (part) {
      return this.getForwardPartKey(part) === this.loadingForwardKey;
    },
    decodeXmlText: function (value) {
      var text = String(value || '');
      return text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
    },
    extractXmlAttrValue: function (text, attr) {
      var src = String(text || '');
      var key = String(attr || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!src || !key) return '';
      var re = new RegExp(key + '="([^"]+)"');
      var m = src.match(re);
      return m && m[1] ? this.decodeXmlText(m[1]) : '';
    },
    extractForwardXmlMeta: function (xml) {
      var text = String(xml || '');
      var meta = {
        title: '',
        previewText: '',
        sourceName: '',
        resId: ''
      };
      if (!text) return meta;
      meta.resId = this.extractXmlAttrValue(text, 'm_resid') || this.extractXmlAttrValue(text, 'resid') || '';
      meta.sourceName = this.extractXmlAttrValue(text, 'name') || '';
      var titles = [];
      var titleRe = /<title\b[^>]*>([\s\S]*?)<\/title>/g;
      var tm;
      while ((tm = titleRe.exec(text)) !== null) {
        var line = this.decodeXmlText(String(tm[1] || '').replace(/<[^>]+>/g, '').trim());
        if (line) titles.push(line);
      }
      if (titles.length > 0) meta.title = titles[0];
      if (titles.length > 1) meta.previewText = titles.slice(1, 4).join(' ');
      if (!meta.previewText) {
        var sm = text.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/);
        if (sm && sm[1]) meta.previewText = this.decodeXmlText(String(sm[1]).replace(/<[^>]+>/g, '').trim());
      }
      return meta;
    },
    extractForwardRawMeta: function (packet) {
      var empty = { title: '', previewText: '', sourceName: '', resId: '', fileName: '' };
      var root = packet && typeof packet === 'object' ? packet : null;
      if (!root) return empty;
      var raw = root.raw && typeof root.raw === 'object' ? root.raw : root;
      var elements = Array.isArray(raw.elements) ? raw.elements : [];
      for (var i = 0; i < elements.length; i++) {
        var item = elements[i] || {};
        var mf = item.multiForwardMsgElement || item.forwardMsgElement || item.structLongMsgElement || null;
        if (!mf) continue;
        var meta = this.extractForwardXmlMeta(mf.xmlContent || '');
        return {
          title: meta.title || '',
          previewText: meta.previewText || '',
          sourceName: meta.sourceName || '',
          resId: String(mf.resId || mf.resid || meta.resId || ''),
          fileName: String(mf.fileName || mf.filename || '')
        };
      }
      return empty;
    },
    createForwardPart: function (data, packet) {
      var parts = normalizeMessageParts([{ type: 'forward', data: data || {} }], packet || null);
      return parts[0] || { type: 'text', text: '[转发记录解析失败]' };
    },
    getForwardSummaryText: function (part) {
      if (!part) return '点击查看聊天记录';
      var preview = String(part.previewText || '').trim();
      if (preview) return preview;
      return '点击查看聊天记录';
    },
    normalizeForwardMessageTime: function (value) {
      var n = parseInt(value, 10);
      if (isNaN(n) || n <= 0) return '';
      if (n > 9999999999) n = Math.floor(n / 1000);
      return this.fmtMessageDate(n) + ' ' + this.fmtTime(n);
    },
    normalizeForwardItem: function (item, index) {
      var result = normalizeForwardResponse([item]);
      var normalized = result.items[0] || { msgId: null, senderName: '', senderId: '', text: '[消息解析失败]', parts: [{ type: 'text', text: '[消息解析失败]' }], time: 0 };
      normalized.timeText = this.normalizeForwardMessageTime(normalized.time);
      normalized.previewText = normalized.text || '[消息]';
      normalized.index = index;
      return normalized;
    },
    normalizeForwardItems: function (data) {
      var result = normalizeForwardResponse(data);
      for (var i = 0; i < result.items.length; i++) {
        result.items[i].timeText = this.normalizeForwardMessageTime(result.items[i].time);
        result.items[i].previewText = result.items[i].text || '[消息]';
        result.items[i].index = i;
      }
      return result.items;
    },
    handleForwardResult: function (packet) {
      if (!packet) return;
      if (!this._pendingForwardEcho || String(packet.echo || '') !== String(this._pendingForwardEcho)) return;
      if (this._forwardTimeoutTimer) {
        clearTimeout(this._forwardTimeoutTimer);
        this._forwardTimeoutTimer = null;
      }
      var ok = isOneBotSuccess(packet);
      var parsed = ok ? normalizeForwardResponse(packet.data) : { valid: false, path: 'none', inputCount: 0, filteredCount: 0, items: [] };
      this.recordQQPayload('response', 'forward', {
        status: packet.status,
        code: packet.retcode !== undefined ? packet.retcode : packet.code,
        error: ok ? '' : (isOneBotParameterError(packet) ? 'parameter' : 'business'),
        path: parsed.path,
        input: parsed.inputCount,
        output: parsed.items.length,
        filtered: parsed.filteredCount,
        retry: Object.keys(this._forwardAttemptKeys || {}).length - 1,
        elapsed: Date.now() - this._forwardStartedAt
      });
      if (!ok && isOneBotParameterError(packet) && this._pendingForwardParam === 'message_id') {
        if (this.sendForwardAttempt(this._pendingForwardId, 'id')) return;
      }
      if ((!ok || !parsed.valid || parsed.items.length === 0) && this._pendingForwardAltId && String(this._pendingForwardAltId) !== String(this._pendingForwardId)) {
        var alt = this._pendingForwardAltId;
        this._pendingForwardAltId = '';
        if (this.sendForwardAttempt(alt, 'message_id')) return;
      }
      this._pendingForwardEcho = '';
      this.forwardPreviewLoading = false;
      this.loadingForwardKey = '';
      if (!ok) {
        this.forwardPreviewItems = [];
        var code = packet.retcode !== undefined ? packet.retcode : packet.code;
        this.forwardPreviewError = '获取转发聊天记录失败' + (code !== undefined ? '（状态 ' + code + '）' : '');
        return;
      }
      if (!parsed.valid) {
        this.forwardPreviewItems = [];
        this.forwardPreviewError = '转发聊天记录结构暂不支持';
        return;
      }
      for (var i = 0; i < parsed.items.length; i++) {
        parsed.items[i].timeText = this.normalizeForwardMessageTime(parsed.items[i].time);
        parsed.items[i].previewText = parsed.items[i].text || '[消息]';
        parsed.items[i].index = i;
      }
      this.forwardPreviewItems = parsed.items;
      this.forwardPreviewError = parsed.items.length ? '' : '当前转发聊天记录为空';
    },
    sendForwardAttempt: function (forwardId, paramName) {
      var id = String(forwardId || '');
      var param = paramName === 'id' ? 'id' : 'message_id';
      if (!id || !this.forwardPreviewVisible) return false;
      var attemptKey = param + '\u0001' + id;
      if (this._forwardAttemptKeys[attemptKey]) return false;
      this._forwardAttemptKeys[attemptKey] = true;
      var generation = this._forwardGeneration;
      var echo = 'forward_msgs_' + generation + '_' + (++this.echoCounter);
      this._pendingForwardEcho = echo;
      this._pendingForwardId = id;
      this._pendingForwardParam = param;
      var params = {};
      params[param] = id;
      this.wsSend({ action: 'get_forward_msg', params: params, echo: echo });
      var self = this;
      if (this._forwardTimeoutTimer) clearTimeout(this._forwardTimeoutTimer);
      this._forwardTimeoutTimer = setTimeout(function () {
        if (self._forwardGeneration !== generation || self._pendingForwardEcho !== echo) return;
        self._forwardTimeoutTimer = null;
        self._pendingForwardEcho = '';
        self.forwardPreviewLoading = false;
        self.loadingForwardKey = '';
        self.forwardPreviewItems = [];
        self.forwardPreviewError = '获取转发聊天记录超时';
        self.recordQQPayload('timeout', 'forward', {
          error: 'timeout', retry: Object.keys(self._forwardAttemptKeys || {}).length - 1,
          elapsed: Date.now() - self._forwardStartedAt
        });
      }, 10000);
      return true;
    },
    cancelForwardRequest: function () {
      this._forwardGeneration += 1;
      if (this._forwardTimeoutTimer) clearTimeout(this._forwardTimeoutTimer);
      this._forwardTimeoutTimer = null;
      this._pendingForwardEcho = '';
      this._pendingForwardId = '';
      this._pendingForwardAltId = '';
      this._pendingForwardParam = 'message_id';
      this._forwardAttemptKeys = {};
    },
    openForwardViewer: function (part) {
      if (!part || !part.forwardId) return;
      if (!this.wsConnected) {
        this.toast('当前未连接');
        return;
      }
      this.cancelForwardRequest();
      this.forwardPreviewVisible = true;
      this.forwardPreviewLoading = true;
      this.forwardPreviewError = '';
      this.forwardPreviewItems = [];
      this.forwardPreviewTitle = part.title || '转发聊天记录';
      this.loadingForwardKey = this.getForwardPartKey(part);
      this._pendingForwardAltId = part.altForwardId || '';
      this._forwardStartedAt = Date.now();
      this.sendForwardAttempt(part.forwardId, 'message_id');
    },
    closeForwardPreview: function () {
      this.cancelForwardRequest();
      this.forwardPreviewVisible = false;
      this.forwardPreviewLoading = false;
      this.forwardPreviewError = '';
      this.forwardPreviewItems = [];
      this.forwardPreviewTitle = '';
      this.loadingForwardKey = '';
    },
    getForwardItemReplyParts: function (item) {
      var parts = item && Array.isArray(item.parts) ? item.parts : [];
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (parts[i] && parts[i].type === 'reply') out.push(parts[i]);
      }
      return out;
    },
    getForwardItemBodyParts: function (item) {
      var parts = item && Array.isArray(item.parts) ? item.parts : [];
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i] || parts[i].type === 'reply') continue;
        out.push(parts[i]);
      }
      return out;
    },
    findForwardMessageById: function (replyId) {
      var targetId = String(replyId || '');
      if (!targetId) return null;
      for (var i = this.forwardPreviewItems.length - 1; i >= 0; i--) {
        var item = this.forwardPreviewItems[i];
        if (item && String(item.msgId || '') === targetId) return item;
      }
      return null;
    },
    resolveForwardReplyFullText: function (p) {
      if (!p) return '回复消息';
      var original = this.findForwardMessageById(p.id);
      if (original) {
        var sender = original.senderName || original.senderId || '用户';
        return sender + ':\n' + this.getReplyMessageContent(original);
      }
      if (p.text) return String(p.text);
      return '回复消息';
    },
    getForwardReplyText: function (p) {
      var full = this.resolveForwardReplyFullText(p);
      return String(full || '').replace(/\r?\n/g, ' ');
    },
    openForwardReplyPreview: function (p) {
      this.replyPreviewText = this.resolveForwardReplyFullText(p);
      this.replyPreviewVisible = true;
    },
    createRecordPart: function (data) {
      var raw = data && typeof data === 'object' ? data : {};
      var src = raw.url || raw.file || raw.path || raw.record || raw.audio || raw.src || '';
      var duration = raw.duration_ms;
      if (duration === undefined || duration === null || duration === '') duration = raw.durationMs;
      if (duration === undefined || duration === null || duration === '') duration = raw.length;
      if (duration === undefined || duration === null || duration === '') duration = raw.time;
      duration = this.parseSizeValue(duration);
      if (duration > 0 && duration < 1000) duration = duration * 1000;
      var name = raw.name || raw.title || '语音消息';
      if (!src) return { type: 'text', text: '[语音]' };
      return {
        type: 'record',
        src: this.cleanMediaUrl(src),
        durationMs: duration,
        name: String(name || '语音消息')
      };
    },
    pickDownloadUrl: function (candidates) {
      // NapCat/后端可能把直链放在 url/downloadUrl 等不同字段；容器内路径(file://、/app/...)
      // 设备无法直接访问，所以 http(s) 直链必须优先于本地路径字段。
      var httpVal = '';
      var base64Val = '';
      var fallback = '';
      var i;
      for (i = 0; i < candidates.length; i++) {
        var v = this.cleanMediaUrl(candidates[i]);
        if (!v) continue;
        if (!fallback) fallback = v;
        if (v.indexOf('http://') === 0 || v.indexOf('https://') === 0) {
          if (!httpVal) httpVal = v;
        } else if (v.indexOf('base64://') === 0) {
          if (!base64Val) base64Val = v;
        }
      }
      return httpVal || base64Val || fallback;
    },
    createFilePart: function (data, packet) {
      var raw = data && typeof data === 'object' ? data : {};
      var src = this.pickDownloadUrl([raw.url, raw.download_url, raw.downloadUrl, raw.file_url, raw.fileUrl, raw.file, raw.path, raw.src]);
      // 文件名优先取消息自带的 file（真实文件名），群文件事件 url 的 fname= 常为空、从 url 提取不到名称
      var name = raw.name || raw.file_name || raw.fileName || raw.filename || this.getPathBaseName(raw.file || raw.path || src) || '文件';
      var size = raw.size;
      if (size === undefined || size === null || size === '') size = raw.file_size;
      if (size === undefined || size === null || size === '') size = raw.fileSize;
      if (size === undefined || size === null || size === '') size = raw.filesize;
      // NapCat 文件事件通常只有 file_id（+ file 文件名），无 url 直链；
      // 保存 file_id/群号/QQ号/busid，下载时可用 get_group_file_url / get_private_file_url / get_file 换取 CDN 直链。
      var fileId = raw.file_id || raw.fileId || '';
      var busid = raw.busid !== undefined && raw.busid !== null ? String(raw.busid) : '';
      var groupId = '';
      var userId = '';
      if (packet && typeof packet === 'object') {
        if (packet.group_id !== undefined && packet.group_id !== null) groupId = String(packet.group_id);
        var uid = packet.user_id !== undefined && packet.user_id !== null ? String(packet.user_id) : '';
        // 私聊中 bot 自己发送的消息：对端在 target_id，而非 user_id(self)
        if (packet.target_id !== undefined && packet.target_id !== null && String(packet.target_id) !== '' && uid === String(packet.self_id || '')) {
          uid = String(packet.target_id);
        }
        userId = uid;
      }
      return {
        type: 'file',
        src: this.cleanMediaUrl(src),
        name: this.sanitizeFileName(name, '文件'),
        size: this.parseSizeValue(size),
        fileId: fileId,
        busid: busid,
        groupId: groupId,
        userId: userId
      };
    },
    startFileDownloadPoll: function (savePath) {
      var self = this;
      self.stopFileDownloadPoll();
      self._fileDlLastUiAt = 0;
      // 统一调度器：文件下载期间也只有一条宿主定时器在跑
      self._qqSchedAdd('fileDl', 200, function () {
        if (!self._fileDlHandle) {
          self.finishFileDownloadFailure('文件下载失败');
          return;
        }
        var done = false;
        var hasErr = false;
        var errorMessage = '';
        try {
          var events = self._fileDlHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var e = events[i] || {};
            if (e.type === 'progress') {
              if (e.total > 0) {
                self.fileDownloadStatus = 'running';
                var pct = Math.round((e.downloaded / e.total) * 100);
                // UI 节流：fileDownloadProgress 被消息列表模板引用，每次写都会
                // 触发整列表重渲染；下载期间按 >=300ms 间隔更新（0/100 直通），
                // 避免每个进度事件（200ms 轮询批量到达）都重渲染 50 条消息。
                var nowMs = Date.now();
                if (pct !== self.fileDownloadProgress && (pct === 0 || pct === 100 || !self._fileDlLastUiAt || nowMs - self._fileDlLastUiAt >= 300)) {
                  self._fileDlLastUiAt = nowMs;
                  self.fileDownloadProgress = pct;
                }
              }
              if (self.fileDownloadProgress !== self._fileDlLastLoggedPercent && (self.fileDownloadProgress === 0 || self.fileDownloadProgress === 100 || self.fileDownloadProgress % 25 === 0)) {
                self._fileDlLastLoggedPercent = self.fileDownloadProgress;
                // #region debug-point C:file-download-progress
                self.reportDebugEvent('C', 'qqbot.vue:startFileDownloadPoll', 'file download progress', {
                  savePath: savePath,
                  progress: self.fileDownloadProgress,
                  downloaded: e.downloaded,
                  total: e.total
                });
                // #endregion
              }
            } else if (e.type === 'done') {
              done = true;
              // #region debug-point C:file-download-done-event
              self.reportDebugEvent('C', 'qqbot.vue:startFileDownloadPoll', 'file download done event', {
                savePath: savePath,
                progress: self.fileDownloadProgress
              });
              // #endregion
            } else if (e.type === 'error') {
              done = true;
              hasErr = true;
              errorMessage = String(e.error || e.message || '');
              // #region debug-point D:file-download-error-event
              self.reportDebugEvent('D', 'qqbot.vue:startFileDownloadPoll', 'file download error event', {
                savePath: savePath,
                progress: self.fileDownloadProgress,
                error: errorMessage
              });
              // #endregion
            }
          }
          if (self._fileDlHandle.isFinished && self._fileDlHandle.isFinished()) done = true;
        } catch (e2) {
          done = true;
          hasErr = true;
          errorMessage = String((e2 && e2.message) || e2 || '');
          // #region debug-point D:file-download-poll-exception
          self.reportDebugEvent('D', 'qqbot.vue:startFileDownloadPoll', 'file download poll exception', {
            savePath: savePath,
            error: errorMessage
          });
          // #endregion
        }
        if (!done) return;
        if (hasErr) {
          self.finishFileDownloadFailure(errorMessage ? ('文件下载失败: ' + errorMessage) : '文件下载失败');
          return;
        }
        self.finishFileDownloadSuccess(savePath);
      });
    },
    downloadFilePart: function (part) {
      if (!part || (!part.src && !part.fileId)) {
        this.toast('这个文件暂时无法下载');
        return;
      }
      var key = this.getFilePartKey(part);
      if (this.fileDownloadKey && this.fileDownloadKey === key) return;
      this.ensureDir('/userdisk/Favorite');
      this.ensureDir(QQBOT_DOWNLOAD_DIR);
      var fileName = this.sanitizeFileName(part.name, '文件' + this.guessFileExt(part.src, '.bin'));
      var savePath = QQBOT_DOWNLOAD_DIR + '/' + fileName;
      var src = String(part.src || '');
      // #region debug-point D:file-download-start
      this.reportDebugEvent('D', 'qqbot.vue:downloadFilePart', 'start file download', {
        src: src,
        savePath: savePath,
        fileName: fileName,
        fileId: part.fileId,
        groupId: part.groupId,
        userId: part.userId,
        isLocalFile: src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0
      });
      // #endregion
      if (src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        var realPath = this.stripFilePrefix(src);
        if (realPath === savePath) {
          this.toast('文件已在目标目录');
          return;
        }
        this.execShell('cp -f "' + realPath + '" "' + savePath + '"');
        this.fileDownloadKey = key;
        this.fileDownloadName = fileName;
        this.fileDownloadProgress = 100;
        this.finishFileDownloadSuccess(savePath);
        return;
      }
      // http(s)/base64 直链：直接下载
      if (src.indexOf('http://') === 0 || src.indexOf('https://') === 0 || src.indexOf('base64://') === 0) {
        this.startFetchFileDownload(src, savePath, key, fileName);
        return;
      }
      // 仅有 file_id（NapCat 容器内文件，事件无 url 直链）：先换取 CDN 直链再下载
      if (part.fileId) {
        this.resolveFileDirectUrl(part, savePath, key, fileName);
        return;
      }
      this.toast('这个文件暂时无法下载');
    },
    startFetchFileDownload: function (src, savePath, key, fileName) {
      if (!this.Fetch || !this.Fetch.downloadFile) {
        this.toast('当前环境不支持下载文件');
        return;
      }
      this.cleanupFileDownload();
      this.fileDownloadKey = key;
      this.fileDownloadName = fileName;
      this.fileDownloadStatus = 'pending';
      this.fileDownloadProgress = 0;
      try {
        this._fileDlHandle = this.Fetch.downloadFile(this.normalizeDownloadUrl(src), savePath, { timeout: 600 });
      } catch (e) {
        // #region debug-point D:file-download-create-exception
        this.reportDebugEvent('D', 'qqbot.vue:startFetchFileDownload', 'create download handle failed', {
          src: src,
          savePath: savePath,
          error: String((e && e.message) || e || '')
        });
        // #endregion
        this.finishFileDownloadFailure('文件下载失败');
        return;
      }
      this.startFileDownloadPoll(savePath);
    },
    resolveFileDirectUrl: function (part, savePath, key, fileName) {
      var self = this;
      if (!this.wsConnected) {
        this.toast('未连接 WebSocket，无法获取文件直链');
        return;
      }
      this.cleanupFileDownload();
      this.fileDownloadKey = key;
      this.fileDownloadName = fileName;
      this.fileDownloadStatus = 'pending';
      this.fileDownloadProgress = 0;
      this._pendingFileResolve = { savePath: savePath, key: key, fileName: fileName, fileId: part.fileId };
      this._fileResolveTriedFallback = false;
      this._fileResolveSeq = (this._fileResolveSeq || 0) + 1;
      var echo = 'file_url_' + this._fileResolveSeq + '_' + Date.now();
      // #region debug-point D:file-resolve-url-request
      this.reportDebugEvent('D', 'qqbot.vue:resolveFileDirectUrl', 'request file CDN url', {
        fileId: part.fileId,
        groupId: part.groupId,
        userId: part.userId,
        busid: part.busid,
        savePath: savePath
      });
      // #endregion
      if (part.groupId) {
        this.wsSend({ action: 'get_group_file_url', params: { group_id: String(part.groupId), file_id: part.fileId, busid: Number(part.busid || 0) }, echo: echo });
      } else {
        this.wsSend({ action: 'get_private_file_url', params: { user_id: String(part.userId || ''), file_id: part.fileId }, echo: echo });
      }
      // 主接口超时后兜底 get_file
      if (this._fileResolveFallbackTimer) { clearTimeout(this._fileResolveFallbackTimer); this._fileResolveFallbackTimer = null; }
      this._fileResolveFallbackTimer = setTimeout(function () {
        if (!self._pendingFileResolve || self._fileResolveTriedFallback) return;
        self._fileResolveTriedFallback = true;
        self.wsSend({ action: 'get_file', params: { file_id: self._pendingFileResolve.fileId }, echo: 'file_url_fb_' + Date.now() });
      }, 8000);
      // 总超时
      if (this._fileResolveTimeoutTimer) { clearTimeout(this._fileResolveTimeoutTimer); this._fileResolveTimeoutTimer = null; }
      this._fileResolveTimeoutTimer = setTimeout(function () {
        if (!self._pendingFileResolve) return;
        self._pendingFileResolve = null;
        self.finishFileDownloadFailure('获取文件直链超时');
      }, 25000);
    },
    handleFileUrlResult: function (data) {
      var pending = this._pendingFileResolve;
      if (!pending) return;
      var ok = data.status === undefined || data.status === 'ok' || data.status === 'success';
      if (data.retcode !== undefined && data.retcode !== 0) ok = false;
      var url = '';
      if (ok && data.data) {
        // 严格只接受 http(s) 直链：get_file 对群文件返回的 url 是容器内路径(/app/...)，设备无法访问，不能当作下载地址
        var u0 = data.data.url || data.data.download_url || data.data.file_url || data.data.fileUrl || '';
        u0 = this.cleanMediaUrl(u0);
        if (u0.indexOf('http://') === 0 || u0.indexOf('https://') === 0) url = u0;
      }
      if (url) {
        this._pendingFileResolve = null;
        if (this._fileResolveFallbackTimer) { clearTimeout(this._fileResolveFallbackTimer); this._fileResolveFallbackTimer = null; }
        if (this._fileResolveTimeoutTimer) { clearTimeout(this._fileResolveTimeoutTimer); this._fileResolveTimeoutTimer = null; }
        this.startFetchFileDownload(url, pending.savePath, pending.key, pending.fileName);
        return;
      }
      if (this._fileResolveTriedFallback) {
        this._pendingFileResolve = null;
        if (this._fileResolveTimeoutTimer) { clearTimeout(this._fileResolveTimeoutTimer); this._fileResolveTimeoutTimer = null; }
        this.finishFileDownloadFailure('获取文件直链失败');
        return;
      }
      // 主接口无直链/失败 → 用 get_file 兜底
      this._fileResolveTriedFallback = true;
      this.wsSend({ action: 'get_file', params: { file_id: pending.fileId }, echo: 'file_url_fb_' + Date.now() });
    },
    playAudioPath: function (path, partKey) {
      var video = this.getVideoModule();
      if (!video || typeof video.playAudio !== 'function') {
        this.toast('播放模块不可用');
        return;
      }
      this.stopRecordPlayback();
      try {
        video.playAudio(path);
      } catch (e) {
        this.toast(e && e.message ? e.message : '语音播放失败');
        return;
      }
      this.playingRecordKey = partKey;
      this.loadingRecordKey = '';
      this.startAudioPlaybackWatch();
    },
    startAudioDownloadPoll: function (savePath, partKey) {
      var self = this;
      self.stopAudioDownloadPoll();
      self._qqSchedAdd('audioDl', 200, function () {
        if (!self._audioDlHandle) {
          self.cleanupAudioDownload();
          return;
        }
        var done = false;
        var hasErr = false;
        try {
          var events = self._audioDlHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var e = events[i] || {};
            if (e.type === 'done') done = true;
            else if (e.type === 'error') {
              done = true;
              hasErr = true;
            }
          }
          if (self._audioDlHandle.isFinished && self._audioDlHandle.isFinished()) done = true;
        } catch (e2) {
          done = true;
          hasErr = true;
        }
        if (!done) return;
        self.cleanupAudioDownload();
        if (hasErr) {
          self.toast('语音下载失败');
          return;
        }
        self.playAudioPath(savePath, partKey);
      });
    },
    toggleRecordPartPlayback: function (part) {
      if (!part || !part.src) {
        this.toast('这个语音暂时无法播放');
        return;
      }
      var key = this.getRecordPartKey(part);
      if (this.playingRecordKey === key) {
        this.stopRecordPlayback();
        return;
      }
      var src = String(part.src || '');
      if (src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        this.playAudioPath(this.stripFilePrefix(src), key);
        return;
      }
      if (!this.Fetch || !this.Fetch.downloadFile) {
        this.toast('当前环境不支持语音播放');
        return;
      }
      this.ensureDir(QQBOT_AUDIO_CACHE_DIR);
      this.cleanupAudioDownload();
      this.loadingRecordKey = key;
      var ext = this.guessFileExt(src, '.amr');
      var ts = this.getTimestampParts();
      var savePath = QQBOT_AUDIO_CACHE_DIR + '/VOICE_' + ts.date + '_' + ts.time + '_' + ts.ms + ext;
      try {
        this._audioDlHandle = this.Fetch.downloadFile(this.normalizeDownloadUrl(src), savePath, { timeout: 120 });
      } catch (e) {
        this.cleanupAudioDownload();
        this.toast('语音下载失败');
        return;
      }
      this.startAudioDownloadPoll(savePath, key);
    },
    saveViewerImage: function () {
      var self = this;
      if (self._savingViewerImage) return;
      var src = String(self.viewerImageUrl || '').trim();
      if (!src) return;
      if (src.indexOf('data:') === 0) { self.toast('该图片格式不支持保存'); return; }

      self._savingViewerImage = true;
      self.ensureAlbumDir();
      self.cleanupSaveHandle();

      var ts = self.getTimestampParts();
      var ext = self.guessImageExt(src);
      var fileName = 'IMG_' + ts.date + '_' + ts.time + '_' + ts.ms + '_QQBOT' + ext;
      var savePath = ALBUM_DIR + '/' + fileName;

      // 本地文件复制
      if (src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        var realPath = self.stripFilePrefix(src);
        // 大图渲染用的是降采样显示副本（<名>.orig.<ext> 才是原图）：保存到相册优先给原图，
        // 避免"保存下来变成 936 宽"（2026-09-24 大图卡顿修复）。
        var origSibling = mediaOriginalSiblingPath(realPath);
        if (origSibling && origSibling !== realPath
          && typeof self.fileExistsOnDevice === 'function' && self.fileExistsOnDevice(origSibling)) {
          realPath = origSibling;
        }
        if (realPath.indexOf(ALBUM_DIR + '/') === 0) {
          self.toast('已在相册中');
          self._savingViewerImage = false;
          return;
        }
        self.execShell('cp -f "' + realPath + '" "' + savePath + '"');
        self.toast('已保存到相册');
        self._savingViewerImage = false;
        return;
      }

      // 网络图片下载
      var url = self.normalizeDownloadUrl(src);
      if (!self.Fetch || !self.Fetch.downloadFile) {
        self.toast('不支持下载');
        self._savingViewerImage = false;
        return;
      }

      self.toast('正在保存...');

      try {
        // ★ 修复1：去掉 followRedirects，与 Bilibili 页面保持一致
        self._saveHandle = self.Fetch.downloadFile(url, savePath, { timeout: 60 });
      } catch (e) {
        self.toast('下载失败: ' + (e.message || ''));
        self._savingViewerImage = false;
        return;
      }

      // ★ 修复2：完全参照 Bilibili 的 poll 模式（定时器走页面统一调度器）
      self._qqSchedAdd('savePoll', 200, function () {
        if (!self._saveHandle) {
          self.stopSavePoll();
          self._savingViewerImage = false;
          return;
        }

        var isDone = false;
        var isError = false;

        // poll 事件
        try {
          var events = self._saveHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type === 'done') { isDone = true; }
            if (ev.type === 'error') { isError = true; }
          }
        } catch (e) {}

        // ★ 修复3：兜底 isFinished 检查（与 Bilibili 一致）
        if (!isDone && !isError) {
          try {
            if (self._saveHandle.isFinished && self._saveHandle.isFinished()) {
              isDone = true;
            }
          } catch (e) {}
        }

        if (isDone) {
          self.cleanupSaveHandle();
          self.toast('已保存到相册');
          self._savingViewerImage = false;
        } else if (isError) {
          self.cleanupSaveHandle();
          self.toast('保存失败');
          self._savingViewerImage = false;
        }
      });
    },

    // 相册选图走 LoliAPP 跨应用 API（本应用相册页 v1.21.24 起已删）
    openGallery: function() {
      var self = this;
      if (!this.currentChat) return;

      var now = Date.now();
      if (this._lastGalleryClick && (now - this._lastGalleryClick < 1500)) return;
      this._lastGalleryClick = now;

      var owner = this.currentChat && Object.assign({}, this.currentChat);
      return openGallery('falcon://8001687764241341/apps/qqbot').then(function(path) {
        if (path) self.uploadImageToPending(path, owner);
      });
    },
    loadCachedCustomFaceList: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_custom_face_list');
        var parsed = normalizeCustomFaceResponse(saved);
        if (parsed.valid && parsed.items.length > 0) {
          this.memeList = parsed.items;
        }
      } catch (e) {}
    },
    saveCustomFaceList: function (list) {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write('ob_custom_face_list', Array.isArray(list) ? list : []); } catch (e) {}
    },
    normalizeCustomFaceItem: function (item, index) {
      var parsed = normalizeCustomFaceResponse([item]);
      return parsed.items[0] || null;
    },
    normalizeCustomFaceList: function (rawData) {
      return normalizeCustomFaceResponse(rawData).items;
    },
    handleCustomFaceListResult: function (packet) {
      if (!packet) return;
      if (!this._pendingCustomFaceEcho || String(packet.echo || '') !== String(this._pendingCustomFaceEcho)) return;
      if (this._customFaceTimeoutTimer) clearTimeout(this._customFaceTimeoutTimer);
      this._customFaceTimeoutTimer = null;
      this._pendingCustomFaceEcho = '';
      this.memePickerLoading = false;

      var ok = isOneBotSuccess(packet);
      var parsed = ok ? normalizeCustomFaceResponse(packet.data) : { valid: false, path: 'none', inputCount: 0, filteredCount: 0, items: [] };
      this.recordQQPayload('response', 'custom_face', {
        status: packet.status,
        code: packet.retcode !== undefined ? packet.retcode : packet.code,
        error: ok ? '' : 'business',
        path: parsed.path,
        input: parsed.inputCount,
        output: parsed.items.length,
        filtered: parsed.filteredCount,
        elapsed: Date.now() - this._customFaceStartedAt
      });
      if (ok && parsed.valid && parsed.items.length > 0) {
        this.memeList = parsed.items;
        this.memePickerError = '';
        this.saveCustomFaceList(parsed.items);
        return;
      }
      if (!ok) {
        this.memePickerError = '收藏表情刷新失败，请重试';
      } else if (!parsed.valid || parsed.inputCount > 0) {
        this.memePickerError = '收藏表情返回结构暂不支持';
      } else {
        this.memeList = [];
        this.saveCustomFaceList([]);
        this.memePickerError = '当前账号没有可用的收藏表情';
      }
    },
    createCustomFacePreviewSrc: function (raw) {
      if (!raw || typeof raw !== 'object') return '';
      var src = (
        raw.url ||
        raw.image ||
        raw.imageUrl ||
        raw.thumb ||
        raw.thumbUrl ||
        raw.thumbnail ||
        raw.thumbnailUrl ||
        raw.preview ||
        raw.previewUrl ||
        raw.download_url ||
        raw.downloadUrl ||
        raw.path ||
        raw.file ||
        raw.pic ||
        ''
      );
      if (!src && raw.file_info && typeof raw.file_info === 'object') {
        src = raw.file_info.url || raw.file_info.thumb || raw.file_info.preview || '';
      }
      if (!src && raw.img && typeof raw.img === 'object') {
        src = raw.img.url || raw.img.src || '';
      }
      return String(src || '');
    },
    createCustomFaceSummary: function (raw) {
      if (!raw || typeof raw !== 'object') return '表情包';
      return String(
        raw.summary ||
        raw.name ||
        raw.label ||
        raw.face_name ||
        raw.faceName ||
        raw.emoji_name ||
        raw.emojiName ||
        raw.brief ||
        raw.text ||
        '表情包'
      );
    },
    createCustomFaceIds: function (raw) {
      var data = raw && typeof raw === 'object' ? raw : {};
      var packageId = data.emoji_package_id;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.emojiPackageId;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.package_id;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.packageId;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.tab_id;
      if (packageId === undefined || packageId === null || packageId === '') packageId = data.tabId;

      var emojiId = data.emoji_id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.emojiId;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.face_id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.faceId;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.emoticon_id;
      if (emojiId === undefined || emojiId === null || emojiId === '') emojiId = data.emoticonId;

      var key = data.key;
      if (key === undefined || key === null || key === '') key = data.download_key;
      if (key === undefined || key === null || key === '') key = data.file_id;
      if (key === undefined || key === null || key === '') key = data.fileId;
      if (key === undefined || key === null || key === '') key = data.file_key;
      if (key === undefined || key === null || key === '') key = data.fileKey;
      if (key === undefined || key === null || key === '') key = data.md5;

      return {
        packageId: packageId,
        emojiId: emojiId,
        key: key
      };
    },
    requestCustomFaceList: function (forceRefresh) {
      if (!this.currentChat) return;
      if (!this.wsConnected) {
        this.memePickerLoading = false;
        this.memePickerError = '当前未连接';
        this.toast('当前未连接');
        return;
      }
      if (!forceRefresh && this.memeList.length > 0) {
        this.memePickerError = '';
      }
      this.memePickerLoading = true;
      this.memePickerError = '';
      this.cancelCustomFaceRequest();
      this.memePickerLoading = true;
      var generation = this._customFaceGeneration;
      var echo = 'custom_faces_' + generation + '_' + (++this.echoCounter);
      this._pendingCustomFaceEcho = echo;
      this._customFaceStartedAt = Date.now();
      this.wsSend({
        action: 'fetch_custom_face',
        params: { count: 150 },
        echo: echo
      });
      var self = this;
      this._customFaceTimeoutTimer = setTimeout(function () {
        if (self._customFaceGeneration !== generation || self._pendingCustomFaceEcho !== echo) return;
        self._customFaceTimeoutTimer = null;
        self._pendingCustomFaceEcho = '';
        self.memePickerLoading = false;
        self.memePickerError = '收藏表情刷新超时，请重试';
        self.recordQQPayload('timeout', 'custom_face', { error: 'timeout', elapsed: Date.now() - self._customFaceStartedAt });
      }, 10000);
    },
    openMemePicker: function () {
      if (!this.currentChat) return;
      if (this.memeList.length === 0) this.loadCachedCustomFaceList();
      this.showMemePicker = true;
      this.requestCustomFaceList(false);
    },
    refreshMemePicker: function () {
      this.requestCustomFaceList(true);
    },
    closeMemePicker: function () {
      this.cancelCustomFaceRequest();
      this.showMemePicker = false;
      this.memePickerLoading = false;
    },
    cancelCustomFaceRequest: function () {
      this._customFaceGeneration += 1;
      if (this._customFaceTimeoutTimer) clearTimeout(this._customFaceTimeoutTimer);
      this._customFaceTimeoutTimer = null;
      this._pendingCustomFaceEcho = '';
    },
    buildCustomFaceMessageSegment: function (meme) {
      return buildCustomFaceSendSegment(meme);
    },
    sendMeme: function (meme) {
      if (!this.currentChat) return;
      if (!this.wsConnected) {
        this.toast('当前未连接');
        return;
      }
      var segment = this.buildCustomFaceMessageSegment(meme);
      if (!segment) {
        this.toast('这个表情缺少必要字段，暂时不能发送');
        return;
      }
      this.showMemePicker = false;
      this.memePickerError = '';
      this._pendingMemeSendEcho = this.doSend([segment]) || '';
    },

    // 系统表情（经典 face 段）直发
    classicFaceEmoji: function (id) {
      return qqFaceEmoji(id) || '😀';
    },
    sendFace: function (face) {
      if (!this.currentChat) return;
      if (!this.wsConnected) {
        this.toast('当前未连接');
        return;
      }
      this.showMemePicker = false;
      this.doSend([{ type: 'face', data: { id: face.id } }]);
    },

    uploadImageToPending: function(localPath, owner) {
      var self = this;
      var targetKey = chatKey(owner || this.currentChat);
      loadDrafts(this);
      var append = function(value) {
        if (targetKey === chatKey(self.currentChat)) { self.pendingImages.push(value); saveDraft(self); }
        else { var d = self._qqDrafts[targetKey] || {text:'',images:[]}; self._qqDrafts = Object.assign({},self._qqDrafts); self._qqDrafts[targetKey] = {text:d.text,images:(d.images||[]).concat(value),at:Date.now()}; if(self.$qqDbase)self.$qqDbase.write('qq_mobile_drafts_v1',self._qqDrafts); }
      };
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
            append(base64Url);
            return;
          }
        } catch(e) {}
      }
      append('file://' + path);
    },

    removePendingImage: function(index) {
      this.pendingImages.splice(index, 1);
    },
    recallImageMessage: function(m) {
      if (!this.isOnlyImage(m)) return;
      this.selectedMsg = m;
      this.recallSelectedMessage();
    },
    canRecallMessage: function(msg) {
      return !!(msg && msg.isSelf && msg.msgId && !msg.isRecalled);
    },
    recallSelectedMessage: function() {
      if (!this.currentChat || !this.selectedMsg) return;
      if (!this.canRecallMessage(this.selectedMsg)) {
        this.toast('仅支持撤回自己已发送且已有消息 ID 的消息');
        return;
      }
      if (!this.wsConnected && !this.backgroundMode) {
        this.toast('当前未连接');
        return;
      }

      var msgId = String(this.selectedMsg.msgId || '');
      var payload = {
        action: 'delete_msg',
        params: { message_id: msgId },
        echo: 'delete_' + (++this.echoCounter)
      };
      this.wsSend(payload);
      this.markMessageRecalled(this.currentChat.type, this.currentChat.id, msgId);
      this.toast('已撤回');
      this.selectedMsg = null;
    },

    handleSendClick: function() {
      if (this.pendingImages && this.pendingImages.length > 0) {
        // 如果有选中的图片，直接发送图片（不弹出键盘）
        this.sendWithImages('');
      } else {
        // 否则正常弹出键盘
        this.openInputKB();
      }
    },

    openInputKB: function () {
      if (!this.currentChat) { this.toast('请先选择会话'); return; }

      var self = this;
      self.callKeyboard('', function (val) {
        var text = (val || '').trim();
        if (text.length > 0 || self.pendingImages.length > 0) {
          self.sendWithImages(text);
        }
      });
    },

    sendWithImages: function(text) {
      var msg = text || '';
      if (this.pendingImages && this.pendingImages.length > 0) {
        for (var i = 0; i < this.pendingImages.length; i++) {
          var img = this.pendingImages[i];
          var fileVal = img;
          if (img.indexOf('data:') === 0) {
            fileVal = 'base64://' + img.split(',')[1];
          }
          msg += '[CQ:image,file=' + fileVal + ']';
        }
      }
      if (msg) {
        var echo = this.doSend(msg);
        // 本地失败气泡已保留完整内容并可重试；只有根本没建起消息时才留下待发送图。
        if (echo) this.pendingImages = [];
        return echo;
      }
      return null;
    },

    toggleBackgroundMode: function () {
      var wasBgMode = this.backgroundMode;
      this.backgroundMode = !this.backgroundMode;
      this.saveBackgroundMode();

      if (typeof $falcon !== 'undefined') {
        $falcon.trigger('qqbot_bg_command', {
          action: this.backgroundMode ? 'enable_bg' : 'disable_bg'
        });
      }

      if (this.backgroundMode && !wasBgMode) {
        if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
        // 走调度器后 wsTimer 恒为 null，必须显式摘掉轮询任务，否则后台模式下
        // 还会每 80ms 空跑一次 pollWS。
        if (this._qqSched) this._qqSchedRemove('wsPoll');
        this._wsPollMs = 0;
        this._wsIdleTicks = 0;
        if (this.ws) {
          try { this.ws.close(); } catch(e) {}
          try { this.ws.destroy(); } catch(e) {}
          this.ws = null;
        }
        this._startBgSync();
      } else if (!this.backgroundMode && wasBgMode) {
        this._stopBgSync();
        if (this.wsUrl) {
          var self = this;
          setTimeout(function() { self.connectWS(); }, 300);
        }
      }
    },

    openImageViewer: function (url) {
      if (!url) return;
      // 图片查看器与卡片弹层互斥：先关掉卡片，保证任何时刻 ≤2 个全屏原生层
      this.closeActiveModal();
      this.updateScreenSize();
      this.viewerScale = VIEWER_SCALE_MIN;
      this.viewerImageUrl = url;
      this.viewerVisible = true;
    },

    cleanMediaUrl: function (u) {
      var s = String(u || '');
      s = s.replace(/&amp;/g, '&');
      s = s.replace(/[\r\n]/g, ' ');
      s = s.trim();
      if (!s) return '';
      s = s.replace(/^\s*[`'"]+/, '').replace(/[`'"]+\s*$/, '');
      s = s.trim();
      return s;
    },

    normalizeVideoPath: function (path) {
      var p = this.cleanMediaUrl(path);
      if (!p) return '';
      if (p.indexOf('file://') === 0) p = p.replace(/^file:\/\//, '');
      return p;
    },

    openVideoViewer: function (path) {
      var p = this.normalizeVideoPath(path);
      if (!p) return;
      this._suppressMsgMenuUntil = Date.now() + 500;
      if (typeof $falcon !== 'undefined' && $falcon.navTo) {
        var title = '';
        if (this.currentChat && this.currentChat.name) title = String(this.currentChat.name) + ' 视频';
        $falcon.navTo('falcon://8001687764241341/tools_video', { path: p, title: title });
        return;
      }
      this.toast('不支持播放视频');
    },

    // ---- 视频（2026-09-20 修 C5）----
    // NapCat 的 video 段 url 是**容器内本地路径**（/app/.config/QQ/...），设备访问不到；
    // 控制面新增的 /api/v1/media/instance-file 会把它转发成 https。
    // 首帧封面用设备自带的 ffmpeg 从下载下来的视频里抽（gallery.vue 同款命令）。
    connectionConfigSafe: function () {
      try { return readConnectionConfig(this.$qqDbase) || null; } catch (e) { return null; }
    },

    videoSourceUrl: function (p) {
      if (!p) return '';
      var raw = String(p.src || '');
      if (/^https?:\/\//i.test(raw) || raw.indexOf('file://') === 0) return raw;
      // 容器内路径 → 控制面 instance-file（图片/视频共用 mediaInstanceFileUrl 一份实现）
      var containerPath = String(p.containerPath || raw || '');
      var cfg = this.connectionConfigSafe();
      if (!cfg || !cfg.baseUrl || !cfg.instanceId || !cfg.deviceToken) return '';
      return mediaInstanceFileUrl(cfg.baseUrl, cfg.instanceId, cfg.deviceToken, containerPath);
    },

    _videoKey: function (m, pi) {
      return String(this._imgKey(m, pi)) + ':v';
    },

    // 真机取证（2026-09-20）：QQ 会把视频首帧存成 PNG，
    //   .../nt_data/Video/<YYYY-MM>/Ori/<md5>.mp4  →  .../nt_data/Video/<YYYY-MM>/Thumb/<md5>_0.png
    // 路径推导在 qq-media.js 里（纯函数，有据可查）。封面直接取这张小图，
    // 不用下载整个视频，也不用在笔上跑 ffmpeg。
    videoThumbSourceUrl: function (p) {
      if (!p) return '';
      var thumbPath = videoThumbPathFromOrigin(String(p.containerPath || ''));
      if (thumbPath) {
        var cfg = this.connectionConfigSafe();
        if (cfg && cfg.baseUrl && cfg.instanceId && cfg.deviceToken) {
          return String(cfg.baseUrl).replace(/\/+$/, '') + '/api/v1/media/instance-file'
            + '?instanceId=' + encodeURIComponent(cfg.instanceId)
            + '&path=' + encodeURIComponent(thumbPath)
            + '&access_token=' + encodeURIComponent(cfg.deviceToken);
        }
      }
      var thumb = String((p && p.thumb) || '');
      if (/^https?:\/\//i.test(thumb)) return thumb;
      return '';
    },

    videoLocalPath: function (m, pi) {
      var key = this._videoKey(m, pi);
      return String((this.videoLocal && this.videoLocal[key]) || '');
    },

    videoThumbSrc: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      var local = String((this.videoThumbLocal && this.videoThumbLocal[key]) || '');
      if (local) return 'file://' + local;
      // 没有现成封面就顺手取一张（只取小图，不下载视频）
      this.ensureVideoCover(p, m, pi);
      return '';
    },

    videoCoverHint: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      if (this.videoThumbBusy && this.videoThumbBusy[key]) return '正在取封面…';
      return '';
    },

    ensureVideoCover: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      if (!this.videoThumbBusy) this.videoThumbBusy = {};
      if (this.videoThumbBusy[key]) return;
      if (this.videoThumbLocal && this.videoThumbLocal[key]) return;
      var url = this.videoThumbSourceUrl(p);
      if (!url) return;
      var self = this;
      if (typeof this.$set === 'function') this.$set(this.videoThumbBusy, key, true);
      else this.videoThumbBusy[key] = true;
      var thumbPath = MEDIA_CACHE_DIR + '/' + mediaCacheFileName(key + '_thumb', '.png', '.png');
      this.fetchToFile(url, thumbPath, function (ok) {
        self._setImgState('videoThumbBusy', key, false);
        if (!ok) { self._syncDiag('video_cover_failed', {}); return; }
        self._setImgState('videoThumbLocal', key, thumbPath);
        self._syncDiag('video_cover_ok', {});
      });
    },

    _videoCachePath: function (key) {
      return MEDIA_CACHE_DIR + '/' + mediaCacheFileName(key, '.mp4', '.mp4');
    },

    // 兜底：确实没有 Thumb 小图、但用户点开过视频（本地已有文件）时，用设备自带
    // ffmpeg 抽首帧当封面（与 gallery.vue 同款命令）。
    _extractVideoCover: function (key, videoPath) {
      var self = this;
      var thumbPath = String(videoPath).replace(/\.[A-Za-z0-9]+$/, '') + '.jpg';
      this.execShell('sh -c \'test -s "' + thumbPath + '" || ffmpeg -y -ss 00:00:00 -i "' + videoPath + '" -frames:v 1 -q:v 6 "' + thumbPath + '" >/dev/null 2>&1\'');
      setTimeout(function () {
        var out = String(self._shellExecText('test -s "' + thumbPath + '" && echo yes || echo no') || '').trim();
        if (out === 'yes') self._setImgState('videoThumbLocal', key, thumbPath);
        else self._syncDiag('video_cover_extract_failed', {});
      }, 1500);
    },

    openVideoPart: function (p, m, pi) {
      var key = this._videoKey(m, pi);
      var local = this.videoLocalPath(m, pi);
      if (local) { this.openVideoViewer(local); return; }
      // 已经换到的新地址优先（经控制面转发，不会过期）
      var fresh = String((this.mediaFreshUrl && this.mediaFreshUrl[key]) || '');
      if (fresh) {
        this._suppressMsgMenuUntil = Date.now() + 500;
        this.openVideoViewer(fresh);
        this.refreshVideoUrl(p, m, pi);
        return;
      }
      var url = this.videoSourceUrl(p);
      var self = this;
      // 2026-09-25（主人：「视频和图片都不稳定，经常看不了」）：QQ 直链的 rkey 会过期，
      // 第一次点就用它 → 经常播不出来（第二次才对）。现在对**直链**先用最多 2.5 秒换一次
      // 不过期的地址（get_file 动作链 → 控制面 instance-file 转发）：换到就播新地址，
      // 换不到退回原直链。容器路径本来就不过期，直接播。
      var needsRefresh = !!url && !(p && p.containerPath);
      if (needsRefresh) {
        this.toast('正在取播放地址…');
        this._suppressMsgMenuUntil = Date.now() + 500;
        var settled = false;
        var fallback = setTimeout(function () {
          if (settled) return;
          settled = true;
          self.openVideoViewer(url);
        }, 2500);
        this.refreshMediaUrl(p, 'video', function (freshUrl) {
          if (freshUrl) {
            if (!self.mediaFreshUrl) self.mediaFreshUrl = {};
            if (typeof self.$set === 'function') self.$set(self.mediaFreshUrl, key, freshUrl);
            else self.mediaFreshUrl[key] = freshUrl;
          }
          if (settled) return; // 兜底已经先播了原直链
          settled = true;
          clearTimeout(fallback);
          self.openVideoViewer(freshUrl || url);
        });
        return;
      }
      if (!url) {
        // 一条地址都拼不出来：给出可操作的反馈，并顺手换一次地址（下次点就能用）
        this.toast('这个视频拿不到可播放的地址');
        this.refreshVideoUrl(p, m, pi);
        return;
      }
      // 2026-09-24 主人要求「视频要以秒级速度打开」：**不再先把整包下完再播**。
      // video.vue 的 preparePlaybackPath() 会把非本地路径交给原生 Video.getProxyUrl()
      // 做本地代理，播放器边下边播 —— 20MB 的 mp4 以前要等整包（十几秒甚至几分钟），
      // 现在点开 1 秒级出画面。本地已有缓存时仍优先用本地，避免白耗流量。
      this._suppressMsgMenuUntil = Date.now() + 500;
      this.openVideoViewer(url);
      // 后台再换一次不过期的新地址：这次直链若播不出来/过期，下次点开就用新地址。
      this.refreshVideoUrl(p, m, pi);
    },

    // 视频换新地址（get_file 链）——拿到就记在 mediaFreshUrl[key]，供下一次点开使用
    refreshVideoUrl: function (p, m, pi) {
      var self = this;
      var key = this._videoKey(m, pi);
      if (!p || !p.src && !p.containerPath) return;
      if (this.videoUrlBusy && this.videoUrlBusy[key]) return;
      if (this.mediaFreshUrl && this.mediaFreshUrl[key]) return;
      if (!this.videoUrlBusy) this.videoUrlBusy = {};
      if (typeof this.$set === 'function') this.$set(this.videoUrlBusy, key, true);
      else this.videoUrlBusy[key] = true;
      this.refreshMediaUrl(p, 'video', function (fresh) {
        self._setImgState('videoUrlBusy', key, false);
        if (fresh) {
          if (!self.mediaFreshUrl) self.mediaFreshUrl = {};
          if (typeof self.$set === 'function') self.$set(self.mediaFreshUrl, key, fresh);
          else self.mediaFreshUrl[key] = fresh;
        }
      });
    },

    // 通用「下载到本地文件」，独立于文件下载的界面状态机
    fetchToFile: function (url, savePath, cb) {
      var self = this;
      var done = typeof cb === 'function' ? cb : function () {};
      if (!this.Fetch || typeof this.Fetch.downloadFile !== 'function') { done(false, 'no-fetch'); return; }
      this.ensureDir(MEDIA_CACHE_DIR);
      var handle = null;
      try { handle = this.Fetch.downloadFile(this.normalizeDownloadUrl(url), savePath, { timeout: 300 }); }
      catch (e) { done(false, String((e && e.message) || e)); return; }
      var ticks = 0;
      var pollName = 'fetchFile_' + (this._qqSchedEnsure().seq += 1);
      var stopPoll = function () { self._qqSchedRemove(pollName); };
      this._qqSchedAdd(pollName, 250, function () {
        ticks += 1;
        var finished = false;
        var failed = false;
        try {
          var events = (handle && typeof handle.poll === 'function') ? (handle.poll() || []) : [];
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type === 'done') finished = true;
            else if (ev.type === 'error') failed = true;
          }
          if (!handle) failed = true;
        } catch (e) { failed = true; }
        if (!finished && !failed && ticks < 1200) return;
        stopPoll();
        try { if (handle && typeof handle.destroy === 'function') handle.destroy(); } catch (e) {}
        done(finished && !failed, finished ? '' : 'download-failed');
      });
    },
    
    closeImageViewer: function() {
      this.viewerScale = VIEWER_SCALE_MIN;
      this.viewerVisible = false;
      this.viewerImageUrl = '';
    },
    fmtMessageDate: function(ts) {
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var y = d.getFullYear();
      var m = d.getMonth() + 1;
      var day = d.getDate();
      return y + '/' + (m < 10 ? '0' : '') + m + '/' + (day < 10 ? '0' : '') + day;
    },

    // ========== 新增：获取 @ 对象的昵称 ==========
    getAtName: function(qq) {
      if (!qq) return '用户';
      if (String(qq) === 'all') return '全体成员';
      // 群里优先用群名片/群昵称：只看好友列表时，非好友群成员会退化成裸 QQ 号。
      var memberName = (this.currentChat && this.currentChat.type === 'group') ? this.groupMemberNameOf(this.currentChat.id, qq) : '';
      var name = memberName || this.findFriendName(qq);
      if (name && name !== String(qq)) return name;
      return qq; // 如果找不到昵称，返回 QQ 号兜底
    },

    // ========== 新增：获取被回复消息的真实内容 ==========
    getReplyText: function(p) {
      // 一行摘要 + 超长截断；原文没加载时给说明，不留空白引用框。
      return this.replyTextOf(this.resolveReplyFullText(p));
    },
    // 稳定渲染 key：新消息到达时 displayedMessages 整体后移，索引 key 会让
    // Vue 把所有行当新节点全量重建；按 msgId/localId 复用旧行（与 chaty 一致）
    messageRenderKey: function (m, i) {
      if (m && m.msgId) return 'msg_' + m.msgId;
      if (m && m.localId) return 'local_' + m.localId;
      return 'fallback_' + [m && m.senderId ? m.senderId : 'u', m && m.time ? m.time : 0, i].join('_');
    },
    // getReplyParts / getBodyParts 定义在 qqbotMixin（res/qqbot.js）：
    // 它们只依赖 getMsgParts，放 mixin 里能用真行为单测缓存，也避免同一函数两份实现。

    shouldShowTimeSeparator: function (m, i) {
      if (!m || !m.time) return false;
      if (i <= 0) return true;
      var prev = this.displayedMessages[i - 1];
      if (!prev || !prev.time) return true;
      // 与上一条消息间隔超过 5 分钟才显示时间分隔
      return (Number(m.time) - Number(prev.time)) >= 300;
    },

    isMessageGroupContinuation: function (m, index) {
      if (!m || index <= 0) return false;
      var previous = this.displayedMessages[index - 1];
      if (!previous) return false;
      // 渲染热路径 memo（2026-10-19 卡顿优化）：模板里一行消息要问 5 次
      // 「是否连续消息」（wrapper×2/头像/发送行/气泡各一次），每次都完整跑
      // canGroupMessages → 两遍 getBodyParts 过滤。消息对象稳定，按「上一条
      // 身份 + 双方撤回态」缓存结论即可；撤回态可变所以进 key。
      var key = (previous.isRecalled || previous.recalled ? 2 : 0)
        + (m.isRecalled || m.recalled ? 1 : 0);
      if (m._grpPrev === previous && m._grpKey === key && m._grpVal !== undefined) return m._grpVal;
      var v = this.canGroupMessages(previous, m) === true;
      try { m._grpPrev = previous; m._grpKey = key; m._grpVal = v; } catch (e) {}
      return v;
    },

    canGroupMessages: function (previous, current) {
      if (!previous || !current) return false;
      if (previous.isTip || current.isTip) return false;
      if (previous.isRecalled || current.isRecalled || previous.recalled || current.recalled) return false;
      if (!!previous.isSelf !== !!current.isSelf) return false;
      if (String(previous.senderId || '') !== String(current.senderId || '')) return false;
      if (!previous.senderId || !current.senderId) return false;
      // 与上一条间隔超过 5 分钟（会显示时间分隔条）视为新一组
      if (previous.time && current.time && (Number(current.time) - Number(previous.time)) >= 300) return false;
      var previousParts = this.getBodyParts(previous);
      var currentParts = this.getBodyParts(current);
      if (!Array.isArray(previousParts) || !Array.isArray(currentParts)) return false;
      if (previousParts.length === 0 || currentParts.length === 0) return false;
      // 仅纯文本消息参与分组（图片/语音/文件/转发/视频等不分组）
      for (var i = 0; i < previousParts.length; i++) {
        if (previousParts[i] && previousParts[i].type !== 'text') return false;
      }
      for (var j = 0; j < currentParts.length; j++) {
        if (currentParts[j] && currentParts[j].type !== 'text') return false;
      }
      return true;
    },
    getReplySourceMessages: function () {
      var source = this.messages || [];
      if (this.currentChat) {
        source = this.getMessagesArray(this.currentChat.type, this.currentChat.id) || source;
      }
      return Array.isArray(source) ? source : [];
    },
    findReplyMessageById: function (replyId) {
      var targetId = String(replyId || '');
      if (!targetId) return null;
      var source = this.getReplySourceMessages();
      for (var i = source.length - 1; i >= 0; i--) {
        var item = source[i];
        if (item && String(item.msgId || '') === targetId) return item;
      }
      return null;
    },
    getReplyMessageContent: function (message) {
      if (!message) return '';
      if (message.text) return String(message.text);
      var parts = Array.isArray(message.parts) ? message.parts : [];
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i] || {};
        if (part.type === 'text') out.push(part.text || '');
        else if (part.type === 'at') out.push('@' + (part.name || this.getAtName(part.qq) || part.qq || '用户'));
        else if (part.type === 'image') out.push('[图片]');
        else if (part.type === 'mface') out.push('[表情包]');
        else if (part.type === 'record') out.push('[语音]');
        else if (part.type === 'file') out.push('[文件]');
        else if (part.type === 'forward') out.push('[转发聊天记录]');
        else if (part.type === 'video') out.push('[视频]');
        else if (part.type === 'reply') out.push('[引用消息]');
      }
      var text = out.join('');
      return text || '[多媒体消息]';
    },
    resolveReplyFullText: function (p) {
      if (!p) return '回复消息';
      var original = this.findReplyMessageById(p.id);
      if (original) {
        var sender = original.senderName || original.senderId || '用户';
        return sender + ':\n' + this.getReplyMessageContent(original);
      }
      if (p.text) return String(p.text);
      return '回复消息';
    },
    openReplyPreview: function (p) {
      this.replyPreviewText = this.resolveReplyFullText(p);
      this.replyPreviewVisible = true;
    },
    closeReplyPreview: function () {
      this.replyPreviewVisible = false;
      this.replyPreviewText = '';
    },
    createMfacePart: function (data) {
      var parts = normalizeMessageParts([{ type: 'mface', data: data || {} }], null);
      return parts[0] || { type: 'text', text: '[表情包解析失败]' };
    },

    parseMessageParts: function(message, packet) {
      return normalizeMessageParts(message, packet || null);
    },

    parseTextParts: function(s, packet) {
      return normalizeMessageParts(String(s || ''), packet || null);
    },

    qqParseMessageParts: function (message) {
      return this.parseMessageParts(message);
    },

    // 点气泡=弹操作卡（2026-10-19：真机 longpress 经常不出卡，主人「点击气泡没有弹出卡片」
    // —— 改为点击直接弹，长按保留双通道）。同一张卡再点一下气泡=收起。
    onBubbleTap: function(e, m) {
      if (!m) return;
      if (this.messageContextMenu.visible && this.messageContextMenu.msg === m) {
        this.closeMessageMenu();
        return;
      }
      this.openMessageMenu(e, m);
    },
    openMessageMenu: function(e, m) {
      if (!m) return;
      if (this._suppressMsgMenuUntil && Date.now() < this._suppressMsgMenuUntil) return;
      var x = 280;
      var y = 120;

      // 坐标候选按优先级：Weex click 事件顶层 pageX → e.data.pageX → changedTouches
      // （笔真机触点常挂在 changedTouches 上，见键盘触点池经验）
      if (e && (e.pageX || e.pageY)) {
        x = e.pageX || x;
        y = e.pageY || y;
      } else if (e && e.data) {
        x = e.data.pageX || x;
        y = e.data.pageY || y;
      } else if (e && e.changedTouches && e.changedTouches[0]) {
        x = e.changedTouches[0].pageX || x;
        y = e.changedTouches[0].pageY || y;
      }

      // 避免菜单超出屏幕右侧
      if (x > 450) x = 450;
      // 避免菜单超出屏幕底部
      if (y > 400) y = 400;

      this.messageContextMenu = {
        visible: true,
        msg: m,
        left: x,
        top: y
      };
    },
    closeMessageMenu: function() {
      this.messageContextMenu.visible = false;
      this.messageContextMenu.msg = null;
    },
    doMsgCopy: function() {
      var m = this.messageContextMenu.msg;
      if (m) {
        this.selectedMsg = m;
        this.copyMessage();
        this.toast('已复制文本');
      }
      this.closeMessageMenu();
    },
    doMsgQuote: function() {
      var m = this.messageContextMenu.msg;
      if (m) {
        this.selectedMsg = m;
        this.quoteMessage();
      }
      this.closeMessageMenu();
    },
    doMsgAt: function() {
      var m = this.messageContextMenu.msg;
      if (m && !m.isSelf) {
        this.selectedMsg = m;
        this.atUser();
      }
      this.closeMessageMenu();
    },
    doMsgRecall: function() {
      var m = this.messageContextMenu.msg;
      if (m) {
        this.selectedMsg = m;
        this.recallSelectedMessage();
      }
      this.closeMessageMenu();
    },
    // 长按任务栏里的「展开全文/收起」：作用于当前消息里第一个可折叠的文本段
    doMsgToggleExpand: function() {
      var m = this.messageContextMenu.msg;
      var idx = this.contextCollapsiblePartIndex;
      if (m && idx >= 0) {
        var parts = this.getBodyParts(m);
        this.toggleTextExpand(parts[idx], m, idx);
      }
      this.closeMessageMenu();
    },
  }
};
