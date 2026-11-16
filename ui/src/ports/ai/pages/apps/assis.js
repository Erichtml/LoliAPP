
import { openHostGallery, openHostTool, copyHostText } from '../../res/loli-host.js';
import { setTimeout, setInterval, clearTimeout, clearInterval } from '../../res/runtime-timers.js';
import { openKeyboard, API_BASE_URL, wrapSugarFetch } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { aiAssisMixin, aiAssisEditMessage, aiAssisDeleteMessage, aiAssisSetThinkingEnabled, aiAssisSetThinkingLevel, aiAssisSetReasoningDisplayEnabled, aiAssisSetRetention, aiAssisSetToolMaxRounds, aiAssisSetMcd, aiAssisCreateChatWithMessages, aiAssisGetState, aiAssisGetRev, aiAssisGetChatRun, aiAssisPeekChatRun } from '../../res/other.js';

// 拍照编辑器（v2.0.51）：与 tools/gallery.vue 编辑器同款几何/命令形状
// 顶栏 36 + 工具栏 56，舞台=屏高-92；工作副本 /tmp（退出即清）
const ED_RAIL_W = 88;
const EDIT_TMP_PREFIX = '/tmp/loliapp_ge_';
const CROP_MIN_PX = 32;
const CROP_MIN_SRC = 8;

