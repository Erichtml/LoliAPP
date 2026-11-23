
import { setTimeout, setInterval, clearTimeout, clearInterval } from '../legacy/original/res/runtime-timers.js';
import { AUTH_GET_URL, AUTH_LOGIN_URL, CHATY_AVATAR_URL, CHATY_WS_URL } from '../legacy/original/res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../legacy/original/res/activity-status.js';

import { chatyMixin, chatyBgMixin, chatyIsSelfId, stripChatyDeviceSuffix } from '../legacy/original/res/chaty.js';

var CHATY_MEME_TOKEN_PREFIX = '[CHATY_MEME:';
var CHATY_MEMES = [
  { id: 'scared', label: '吓一跳', src: 'asset://ports/scared.jpg' },
  { id: 'sob', label: '呜呜', src: 'asset://ports/sob.jpg' },
  { id: 'wow', label: '哇', src: 'asset://ports/wow.jpg' },
  { id: 'hmph', label: '哼', src: 'asset://ports/hmph.jpg' },
  { id: 'shy', label: '害羞', src: 'asset://ports/shy.jpg' },
  { id: 'hug', label: '抱抱', src: 'asset://ports/hug.jpg' },
  { id: 'speechless', label: '无语', src: 'asset://ports/speechless.jpg' },
  { id: 'peek', label: '暗中观察', src: 'asset://ports/peek.jpg' },
  { id: 'angry', label: '生气', src: 'asset://ports/angry.jpg' },
  { id: 'confused', label: '疑惑', src: 'asset://ports/confused.jpg' },
  { id: 'awkward', label: '额', src: 'asset://ports/awkward.jpg' }
];

function buildChatyMemeToken(id) {
  var key = String(id || '').trim();
  return key ? (CHATY_MEME_TOKEN_PREFIX + key + ']') : '';
}

const ALBUM_DIR = '/userdisk/Pictures';
const DEFAULT_WS_URL = CHATY_WS_URL;
const CHATY_DB_KEY_INIT = 'chaty_db_init';
const CHATY_DB_KEY_DESKTOP_NOTICE = 'chaty_desktop_notice_enabled';
const CHATY_DB_KEY_POPUP_NOTICE = 'chaty_popup_notice_enabled';
const CHATY_DB_KEY_WS_CONFIG = 'chaty_ws_config';
const CHATY_DB_KEY_SIDE_COLLAPSED = 'chaty_side_collapsed';
const CHATY_DB_KEY_CHAT_LIST = 'chaty_chat_list';
const CHATY_DB_KEY_MSG_PREFIX = 'chaty_msg_';
const CHATY_DB_KEY_MSG_META_SUFFIX = '__meta';
const CHATY_DB_KEY_MSG_PART_PREFIX = '__part_';
const CHATY_DB_SHARD_SIZE = 200;
const CHATY_DB_WINDOW_SHARDS = 2;
const DEFAULT_SCREEN_WIDTH = 960;
const DEFAULT_SCREEN_HEIGHT = 266;
const VIEWER_SCALE_STEP = 0.5;
const VIEWER_SCALE_MIN = 1;
const VIEWER_SCALE_MAX = 6;

function getChatyPageMsgBaseKey(chatType, chatId) {
  return CHATY_DB_KEY_MSG_PREFIX + chatType + '_' + chatId;
}

function getChatyPageMsgMetaKey(chatType, chatId) {
  return getChatyPageMsgBaseKey(chatType, chatId) + CHATY_DB_KEY_MSG_META_SUFFIX;
}

function getChatyPageMsgShardKey(chatType, chatId, shardIndex) {
  return getChatyPageMsgBaseKey(chatType, chatId) + CHATY_DB_KEY_MSG_PART_PREFIX + shardIndex;
}

function normalizeChatyPageMsgMeta(meta) {
  var raw = meta && typeof meta === 'object' ? meta : {};
  var latestShard = parseInt(raw.latestShard, 10);
  var totalMessages = parseInt(raw.totalMessages, 10);
  if (isNaN(latestShard)) latestShard = -1;
  if (isNaN(totalMessages) || totalMessages < 0) totalMessages = 0;
  return {
    version: 2,
    shardSize: CHATY_DB_SHARD_SIZE,
    latestShard: latestShard,
    totalMessages: totalMessages,
    updatedAt: raw.updatedAt || Date.now()
  };
}

function splitChatyPageMsgShards(messages) {
  var list = Array.isArray(messages) ? messages : [];
  var chunks = [];
  for (var i = 0; i < list.length; i += CHATY_DB_SHARD_SIZE) {
    chunks.push(list.slice(i, i + CHATY_DB_SHARD_SIZE));
  }
  return chunks;
}

function ensureChatyPageMsgMeta(dbase, chatType, chatId) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') {
    return normalizeChatyPageMsgMeta(null);
  }
  try {
    var stored = dbase.read(getChatyPageMsgMetaKey(chatType, chatId));
    if (stored && typeof stored === 'object' && stored.version === 2) {
      return normalizeChatyPageMsgMeta(stored);
    }
  } catch (e) {}

  var legacy = [];
  try {
    var raw = dbase.read(getChatyPageMsgBaseKey(chatType, chatId));
    if (Array.isArray(raw)) legacy = raw;
  } catch (e2) {}

  if (legacy.length > 0) {
    var chunks = splitChatyPageMsgShards(legacy);
    for (var i = 0; i < chunks.length; i++) {
      try { dbase.write(getChatyPageMsgShardKey(chatType, chatId, i), chunks[i]); } catch (e3) {}
    }
    try { dbase.write(getChatyPageMsgBaseKey(chatType, chatId), []); } catch (e4) {}
    var migrated = {
      version: 2,
      shardSize: CHATY_DB_SHARD_SIZE,
      latestShard: chunks.length - 1,
      totalMessages: legacy.length,
      updatedAt: Date.now()
    };
    try { dbase.write(getChatyPageMsgMetaKey(chatType, chatId), migrated); } catch (e5) {}
    return normalizeChatyPageMsgMeta(migrated);
  }

  var emptyMeta = {
    version: 2,
    shardSize: CHATY_DB_SHARD_SIZE,
    latestShard: -1,
    totalMessages: 0,
    updatedAt: Date.now()
  };
  try { dbase.write(getChatyPageMsgMetaKey(chatType, chatId), emptyMeta); } catch (e6) {}
  return normalizeChatyPageMsgMeta(emptyMeta);
}

function readChatyPageMsgWindow(dbase, chatType, chatId, shardCount, endShardOverride) {
  var meta = ensureChatyPageMsgMeta(dbase, chatType, chatId);
  if (meta.latestShard < 0) {
    return { messages: [], startShard: 0, endShard: -1, latestShard: -1, totalMessages: 0, hasOlder: false };
  }
  var endShard = endShardOverride === undefined || endShardOverride === null ? meta.latestShard : parseInt(endShardOverride, 10);
  if (isNaN(endShard) || endShard < 0) endShard = meta.latestShard;
  if (endShard > meta.latestShard) endShard = meta.latestShard;
  var count = parseInt(shardCount, 10);
  if (isNaN(count) || count <= 0) count = CHATY_DB_WINDOW_SHARDS;
  var startShard = Math.max(0, endShard - count + 1);
  var messages = [];
  for (var i = startShard; i <= endShard; i++) {
    try {
      var shard = dbase.read(getChatyPageMsgShardKey(chatType, chatId, i)) || [];
      if (Array.isArray(shard) && shard.length > 0) messages = messages.concat(shard);
    } catch (e) {}
  }
  return {
    messages: messages,
    startShard: startShard,
    endShard: endShard,
    latestShard: meta.latestShard,
    totalMessages: meta.totalMessages,
    hasOlder: startShard > 0
  };
}

function persistChatyPageMsgWindow(dbase, chatType, chatId, startShard, messages) {
  if (!dbase || typeof dbase.write !== 'function') return normalizeChatyPageMsgMeta(null);
  var start = parseInt(startShard, 10);
  if (isNaN(start) || start < 0) start = 0;
  var list = Array.isArray(messages) ? messages : [];
  var chunks = splitChatyPageMsgShards(list);
  for (var i = 0; i < chunks.length; i++) {
    try { dbase.write(getChatyPageMsgShardKey(chatType, chatId, start + i), chunks[i]); } catch (e) {}
  }
  var meta = {
    version: 2,
    shardSize: CHATY_DB_SHARD_SIZE,
    latestShard: chunks.length > 0 ? (start + chunks.length - 1) : (start - 1),
    totalMessages: start * CHATY_DB_SHARD_SIZE + list.length,
    updatedAt: Date.now()
  };
  try { dbase.write(getChatyPageMsgMetaKey(chatType, chatId), meta); } catch (e2) {}
  return normalizeChatyPageMsgMeta(meta);
}