export default {
  mixins: [aiAssisMixin],
  onShow: function() {
    markDesktopActivity(this, 'apps_assis');
    this.consumeLaunchChatRequest();
    // 回到前台先对一次引擎状态：息屏/切后台期间通知链可能丢更新，
    // 页面会停在旧的 isLoading / 旧消息上（真机表现就是整页"卡住"）。
    if (this.bridge) this.pullAiAssisState();
    this.updateEditScreenSize();
    // 相机回传未在窗口期内到达（没拍就退出）：撤掉悬挂的 tools_camera handler，
    // 防止下次正常用相机拍照时误触发编辑器
    var self = this;
    setTimeout(function() {
      if (self._cameraHandler) {
        try { if (typeof $falcon !== 'undefined' && $falcon.off) $falcon.off('tools_camera', self._cameraHandler); } catch (e) {}
        self._cameraHandler = null;
      }
    }, 1500);
  },
  onHide: function() {
    clearDesktopActivity(this, 'apps_assis');
  },
  onUnload: function() {
    clearDesktopActivity(this, 'apps_assis');
    // 编辑器开着直接退页：清 /tmp 工作副本 + 撤相机 handler
    if (this.editImg || (this.editHistory && this.editHistory.length)) {
      this.cleanupEditTemp();
    }
    if (this._cameraHandler) {
      try { if (typeof $falcon !== 'undefined' && $falcon.off) $falcon.off('tools_camera', this._cameraHandler); } catch (e) {}
      this._cameraHandler = null;
    }
  },
  data: function() {
    return {
      storageKey: 'ai_assis_history',
      loginSessionKey: 'sys_login_session',
      fixedApiBase: 'https://ai.loliyc.com/v1',
      fixedSearchApiBase: 'https://api.loliyc.com',
      flashModel: 'qwen3.8-flash',
      bridge: null,
      Fetch: null,
      Dbase: null,
      shell: null,

      inputText: '',
      pendingImages: [],
      isLoading: false,
      _galleryHandler: null,
      _lastGalleryClick: 0,
      _cameraHandler: null,
      _lastCamClick: 0,

      // ===== 拍照编辑器（v2.0.51）：拍照→框选/旋转→上传 =====
      editImg: null,        // {path, name}：相机回传的照片
      editMode: 'view',     // view | crop
      editWorkPath: '',     // 当前工作副本（editHistory 栈顶 path）
      editWorkExt: '.jpg',
      editSeq: 0,
      editHistory: [],      // [{path,w,h}]，栈顶=当前画面；>1 即有修改
      editImgW: 0,
      editImgH: 0,
      editBusy: false,
      editScreenW: 960,
      editScreenH: 266,
      cropL: 0, cropT: 0, cropR: 0, cropB: 0, // 裁剪框（舞台显示 px）
      cropAspect: 0,        // 0=自由；>0=宽/高
      cropAspectOptions: [
        { k: '自由', v: 0 },
        { k: '1:1', v: 1 },
        { k: '4:3', v: 4 / 3 },
        { k: '16:9', v: 16 / 9 },
        { k: '9:16', v: 9 / 16 },
      ],
      saveTimer: null,
      messages: [],
      chatList: [],
      messageStore: {},
      currentChatId: '',
      chatCounter: 0,
      totalRetention: -1,
      cotRetention: -1,
      toolMaxRounds: 12,
      thinkingEnabled: false,
      thinkingLevel: 'off',
      webSearchEnabled: false,
      inputBarCollapsed: false,
      presets: [],
      currentPresetName: '',
      apiBase: 'https://ai.loliyc.com/v1',
      apiKey: '',
      streamAssistantIndex: null,
      streamBuffer: '',
      streamStatus: 0,
      aiBoundState: null,
      historyExpanded: false,
      opsExpanded: false,
      // 渲染窗口：长会话只渲染最后 40 条，点「显示更早」逐步加宽
      renderExtra: 0,
      // 自动跟随底部：流式期间引擎每次动消息都拉状态，此标记决定要不要跟着滚
      // （跳旧锚点/看更早=关；发消息/重试/置底=开）
      followBottom: true,
      editingIndex: null,
      selectedMsgIndex: null,
      pendingOpenChatId: '',
      showSettings: false,
      reasoningDisplayEnabled: true,
      mcdEnabled: false,
      mcdToken: '',
      reasoningSummaryNowSec: Math.floor(Date.now() / 1000),
      reasoningSummaryTimer: null,

      showSearchPanel: false,
      searchQuery: '',
      searchResults: [],
      searchLoading: false,
      searchError: ''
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
      if (this.pendingImages && this.pendingImages.length > 0) {
        return 'qwen-vl-plus';
      }
      return 'deepseek-thinking';
    },
    thinkingLevelText: function() {
      return { off: '关', low: '低', medium: '中', high: '高' }[this.thinkingLevel] || '关';
    },
    mcdTokenMasked: function() {
      var t = String(this.mcdToken || '').trim();
      if (!t) return '未设置';
      if (t.length <= 8) return '****';
      return t.slice(0, 4) + '****' + t.slice(-4);
    },
    streamHasContent: function() {
      if (!this.isLoading) return false;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        var m = this.messages[i];
        if (!m || m.role !== 'assistant') continue;
        return !!((m.content && m.content.length > 0) || (m.reasoning && m.reasoning.length > 0));
      }
      return false;
    },
    // ===== 渲染窗口：Weex 无虚拟列表，几百条消息全铺=每次整页渲染上百 ms =====
    visibleStart: function() {
      var len = (this.messages || []).length;
      var start = len - 40 - this.renderExtra;
      return start > 0 ? start : 0;
    },
    visibleMessages: function() {
      // aiAssisRev 防御性依赖：引擎流式 flush 是对消息对象的就地变更（msg.content +=），
      // 渲染刷新依赖该对象恰好被响应式系统观察过；新键会话数组、换数组等边缘时序下
      // 观察可能漏网，就地变更不触发重渲染，表现为「新内容卡住不显示」。把本 computed
      // 与 rev 绑死——每次 flush 必失效一次，模板重读 content 即得新值，显示不再赌观察时序。
      if (this.aiAssisRev < 0) return [];
      return (this.messages || []).slice(this.visibleStart);
    },
    loadEarlierCount: function() {
      return this.visibleStart > 40 ? 40 : this.visibleStart;
    },
    navItems: function() {
      var msgs = this.messages || [];
      var cap = 60;
      var start = msgs.length > cap ? msgs.length - cap : 0;
      var arr = [];
      // 工具结果已不渲染成节点，锚点里再列它=点了跳到隐形位置，跳过
      for (var i = start; i < msgs.length; i++) {
        if (msgs[i] && msgs[i].role === 'tool') continue;
        arr.push({ msg: msgs[i], absIdx: i });
      }
      return arr;
    },

    // ===== 拍照编辑器几何（v2.0.51）=====
    canUndo: function() {
      return this.editHistory.length > 1;
    },
    edStageW: function() {
      return Math.max(this.editScreenW - ED_RAIL_W * 2, 200);
    },
    edStageH: function() {
      return Math.max(this.editScreenH, 120);
    },
    edStageStyle: function() {
      return {
        left: ED_RAIL_W + 'px',
        top: '0px',
        width: this.edStageW + 'px',
        height: this.edStageH + 'px',
      };
    },
    // contain-fit 内容盒：显示 px 与源像素同比例（均匀缩放），裁剪坐标换算靠它
    edContentBox: function() {
      var W = Number(this.editImgW) || 0;
      var H = Number(this.editImgH) || 0;
      var sw = this.edStageW;
      var sh = this.edStageH;
      if (W <= 0 || H <= 0) return { l: 0, t: 0, w: 0, h: 0 };
      var k = Math.min(sw / W, sh / H);
      var w = Math.max(Math.round(W * k), 1);
      var h = Math.max(Math.round(H * k), 1);
      return { l: Math.round((sw - w) / 2), t: Math.round((sh - h) / 2), w: w, h: h };
    },
    edImageStyle: function() {
      var b = this.edContentBox;
      return { left: b.l + 'px', top: b.t + 'px', width: b.w + 'px', height: b.h + 'px' };
    },
    edMaskTopStyle: function() {
      return { left: '0px', top: '0px', width: this.edStageW + 'px', height: Math.max(this.cropT, 0) + 'px' };
    },
    edMaskBottomStyle: function() {
      return { left: '0px', top: this.cropB + 'px', width: this.edStageW + 'px', height: Math.max(this.edStageH - this.cropB, 0) + 'px' };
    },
    edMaskLeftStyle: function() {
      return { left: '0px', top: this.cropT + 'px', width: Math.max(this.cropL, 0) + 'px', height: Math.max(this.cropB - this.cropT, 0) + 'px' };
    },
    edMaskRightStyle: function() {
      return { left: this.cropR + 'px', top: this.cropT + 'px', width: Math.max(this.edStageW - this.cropR, 0) + 'px', height: Math.max(this.cropB - this.cropT, 0) + 'px' };
    },
    cropRectStyle: function() {
      return {
        left: this.cropL + 'px', top: this.cropT + 'px',
        width: Math.max(this.cropR - this.cropL, 0) + 'px',
        height: Math.max(this.cropB - this.cropT, 0) + 'px',
      };
    },
    edGridV1Style: function() {
      return { left: Math.round((this.cropR - this.cropL) / 3) + 'px' };
    },
    edGridV2Style: function() {
      return { left: Math.round(((this.cropR - this.cropL) * 2) / 3) + 'px' };
    },
    edGridH1Style: function() {
      return { top: Math.round((this.cropB - this.cropT) / 3) + 'px' };
    },
    edGridH2Style: function() {
      return { top: Math.round(((this.cropB - this.cropT) * 2) / 3) + 'px' };
    },
  },

  mounted: function() {
    var self = this;
    this.reasoningSummaryTimer = setInterval(function() {
      // 只有生成中的 Thinking 计时行需要秒跳；空闲时写这个响应式字段
      // = 每秒一次整页重渲染（页面开着就永久心跳），必须拦掉
      if (!self.isLoading) return;
      self.reasoningSummaryNowSec = Math.floor(Date.now() / 1000);
    }, 1000);
    // 流式看门狗：更新链（flush→_aiTouch→notify→subscriber→pull）任何一环
    // 断掉，页面就永远停在旧状态——真机表现为新内容卡住、滚动也不再跟随。
    // 1.2s 无拉取即强制补拉（直接重读引擎状态，链路自愈）；顺带补一发
    // scrollToBottom（scrollToElement 在布局未稳时会静默失败，稳态重试兜底）。
    // 看门狗第一优先追平引擎 rev：通知链丢更新时（后台冻结/页面休眠恢复），
    // isLoading 可能停在 true（转圈不收）或消息停在旧快照——两者都表现为"卡住"。
    this.assisStreamWatchdog = setInterval(function() {
      var rev = -1;
      var pulled = false;
      try { rev = aiAssisGetRev(); } catch (e0) {}
      // 锚点用 aiAssisRev：每次 pull 都会刷新它（通知链正常时看门狗零重复拉取）
      if (rev !== self.aiAssisRev) {
        pulled = true;
        try { self.pullAiAssisState(); } catch (e1) {}
      } else if (self.isLoading && Date.now() - (self._lastAssisPullAt || 0) > 1200) {
        pulled = true;
        try { self.pullAiAssisState(); } catch (e2) {}
      }
      // 空闲且 rev 未变时保持零成本（旧行为）；追平/补拉后按需补滚
      if (self.followBottom && (self.isLoading || pulled)) {
        try { self.scrollToBottom(); } catch (e3) {}
      }
    }, 500);
    setTimeout(function() { self.initBridge(); }, 600);
  },
  beforeDestroy: function() {
    clearDesktopActivity(this, 'apps_assis');
    if (this.reasoningSummaryTimer) {
      clearInterval(this.reasoningSummaryTimer);
      this.reasoningSummaryTimer = null;
    }
    if (this.assisStreamWatchdog) {
      clearInterval(this.assisStreamWatchdog);
      this.assisStreamWatchdog = null;
    }
    if (this.aiAssisPullTimer) {
      clearTimeout(this.aiAssisPullTimer);
      this.aiAssisPullTimer = null;
    }
  },

  methods: {
    getShortReasoning: function(reasoning) {
      if (!reasoning) return '';
      var text = String(reasoning).trim();
      if (!text) return '';
      var lines = text.split(/\n+/);
      var lastLine = '';
      for (var i = lines.length - 1; i >= 0; i--) {
        if (lines[i].trim()) {
          lastLine = lines[i].trim();
          break;
        }
      }
      if (!lastLine) return '';
      // 提取第一句
      var punctuationIndex = -1;
      var punctuations = ['。', '！', '？', '.', '!', '?'];
      for (var j = 0; j < lastLine.length; j++) {
        if (punctuations.indexOf(lastLine[j]) !== -1) {
          punctuationIndex = j;
          break;
        }
      }
      if (punctuationIndex !== -1) {
        return lastLine.substring(0, punctuationIndex + 1).trim();
      }
      return lastLine;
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
    getReasoningSummary: function(msg, index) {
      if (!msg || !msg.reasoning) return '';
      // 轻量 run 读取（旧版这里每条消息每次渲染做一次 JSON 深拷贝）+ token 估算按消息记忆
      var run = aiAssisPeekChatRun(this.currentChatId);
      var isStreamingCurrent = !!(run && run.running && index === this.messages.length - 1);
      var startAt = Number(msg._thinkingStartedAt || (isStreamingCurrent ? run.startedAt : 0) || 0);
      var endAt = Number(msg._thinkingEndedAt || 0);
      if (!endAt && isStreamingCurrent) endAt = this.reasoningSummaryNowSec;
      if (!endAt && startAt) endAt = startAt;
      var durationSec = startAt && endAt ? Math.max(0, endAt - startAt) : 0;
      var tok;
      if (msg.__rsnTokRef === msg.reasoning) {
        tok = msg.__rsnTok;
      } else {
        tok = this.estimateReasoningTokens(msg.reasoning);
        msg.__rsnTokRef = msg.reasoning;
        msg.__rsnTok = tok;
      }
      return 'Thinking · ' + this.formatThinkingDuration(durationSec) + ' · ' + this.formatThinkingTokens(tok);
    },

    // 思考摘要按消息记忆：整页每次重渲染都要 split 全文长思维链，这里只算一次
    getShortReasoningOf: function(msg) {
      if (!msg || !msg.reasoning) return '';
      if (msg.__shortRsnRef === msg.reasoning) return msg.__shortRsn || '';
      var v = this.getShortReasoning(msg.reasoning);
      msg.__shortRsnRef = msg.reasoning;
      msg.__shortRsn = v;
      return v;
    },

    // ========== 初始化 ==========
    initBridge: function() {
      try {
        var M = null;
        try { M = globalThis.__frameLabAI; } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var actualM = M.default ? M.default : M;
          this.bridge = actualM;
          if (actualM.Fetch || M.Fetch) {
            // ★ 砂糖会员（2.0.90）：搜题接口 /search/web 在 api.loliyc.com Max 门禁内
            this.Fetch = wrapSugarFetch(actualM.Fetch || M.Fetch);
          }
          if (actualM.Datas || M.Datas) { this.Dbase = actualM.Datas || M.Datas; }
          else if (actualM.Dbase || M.Dbase) { this.Dbase = actualM.Dbase || M.Dbase; }
          if (actualM.Shell || M.Shell) { this.shell = actualM.Shell || M.Shell; }
        }
      } catch (e) {}
      this.loadUiState();
      this.initAiAssis(M); // 内部 pull 一次（同时把 aiAssisRev 追平引擎）
      this.consumeLaunchChatRequest();
    },

    readLaunchChatId: function() {
      var candidates = [];
      if (this.$page && this.$page.options) candidates.push(this.$page.options);
      if (this.$page && this.$page.loadOptions) candidates.push(this.$page.loadOptions);
      if (this.$page && this.$page.newOptions) candidates.push(this.$page.newOptions);
      if (this.$route && this.$route.query) candidates.push(this.$route.query);
      if (typeof $falcon !== 'undefined' && $falcon.$app && $falcon.$app.launchOptions) candidates.push($falcon.$app.launchOptions);
      for (var i = 0; i < candidates.length; i++) {
        var opt = candidates[i] || {};
        var raw = opt.chatId || opt.aiChatId || opt.cid;
        if (raw !== undefined && raw !== null && String(raw).trim()) {
          return String(raw).trim();
        }
      }
      return '';
    },

    consumeLaunchChatRequest: function() {
      var chatId = this.readLaunchChatId();
      if (!chatId) return;
      this.pendingOpenChatId = chatId;
      this.tryOpenPendingChat();
    },

    tryOpenPendingChat: function() {
      var chatId = String(this.pendingOpenChatId || '');
      if (!chatId) return false;
      this.pendingOpenChatId = ''; // 防止无限循环
      if (!this.messageStore || !this.chatList) return false;
      if (!this.hasChatRecord(chatId) && !this.messageStore[chatId]) return false;
      if (String(this.currentChatId) !== chatId) {
        this.aiSwitchChat(chatId);
      } else {
        this.pullAiAssisState();
      }
      this.selectedMsgIndex = null;
      this.historyExpanded = false;
      this.opsExpanded = false;
      this.followBottom = true;
      this.$nextTick(this.scrollToBottom);
      return true;
    },

    pullAiAssisState: function() {
      this._lastAssisPullAt = Date.now();
      var s = aiAssisGetState();
      if (!s || typeof s !== 'object') return;
      this.aiAssisRev = aiAssisGetRev();
      var prevCount = this.messages ? this.messages.length : 0;

      if (this.aiBoundState !== s) {
        this.aiBoundState = s;
      }

      if (this.chatList !== s.chatList) this.chatList = Array.isArray(s.chatList) ? s.chatList : [];
      if (this.messageStore !== s.messageStore) this.messageStore = s.messageStore && typeof s.messageStore === 'object' ? s.messageStore : {};

      var nextChatId = String(s.currentChatId || '');
      this.currentChatId = nextChatId;
      this.chatCounter = typeof s.chatCounter === 'number' ? s.chatCounter : 0;
      this.totalRetention = typeof s.totalRetention === 'number' ? s.totalRetention : -1;
      this.cotRetention = typeof s.cotRetention === 'number' ? s.cotRetention : -1;
      this.toolMaxRounds = typeof s.toolMaxRounds === 'number' && s.toolMaxRounds >= 1 ? s.toolMaxRounds : 12;
      this.thinkingEnabled = !!s.thinkingEnabled;
      this.webSearchEnabled = !!s.webSearchEnabled;
      this.thinkingLevel = (typeof s.thinkingLevel === 'string' && ['off', 'low', 'medium', 'high'].indexOf(s.thinkingLevel) >= 0)
        ? s.thinkingLevel
        : (s.thinkingEnabled ? 'medium' : 'off');
      this.reasoningDisplayEnabled = s.reasoningDisplayEnabled !== false;
      this.mcdEnabled = !!s.mcdEnabled;
      this.mcdToken = typeof s.mcdToken === 'string' ? s.mcdToken : '';
      if (this.presets !== s.presets) this.presets = Array.isArray(s.presets) ? s.presets : [];
      this.currentPresetName = typeof s.currentPresetName === 'string' ? s.currentPresetName : '';

      var nextMessages = nextChatId && this.messageStore[nextChatId] ? this.messageStore[nextChatId] : [];
      if (this.messages !== nextMessages) this.messages = nextMessages;

      var run = aiAssisGetChatRun(nextChatId);
      this.isLoading = !!(run && run.running);
      this.streamAssistantIndex = null;
      this.streamBuffer = '';
      this.streamStatus = 0;

      // 自动跟随底部：流式/工具轮落消息时跟着滚（旧版只在发送瞬间滚一次，
      // 生成过程长出来的一段永远在视口外）。用户跳去旧锚点即停跟随。
      var nextCount = this.messages ? this.messages.length : 0;
      if (this.followBottom && (this.isLoading || nextCount !== prevCount)) {
        this.scrollToBottom();
      }

      this.tryOpenPendingChat();
    },

    toggleThinking: function() {
      // 思考开关 → 循环切换思考强度：关 → 低 → 中 → 高 → 关
      if (this.isLoading) return;
      var order = ['off', 'low', 'medium', 'high'];
      var idx = order.indexOf(this.thinkingLevel);
      if (idx < 0) idx = 0;
      var next = order[(idx + 1) % order.length];
      aiAssisSetThinkingLevel(next);
      this.pullAiAssisState();
    },
    collapseInputBar: function() {
      this.inputBarCollapsed = true;
      this.saveUiState();
    },
    expandInputBar: function() {
      this.inputBarCollapsed = false;
      this.saveUiState();
    },
    saveUiState: function() {
      if (!this.Dbase) return;
      try { this.Dbase.write('ai_assis_ui', { inputBarCollapsed: !!this.inputBarCollapsed }); } catch (e) {}
    },
    loadUiState: function() {
      if (!this.Dbase) return;
      try {
        var s = this.Dbase.read('ai_assis_ui');
        if (s && typeof s === 'object') this.inputBarCollapsed = !!s.inputBarCollapsed;
      } catch (e) {}
    },
    toggleReasoningDisplay: function() {
      aiAssisSetReasoningDisplayEnabled(!this.reasoningDisplayEnabled);
      this.pullAiAssisState();
    },
    toggleMcd: function() {
      aiAssisSetMcd(!this.mcdEnabled, this.mcdToken);
      this.pullAiAssisState();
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
      } else if (mode === 'toolRounds') {
        initText = String(self.toolMaxRounds);
      } else if (mode === 'mcdToken') {
        initText = self.mcdToken;
      } else {
        mode = 'input';
        initText = self.inputText;
      }

      var input = await openKeyboard(initText);
      if (input === null) return;

      if (mode === 'edit') {
        self.applyEdit(input);
      } else if (mode === 'totalRetention') {
        var val = parseInt(input.trim());
        if (!isNaN(val)) {
          aiAssisSetRetention(val, self.cotRetention);
          self.pullAiAssisState();
        }
      } else if (mode === 'cotRetention') {
        var val2 = parseInt(input.trim());
        if (!isNaN(val2)) {
          aiAssisSetRetention(self.totalRetention, val2);
          self.pullAiAssisState();
        }
      } else if (mode === 'toolRounds') {
        var val3 = parseInt(input.trim());
        if (!isNaN(val3)) {
          aiAssisSetToolMaxRounds(val3);
          self.pullAiAssisState();
        }
      } else if (mode === 'mcdToken') {
        var tok = String(input || '').trim();
        aiAssisSetMcd(self.mcdEnabled, tok);
        self.pullAiAssisState();
      } else {
        self.inputText = input;
      }
    },

    openGallery: async function() {
      if (this.isLoading && this.editingIndex === null) return;
      const path = await openHostGallery(); if (path) this.uploadImageToPending(path);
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

    // ===== 拍照链路（v2.0.51）：相机 camReq 即拍即回 → 框选/旋转 → 上传 =====
    openCamera: async function() {
      if (this.isLoading && this.editingIndex === null) return;
      const path = await openHostTool('camera'); if (path) this.openPhotoEditor(path);
    },

    edToast: function(msg) {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.toast) { $falcon.toast(msg); return; }
      } catch (e0) {}
      try {
        var m = weex.requireModule('modal');
        if (m && m.toast) m.toast({ message: msg, duration: 1.5 });
      } catch (e1) {}
    },

    edExecCmd: function(cmd) {
      var self = this;
      if (!this.shell || !this.shell.exec) return Promise.reject(new Error('Shell not ready'));
      var res = this.shell.exec(cmd);
      if (res && typeof res.then === 'function') {
        return res.then(function(r) { return self.edNormOut(r); });
      }
      return Promise.resolve(this.edNormOut(res));
    },

    edNormOut: function(res) {
      if (res == null) return '';
      if (typeof res === 'object' && typeof res.output === 'string') return res.output;
      return String(res);
    },

    updateEditScreenSize: function() {
      try {
        if (this.shell && this.shell.getScreenSize) {
          var size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            var w = Number(size.width) || 0;
            var h = Number(size.height) || 0;
            var r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) { var t = w; w = h; h = t; }
            this.editScreenW = Math.max(w, h) || 960;
            this.editScreenH = Math.min(w, h) || 266;
            return;
          }
        }
      } catch (e) {}
      this.editScreenW = 960;
      this.editScreenH = 266;
    },

    openPhotoEditor: function(photoPath) {
      var self = this;
      var path = String(photoPath || '').replace(/^file:\/\//, '');
      if (!path) return;
      if (!this.shell || !this.shell.exec) { this.edToast('编辑功能不可用'); return; }
      var name = path.split('/').pop() || 'photo.jpg';
      var lower = name.toLowerCase();
      this.updateEditScreenSize();
      this.editImg = { path: path, name: name };
      this.editMode = 'view';
      this.editWorkPath = '';
      this.editSeq = 0;
      this.editHistory = [];
      this.editImgW = 0;
      this.editImgH = 0;
      this._edTouches = {};
      this._cropDrag = null;
      this.editBusy = true;
      this.edExecCmd('rm -f ' + EDIT_TMP_PREFIX + '*').then(function() {
        // 撤销栈首=原片本体（jpg/png 不拷贝，操作只写新临时副本，原片绝不改）
        if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png')) {
          return Promise.resolve({ first: path, ext: lower.endsWith('.png') ? '.png' : '.jpg' });
        }
        // gif/bmp/webp：打开即转码 jpg，后续统一管线
        var first = EDIT_TMP_PREFIX + '0.jpg';
        return self.edExecCmd('sh -c \'ffmpeg -y -i "' + path + '" -q:v 2 "' + first + '" >/dev/null 2>&1\'').then(function() {
          return { first: first, ext: '.jpg' };
        });
      }).then(function(st) {
        return self.edExecCmd('sh -c \'test -s "' + st.first + '" && echo 1 || echo 0\'').then(function(ok) {
          return { st: st, ok: String(ok).trim() === '1' };
        });
      }).then(function(r) {
        if (!r.ok) { self.edToast('无法读取照片'); self.editImg = null; return null; }
        return self.probeEditDims(r.st.first).then(function(dims) {
          if (!dims) { self.edToast('无法解析照片'); self.editImg = null; return null; }
          self.editWorkExt = r.st.ext;
          self.editHistory = [{ path: r.st.first, w: dims.w, h: dims.h }];
          self.editImgW = dims.w;
          self.editImgH = dims.h;
          self.editWorkPath = r.st.first;
          self.editSeq = 1;
        });
      }).catch(function() {
        self.edToast('打开编辑失败');
        self.editImg = null;
      }).then(function() {
        self.editBusy = false;
      });
    },

    edNowPath: function() {
      var h = this.editHistory;
      return h.length ? h[h.length - 1] : null;
    },

    probeEditDims: function(path) {
      return this.edExecCmd('sh -c \'ffmpeg -i "' + path + '" 2>&1 | sed -n "s/.*Video:.* \\([0-9]\\{1,5\\}\\)x\\([0-9]\\{1,5\\}\\).*/\\1 \\2/p" | head -n 1\'').then(function(raw) {
        var m = String(raw || '').trim().match(/^([0-9]+) ([0-9]+)$/);
        if (!m) return null;
        var w = parseInt(m[1], 10);
        var h = parseInt(m[2], 10);
        return (w > 0 && h > 0) ? { w: w, h: h } : null;
      }).catch(function() { return null; });
    },

    // 通用一步操作：cur --vf--> 新临时副本，成功入撤销栈并切显示
    runEditOp: function(vf, nextW, nextH) {
      var self = this;
      var cur = this.edNowPath();
      if (!cur || this.editBusy || !this.editImg) return Promise.resolve(false);
      this.editBusy = true;
      var out = EDIT_TMP_PREFIX + (this.editSeq++) + this.editWorkExt;
      var q = this.editWorkExt === '.jpg' ? ' -q:v 2' : '';
      return this.edExecCmd('sh -c \'ffmpeg -y -i "' + cur.path + '" -vf "' + vf + '"' + q + ' "' + out + '" >/dev/null 2>&1\'').then(function() {
        return self.edExecCmd('sh -c \'test -s "' + out + '" && echo 1 || echo 0\'');
      }).then(function(ok) {
        if (String(ok).trim() !== '1') { self.edToast('操作失败'); return false; }
        self.editHistory.push({ path: out, w: nextW, h: nextH });
        self.editImgW = nextW;
        self.editImgH = nextH;
        self.editWorkPath = out;
        return true;
      }).catch(function() {
        self.edToast('操作失败');
        return false;
      }).then(function(done) {
        self.editBusy = false;
        return done;
      });
    },

    rotateEdit: function(dir) {
      if (!this.editImg || this.editBusy) return;
      var cur = this.edNowPath();
      if (!cur) return;
      // transpose=1 顺时针 90°，transpose=2 逆时针 90°；旋转后宽高互换
      this.runEditOp(dir < 0 ? 'transpose=2' : 'transpose=1', cur.h, cur.w);
    },

    mirrorEdit: function() {
      if (!this.editImg || this.editBusy) return;
      var cur = this.edNowPath();
      if (!cur) return;
      this.runEditOp('hflip', cur.w, cur.h);
    },

    undoEdit: function() {
      if (this.editHistory.length <= 1 || this.editBusy) return;
      this.editHistory.pop();
      var cur = this.edNowPath();
      this.editImgW = cur.w;
      this.editImgH = cur.h;
      this.editWorkPath = cur.path;
    },

    enterCropMode: function() {
      if (!this.editImg || this.editBusy || this.editMode === 'crop') return;
      var b = this.edContentBox;
      if (b.w <= 0) return;
      this.editMode = 'crop';
      this.cropAspect = 0;
      this.cropL = b.l;
      this.cropT = b.t;
      this.cropR = b.l + b.w;
      this.cropB = b.t + b.h;
      this._cropDrag = null;
    },

    cancelCrop: function() {
      if (this.editBusy) return;
      this.editMode = 'view';
      this._cropDrag = null;
    },

    // 换比例：以当前选框中心为心，最大内接于内容盒
    setCropAspect: function(v) {
      if (this.editBusy) return;
      this.cropAspect = v;
      if (!v) return;
      var b = this.edContentBox;
      if (b.w <= 0) return;
      var cx = (this.cropL + this.cropR) / 2;
      var cy = (this.cropT + this.cropB) / 2;
      var w = Math.min(b.w, b.h * v);
      var h = w / v;
      var l = Math.max(b.l, Math.min(cx - w / 2, b.l + b.w - w));
      var t = Math.max(b.t, Math.min(cy - h / 2, b.t + b.h - h));
      this.cropL = Math.round(l);
      this.cropT = Math.round(t);
      this.cropR = Math.round(l + w);
      this.cropB = Math.round(t + h);
    },

    resetCropRect: function() {
      if (this.editBusy) return;
      this.cropAspect = 0;
      var b = this.edContentBox;
      this.cropL = b.l;
      this.cropT = b.t;
      this.cropR = b.l + b.w;
      this.cropB = b.t + b.h;
      this._cropDrag = null;
    },

    // 角点拖拽：各边钳制在内容盒内、保最小尺寸；定比例时宽优先、锚定对边
    dragCropCorner: function(k, px, py) {
      var b = this.edContentBox;
      var a = Number(this.cropAspect) || 0;
      var maxR = b.l + b.w;
      var maxB = b.t + b.h;
      var L = this.cropL, T = this.cropT, R = this.cropR, B = this.cropB;
      if (k.indexOf('l') >= 0) L = Math.max(b.l, Math.min(px, R - CROP_MIN_PX));
      if (k.indexOf('r') >= 0) R = Math.max(L + CROP_MIN_PX, Math.min(px, maxR));
      if (k.indexOf('t') >= 0) T = Math.max(b.t, Math.min(py, B - CROP_MIN_PX));
      if (k.indexOf('b') >= 0) B = Math.max(T + CROP_MIN_PX, Math.min(py, maxB));
      if (a > 0) {
        var w = R - L;
        var h = w / a;
        if (h > b.h) { h = b.h; w = h * a; }
        if (k.indexOf('t') >= 0) T = B - h; else B = T + h;
        if (k.indexOf('l') >= 0) L = R - w; else R = L + w;
        if (L < b.l) { L = b.l; R = L + w; }
        if (T < b.t) { T = b.t; B = T + h; }
        if (R > maxR) { R = maxR; L = R - w; }
        if (B > maxB) { B = maxB; T = B - h; }
      }
      this.cropL = Math.round(L);
      this.cropT = Math.round(T);
      this.cropR = Math.round(R);
      this.cropB = Math.round(B);
    },

    // 触点池：真机铁证形态（changedTouches 挂 event 本体，e.touches 常 undefined）
    edReadTouchPoint: function(t) {
      var x = Number(t.pageX !== undefined ? t.pageX : (t.screenX !== undefined ? t.screenX : (t.clientX !== undefined ? t.clientX : t.x)));
      var y = Number(t.pageY !== undefined ? t.pageY : (t.screenY !== undefined ? t.screenY : (t.clientY !== undefined ? t.clientY : t.y)));
      return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    },

    edEventList: function(event, preferChanged) {
      var src = event || {};
      var primary = preferChanged ? 'changedTouches' : 'touches';
      var secondary = preferChanged ? 'touches' : 'changedTouches';
      var sources = [src, src.data, src.detail, src.detail && src.detail.data];
      for (var i = 0; i < sources.length; i++) {
        var s = sources[i];
        if (!s) continue;
        var list = s[primary] || s[secondary];
        if (list && list.length) return list;
      }
      return null;
    },

    edPoolUpdate: function(event) {
      if (!this._edTouches) this._edTouches = {};
      var list = this.edEventList(event, false) || [];
      for (var i = 0; i < list.length; i++) {
        this._edTouches[this.edTouchId(list[i], i)] = this.edReadTouchPoint(list[i]);
      }
    },

    edTouchId: function(t, i) {
      if (t.identifier != null) return t.identifier;
      if (t.id != null) return t.id;
      return i;
    },

    edPoolRemove: function(event) {
      if (!this._edTouches) this._edTouches = {};
      var src = event || {};
      var sources = [src, src.data, src.detail, src.detail && src.detail.data];
      var changed = null;
      var touches = null;
      for (var i = 0; i < sources.length; i++) {
        var s = sources[i];
        if (!s) continue;
        if (!changed && s.changedTouches && s.changedTouches.length) changed = s.changedTouches;
        if (!touches && s.touches && s.touches.length) touches = s.touches;
        if (changed && touches) break;
      }
      if (changed) {
        for (var j = 0; j < changed.length; j++) {
          delete this._edTouches[this.edTouchId(changed[j], j)];
        }
      } else if (touches) {
        var pool = {};
        for (var k = 0; k < touches.length; k++) {
          pool[this.edTouchId(touches[k], k)] = this.edReadTouchPoint(touches[k]);
        }
        this._edTouches = pool;
      }
    },

    edPoolPoints: function() {
      var pool = this._edTouches || {};
      return Object.keys(pool).map(function(k) { return pool[k]; });
    },

    cropHitTest: function(px, py) {
      var corners = [
        { k: 'tl', x: this.cropL, y: this.cropT },
        { k: 'tr', x: this.cropR, y: this.cropT },
        { k: 'bl', x: this.cropL, y: this.cropB },
        { k: 'br', x: this.cropR, y: this.cropB },
      ];
      var mode = null;
      var best = 36;
      for (var i = 0; i < corners.length; i++) {
        var dx = px - corners[i].x;
        var dy = py - corners[i].y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) {
          best = d;
          mode = corners[i].k;
        }
      }
      if (!mode
        && px >= this.cropL && px <= this.cropR
        && py >= this.cropT && py <= this.cropB) {
        mode = 'move';
      }
      return mode;
    },

    onEditTouchStart: function(event) {
      if (this.editMode !== 'crop' || this.editBusy) return;
      this.edPoolUpdate(event);
      var pts = this.edPoolPoints();
      if (pts.length !== 1) {
        this._cropDrag = null;
        return;
      }
      // Weex pageX/Y 坐标系与渲染布局存在不确定性 —— 两套候选帧自校准，哪套命中用哪套
      var frames = [
        { offX: 0, offY: 0 },
        { offX: ED_RAIL_W, offY: 0 },
      ];
      var mode = null;
      var frame = null;
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        var m = this.cropHitTest(pts[0].x - f.offX, pts[0].y - f.offY);
        if (m) { mode = m; frame = f; break; }
      }
      if (!mode) {
        this._cropDrag = null;
        return;
      }
      this._cropDrag = {
        mode: mode,
        offX: frame.offX,
        offY: frame.offY,
        sx: pts[0].x,
        sy: pts[0].y,
        orig: { l: this.cropL, t: this.cropT, r: this.cropR, b: this.cropB },
      };
    },

    onEditTouchMove: function(event) {
      if (!this._cropDrag || this.editBusy) return;
      this.edPoolUpdate(event);
      var pts = this.edPoolPoints();
      if (!pts.length) return;
      var b = this.edContentBox;
      if (this._cropDrag.mode === 'move') {
        // 整体平移走增量（对坐标原点免疫），钳制不出内容盒
        var dx = pts[0].x - this._cropDrag.sx;
        var dy = pts[0].y - this._cropDrag.sy;
        var o = this._cropDrag.orig;
        var w = o.r - o.l;
        var h = o.b - o.t;
        var l = Math.max(b.l, Math.min(o.l + dx, b.l + b.w - w));
        var t = Math.max(b.t, Math.min(o.t + dy, b.t + b.h - h));
        this.cropL = Math.round(l);
        this.cropT = Math.round(t);
        this.cropR = Math.round(l + w);
        this.cropB = Math.round(t + h);
        return;
      }
      this.dragCropCorner(this._cropDrag.mode, pts[0].x - this._cropDrag.offX, pts[0].y - this._cropDrag.offY);
    },

    onEditTouchEnd: function(event) {
      this.edPoolRemove(event);
      if (!this.edPoolPoints().length) this._cropDrag = null;
    },

    onEditTouchCancel: function() {
      this._edTouches = {};
      this._cropDrag = null;
    },

    applyCrop: function() {
      if (this.editBusy || this.editMode !== 'crop') return;
      var self = this;
      var cur = this.edNowPath();
      var b = this.edContentBox;
      if (!cur || b.w <= 0 || !this.editImgW) {
        this.editMode = 'view';
        return;
      }
      // 显示 px → 源像素（contain 均匀缩放，kx==ky）
      var k = this.editImgW / b.w;
      var x = Math.round((this.cropL - b.l) * k);
      var y = Math.round((this.cropT - b.t) * k);
      var w = Math.round((this.cropR - this.cropL) * k);
      var h = Math.round((this.cropB - this.cropT) * k);
      x = Math.max(0, Math.min(x, this.editImgW - CROP_MIN_SRC));
      y = Math.max(0, Math.min(y, this.editImgH - CROP_MIN_SRC));
      w = Math.max(CROP_MIN_SRC, Math.min(w, this.editImgW - x));
      h = Math.max(CROP_MIN_SRC, Math.min(h, this.editImgH - y));
      this.editMode = 'view';
      this._cropDrag = null;
      this.runEditOp('crop=' + w + ':' + h + ':' + x + ':' + y, w, h).then(function(ok) {
        if (ok) self.edToast('已裁剪');
      });
    },

    cleanupEditTemp: function() {
      try {
        if (this.shell && this.shell.exec) this.edExecCmd('rm -f ' + EDIT_TMP_PREFIX + '*');
      } catch (e) {}
    },

    discardEditor: function() {
      this.cleanupEditTemp();
      this.editImg = null;
      this.editMode = 'view';
      this.editHistory = [];
      this.editWorkPath = '';
      this._cropDrag = null;
      this._edTouches = {};
    },

    closeEditor: function() {
      var self = this;
      if (this.editBusy) return;
      if (this.editHistory.length > 1) {
        try {
          var m = weex.requireModule('modal');
          if (m && m.confirm) {
            m.confirm({
              message: '修改尚未上传，放弃并退出吗？',
              okTitle: '放弃',
              cancelTitle: '继续编辑',
            }, function(result) {
              if (result === '放弃' || result === 'OK') self.discardEditor();
            });
            return;
          }
        } catch (e) {}
      }
      this.discardEditor();
    },

    // 确定上传：当前工作副本（无修改时即原片）base64 进 pendingImages
    uploadFromEditor: function() {
      var self = this;
      var cur = this.edNowPath();
      if (!cur || this.editBusy) return;
      this.editBusy = true;
      setTimeout(function() {
        try {
          self.uploadImageToPending(cur.path);
          self.discardEditor();
          self.edToast('已加入待发送图片');
        } catch (e) {
          self.edToast('上传失败');
        } finally {
          self.editBusy = false;
        }
      }, 50);
    },

    // ========== 消息操作 ==========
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
      copyHostText(text).then(ok => { if (!ok) this.edToast('复制失败，请确认 LoliAPP 已启动'); });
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
      this.followBottom = true; // 改写重发=跟着新答案走（选中旧消息编辑时已把跟随关了）
      aiAssisEditMessage(this.currentChatId, index, newContent.trim());
      this.editingIndex = null;
      this.pullAiAssisState();
    },

    deleteMessage: function(index) {
      if (this.isLoading) return;
      aiAssisDeleteMessage(this.currentChatId, index);
      this.selectedMsgIndex = null;
      this.pullAiAssisState();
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
        var copy = { role: original.role, content: contentCopy, reasoning: reasoningCopy };
        // 工具轮结构必须随分支走：assistant.tool_calls / tool.tool_call_id / 终端卡命令名。
        // 丢了的话纯工具调用的 assistant 变空消息污染上下文，模型也不再延续调工具的模式
        if (Array.isArray(original.tool_calls)) copy.tool_calls = JSON.parse(JSON.stringify(original.tool_calls));
        if (original.tool_call_id) copy.tool_call_id = original.tool_call_id;
        if (original._cmd) copy._cmd = original._cmd;
        forkedMessages.push(copy);
      }
      if (forkedMessages.length === 0) return;

      var forkName = '分支';
      for (var j = 0; j < forkedMessages.length; j++) {
        if (forkedMessages[j].role === 'user') {
          var t = this.getDisplayText(forkedMessages[j]);
          if (t.length > 12) t = t.slice(0, 12) + '...';
          if (t) forkName = '↳ ' + t;
          break;
        }
      }

      aiAssisCreateChatWithMessages(forkedMessages, forkName, true);
      this.pullAiAssisState();
      this.selectedMsgIndex = null;
      this.pendingImages = [];
      this.renderExtra = 0;

      this.scrollToBottom();
    },

    // ========== 对话管理 ==========
    createNewChat: function(skipHistoryInsert) {
      if (typeof skipHistoryInsert === 'undefined') skipHistoryInsert = true;
      this.aiCreateNewChat(skipHistoryInsert);
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.editingIndex = null;
      this.historyExpanded = false;
      this.opsExpanded = false;
      this.renderExtra = 0;
    },

    switchChat: function(chat) {
      if (!chat) return;
      this.aiSwitchChat(String(chat.id));
      this.selectedMsgIndex = null;
      this.pendingImages = [];
      this.historyExpanded = false;
      this.opsExpanded = false;
      this.renderExtra = 0;
      this.followBottom = true; // 换会话回到最新
    },

    deleteChat: function(chat) {
      if (!chat) return;
      this.aiDeleteChat(String(chat.id));
      this.selectedMsgIndex = null;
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
      if (this.pendingImages && this.pendingImages.length > 0) {
        return 'qwen-vl-plus';
      }
      return 'deepseek-thinking';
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
      if (!this.canSend) {
        // isLoading 期间 quickSend/发送都是静默无反应——给个提示，别让用户白点
        if (this.isLoading) this.toastBusy();
        return;
      }
      var self = this;

      var text = self.inputText.trim();
      var images = self.pendingImages.slice();

      self.inputText = '';
      self.pendingImages = [];
      self.followBottom = true; // 发新消息=重新跟随
      var sent = self.aiSendMessage(self.currentChatId, text, images);
      if (!sent) {
        // 引擎闸掉（会话被判定运行中/未登录）：输入退回，不能静默吞掉
        self.inputText = text;
        self.pendingImages = images;
        self.toastBusy();
        return;
      }
      self.pullAiAssisState();
      self.scrollToBottom();
    },

    toastBusy: function() {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.toast) {
          $falcon.toast('当前对话还在生成中，请稍候或点「打断」');
        }
      } catch (e) {}
    },

    regenerate: function() {
      if (!this.canRegenerate) return;
      this.followBottom = true;
      this.aiRegenerate(this.currentChatId);
      this.pullAiAssisState();
      this.scrollToBottom();
    },

    stopStream: function() {
      this.aiStopChat(this.currentChatId);
      this.pullAiAssisState();
    },

    // ========== 滚动 ==========
    // 窗口内相对序号 → 全局序号（selectedMsgIndex/scrollToMsg/$refs 全用全局）
    absIdx: function(mi) {
      return this.visibleStart + mi;
    },
    loadEarlier: function() {
      this.renderExtra += 40;
      this.followBottom = false; // 在翻历史，别跟着流式滚
    },
    scrollToMsg: function(index) {
      this.selectedMsgIndex = index;
      this.historyExpanded = false;
      this.opsExpanded = true;
      this.followBottom = false; // 跳旧锚点=停跟随
      // 目标在渲染窗口外：先把窗口扩到包含它（上方留 5 条余量）再滚
      if (index < this.visibleStart) {
        this.renderExtra = Math.max(this.renderExtra, this.messages.length - 40 - Math.max(0, index - 5));
      }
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

    // 抽屉里的「跃迁至最新」：先合上两侧抽屉再跳底。原来抽屉开着盖住
    // 聊天区（还有全屏 ops-mask），滚了也看不见，体感就是按了没反应
    jumpToLatest: function() {
      this.opsExpanded = false;
      this.historyExpanded = false;
      this.followBottom = true;
      this.scrollToBottom();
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
      // 按消息记忆（导航/预览列表每条每次渲染都要全文拼接，长会话很贵）
      if (msg.__dispRef === msg.content) return msg.__disp || '';
      var v = '';
      var c = msg.content;
      if (!c) {
        v = msg.reasoning || '';
      } else if (typeof c === 'string') {
        v = c;
      } else if (Array.isArray(c)) {
        var texts = [];
        for (var i = 0; i < c.length; i++) {
          if (c[i] && c[i].type === 'text' && c[i].text) {
            texts.push(c[i].text);
          } else if (c[i] && c[i].type === 'image_url') {
            texts.push('[图片]');
          }
        }
        v = texts.join(' ');
      } else {
        v = String(c);
      }
      msg.__dispRef = msg.content;
      msg.__disp = v;
      return v;
    },

    parseMessageContent: function(msg) {
      if (!msg) return [{ type: 'line', variant: 'paragraph', role: 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      // 允许用户消息也渲染 Markdown 和 LaTeX
      return this.parseContent(msg.content, true, msg.role || 'assistant');
    },

    getMessageNodeKey: function(msg, index) {
      if (msg && msg._id) return String(msg._id);
      return 'm-' + String(index);
    },

    // 最后一条 assistant 且仍在流式 = 头部挂「生成中」
    isStreamingMsg: function(mi) {
      if (!this.isLoading) return false;
      if (mi !== this.messages.length - 1) return false;
      var m = this.messages[mi];
      return !!(m && m.role === 'assistant');
    },

    // assistant 消息上挂的 OpenAI 原生 tool_calls（无则空数组，模板直接 v-for）
    toolCallsOf: function(msg) {
      return (msg && Array.isArray(msg.tool_calls)) ? msg.tool_calls : [];
    },

    // 工具调用行文案：run_shell 取 command 预览（单行），其余工具只显示名（按 tc 记忆，免得每次渲染 JSON.parse）
    toolLineOf: function(tc) {
      if (!tc) return '';
      if (tc.__line) return tc.__line;
      var fn = tc.function || {};
      var name = fn.name || 'tool';
      var cmd = '';
      try {
        var o = JSON.parse(fn.arguments || '{}');
        cmd = String((o && o.command) || '');
      } catch (e) {
        cmd = String(fn.arguments || '');
      }
      cmd = cmd.replace(/\s+/g, ' ').trim();
      if (cmd.length > 60) cmd = cmd.slice(0, 60) + '…';
      var v = cmd ? (name + ' · ' + cmd) : name;
      tc.__line = v;
      return v;
    },

    // 节点操作面板的角色名（工具消息单独标识）
    opsRoleText: function(msg) {
      if (!msg) return '';
      if (msg.role === 'user') return '你';
      if (msg.role === 'tool') return '终端';
      return 'AI';
    },

    getParsedMessageBlocks: function(msg) {
      if (!msg) {
        return [{ type: 'line', variant: 'paragraph', role: 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      }
      var role = msg.role || 'assistant';
      if (
        msg.__parsedBlocks &&
        msg.__parsedContentRef === msg.content &&
        msg.__parsedReasoningRef === msg.reasoning &&
        msg.__parsedRole === role
      ) {
        return msg.__parsedBlocks;
      }
      var blocks = this.parseContent(msg.content, true, role);
      msg.__parsedBlocks = blocks;
      msg.__parsedContentRef = msg.content;
      msg.__parsedReasoningRef = msg.reasoning;
      msg.__parsedRole = role;
      return blocks;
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

    getLatexRenderKey: function(value, display) {
      return String(display || 'inline') + ':' + String(value || '');
    },

    parseMarkdownTextSegments: function(text) {
      var source = String(text || '');
      var parts = [];
      // 简化正则，优先匹配加粗**和*，避免复杂嵌套导致的截断问题
      var regex = /\*\*([^\n]+?)\*\*|\*([^\n]+?)\*/g;
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(source))) {
        if (match.index > lastIndex) {
          parts.push({ type: 'text', text: source.slice(lastIndex, match.index) });
        }
        if (match[1]) {
          parts.push({ type: 'bold', text: match[1] });
        } else if (match[2]) {
          parts.push({ type: 'italic', text: match[2] });
        }
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < source.length) {
        parts.push({ type: 'text', text: source.slice(lastIndex) });
      }
      if (parts.length === 0) parts.push({ type: 'text', text: source });
      return parts;
    },

    isBareLatexCandidate: function(text) {
      var source = String(text || '').trim();
      if (!source || source.length > 120) return false;
      if (/[\u3400-\u9fff]/.test(source)) return false;
      if (/https?:\/\//i.test(source)) return false;
      if (/^[\[{][\s\S]*[\]}]$/.test(source) && !/\\[a-zA-Z]+|[_^]|[=+\-*\/<>]/.test(source)) return false;

      var hasCommand = /\\[a-zA-Z]+/.test(source);
      var hasScript = /[_^]/.test(source);
      var hasMathOp = /\d\s*[=+\-*\/<>]\s*\d|[A-Za-z]\s*[=+\-*\/<>]\s*[A-Za-z0-9\\]/.test(source);
      var hasBraceGroup = /\{[^{}]+\}/.test(source);
      var plainWords = source.replace(/\\[a-zA-Z]+/g, ' ').match(/[A-Za-z]{2,}/g) || [];

      if (plainWords.length > 6 && !hasCommand && !hasScript && !hasMathOp) return false;
      if (hasCommand) return true;
      if (hasScript) return true;
      if (hasMathOp) return true;
      if (hasBraceGroup && (hasCommand || hasScript || hasMathOp)) return true;
      return false;
    },

    parseInlineSegments: function(text, enableLatex) {
      var source = String(text || '');
      var parts = [];
      // 简化行内正则，先提取最基本的结构
      var regex = /\\\(([\s\S]+?)\\\)|\$([^\$\n]+?)\$|\[([^\]]+)\]\(([^)]+)\)|`([^`\n]+?)`/g;
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(source))) {
        if (match.index > lastIndex) {
          parts = parts.concat(this.parseMarkdownTextSegments(source.slice(lastIndex, match.index)));
        }
        if (match[1]) {
          if (enableLatex) parts.push({ type: 'latex', value: match[1].trim(), display: 'inline' });
          else parts.push({ type: 'text', text: '\\(' + match[1] + '\\)' });
        } else if (match[2]) {
          var inner = match[2].trim();
          if (enableLatex && (this.isLikelyLatex(inner) || this.isSimpleInlineMath(inner))) parts.push({ type: 'latex', value: inner, display: 'inline' });
          else parts.push({ type: 'text', text: '$' + match[2] + '$' });
        } else if (match[3] && match[4]) {
          parts.push({ type: 'link', text: match[3], url: match[4] });
        } else if (match[5]) {
          parts.push({ type: 'code', text: match[5] });
        }
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < source.length) {
        parts = parts.concat(this.parseMarkdownTextSegments(source.slice(lastIndex)));
      }
      if (parts.length === 0) parts.push({ type: 'text', text: source });
      return parts;
    },

    buildLineBlock: function(role, variant, text, prefix, enableLatex, indent) {
      var segments = [];
      var source = String(text || '');
      var trimmedSource = source.trim();
      var blockLatex = trimmedSource.match(/^\$\$([\s\S]+)\$\$$|^\\\[([\s\S]+)\\\]$/);
      if (enableLatex && blockLatex) {
        var formula = (blockLatex[1] || blockLatex[2] || '').trim();
        if (formula) segments.push({ type: 'latex', value: formula, display: 'block' });
      } else if (enableLatex && this.isBareLatexCandidate(trimmedSource)) {
        segments.push({ type: 'latex', value: trimmedSource, display: 'inline' });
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
          blocks.push(this.buildLineBlock(role, 'list', unorderedMatch[2], '• ', enableLatex, indent1));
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
      var regex = /```([a-zA-Z0-9_\-\+]+)?\n?([\s\S]*?)```|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\[MCQ\]([\s\S]*?)\[\/MCQ\]|\[SUGGEST\]([\s\S]*?)\[\/SUGGEST\]/g;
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
        } else if (match[5] !== undefined) {
          var mcqText = match[5].trim();
          var mcqLines = mcqText.split('\n');
          var question = [];
          var options = [];
          for(var i=0; i<mcqLines.length; i++) {
            var line = mcqLines[i].trim();
            if (!line) continue;
            // 匹配 "A. " 或 "A、" 
            var optMatch = line.match(/^([A-Z])[\.\、]\s*(.+)$/);
            if (optMatch) {
              options.push({ label: optMatch[1], text: optMatch[2] });
            } else {
              question.push(line);
            }
          }
          blocks.push({ type: 'mcq', role: role, question: question.join('\n'), options: options });
        } else if (match[6] !== undefined) {
          var suggestText = match[6].trim();
          var suggestLines = suggestText.split('\n');
          var suggests = [];
          for(var j=0; j<suggestLines.length; j++) {
            var sline = suggestLines[j].trim();
            if (!sline) continue;
            var sugMatch = sline.match(/^[-*]\s*(.+)$/);
            if (sugMatch) {
              suggests.push(sugMatch[1]);
            } else {
              suggests.push(sline);
            }
          }
          blocks.push({ type: 'suggest', role: role, suggests: suggests });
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
      if (!url) return;
      console.log('Open link (browser removed):', url);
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
            parts.push({
              type: 'line',
              role: role || 'assistant',
              variant: 'paragraph',
              prefix: '',
              segments: [{ type: 'image_url', url: item.image_url.url }],
              indent: 0
            });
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
        this.Dbase.write(this.storageKey, {
          chatList: this.chatList,
          messageStore: this.messageStore,
          currentChatId: this.currentChatId,
          chatCounter: this.chatCounter,
          totalRetention: this.totalRetention,
          cotRetention: this.cotRetention,
          thinkingEnabled: this.thinkingEnabled,
          webSearchEnabled: !!this.webSearchEnabled,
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
      if (!this.currentChatId) { this.createNewChat(true); return; }
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
      this.apiBase = this.fixedApiBase;
    },
    resText: function(r) {
      if (!r) return '';
      if (typeof r.data === 'object' && r.data !== null) return JSON.stringify(r.data);
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    openSearch: function() {
      this.showSearchPanel = true;
    },
    openSearchKeyboard: function() {
      var self = this;
      openKeyboard(self.searchQuery || '').then(function(text) {
        if (text !== null && text !== undefined) self.searchQuery = text;
      }).catch(function() {});
    },
    getSearchUrls: function() {
      var urls = [];
      var addUrl = function(url) {
        var next = String(url || '').trim();
        if (!next) return;
        if (urls.indexOf(next) !== -1) return;
        urls.push(next);
      };
      // 稳定可用的搜索接口优先，避免网络路由模式(CDN/宿迁)下 API_BASE_URL 指向未实现该接口的后端
      addUrl(this.fixedSearchApiBase + '/search/web');
      addUrl(API_BASE_URL + '/search/web');
      addUrl('https://api.loliyc.com/search/web');
      return urls;
    },
    doSearch: function() {
      var self = this;
      self.searchError = '';
      if (!self.searchQuery.trim()) {
        self.searchError = '请输入搜索词';
        return;
      }
      if (self.searchLoading) return;
      var fetcher = self.Fetch || (self.bridge && self.bridge.Fetch) || self.$Fetch || null;
      if (!fetcher || typeof fetcher.fetch !== 'function') {
        self.searchError = '网络模块初始化失败，请重进页面后重试';
        return;
      }
      self.searchLoading = true;
      self.searchResults = [];
      var body = JSON.stringify({ query: self.searchQuery.trim(), count: 10 });
      var urls = self.getSearchUrls();
      var tryIndex = 0;
      var tryNext = function() {
        if (tryIndex >= urls.length) {
          self.searchLoading = false;
          self.searchError = '搜索失败，请检查网络后重试';
          return;
        }
        var url = urls[tryIndex++];
        fetcher.fetch(url, { method: 'POST', body: body, headers: { 'Content-Type': 'application/json' }, timeout: 8 }).then(function(res) {
          if (!res || !res.ok) {
            tryNext();
            return;
          }
          var data = null;
          try {
            data = JSON.parse(self.resText(res));
          } catch (e) {}
          if (data && data.code === 1 && data.data && Array.isArray(data.data.results)) {
            self.searchResults = data.data.results;
            self.searchLoading = false;
            return;
          }
          tryNext();
        }).catch(function() {
          tryNext();
        });
      };
      tryNext();
    },
    injectResult: function(item) {
      var text = '[\u641c\u7d22\u7ed3\u679c] ' + item.title + '\n' + (item.url || '') + '\n' + (item.snippet || item.summary || '');
      this.inputText = (this.inputText ? this.inputText + '\n' : '') + text;
      this.showSearchPanel = false;
    },
    injectAllResults: function() {
      var self = this;
      var parts = ['[\u7f51\u9875\u641c\u7d22\u7ed3\u679c: ' + self.searchQuery + ']'];
      for (var i = 0; i < self.searchResults.length; i++) {
        var item = self.searchResults[i];
        parts.push((i + 1) + '. ' + item.title + '\n' + (item.url || '') + '\n' + (item.snippet || item.summary || ''));
      }
      self.inputText = (self.inputText ? self.inputText + '\n' : '') + parts.join('\n\n');
      self.showSearchPanel = false;
    }
  }
}