export default {
  name: 'chaty',
  mixins: [chatyBgMixin, chatyMixin],
  data() {
    return {
      showSettings: false,
      showAddCard: false,
      showChatSettings: false,
      searchText: '',
      // v2.0.49 联系人分页：700+ 好友全量渲染卡死；默认只看在线，可搜离线
      contactsPage: 1,
      contactsPageSize: 50,
      chatsPage: 1,
      chatsPageSize: 40,
      groupsPage: 1,
      groupsPageSize: 40,
      contactsShowAll: false,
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
      _galleryHandler: null,
      _lastGalleryClick: 0,
      _pendingNickEcho: '',
      _pendingNickValue: '',
      _chatyBridgeInitTimer: null,
      _chatyBridgeReady: false,
      _chatyLocalBgTimer: null,
      _chatyLocalBgOwned: false,
      _sugarAuthWarned: false,
      showMemePicker: false,
      memeList: CHATY_MEMES,
      replyPreviewVisible: false,
      replyPreviewText: '',
      selectedGroupMember: null,
      selectedContact: null,
      // v2.0.50 群管理：成员列表/公告/身份
      groupMembers: [],
      groupMembersLoading: false,
      groupMemberExpandedId: '',
      showGroupMembers: false,
      groupAnnouncementView: false,
      groupAnnouncementData: null,
      groupAnnouncementLoading: false,
      desktopNoticeEnabled: true,
      popupNoticeEnabled: true,
      avatarBaseUrl: CHATY_AVATAR_URL,
      messageContextMenu: { visible: false, msg: null, left: 280, top: 120 },
      showCover: true, coverOpacity: 1, iconScale: 0.5
    }
  },
  watch: {
    currentChat: function(val) {
      this.selectedGroupMember = null;
      this.showMemePicker = false;
      this.showGroupMembers = false;
      this.groupMemberExpandedId = '';
      this.groupAnnouncementView = false;
      this.groupMembers = [];
      this.groupAnnouncementData = null;
      if (val) {
        this.selectedContact = null;
        // 群聊：拉一次成员表（发言者角标 + 成员管理共用）
        if (val.type === 'group' && this.wsConnected) this.refreshGroupMembers();
      }
    },
    // 搜索词/过滤模式变化回到第一页（结果集变了，旧页码无意义）
    searchText: function() { this.contactsPage = 1; this.chatsPage = 1; this.groupsPage = 1; },
    contactsShowAll: function() { this.contactsPage = 1; },
    // 群列表推送（他人改名/公告标记/人数变化）→ 同步当前群聊显示名
    groupList: function (list) {
      if (!this.currentChat || this.currentChat.type !== 'group' || !Array.isArray(list)) return;
      var sid = String(this.currentChat.id);
      for (var i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].group_id) === sid) {
          var name = list[i].group_name;
          if (name && name !== this.currentChat.name) this.currentChat.name = name;
          break;
        }
      }
    }
  },
  computed: {
    // 预计算每条消息的分组/时间分隔标志：模板原来每条消息调用
    // isMessageGroupContinuation ×7（每次内部 canGroupMessages 还要遍历
    // 两侧消息的 parts），50 条消息一次渲染 ~700 次判断。改为渲染前
    // 单次遍历算好，模板直接读字段。
    msgRowFlags: function () {
      var list = this.displayedMessages || [];
      var isGroup = !!(this.currentChat && this.currentChat.type === 'group');
      var flags = [];
      for (var i = 0; i < list.length; i++) {
        // 群管理事件（系统通知身份）：新旧存量消息统一按 senderId 判定居中灰字行
        var sys = !!(list[i] && list[i].isSystem) ||
          (isGroup && !list[i].isSelf && String(list[i].senderId || '') === 'system_notice');
        flags.push({
          showTime: this.shouldShowTimeSeparator(list[i], i),
          cont: this.isMessageGroupContinuation(list[i], i),
          sys: sys
        });
      }
      for (var j = 0; j < flags.length; j++) {
        flags[j].nextCont = j + 1 < flags.length ? flags[j + 1].cont : false;
      }
      return flags;
    },
    sortedFriendList: function () {
      var list = (this.friendList || []).slice();
      var sys = [], rest = [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && this.isChatySystemNotice(list[i].user_id)) sys.push(list[i]);
        else rest.push(list[i]);
      }
      rest.sort(function (a, b) {
        if (a._online && !b._online) return -1;
        if (!a._online && b._online) return 1;
        return 0;
      });
      return sys.concat(rest);
    },
    isSearching: function () {
      return String(this.searchText || '').trim().length > 0;
    },
    isSystemNoticeChat: function () {
      return !!(this.currentChat && this.currentChat.type === 'private'
        && this.isChatySystemNotice(this.currentChat.id));
    },
    // 系统通知会话：普通用户可发文字（「更新」指令），图片/表情仍仅管理员广播可用
    isSystemNoticeNoMedia: function () {
      return !!(this.isSystemNoticeChat && !this.chatySelfIsAdmin());
    },
    // ===== v2.0.50 群管理 =====
    currentGroupInfo: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return null;
      var sid = String(this.currentChat.id);
      var list = this.groupList || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].group_id) === sid) return list[i];
      }
      return null;
    },
    myGroupRole: function () {
      var g = this.currentGroupInfo;
      if (!g) return '';
      return String(g.role || 'member');
    },
    iAmGroupOwner: function () {
      return this.myGroupRole === 'owner';
    },
    iAmGroupAdmin: function () {
      var r = this.myGroupRole;
      return r === 'owner' || r === 'admin';
    },
    myGroupRoleText: function () {
      var r = this.myGroupRole;
      if (r === 'owner') return '群主';
      if (r === 'admin') return '管理员';
      return r ? '成员' : '…';
    },
    filteredChatList: function () {
      var kw = String(this.searchText || '').trim().toLowerCase();
      var list = this.chatList || [];
      // 被屏蔽用户的私聊会话不显示（系统通知除外）
      if (this.blocklist && this.blocklist.length) {
        var self = this;
        list = list.filter(function (c) {
          if (!c || c.type !== 'private') return true;
          if (self.isChatySystemNotice(c.id)) return true;
          return !self.isBlockedUser(c.id);
        });
      }
      if (kw) {
        list = list.filter(function (c) {
          var name = String((c && c.name) || '').toLowerCase();
          var id = String((c && c.id) || '');
          return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
        });
      }
      // 系统通知会话永远置顶
      var sys = [], rest = [];
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c && c.type === 'private' && this.isChatySystemNotice(c.id)) sys.push(c);
        else rest.push(c);
      }
      return sys.concat(rest);
    },
    filteredGroupList: function () {
      var kw = String(this.searchText || '').trim().toLowerCase();
      if (!kw) return this.groupList || [];
      return (this.groupList || []).filter(function (g) {
        var name = String((g && g.group_name) || '').toLowerCase();
        var id = String((g && g.group_id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    // 会话/群组渐进渲染：同联系人分页（v2.0.49）一套思路，防 DOM>100
    pagedChatList: function () {
      var list = this.filteredChatList || [];
      var size = this.chatsPageSize || 40;
      return list.slice(0, (this.chatsPage || 1) * size);
    },
    hasMoreChats: function () {
      var list = this.filteredChatList || [];
      return list.length > (this.chatsPage || 1) * (this.chatsPageSize || 40);
    },
    pagedGroupList: function () {
      var list = this.filteredGroupList || [];
      var size = this.groupsPageSize || 40;
      return list.slice(0, (this.groupsPage || 1) * size);
    },
    hasMoreGroups: function () {
      var list = this.filteredGroupList || [];
      return list.length > (this.groupsPage || 1) * (this.groupsPageSize || 40);
    },
    filteredFriendList: function () {
      var kw = String(this.searchText || '').trim().toLowerCase();
      // v2.0.49 默认只看在线；搜索或点「显示全部」时放开到全量（可搜离线用户）
      var base = this.sortedFriendList || [];
      if (!kw && !this.contactsShowAll) {
        base = base.filter(function (f) { return !!(f && f._online); });
      }
      if (!kw) return base;
      return base.filter(function (f) {
        var name = String((f && (f.remark || f.nickname)) || '').toLowerCase();
        var id = String((f && f.user_id) || '');
        return name.indexOf(kw) >= 0 || id.indexOf(kw) >= 0;
      });
    },
    // 分页视图：一次只渲染一页，滚动到底点「加载更多」
    pagedFriendList: function () {
      var list = this.filteredFriendList || [];
      var size = this.contactsPageSize || 50;
      return list.slice(0, (this.contactsPage || 1) * size);
    },
    hasMoreContacts: function () {
      var list = this.filteredFriendList || [];
      return list.length > (this.contactsPage || 1) * (this.contactsPageSize || 50);
    },
    displayPresenceUser: function () {
      if (this.selectedGroupMember) {
        var uid = this.selectedGroupMember.userId;
        return this.getOnlineUserInfo(uid);
      }
      if (this.currentChat && this.currentChat.type === 'private') {
        var cid = this.currentChat.id;
        return this.getOnlineUserInfo(cid);
      }
      return null;
    },
    contactPresence: function () {
      if (!this.selectedContact) return null;
      return this.getOnlineUserInfo(this.selectedContact.user_id);
    },
    canRecallContextMessage: function () {
      var message = this.messageContextMenu.msg;
      if (!message || !message.isSelf || !message.msgId || message.recalled || message.sendStatus === 'sending') return false;
      return Math.floor(Date.now() / 1000) - Number(message.time || 0) <= 120;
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
    this._chatyPageDestroyed = false;
    this._chatyCoverTimers = [];
    // 启动动画（参考 bilis）：图标弹出；背后继续跑初始化，完成后淡出罩子
    var bootT0 = Date.now();
    this._chatyCoverTimers.push(setTimeout(function () { if (!self._chatyPageDestroyed) self.iconScale = 1; }, 16));
    self._coverRevealTimer = setTimeout(function () { self.queueCoverReveal(bootT0); }, 3500);
    try { self.modal = weex.requireModule('modal'); } catch (e) {}
    var initialize = function (attempt) {
      if (self._chatyPageDestroyed || self._chatyBridgeReady) return;
      var M = null;
      try { M = globalThis.__frameLabAppsBridge; } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;

      var actualM = M && M.default ? M.default : M;
      var store = actualM && (actualM.Datas || actualM.Dbase);
      if ((!store || typeof store.read !== 'function') && attempt < 8) {
        self._chatyBridgeInitTimer = setTimeout(function () { initialize(attempt + 1); }, 250);
        return;
      }

      self._chatyBridgeInitTimer = null;
      self._chatyBridgeReady = !!(store && typeof store.read === 'function');
      if (!self._chatyBridgeReady) {
        self.queueCoverReveal(bootT0);
        if (self.toast) self.toast('聊天组件尚未就绪，请稍后重试');
        return;
      }
      self.initChatyBridge(actualM);
      if (actualM && actualM.Shell) {
        self.shell = actualM.Shell;
      }
      if (actualM && actualM.Fetch) {
        self.Fetch = actualM.Fetch;
      }
      self.resetForegroundSessionState();
      // 好友/群/会话列表由 setupFixedConnection → _startBgSync → _fullSyncFromDB
      // 统一加载，这里不再重复读一遍（打开页面的卡顿来源之一）
      self.setupFixedConnection();
      // 数据就绪即淡出，不再为动画额外等待。
      self.queueCoverReveal(bootT0);
      // Normally desktop.vue owns the persistent Chaty engine and answers
      // fg_opened immediately. Direct page launches do not mount desktop at
      // all; after a bounded wait, let this page host the exact same mixin.
      if (self._chatyLocalBgTimer) clearTimeout(self._chatyLocalBgTimer);
      self._chatyLocalBgTimer = setTimeout(function () {
        self._chatyLocalBgTimer = null;
        if (self._bgStateSeen || self.wsConnected || !actualM || !self.initChatyBackground) return;
        self._chatyLocalBgOwned = true;
        self.initChatyBackground(actualM);
        self._notifyBgEngine('fg_opened', {});
      }, 200);
    };
    self._initializeChatyPage = initialize;
    initialize(0);
  },
  beforeDestroy: function () {
    this._chatyPageDestroyed = true;
    (this._chatyCoverTimers || []).forEach(function (id) { clearTimeout(id); });
    this._chatyCoverTimers = [];
    if (this._coverRevealTimer) { clearTimeout(this._coverRevealTimer); this._coverRevealTimer = null; }
    if (this._chatyBridgeInitTimer) clearTimeout(this._chatyBridgeInitTimer);
    this._chatyBridgeInitTimer = null;
    if (this._chatyLocalBgTimer) clearTimeout(this._chatyLocalBgTimer);
    this._chatyLocalBgTimer = null;
    this.cleanupSaveHandle();
    // 合并中的前台同步与防抖的会话列表落盘需要收尾，防止销毁后回调/丢数据
    if (this._cancelForegroundSync) this._cancelForegroundSync();
    if (this.flushChatListSave) this.flushChatListSave();
    clearDesktopActivity(this, 'apps_chaty');
  },
  onShow: function () {
    // 兜底：回到页面时罩子还在（任何原因卡住）立即拆除，绝不让它拦点击
    if (this.showCover) { this.showCover = false; }
    markDesktopActivity(this, 'apps_chaty');
    if (!this._chatyBridgeReady && this._initializeChatyPage && !this._chatyBridgeInitTimer) {
      this._initializeChatyPage(0);
    }
    // ★ 每次进入 chaty：已连接则请求最新身份（昵称/头像由服务端按砂糖云最新值返回）
    if (this.wsConnected && this._notifyBgEngine) {
      try { this._notifyBgEngine('refresh', {}); } catch (e) {}
    }
    // 桌面往返后原生层可能重绘丢掉滚动位置：对已打开会话补一次回底
    if (this.currentChat && this.messages && this.messages.length > 0) {
      var self = this;
      setTimeout(function () { self.scrollToBottom(true); }, 300);
    }
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_chaty');
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_chaty');
  },

  methods: {
    // 启动罩子：初始化完成后下一拍淡出。
    queueCoverReveal: function (t0) {
      var self = this;
      if (self._chatyPageDestroyed || self._coverQueued || self._coverRevealed) return;
      self._coverQueued = true;
      self._chatyCoverTimers.push(setTimeout(function () { self.revealCover(); }, 0));
    },
    revealCover: function () {
      var self = this;
      if (self._chatyPageDestroyed || self._coverRevealed) return;
      self._coverRevealed = true;
      if (self._coverRevealTimer) { clearTimeout(self._coverRevealTimer); self._coverRevealTimer = null; }
      // 不用 CSS transition：笔端 Weex 移除“正处于过渡中的全屏视图”会留下
      // 看不见的原生残影层，继续拦截点击（设置/头像/按钮全点不动的根源）。
      // 改两步手写降透明度，随后 v-if 拆除；再叠多重冗余兜底
      self.coverOpacity = 0.5;
      self._chatyCoverTimers.push(setTimeout(function () { if (!self._chatyPageDestroyed) self.showCover = false; }, 130));
      self._chatyCoverTimers.push(setTimeout(function () { if (!self._chatyPageDestroyed) self.showCover = false; }, 1500));
      self._chatyCoverTimers.push(setTimeout(function () { if (!self._chatyPageDestroyed) self.showCover = false; }, 4000));
    },
    forceHideCover: function () {
      // 点罩子任意处立即拆除（当“跳过动画”用）；同时是兜底自愈入口
      this._coverQueued = true;
      this._coverRevealed = true;
      this.showCover = false;
    },
    friendDeviceTypeOf: function (id) {
      var sid = String(id || '');
      // 模板里每个会话/群消息行的设备标签都会调本方法（同一行还调 2 次），
      // 未缓存时每帧是对 friendList 的几十次线性扫描。400ms 短 TTL 与
      // getAvatarUrl 同理：渲染突发全部命中，设备类型变更最多晚 400ms。
      var cache = this._friendDeviceTypeCache;
      if (!cache) cache = this._friendDeviceTypeCache = {};
      var now = Date.now();
      var hit = cache[sid];
      if (hit && hit.expire > now) return hit.value;
      var value = '';
      if (this.onlineUsers && this.onlineUsers[sid] && this.onlineUsers[sid].deviceType) {
        value = this.onlineUsers[sid].deviceType;
      } else if (Array.isArray(this.friendList)) {
        for (var i = 0; i < this.friendList.length; i++) {
          if (String(this.friendList[i].user_id) === sid && this.friendList[i].device_type) {
            value = this.friendList[i].device_type;
            break;
          }
        }
      }
      cache[sid] = { expire: now + 400, value: value };
      return value;
    },

    isSelfId: function (id) {
      return chatyIsSelfId(id, this.selfId);
    },
    noop: function () {},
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
    isUserOnline: function (userId) {
      var info = this.onlineUsers[String(userId)];
      return !!(info && info.online);
    },
    getOnlineUserInfo: function (userId) {
      var uid = String(userId || '');
      if (!uid) return null;
      var info = this.onlineUsers[uid];
      if (info) return info;
      return {
        userId: uid,
        nickname: uid,
        avatar: '',
        battery: -1,
        batteryStatus: '',
        activityStatus: '',
        online: false
      };
    },
    shouldShowChargingIcon: function (status) {
      var s = String(status || '').trim().toLowerCase();
      return s === 'charging' || s === 'full';
    },
    formatBatteryStatus: function (status) {
      if (this.shouldShowChargingIcon(status)) {
        return '充电中';
      }
      return '';
    },
    formatOnlineStatusText: function (info) {
      if (!info) return '离线';
      if (info.online !== true) return '离线';
      var parts = [];
      if (info.battery !== undefined && info.battery !== null && Number(info.battery) >= 0) {
        parts.push(parseInt(info.battery, 10) + '%');
      }
      var batteryStatus = this.formatBatteryStatus(info.batteryStatus);
      if (batteryStatus) parts.push(batteryStatus);
      if (info.activityStatus) parts.push(String(info.activityStatus));
      if (parts.length > 0) return parts.join(' · ');
      return '在线';
    },
    formatFriendStatusText: function (friend) {
      if (!friend) return '离线';
      var info = this.getOnlineUserInfo(friend.user_id);
      if (!info && friend._online === false) return '离线';
      return this.formatOnlineStatusText(info || {
        battery: friend._battery,
        batteryStatus: friend._batteryStatus,
        activityStatus: friend._activityStatus,
        online: !!friend._online
      });
    },
    formatUserStatusText: function (userId) {
      return this.formatOnlineStatusText(this.getOnlineUserInfo(userId));
    },
    formatCurrentChatSubtext: function (chat) {
      if (!chat) return '';
      if (chat.type === 'group') {
        var g = this.currentGroupInfo;
        var cnt = g && g.member_count ? g.member_count : 0;
        return cnt ? ('群聊 · ' + cnt + ' 人') : '群聊';
      }
      var info = this.getOnlineUserInfo(chat.id);
      var statusText = this.formatOnlineStatusText(info);
      return statusText ? ('私聊 · ' + statusText) : '私聊';
    },
    getMemeSrc: function (id) {
      var key = String(id || '').trim();
      if (!key || !Array.isArray(this.memeList)) return '';
      for (var i = 0; i < this.memeList.length; i++) {
        var meme = this.memeList[i];
        if (meme && meme.id === key) return meme.src || '';
      }
      return '';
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
        else if (part.type === 'at') out.push('@' + (part.name || this.getAtName(part.qq, message) || part.qq || '用户'));
        else if (part.type === 'image') out.push('[图片]');
        else if (part.type === 'meme') out.push('[表情包]');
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
    measureChatCapsuleTextUnits: function (text) {
      var s = String(text || '');
      var units = 0;
      for (var i = 0; i < s.length; i++) {
        var code = s.charCodeAt(i);
        if (code <= 127) {
          units += (s.charAt(i) === ' ' ? 0.5 : 1);
        } else {
          units += 1.8;
        }
      }
      return units;
    },
    getCurrentChatCapsuleWidth: function (chat) {
      if (!chat) return 180;
      var titleUnits = this.measureChatCapsuleTextUnits(chat.name || '');
      var subUnits = this.measureChatCapsuleTextUnits(this.formatCurrentChatSubtext(chat));
      var textWidth = Math.max(titleUnits * 8.5, subUnits * 6.2);
      var width = Math.round(68 + textWidth);
      if (width < 156) width = 156;
      if (width > 280) width = 280;
      return width;
    },
    resetForegroundSessionState: function () {
      if (this.failPendingOutgoingMessages) this.failPendingOutgoingMessages('会话已刷新');
      this.currentChat = null;
      this.selectedMsg = null;
      this.selectedGroupMember = null;
      this.selectedContact = null;
      this.pendingImages = [];
      this.messageStore = {};
      this.messageWindowState = {};
      this.messages = [];
      this.processedMsgIds = {};
      this.pendingOutgoingByEcho = {};
      this.localMessageSeed = 0;
      this.loadingHistory = false;
      this.historyLoaded = false;
      this.displayCount = 50;
    },
    initDatabase: function () {
      if (!this.$qqDbase || this.dbInitialized) return;
      try {
        var testRead = this.$qqDbase.read(CHATY_DB_KEY_INIT);
        if (!testRead) this.$qqDbase.write(CHATY_DB_KEY_INIT, { initialized: true, version: 1 });
        this.dbInitialized = true;
      } catch (e) {}
    },
    loadSettings: function () {
      this.loadDesktopNoticeMode();
      this.loadPopupNoticeMode();
      this.loadSideCollapsedState();
      this.wsUrl = DEFAULT_WS_URL;
      this.wsToken = '';
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read(CHATY_DB_KEY_WS_CONFIG);
        if (saved) {
          // 不考虑用户选择的线路，强制使用固定地址
          this.wsUrl = DEFAULT_WS_URL;
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.transportMac) this.transportMac = saved.transportMac;
          if (saved.selfId) this.selfId = saved.selfId;
          if (saved.selfNick) this.selfNick = saved.selfNick;
          this.sugarAuth = saved.sugarAuth === true;
        }
      } catch (e) {}
    },
    // saveSettings 使用 mixin 提供的实现（writeChatyConfig，带模块级缓存），
    // 不再覆盖——页面原版每次都是整份配置读+写。
    loadDesktopNoticeMode: function () {
      if (!this.$qqDbase) { this.desktopNoticeEnabled = true; return; }
      try {
        var val = this.$qqDbase.read(CHATY_DB_KEY_DESKTOP_NOTICE);
        this.desktopNoticeEnabled = (val !== false);
      } catch (e) {
        this.desktopNoticeEnabled = true;
      }
    },
    saveDesktopNoticeMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write(CHATY_DB_KEY_DESKTOP_NOTICE, this.desktopNoticeEnabled); } catch (e) {}
    },
    loadPopupNoticeMode: function () {
      if (!this.$qqDbase) { this.popupNoticeEnabled = true; return; }
      try {
        var val = this.$qqDbase.read(CHATY_DB_KEY_POPUP_NOTICE);
        this.popupNoticeEnabled = (val !== false);
      } catch (e) {
        this.popupNoticeEnabled = true;
      }
    },
    savePopupNoticeMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write(CHATY_DB_KEY_POPUP_NOTICE, this.popupNoticeEnabled); } catch (e) {}
    },
    loadMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return [];
      try {
        var window = readChatyPageMsgWindow(this.$qqDbase, chatType, chatId, CHATY_DB_WINDOW_SHARDS);
        if (this.messageWindowState) {
          this.messageWindowState[chatType + '_' + chatId] = {
            startShard: window.startShard,
            endShard: window.endShard,
            latestShard: window.latestShard,
            totalMessages: window.totalMessages,
            hasOlder: window.hasOlder
          };
        }
        return window.messages || [];
      } catch (e) { return []; }
    },
    saveChatMessagesToDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var key = chatType + '_' + chatId;
        var msgs = this.messageStore[key] || [];
        var state = this.messageWindowState ? (this.messageWindowState[key] || null) : null;
        var startShard = state ? state.startShard : 0;
        var meta = persistChatyPageMsgWindow(this.$qqDbase, chatType, chatId, startShard, msgs);
        if (this.messageWindowState) {
          this.messageWindowState[key] = {
            startShard: startShard,
            endShard: meta.latestShard,
            latestShard: meta.latestShard,
            totalMessages: meta.totalMessages,
            hasOlder: startShard > 0
          };
        }
      } catch (e) {}
    },
    loadOlderMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return 0;
      var key = chatType + '_' + chatId;
      var state = this.messageWindowState && this.messageWindowState[key] ? this.messageWindowState[key] : null;
      if (!state || !state.hasOlder || state.startShard <= 0) return 0;
      var olderWindow = readChatyPageMsgWindow(this.$qqDbase, chatType, chatId, 1, state.startShard - 1);
      if (!olderWindow.messages || olderWindow.messages.length === 0) {
        this.messageWindowState[key] = {
          startShard: olderWindow.startShard,
          endShard: state.endShard,
          latestShard: state.latestShard,
          totalMessages: olderWindow.totalMessages,
          hasOlder: olderWindow.hasOlder
        };
        return 0;
      }
      var current = this.messageStore[key] || [];
      this.messageStore[key] = olderWindow.messages.concat(current);
      this.messageWindowState[key] = {
        startShard: olderWindow.startShard,
        endShard: Math.max(state.endShard, olderWindow.endShard),
        latestShard: Math.max(state.latestShard, olderWindow.latestShard),
        totalMessages: olderWindow.totalMessages,
        hasOlder: olderWindow.hasOlder
      };
      if (this.currentChat && this.currentChat.type === chatType && String(this.currentChat.id) === String(chatId)) {
        this.messages = this.messageStore[key];
      }
      return olderWindow.messages.length;
    },
    loadAllChatsFromDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var chatData = this.$qqDbase.read(CHATY_DB_KEY_CHAT_LIST) || [];
        if (chatData.length > 0) this.chatList = chatData;
      } catch (e) {}
    },
    loadCachedListsFromDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var groups = this.$qqDbase.read('chaty_bg_groups');
        if (Array.isArray(groups) && groups.length > 0) this.groupList = groups;
      } catch (e) {}
      try {
        var friends = this.$qqDbase.read('chaty_bg_friends');
        if (Array.isArray(friends) && friends.length > 0) this.friendList = friends;
      } catch (e) {}
    },
    saveChatListToDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try { this.$qqDbase.write(CHATY_DB_KEY_CHAT_LIST, this.chatList); } catch (e) {}
    },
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
    refreshData: function () {
      this.resetForegroundSessionState();
      this.loadAllChatsFromDB();
      this._listOffset = 0; this._messageOffset = 0;
      this.loadCachedListsFromDB();
      if (this._fullSyncFromDB) this._fullSyncFromDB();
      if (this._notifyBgEngine) this._notifyBgEngine('refresh', {});
      this.setupFixedConnection();
    },
    disconnectCurrentConnection: function () {
      this.disconnectWS();
      if (this._stopBgSync) this._stopBgSync();
      this.showSettings = false;
    },
    toggleDesktopNotice: function () {
      this.desktopNoticeEnabled = !this.desktopNoticeEnabled;
      this.saveDesktopNoticeMode();
      if (this._notifyBgEngine) {
        this._notifyBgEngine('set_desktop_notice', {
          enabled: this.desktopNoticeEnabled
        });
      }
    },
    togglePopupNotice: function () {
      this.popupNoticeEnabled = !this.popupNoticeEnabled;
      this.savePopupNoticeMode();
      if (this._notifyBgEngine) {
        this._notifyBgEngine('set_popup_notice', {
          enabled: this.popupNoticeEnabled
        });
      }
    },
    validateNickname: function (nickname) {
      var val = String(nickname || '').replace(/\s+/g, ' ').trim();
      var len = Array.from(val).length;
      if (!val) return { ok: false, message: '昵称不能为空' };
      if (len < 2) return { ok: false, message: '昵称至少需要 2 个字符' };
      if (len > 16) return { ok: false, message: '昵称不能超过 16 个字符' };
      if (/[\u0000-\u001f\u007f]/.test(val)) return { ok: false, message: '昵称包含非法控制字符' };
      if (/[<>{}\[\]\\]/.test(val)) return { ok: false, message: '昵称不能包含特殊括号字符' };
      return { ok: true, value: val };
    },
    submitNicknameChange: function (nickname) {
      if (!this.wsConnected) {
        this.toast('当前未连接，无法修改昵称');
        return;
      }
      var echo = 'set_profile_' + (++this.echoCounter);
      this._pendingNickEcho = echo;
      this._pendingNickValue = nickname;
      this.wsSend({
        action: 'set_profile',
        params: { nickname: nickname },
        echo: echo
      });
      this.toast('昵称修改请求已发送');
      this.showSettings = false;
    },
    editNickname: function () {
      var self = this;
      self.callKeyboard(self.selfNick || '', function (val) {
        var checked = self.validateNickname(val);
        if (!checked.ok) {
          self.toast(checked.message);
          return;
        }
        if (checked.value === String(self.selfNick || '').trim()) {
          self.toast('昵称未变化');
          return;
        }
        self.submitNicknameChange(checked.value);
      });
    },
    setupFixedConnection: function (force) {
      this.wsUrl = DEFAULT_WS_URL;
      // _startBgSync 内部会调用 _fullSyncFromDB，首次进入时已完成全量同步；
      // 手动刷新场景由 refreshData 自己先调 _fullSyncFromDB，这里不再重复
      if (this._startBgSync) this._startBgSync();
      if (force !== true && this._bgStateSeen && this.wsConnected) return;

      var self = this;

      // 原有流程：获取本机 MAC 并以本机身份连接（未验证/验证失败时回退）
      var connectLocal = function () {
        var macVal = '';

        if (self.shell && self.shell.getWlan0Address) {
          try { macVal = self.shell.getWlan0Address(); } catch (e) {}
        }

        var applyMacAndConnect = function (mac) {
          var token = String(mac || '').trim();
          if (!token && self.shell && self.shell.exec) {
            try {
              var r = self.shell.exec('cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null');
              if (r && typeof r.output === 'string') token = String(r.output || '').trim();
            } catch (e) {}
          }
          if (!token) token = 'unknown';
          self.wsToken = token;
          self.transportMac = token;
          self.sugarAuth = false;
          if (!self.selfId || self.selfId === 'unknown') {
            self.selfId = (token && token !== 'unknown' && token.indexOf('_') < 0) ? token + '_rk' : token;
          }
          if (!self.selfNick) {
            var rawMac = token.replace(/:/g, '');
            self.selfNick = rawMac.length >= 4 ? rawMac.slice(-4) : (rawMac || 'User');
          }
          self.saveSettings();
          // Chaty 页面只负责补齐配置并唤醒后台常驻连接，不再持有前台直连状态机。
          self.connectWS(force);
        };

        if (macVal && typeof macVal.then === 'function') {
          try { macVal.then(function (v) { applyMacAndConnect(v); }).catch(function () { applyMacAndConnect(''); }); } catch (e) { applyMacAndConnect(''); }
        } else {
          applyMacAndConnect(macVal);
        }
      };

      // ★ 启动时先等砂糖云账号验证：验证通过则用砂糖云 cookie 作为 chaty 的访问 token 登录；
      //   验证结果三态：cookie=有效；'expired'=服务端明确判定过期且账号密码重登也明确失败；
      //   null=网络异常/结果不明——保持登录态不动，继续用本地 cookie 尝试连接
      this.verifySugarCookieForChaty(function (cookie) {
        if (cookie && cookie !== 'expired') {
          self.wsToken = cookie;
          self.sugarAuth = true;
          // 异步补本机 MAC 到 transportMac（mac_address 字段用），
          // 避免后台引擎因缺 transportMac 触发身份重解析覆盖 cookie token
          var macVal = '';
          if (self.shell && self.shell.getWlan0Address) {
            try { macVal = self.shell.getWlan0Address(); } catch (e) {}
          }
          var applyMacAndConnect = function (mac) {
            var macToken = String(mac || '').trim();
            if (!macToken && self.shell && self.shell.exec) {
              try {
                var r = self.shell.exec('cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null');
                if (r && typeof r.output === 'string') macToken = String(r.output || '').trim();
              } catch (e) {}
            }
            self.transportMac = macToken;
            // selfId/selfNick 先用 MAC 兜底，服务端 bg_login 返回后会回填砂糖云身份
            if (!self.selfId || self.selfId === 'unknown') {
              self.selfId = (macToken && macToken.indexOf('_') < 0) ? macToken + '_rk' : macToken;
            }
            if (!self.selfNick) {
              var rawMac = macToken.replace(/:/g, '');
              self.selfNick = rawMac.length >= 4 ? rawMac.slice(-4) : (rawMac || 'User');
            }
            self.saveSettings();
            // Chaty 页面只负责补齐配置并唤醒后台常驻连接，不再持有前台直连状态机。
            self.connectWS(force);
          };
          if (macVal && typeof macVal.then === 'function') {
            try { macVal.then(function (v) { applyMacAndConnect(v); }).catch(function () { applyMacAndConnect(''); }); } catch (e) { applyMacAndConnect(''); }
          } else {
            applyMacAndConnect(macVal);
          }
        } else if (cookie === 'expired') {
          // 服务端明确判定登录过期 + 保存的账号密码重登也明确失败 → 才清除登录态
          self.sugarAuth = false;
          try { self.$qqDbase.write('sys_login_session', null); } catch (e) {}
          self._sugarAuthWarned = true;
          self.toast('砂糖云登录已过期，请重新登录');
          connectLocal();
        } else {
          // 网络异常/结果不明：登录态原样保留，仍用本地 cookie 连接；
          // 若 cookie 真失效，由后台引擎收到明确鉴权拒绝后再走回退
          var keepSaved = null;
          try { keepSaved = self.$qqDbase.read('sys_login_session'); } catch (e) {}
          var keepCookie = (keepSaved && keepSaved.cookie) ? String(keepSaved.cookie || '') : '';
          if (keepCookie) {
            self.wsToken = keepCookie;
            self.sugarAuth = true;
            self.connectWS(force);
          } else {
            connectLocal();
          }
        }
      });
    },
    // ==========================================
    // ★ 砂糖云账号验证（自 desktop 账户系统逻辑复用）：
    // 启动时验证砂糖云 cookie 有效性，验证通过则把 cookie 直接作为 chaty 的访问 token
    // ==========================================

    /** 验证砂糖云 cookie：有效返回 cookie；过期自动刷新后返回新 cookie；失败返回 null */
    verifySugarCookieForChaty: function (cb) {
      var self = this;
      var cookie = null;
      var saved = null;

      if (this.$qqDbase && this.$qqDbase.read) {
        try { saved = this.$qqDbase.read('sys_login_session'); } catch (e) {}
      }
      if (saved && saved.cookie) cookie = String(saved.cookie || '');

      if (!cookie || !this.Fetch || typeof this.Fetch.fetch !== 'function') {
        if (typeof cb === 'function') cb(null);
        return;
      }

      this.Fetch.fetch(
        AUTH_GET_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: cookie }),
          timeout: 10,
          verifySSL: false
        }
      ).then(function (res) {
        var result = null;
        try { result = res.json(); } catch (e) {
          try { result = JSON.parse(res.text()); } catch (e2) {}
        }

        if (result && result.code === 1) {
          // 验证通过 → 用砂糖云 cookie 作 token
          if (typeof cb === 'function') cb(cookie);
        } else if (result && result.code === 0) {
          if(self.$qqDbase&&self.$qqDbase.rejectSession){self.$qqDbase.rejectSession(cookie);if(typeof cb==='function')cb('expired');return;}
          // 凭证失效（服务端明确返回"请登录"）→ 尝试用本地账号密码自动刷新；
          // 重登明确失败（'expired'）才判定登录过期，网络异常（null）不登出
          self.refreshSugarCookieForChaty(function (newCookie) {
            if (typeof cb === 'function') cb(newCookie || 'expired');
          });
        } else {
          if (typeof cb === 'function') cb(null);
        }
      }).catch(function () {
        // 网络异常/超时：结果不明，不算登录过期
        if (typeof cb === 'function') cb(null);
      });
    },

    /** 使用本地保存的砂糖云账号密码刷新 cookie 并回写登录态 */
    refreshSugarCookieForChaty: function (cb) {
      var self = this;
      var saved = null;

      if (this.$qqDbase && this.$qqDbase.read) {
        try { saved = this.$qqDbase.read('sys_login_session'); } catch (e) {}
      }

      var id = saved && saved.id ? String(saved.id || '') : '';
      var pw = saved && saved.pw ? String(saved.pw || '') : '';
      var account = id.replace('@qq.com', '').trim();

      if (!id || !pw || !account || !this.Fetch || typeof this.Fetch.fetch !== 'function') {
        if (typeof cb === 'function') cb(null);
        return;
      }

      this.Fetch.fetch(
        AUTH_LOGIN_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: account, pw: pw }),
          timeout: 15,
          verifySSL: false
        }
      ).then(function (res) {
        var result = null;
        try { result = res.json(); } catch (e) {
          try { result = JSON.parse(res.text()); } catch (e2) {}
        }

        if (result && result.code === 1 && result.cookie) {
          // 刷新成功 → 回写本地登录态（desktop/设置页共享该 key）
          var updated = Object.assign({}, saved || {}, { cookie: result.cookie });
          try { self.$qqDbase.write('sys_login_session', updated); } catch (e) {}
          if (typeof cb === 'function') cb(result.cookie);
        } else if (result) {
          // 服务端明确答复但登录被拒 → 真过期
          if (typeof cb === 'function') cb('expired');
        } else {
          if (typeof cb === 'function') cb(null);
        }
      }).catch(function () {
        // 网络异常/超时：无法判定，不算登录过期
        if (typeof cb === 'function') cb(null);
      });
    },
    toast: function (msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: String(msg || ''), duration: 1.5 });
      }
    },
    openAddCard: function () { this.showAddCard = true; },
    // rail 选项卡开关：点一下打开对应列表，再点同一个收起
    onRailTabTap: function (tab) {
      this.profileOpen = false; // 个人主页与消息页同级：切导航即切走
      if (this.sideCollapsed || this.activeTab !== tab) {
        this.activeTab = tab;
        this.setSideCollapsed(false);
        // 进联系人/会话/群组页回第一页（上次翻页位置多半已过期）
        if (tab === 'contacts') this.contactsPage = 1;
        if (tab === 'chats') this.chatsPage = 1;
        if (tab === 'groups') this.groupsPage = 1;
      } else {
        this.setSideCollapsed(true);
      }
    },
    toggleContactsShowAll: function () {
      this.contactsShowAll = !this.contactsShowAll; // watcher 会回第一页
    },
    loadMoreContacts: function () {
      this.contactsPage = (this.contactsPage || 1) + 1;
    },
    loadMoreChats: function () {
      this.chatsPage = (this.chatsPage || 1) + 1;
    },
    loadMoreGroups: function () {
      this.groupsPage = (this.groupsPage || 1) + 1;
    },
    // 展开状态持久化：下次打开恢复上一次的收起/展开
    setSideCollapsed: function (v) {
      v = v === true;
      if (this.sideCollapsed === v) return;
      this.sideCollapsed = v;
      try { if (this.$qqDbase) this.$qqDbase.write(CHATY_DB_KEY_SIDE_COLLAPSED, v); } catch (e) {}
    },
    loadSideCollapsedState: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read(CHATY_DB_KEY_SIDE_COLLAPSED);
        if (saved === true || saved === false) this.sideCollapsed = saved;
      } catch (e) {}
    },
    openProfilePage: function () {
      this.profileOpen = true;
      this.profileTab = 'profile';
    },
    closeProfilePage: function () {
      this.profileOpen = false;
    },
    openGroupsTab: function () {
      this.profileOpen = false; // 个人主页与消息页同级：切导航即切走
      // 与其他选项卡一致的开关行为：已展开的群组页再点一次即收起
      if (!this.sideCollapsed && this.activeTab === 'groups') { this.setSideCollapsed(true); return; }
      this.setSideCollapsed(false);
      this.activeTab = 'groups';
      // 进群组页强制刷新群列表：先读缓存兜底，再全量拉取（修群列表不加载）
      try {
        var cached = this.$qqDbase && this.$qqDbase.read('chaty_bg_groups');
        if (Array.isArray(cached) && cached.length > 0) this.groupList = cached;
      } catch (e) {}
      if (this.wsConnected) {
        this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
        // ★ 原生引擎时同时走 request 通道兑底（echo 事件桥疑似断链，双通道谁通走谁）
        if (this.$chatyBgChaty && typeof this._chatyFetchGroupsViaRequest === 'function') {
          this._chatyFetchGroupsViaRequest();
        }
      }
    },
    closeAddCard: function () { this.showAddCard = false; },
    addCardCreate: function () { this.closeAddCard(); this.openCreateGroup(); },
    addCardJoin: function () { this.closeAddCard(); this.openJoinGroup(); },
    getTimestampParts: function () {
      var n = new Date();
      var date = '' + n.getFullYear() + String(n.getMonth() + 1).padStart(2, '0') + String(n.getDate()).padStart(2, '0');
      var time = String(n.getHours()).padStart(2, '0') + String(n.getMinutes()).padStart(2, '0') + String(n.getSeconds()).padStart(2, '0');
      var ms = String(n.getMilliseconds()).padStart(3, '0');
      return { date: date, time: time, ms: ms };
    },
    formatDateParts: function (date) {
      return {
        year: date.getFullYear(),
        month: String(date.getMonth() + 1).padStart(2, '0'),
        day: String(date.getDate()).padStart(2, '0'),
        hour: String(date.getHours()).padStart(2, '0'),
        minute: String(date.getMinutes()).padStart(2, '0')
      };
    },
    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(Number(ts) * 1000);
      if (isNaN(d.getTime())) return '';
      var now = new Date();
      var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      var dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      var dayDiff = Math.round((todayStart - dayStart) / 86400000);
      var dateParts = this.formatDateParts(d);
      var timeText = dateParts.hour + ':' + dateParts.minute;
      if (dayDiff <= 0) return timeText;
      if (dayDiff === 1) return '昨天';
      if (dayDiff === 2) return '前天';
      if (d.getFullYear() === now.getFullYear()) {
        return parseInt(dateParts.month, 10) + '/' + parseInt(dateParts.day, 10);
      }
      return d.getFullYear() + '/' + parseInt(dateParts.month, 10) + '/' + parseInt(dateParts.day, 10);
    },

    shouldShowTimeSeparator: function (m, i) {
      if (!m || !m.time) return false;
      if (i <= 0) return true;
      var prev = this.displayedMessages[i - 1];
      if (!prev || !prev.time) return true;
      // 与上一条消息间隔超过 5 分钟才显示时间分隔
      return (Number(m.time) - Number(prev.time)) >= 300;
    },
    buildSavedImageFileName: function (ext) {
      var ts = this.getTimestampParts();
      return 'IMG_' + ts.date + '_' + ts.time + '_' + ts.ms + '_CHATY' + ext;
    },
    getMessageIdentity: function (m) {
      if (!m) return 'empty';
      if (m.msgId) return 'msg_' + String(m.msgId);
      if (m.localId) return 'local_' + String(m.localId);
      var senderId = String(m.senderId || 'u');
      var time = String(m.time || 0);
      var raw = String(m.raw || m.text || '').replace(/[^\w]+/g, '_').slice(0, 32);
      return 'fallback_' + senderId + '_' + time + '_' + raw;
    },
    messageDomRef: function (m) {
      return 'msgNode_' + this.getMessageIdentity(m);
    },
    scrollToMessageRef: function (refName, offset) {
      var self = this;
      if (!refName || !self.$page || !self.$page.$dom || !self.$page.$dom.scrollToElement) return;
      var run = function () {
        try {
          var refs = self.$refs[refName];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (el) {
            self.$page.$dom.scrollToElement(el, { offset: typeof offset === 'number' ? offset : -12 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () {
          setTimeout(run, 30);
          setTimeout(run, 90);
        });
      } else {
        setTimeout(run, 60);
      }
    },
    loadMoreMessages: function () {
      if (!this.currentChat) return;
      var previousTop = this.displayedMessages && this.displayedMessages.length > 0 ? this.displayedMessages[0] : null;
      var previousTopRef = previousTop ? this.messageDomRef(previousTop) : '';
      if (this.messages && this.messages.length > this.displayCount) {
        this.displayCount = Math.min(this.displayCount + 50, this.messages.length);
      } else {
        var loaded = this.loadOlderMessagesFromDB(this.currentChat.type, this.currentChat.id);
        if (loaded > 0) {
          this.displayCount = Math.min(this.displayCount + loaded, this.messages.length);
        } else {
          return;
        }
      }
      if (previousTopRef) {
        this.scrollToMessageRef(previousTopRef, -12);
      }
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
    stripFilePrefix: function (url) {
      return String(url || '').replace(/^file:\/\//, '');
    },
    execShell: function (cmd) {
      if (!this.shell || !this.shell.exec) return null;
      try { return this.shell.exec(cmd); } catch (e) { return null; }
    },
    getShellOutput: function (result) {
      if (result === null || result === undefined) return '';
      if (typeof result === 'string') return result;
      if (result && typeof result.output === 'string') return result.output;
      if (result && typeof result.stdout === 'string') return result.stdout;
      return '';
    },
    escapeShellDoubleQuoted: function (text) {
      return String(text === null || text === undefined ? '' : text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },
    fileExists: function (path) {
      if (!this.shell || !this.shell.exec || !path) return false;
      try {
        var res = this.shell.exec('sh -c "test -f \\"' + this.escapeShellDoubleQuoted(path) + '\\" && echo 1 || echo 0"');
        return this.getShellOutput(res).trim() === '1';
      } catch (e) {
        return false;
      }
    },
    ensureAlbumDir: function () {
      this.execShell('mkdir -p "' + ALBUM_DIR + '"');
    },
    stopSavePoll: function () {
      if (this._savePollTimer) { clearInterval(this._savePollTimer); this._savePollTimer = null; }
    },
    cleanupSaveHandle: function () {
      if (this._saveHandle) {
        try { this._saveHandle.destroy(); } catch (e) {}
        this._saveHandle = null;
      }
      this.stopSavePoll();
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

      var ext = self.guessImageExt(src);
      var fileName = self.buildSavedImageFileName(ext);
      var savePath = ALBUM_DIR + '/' + fileName;

      // 本地文件复制
      if (src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        var realPath = self.stripFilePrefix(src);
        self.execShell('cp -f "' + self.escapeShellDoubleQuoted(realPath) + '" "' + self.escapeShellDoubleQuoted(savePath) + '"');
        if (self.fileExists(savePath)) self.toast('已保存到相册');
        else self.toast('保存失败');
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

      // ★ 修复2：完全参照 Bilibili 的 poll 模式
      self._savePollTimer = setInterval(function () {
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
          if (self.fileExists(savePath)) self.toast('已保存到相册');
          else self.toast('保存失败');
          self._savingViewerImage = false;
        } else if (isError) {
          self.cleanupSaveHandle();
          self.toast('保存失败');
          self._savingViewerImage = false;
        }
      }, 200);
    },

    openGallery: function() {
      if (this.isSystemNoticeNoMedia) { this.toast('系统通知仅支持发送文字'); return; }
      var self = this;
      if (!this.currentChat) return;
      if (typeof $falcon === 'undefined') return;
      
      var now = Date.now();
      if (this._lastGalleryClick && (now - this._lastGalleryClick < 1000)) return;
      this._lastGalleryClick = now;
      
      try {
        if (this._galleryHandler) {
          try { $falcon.off('tools_gallery', this._galleryHandler); } catch(e){}
        }
        this._galleryHandler = function(e) {
          try { $falcon.off('tools_gallery', self._galleryHandler); } catch(e){}
          self._galleryHandler = null;
          var p = '';
          if (typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          if (!p) return;
          self.uploadImageToPending(p);
        };
        $falcon.on('tools_gallery', this._galleryHandler);
        $falcon.navTo('tools_gallery', { from: 'apps_chaty' });
      } catch(e) {
      }
    },
    openMemePicker: function () {
      if (this.isSystemNoticeNoMedia) { this.toast('系统通知仅支持发送文字'); return; }
      if (!this.currentChat) return;
      this.showMemePicker = true;
    },
    closeMemePicker: function () {
      this.showMemePicker = false;
    },
    sendMeme: function (meme) {
      if (!meme || !meme.id) return;
      if (!this.currentChat) return;
      if (!this.wsConnected) {
        this.toast('当前未连接');
        return;
      }
      var token = buildChatyMemeToken(meme.id);
      if (!token) return;
      this.showMemePicker = false;
      this.doSend(token);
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

      self.pendingImages.push('file://' + path);
    },

    removePendingImage: function(index) {
      this.pendingImages.splice(index, 1);
    },

    handleSendClick: function() {
      // 系统通知会话对普通用户也开放文字输入（v2.0.49：私聊发「更新」升级）
      if (this.pendingImages && this.pendingImages.length > 0) {
        // 如果有选中的图片，直接发送图片（不弹出键盘）
        this.sendWithImages('');
      } else {
        // 否则正常弹出键盘
        this.openInputKB();
      }
    },

    openInputKB: function () {
      if (!this.currentChat) return;
      if (!this.wsConnected) { this.toast('尚未连接，请连接后重试'); return; }
      
      var self = this;
      self.callKeyboard(self._chatyDraftText || '', function (val) {
        var text = (val || '').trim();
        if (text.length > 0 || self.pendingImages.length > 0) {
          self._chatyDraftText = text;
          if (self.sendWithImages(text)) self._chatyDraftText = '';
        }
      });
    },

    sendWithImages: function(text) {
      var msg = text || '';
      if (this.pendingImages && this.pendingImages.length > 0) {
        for (var i = 0; i < this.pendingImages.length; i++) {
          var img = this.pendingImages[i];
          var fileVal = img;
          msg += '[CQ:image,file=' + fileVal + ']';
        }
      }
      if (msg) {
        if (this.doSend(msg) === true) { this.pendingImages = []; return true; }
        return false;
      }
    },

    openImageViewer: function(url) {
      if(url) {
        this.updateScreenSize();
        this.viewerScale = VIEWER_SCALE_MIN;
        this.viewerImageUrl = url;
        this.viewerVisible = true;
      }
    },
    
    closeImageViewer: function() {
      this.viewerScale = VIEWER_SCALE_MIN;
      this.viewerVisible = false;
      this.viewerImageUrl = '';
    },

    // ========== 新增：获取 @ 对象的昵称 ==========
    getAtName: function(qq, message) {
      if (!qq) return '用户';
      if (String(qq) === 'all') return '全体成员';
      var name = this.findFriendName(qq);
      if (name && name !== String(qq)) return name;
      if (this.currentChat && this.currentChat.type === 'private' && String(this.currentChat.id) === String(qq)) {
        return this.currentChat.name || qq;
      }
      if (this.isSelfId(qq)) {
        return this.selfNick || qq;
      }
      if (message && String(message.senderId) === String(qq) && message.senderName) {
        return message.senderName;
      }
      if (this.messages && this.messages.length > 0) {
        for (var i = this.messages.length - 1; i >= 0; i--) {
          var item = this.messages[i];
          if (String(item.senderId) === String(qq) && item.senderName) {
            return item.senderName;
          }
        }
      }
      return qq; // 如果找不到昵称，返回 QQ 号兜底
    },

    // ========== 新增：获取被回复消息的真实内容 ==========
    getReplyText: function(p) {
      var full = this.resolveReplyFullText(p);
      return String(full || '').replace(/\r?\n/g, ' ');
    },
    getReplyParts: function (m) {
      // 每行渲染要调 3 次（v-for + getBodyParts 的 v-if/v-for 配套），
      // 与 getMsgParts 一样把过滤结果缓存在消息对象上；撤回会改 parts
      // 语义，recalled 时不读不写缓存。
      if (m && !m.recalled && m._replyParts) return m._replyParts;
      var parts = this.getMsgParts(m);
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (parts[i] && parts[i].type === 'reply') out.push(parts[i]);
      }
      if (m && !m.recalled && Array.isArray(m.parts)) m._replyParts = out;
      return out;
    },
    getBodyParts: function (m) {
      if (m && !m.recalled && m._bodyParts) return m._bodyParts;
      var parts = this.getMsgParts(m);
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i] || parts[i].type === 'reply') continue;
        out.push(parts[i]);
      }
      if (m && !m.recalled && Array.isArray(m.parts)) m._bodyParts = out;
      return out;
    },

    isMessageGroupContinuation: function (m, index) {
      if (!m || index <= 0) return false;
      var previous = this.displayedMessages[index - 1];
      if (!previous || !this.canGroupMessages(previous, m)) return false;
      return true;
    },

    canGroupMessages: function (previous, current) {
      if (!previous || !current) return false;
      if (previous.recalled || current.recalled) return false;
      if (previous.isSystem || current.isSystem || previous.system || current.system || previous.isNotice || current.isNotice || previous.notice || current.notice) return false;
      // 系统通知发的消息（群管理事件/私聊官方会话）永不与普通消息贴合
      if (String(previous.senderId || '') === 'system_notice' || String(current.senderId || '') === 'system_notice') return false;
      if (previous.isTimeDivider || current.isTimeDivider || previous.timeDivider || current.timeDivider || previous.showTimeDivider || current.showTimeDivider) return false;
      if (previous.type && previous.type !== 'message') return false;
      if (current.type && current.type !== 'message') return false;
      if (previous.sendStatus === 'sending' || previous.sendStatus === 'failed' || current.sendStatus === 'sending' || current.sendStatus === 'failed') return false;
      if (!!previous.isSelf !== !!current.isSelf) return false;
      if (String(previous.senderId || '') !== String(current.senderId || '')) return false;
      if (!previous.senderId || !current.senderId) return false;
      // 与上一条间隔超过 5 分钟会显示时间分隔条，视为新一组，不再贴合
      if (previous.time && current.time && (Number(current.time) - Number(previous.time)) >= 300) return false;
      var previousParts = this.getMsgParts(previous);
      var currentParts = this.getMsgParts(current);
      if (!Array.isArray(previousParts) || !Array.isArray(currentParts)) return false;
      if (previousParts.some(function (part) { return !part || part.type !== 'text'; })) return false;
      if (currentParts.some(function (part) { return !part || part.type !== 'text'; })) return false;
      return true;
    },

    messageRenderKey: function(m, i) {
      if (m && m.msgId) return 'msg_' + m.msgId;
      if (m && m.localId) return 'local_' + m.localId;
      return 'fallback_' + [m && m.senderId ? m.senderId : 'u', m && m.time ? m.time : 0, i].join('_');
    },

    getMessageMetaText: function(m) {
      if (!m) return '';
      if (m.sendStatus === 'sending') return '发送中';
      if (m.sendStatus === 'failed') return m.sendError || '发送失败';
      return '';
    },

    onAvatarClick: function(m) {
      if (!m || m.isSelf) return;
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      this.selectedGroupMember = {
        userId: String(m.senderId),
        name: m.senderName || this.findFriendName(m.senderId) || String(m.senderId)
      };
    },

    atGroupMember: function() {
      if (!this.selectedGroupMember || !this.currentChat) return;
      if (!this.wsConnected) return;
      var prefix = '[CQ:at,qq=' + this.selectedGroupMember.userId + '] ';
      var self = this;
      self.selectedGroupMember = null;
      self.callKeyboard(prefix, function(val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    privateChatMember: function() {
      if (!this.selectedGroupMember) return;
      var uid = this.selectedGroupMember.userId;
      var name = this.selectedGroupMember.name;
      this.selectedGroupMember = null;
      this.ensureChatAndOpen('private', uid, name);
    },

    // ========== 屏蔽用户 ==========
    toggleBlockGroupMember: function() {
      if (!this.selectedGroupMember) return;
      var uid = this.selectedGroupMember.userId;
      var blocked = this.toggleBlockUser(uid);
      this.selectedGroupMember = null;
      this.toast(blocked ? '已屏蔽该用户，其消息将不再接收' : '已解除屏蔽');
    },

    toggleBlockContact: function() {
      if (!this.selectedContact) return;
      var uid = this.selectedContact.user_id;
      var blocked = this.toggleBlockUser(uid);
      this.selectedContact = null;
      this.toast(blocked ? '已屏蔽该用户，其消息将不再接收' : '已解除屏蔽');
    },

    toggleBlockCurrentChatUser: function() {
      if (!this.currentChat || this.currentChat.type !== 'private') return;
      var blocked = this.toggleBlockUser(this.currentChat.id);
      this.toast(blocked ? '已屏蔽该用户，其消息将不再接收' : '已解除屏蔽');
      if (blocked) this.showChatSettings = false;
    },

    memberToggleBlock: function(mem) {
      if (!mem) return;
      var blocked = this.toggleBlockUser(mem.user_id);
      this.toast(blocked ? '已屏蔽该用户，其消息将不再接收' : '已解除屏蔽');
    },

    blockDisplayName: function(uid) {
      var name = this.findFriendName(uid);
      return name ? (name + ' · ' + uid) : String(uid);
    },

    // ========== v2.0.50 群管理 ==========
    openChatSettings: function () {
      this.showChatSettings = true;
      // 群聊顺带刷一次成员/公告状态（角标与公告卡实时）
      if (this.currentChat && this.currentChat.type === 'group' && this.wsConnected) {
        this.refreshGroupMembers();
        if (this.currentGroupInfo && this.currentGroupInfo.has_announcement && !this.groupAnnouncementData) {
          this.loadGroupAnnouncement();
        }
      }
    },
    fmtDate: function (ts) {
      if (!ts) return '';
      var d = new Date(Number(ts) * 1000);
      if (isNaN(d.getTime())) return '';
      var p = this.formatDateParts(d);
      return parseInt(p.month, 10) + '/' + parseInt(p.day, 10) + ' ' + p.hour + ':' + p.minute;
    },
    currentGroupIdNum: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return 0;
      return parseInt(this.currentChat.id, 10) || 0;
    },
    groupRoleOf: function (userId) {
      var s = String(userId || '');
      var list = this.groupMembers || [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i] || {};
        if (String(m.user_id) === s) return String(m.role || 'member');
      }
      return '';
    },
    refreshGroupMembers: function (cb) {
      var gid = this.currentGroupIdNum();
      if (!gid) { if (cb) cb(false, null, '非群聊'); return; }
      var self = this;
      this.groupMembersLoading = true;
      this._groupOpCall('get_group_member_list', { group_id: gid }, function (ok, data, msg) {
        self.groupMembersLoading = false;
        if (ok && Array.isArray(data)) {
          self.groupMembers = data;
        } else if (!ok) {
          self.toast('获取群成员失败：' + (msg || '未知错误'));
        }
        if (cb) cb(ok, data, msg);
      });
    },
    isMemberOnline: function (userId) {
      var s = String(userId || '');
      var info = this.onlineUsers && this.onlineUsers[s];
      return !!(info && info.online);
    },
    openGroupMemberManager: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      this.showChatSettings = false;
      this.showGroupMembers = true;
      this.groupMemberExpandedId = '';
      this.refreshGroupMembers();
    },
    closeGroupMemberManager: function () {
      this.showGroupMembers = false;
      this.groupMemberExpandedId = '';
    },
    toggleGroupMemberRow: function (mem) {
      if (!mem) return;
      var sid = String(mem.user_id);
      this.groupMemberExpandedId = this.groupMemberExpandedId === sid ? '' : sid;
    },
    memberCanSetAdmin: function (mem) {
      return !!(this.iAmGroupOwner && mem && !mem.is_owner && !this.isSelfId(mem.user_id));
    },
    memberCanKick: function (mem) {
      if (!mem || mem.is_owner || this.isSelfId(mem.user_id)) return false;
      if (this.iAmGroupOwner) return true;
      if (this.iAmGroupAdmin && String(mem.role || 'member') === 'member') return true;
      return false;
    },
    memberCanTransfer: function (mem) {
      return !!(this.iAmGroupOwner && mem && !mem.is_owner && !this.isSelfId(mem.user_id));
    },
    memberAt: function (mem) {
      if (!mem) return;
      var prefix = '[CQ:at,qq=' + mem.user_id + '] ';
      this.showGroupMembers = false;
      this.showChatSettings = false;
      var self = this;
      this.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },
    memberPrivateChat: function (mem) {
      if (!mem) return;
      var uid = String(mem.user_id);
      var name = mem.card || mem.nickname || uid;
      this.showGroupMembers = false;
      this.showChatSettings = false;
      this.ensureChatAndOpen('private', uid, name);
    },
    grpSetAdmin: function (mem, promote) {
      if (!mem) return;
      var self = this;
      var gid = this.currentGroupIdNum();
      var name = mem.card || mem.nickname || mem.user_id;
      this._groupOpCall('set_group_admin', { group_id: gid, user_id: mem.user_id, promote: !!promote }, function (ok, data, msg) {
        if (ok) {
          self.toast((promote ? '已将 ' : '已取消 ') + name + (promote ? ' 设为管理员' : ' 的管理员'));
          self.refreshGroupMembers();
        } else {
          self.toast(msg || '操作失败');
        }
      });
    },
    grpKickMember: function (mem) {
      if (!mem) return;
      var self = this;
      var gid = this.currentGroupIdNum();
      var name = mem.card || mem.nickname || mem.user_id;
      var doKick = function () {
        self._groupOpCall('kick_group_member', { group_id: gid, user_id: mem.user_id }, function (ok, data, msg) {
          if (ok) {
            self.toast('已将 ' + name + ' 移出群聊');
            self.refreshGroupMembers();
          } else {
            self.toast(msg || '移出失败');
          }
        });
      };
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定将「' + name + '」移出群聊吗？',
          okTitle: '移出',
          cancelTitle: '取消'
        }, function (result) {
          if (result === '移出' || result === 'OK' || result === 'ok' || result === true) doKick();
        });
      } else {
        doKick();
      }
    },
    grpTransferOwner: function (mem) {
      if (!mem) return;
      var self = this;
      var gid = this.currentGroupIdNum();
      var name = mem.card || mem.nickname || mem.user_id;
      var doTransfer = function () {
        self._groupOpCall('transfer_group_owner', { group_id: gid, user_id: mem.user_id }, function (ok, data, msg) {
          if (ok) {
            self.toast('已将群主转让给 ' + name);
            self.refreshGroupMembers();
            self.wsSend({ action: 'get_group_list', echo: 'e_groups' });
          } else {
            self.toast(msg || '转让失败');
          }
        });
      };
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定将群主转让给「' + name + '」吗？转让后你将成为管理员。',
          okTitle: '转让',
          cancelTitle: '取消'
        }, function (result) {
          if (result === '转让' || result === 'OK' || result === 'ok' || result === true) doTransfer();
        });
      } else {
        doTransfer();
      }
    },
    openGroupAnnouncement: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      this.groupAnnouncementView = true;
      this.loadGroupAnnouncement();
    },
    loadGroupAnnouncement: function () {
      var self = this;
      var gid = this.currentGroupIdNum();
      if (!gid) return;
      this.groupAnnouncementLoading = true;
      this._groupOpCall('get_group_announcement', { group_id: gid }, function (ok, data, msg) {
        self.groupAnnouncementLoading = false;
        if (ok) {
          self.groupAnnouncementData = data || { has_announcement: false, content: '' };
        } else {
          self.groupAnnouncementData = { has_announcement: false, content: '' };
          self.toast('获取公告失败：' + (msg || '未知错误'));
        }
      });
    },
    editGroupAnnouncementFlow: function () {
      if (!this.iAmGroupAdmin) return;
      var self = this;
      var gid = this.currentGroupIdNum();
      if (!gid) return;
      var current = (this.groupAnnouncementData && this.groupAnnouncementData.content) || '';
      this.callKeyboard(current, function (val) {
        var content = String(val || '').trim();
        if (!content) return;
        self._groupOpCall('set_group_announcement', { group_id: gid, content: content }, function (ok, data, msg) {
          if (ok) {
            self.toast(msg === '公告已更新' ? '公告已更新' : '公告已发布');
            if (self.groupAnnouncementView) self.loadGroupAnnouncement();
            self.wsSend({ action: 'get_group_list', echo: 'e_groups' });
            self.showChatSettings = false;
          } else {
            self.toast(msg || '保存失败');
          }
        });
      });
    },
    deleteGroupAnnouncementFlow: function () {
      if (!this.iAmGroupAdmin) return;
      var self = this;
      var gid = this.currentGroupIdNum();
      if (!gid) return;
      var doDelete = function () {
        self._groupOpCall('delete_group_announcement', { group_id: gid }, function (ok, data, msg) {
          if (ok) {
            self.toast('公告已删除');
            self.groupAnnouncementView = false;
            self.groupAnnouncementData = { has_announcement: false, content: '' };
            self.wsSend({ action: 'get_group_list', echo: 'e_groups' });
          } else {
            self.toast(msg || '删除失败');
          }
        });
      };
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定删除群公告吗？',
          okTitle: '删除',
          cancelTitle: '取消'
        }, function (result) {
          if (result === '删除' || result === 'OK' || result === 'ok' || result === true) doDelete();
        });
      } else {
        doDelete();
      }
    },
    renameGroupFlow: function () {
      if (!this.iAmGroupAdmin) { this.toast('需要群主或管理员权限'); return; }
      var self = this;
      var gid = this.currentGroupIdNum();
      if (!gid) return;
      var oldName = this.currentChat.name || '';
      this.callKeyboard(oldName, function (val) {
        var name = String(val || '').trim();
        if (!name || name === oldName) return;
        self._groupOpCall('set_group_name', { group_id: gid, group_name: name }, function (ok, data, msg) {
          if (ok) {
            self.toast('群名已更新');
            // 本地三处同步（群列表服务端会推，这里先即时改）
            self.currentChat.name = name;
            for (var i = 0; i < (self.chatList || []).length; i++) {
              if (self.chatList[i] && String(self.chatList[i].id) === String(gid) && self.chatList[i].type === 'group') {
                self.chatList[i].name = name;
                break;
              }
            }
            for (var j = 0; j < (self.groupList || []).length; j++) {
              if (self.groupList[j] && String(self.groupList[j].group_id) === String(gid)) {
                self.groupList[j].group_name = name;
                break;
              }
            }
            self.saveChatListToDB();
            self.showChatSettings = false;
          } else {
            self.toast(msg || '修改失败');
          }
        });
      });
    },
    atAllFlow: function () {
      if (!this.iAmGroupAdmin) return;
      this.showChatSettings = false;
      this.doMsgAtAll();
    },
    doMsgAtAll: function () {
      if (!this.currentChat || this.currentChat.type !== 'group' || !this.wsConnected) return;
      this.selectedMsg = null;
      var prefix = '[CQ:at,qq=all] ';
      var self = this;
      this.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },
    closeGroupChatLocally: function () {
      var gid = this.currentChat ? String(this.currentChat.id) : '';
      this.currentChat = null;
      this.messages = [];
      this.selectedMsg = null;
      this.selectedGroupMember = null;
      this.showChatSettings = false;
      this.showGroupMembers = false;
      this.groupAnnouncementView = false;
      this.groupMembers = [];
      for (var i = (this.chatList || []).length - 1; i >= 0; i--) {
        if (this.chatList[i] && String(this.chatList[i].id) === gid && this.chatList[i].type === 'group') {
          this.chatList.splice(i, 1);
          break;
        }
      }
      this.saveChatListToDB();
      this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
    },
    leaveGroupFlow: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      if (this.iAmGroupOwner) { this.toast('群主请先转让群主或解散群聊'); return; }
      var self = this;
      var gid = this.currentGroupIdNum();
      var name = this.currentChat.name || '';
      var doLeave = function () {
        self._groupOpCall('leave_group', { group_id: gid }, function (ok, data, msg) {
          if (ok) {
            self.toast('已退出「' + name + '」');
            self.closeGroupChatLocally();
          } else {
            self.toast(msg || '退出失败');
          }
        });
      };
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定退出「' + name + '」吗？',
          okTitle: '退出',
          cancelTitle: '取消'
        }, function (result) {
          if (result === '退出' || result === 'OK' || result === 'ok' || result === true) doLeave();
        });
      } else {
        doLeave();
      }
    },
    dismissGroupFlow: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      if (!this.iAmGroupOwner) { this.toast('仅群主可解散群组'); return; }
      var self = this;
      var gid = this.currentGroupIdNum();
      var name = this.currentChat.name || '';
      var doDismiss = function () {
        self._groupOpCall('dismiss_group', { group_id: gid }, function (ok, data, msg) {
          if (ok) {
            self.toast('「' + name + '」已解散');
            self.closeGroupChatLocally();
          } else {
            self.toast(msg || '解散失败');
          }
        });
      };
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定解散「' + name + '」吗？解散后所有成员将被移出，此操作不可撤销。',
          okTitle: '解散',
          cancelTitle: '取消'
        }, function (result) {
          if (result === '解散' || result === 'OK' || result === 'ok' || result === true) doDismiss();
        });
      } else {
        doDismiss();
      }
    },

    removeChatFromList: function() {
      if (!this.currentChat || this.currentChat.type !== 'private') return;
      var self = this;
      var id = String(self.currentChat.id);
      self.currentChat = null;
      self.messages = [];
      self.selectedMsg = null;
      self.selectedGroupMember = null;
      for (var i = self.chatList.length - 1; i >= 0; i--) {
        if (String(self.chatList[i].id) === id && self.chatList[i].type === 'private') {
          self.chatList.splice(i, 1);
          break;
        }
      }
      self.saveChatListToDB();
    },

    confirmClearCurrentChatHistory: function() {
      if (!this.currentChat) return;
      var self = this;
      var name = self.currentChat.name || self.currentChat.id || '当前会话';
      var doClear = function() {
        self.clearCurrentChatHistory();
      };
      if (self.modal && self.modal.confirm) {
        self.modal.confirm({
          message: '确定清空“' + name + '”的历史消息吗？此操作不可撤销。',
          okTitle: '清空',
          cancelTitle: '取消'
        }, function(result) {
          if (result === '清空' || result === 'OK' || result === 'ok' || result === true) doClear();
        });
      } else {
        doClear();
      }
    },

    clearCurrentChatHistory: function() {
      if (!this.currentChat || !this.$qqDbase) return;
      var chatType = this.currentChat.type;
      var chatId = String(this.currentChat.id);
      var chatKey = chatType + '_' + chatId;
      var baseKey = CHATY_DB_KEY_MSG_PREFIX + chatKey;
      var metaKey = baseKey + CHATY_DB_KEY_MSG_META_SUFFIX;
      var latestShard = -1;

      try {
        var meta = this.$qqDbase.read(metaKey);
        latestShard = parseInt(meta && meta.latestShard, 10);
        if (isNaN(latestShard)) latestShard = -1;
      } catch (e) {}

      try { this.$qqDbase.write(baseKey, []); } catch (e2) {}
      for (var i = 0; i <= latestShard; i++) {
        try { this.$qqDbase.write(baseKey + CHATY_DB_KEY_MSG_PART_PREFIX + i, []); } catch (e3) {}
      }
      try {
        this.$qqDbase.write(metaKey, {
          version: 2,
          shardSize: 200,
          latestShard: -1,
          totalMessages: 0,
          updatedAt: Date.now()
        });
      } catch (e4) {}

      this.messageStore[chatKey] = [];
      if (this.messageWindowState && this.messageWindowState[chatKey]) {
        this.messageWindowState[chatKey] = {
          startShard: 0,
          endShard: -1,
          latestShard: -1,
          totalMessages: 0,
          hasOlder: false
        };
      }

      for (var echo in this.pendingOutgoingByEcho) {
        if (!this.pendingOutgoingByEcho.hasOwnProperty(echo)) continue;
        var pending = this.pendingOutgoingByEcho[echo];
        if (!pending) continue;
        if (pending.chatType === chatType && String(pending.chatId) === chatId) {
          delete this.pendingOutgoingByEcho[echo];
        }
      }

      for (var j = 0; j < this.chatList.length; j++) {
        var item = this.chatList[j];
        if (!item) continue;
        if (item.type === chatType && String(item.id) === chatId) {
          item.lastMsg = '';
          item.lastTime = 0;
          item.unread = 0;
          break;
        }
      }

      this.messages = [];
      this.displayCount = 50;
      this.selectedMsg = null;
      this.pendingImages = [];
      this.saveChatListToDB();
      if (this._notifyBgEngine) {
        this._notifyBgEngine('chat_seen', { chatType: chatType, chatId: chatId });
      }
      this.toast('已清空当前会话历史');
    },

    getLongPressPoint: function(e) {
      var candidates = [e, e && e.changedTouches && e.changedTouches[0], e && e.touches && e.touches[0], e && e.data, e && e.detail];
      for (var i = 0; i < candidates.length; i++) {
        var item = candidates[i] || {};
        var x = item.pageX;
        var y = item.pageY;
        if (x === undefined || y === undefined) { x = item.screenX; y = item.screenY; }
        if (x === undefined || y === undefined) { x = item.x; y = item.y; }
        x = parseFloat(x);
        y = parseFloat(y);
        if (!isNaN(x) && !isNaN(y)) return { x: x, y: y };
      }
      return null;
    },

    openMessageMenu: function(message, event) {
      if (!message) return;
      var point = this.getLongPressPoint(event);
      var left = point ? point.x - 108 : (message.isSelf ? 500 : 280);
      var top = point ? point.y - 92 : 120;
      this.messageContextMenu = {
        visible: true,
        msg: message,
        left: Math.max(250, Math.min(520, left)),
        top: Math.max(12, Math.min(200, top))
      };
      this.selectedMsg = message;
    },

    closeMessageMenu: function() {
      this.messageContextMenu.visible = false;
      this.messageContextMenu.msg = null;
      this.selectedMsg = null;
    },

    doMsgCopy: function() {
      if (!this.messageContextMenu.msg) return;
      this.selectedMsg = this.messageContextMenu.msg;
      this.copyMessage();
      this.closeMessageMenu();
    },

    doMsgQuote: function() {
      if (!this.messageContextMenu.msg) return;
      this.selectedMsg = this.messageContextMenu.msg;
      this.quoteMessage();
      this.closeMessageMenu();
    },

    doMsgAt: function() {
      if (!this.messageContextMenu.msg || !this.currentChat || this.currentChat.type !== 'group') {
        this.closeMessageMenu();
        return;
      }
      this.selectedMsg = this.messageContextMenu.msg;
      this.atUser();
      this.closeMessageMenu();
    },

    doMsgRecall: function() {
      if (!this.canRecallContextMessage) return;
      this.selectedMsg = this.messageContextMenu.msg;
      this.recallMessage();
      this.closeMessageMenu();
    },

    selectContact: function(f) {
      var name = f.remark || f.nickname || f.user_id;
      this.currentChat = null;
      this.selectedContact = {
        user_id: f.user_id,
        _name: name
      };
      this.selectedMsg = null;
      this.selectedGroupMember = null;
    },

    startPrivateChat: function() {
      if (!this.selectedContact) return;
      var uid = this.selectedContact.user_id;
      var name = this.selectedContact._name;
      this.selectedContact = null;
      this.ensureChatAndOpen('private', uid, name);
    }
  }
};
