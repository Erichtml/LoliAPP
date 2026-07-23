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
            <image class="hdr-btn-icon" :src="require('../../res/svg/setting.png')" style="height: 20px; width: 20px"></image>
          </div>
          <div class="hdr-btn" @click="refreshData">
            <image class="hdr-btn-icon" :src="require('../../res/svg/refresh.png')" style="height: 16px; width: 16px"></image>
          </div>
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

      <div class="tabs tabs-bottom">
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
    </div>

    <!-- 聊天区 -->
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
            <div class="msg-av-wrap" v-if="!m.isSelf" @click="openPrivateChatFromMessage(m)">
              <image class="msg-av-img" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + m.senderId + '&s=640'"></image>
            </div>
            <div :class="['msg-content', m.isSelf ? 'msg-content-self' : 'msg-content-other']">
              <text class="msg-sender" v-if="!m.isSelf && currentChat.type === 'group'">{{ m.senderName }}</text>
              
              <div :class="[
                    'msg-bubble', 
                    isOnlyImage(m) ? 'bubble-image-only' : (m.isSelf ? 'bubble-self' : 'bubble-other'), 
                    isSelectedMsg(m) ? 'bubble-selected' : ''
                  ]"
                  @longpress="openMessageMenu(m, $event)">
                
                <!-- 消息内容遍历（支持文本、图片、@、回复） -->
                <template v-for="(p, pi) in getMsgParts(m)" :key="'p'+pi">
                  
                  <!-- 回复 (修改：调用 getReplyText 动态获取内容) -->
                  <div v-if="p.type === 'reply'" class="msg-reply-box">
                    <text class="msg-reply-txt">↪ {{ getReplyText(p) }}</text>
                  </div>

                  <!-- @提到 (修改：调用 getAtName 动态获取昵称) -->
                  <text v-if="p.type === 'at'" class="msg-at-txt">@{{ p.name || getAtName(p.qq) }} </text>

                  <!-- 文本 -->
                  <text v-if="p.type === 'text'" :class="['msg-text', m.isSelf ? 'msg-text-self' : 'msg-text-other']">{{ p.text }}</text>
                  
                  <!-- 图片 (点击放大) -->
                  <image v-if="p.type === 'image'" class="msg-image" :src="p.src" resize="cover" @click="openImageViewer(p.src)"></image>
                </template>

              </div>
              <div :class="['msg-meta', m.isSelf ? 'msg-meta-self' : 'msg-meta-other']">
                <text class="msg-date">{{ fmtMessageDate(m.time) }}</text>
                <text class="msg-time">{{ fmtTime(m.time) }}</text>
              </div>
            </div>
            <div class="msg-av-wrap" v-if="m.isSelf">
              <image class="msg-av-img" :src="selfId ? 'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=640' : ''"></image>
            </div>
          </div>

          <div v-if="displayedMessages.length === 0" class="empty-hint" style="margin-top:80px;">
            <text class="empty-t">暂无消息</text>
          </div>
          <div ref="msgBottomAnchor" class="msg-bottom-anchor"></div>
        </scroller>
      </div>

      <div v-else class="chat-empty">
        <text class="empty-logo">QQ</text>
        <text class="empty-title">OneBot IM</text>
        <text class="empty-desc">{{ wsConnected ? '选择一个会话开始聊天' : '请先连接 WebSocket 服务' }}</text>
        <div class="empty-action" @click="showSettings = true" v-if="!wsConnected">
          <text class="empty-action-txt">连接服务</text>
        </div>
      </div>
    </div>

    <!-- 右下角悬浮操作区 -->
    <div v-if="currentChat" class="fab-container">
      <div class="img-pending-row-fab" v-if="pendingImages.length > 0">
        <div v-for="(img, ii) in pendingImages" :key="'pimg-'+ii" class="img-pending-item-fab">
          <image class="img-pending-thumb-fab" :src="img"></image>
          <div class="img-pending-del-fab" @click="removePendingImage(ii)">
            <text class="img-pending-del-t-fab">×</text>
          </div>
        </div>
      </div>
      <div class="fab-row">
        <div class="fab-btn fab-img-icon" @click="openGallery">
          <image class="fab-icon" :src="require('../../res/svg/image.png')"></image>
        </div>
        <div class="fab-btn-wrap" @click="handleSendClick">
          <div class="fab-btn fab-send-icon">
            <image class="fab-icon-send" :src="require('../../res/svg/telegram.png')"></image>
          </div>
          <div class="fab-badge" v-if="pendingImages.length > 0">
            <text class="fab-badge-txt">{{ pendingImages.length }}</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 消息操作菜单 -->
    <div v-if="messageContextMenu.visible" class="msg-menu-layer" @click="closeMessageMenu">
      <div class="msg-menu-box"
           :style="{ left: messageContextMenu.left + 'px', top: messageContextMenu.top + 'px' }"
           @click.stop="">
        <div class="msg-menu-grid">
          <div v-for="item in messageMenuItems" :key="item.key" class="msg-menu-item" @click="runMessageMenuAction(item.key)">
            <div class="msg-menu-icon-wrap">
              <image class="msg-menu-icon" :src="item.icon" resize="contain"></image>
            </div>
            <text class="msg-menu-txt">{{ item.label }}</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 部分选择 UI -->
    <div v-if="partialSelectUI.visible" class="partial-select-overlay">
      <div class="partial-select-mask" @click="closePartialSelect"></div>
      <div class="partial-select-panel" @click.stop="">
        <div class="partial-select-header">
          <text class="partial-select-title">部分选择</text>
          <text class="partial-select-count">已选 {{ partialSelectUI.selectedCount }} / {{ partialSelectUI.segments.length }}</text>
          <div class="partial-select-close" @click="closePartialSelect">
            <text class="partial-select-close-txt">关闭</text>
          </div>
        </div>
        <div class="partial-select-body">
          <scroller class="partial-segment-list" show-scrollbar>
            <div v-if="partialSelectUI.segments.length === 0" class="partial-empty">
              <text class="partial-empty-text">没有可选择的文本</text>
            </div>
            <div
              v-for="(seg, si) in partialSelectUI.segments"
              :key="seg.key"
              :class="['partial-segment', seg.selected ? 'partial-segment-on' : '']"
              @click="togglePartialSegment(si)"
            >
              <text :class="['partial-segment-index', seg.selected ? 'partial-segment-index-on' : '']">{{ seg.selected ? '选' : (si + 1) }}</text>
              <text :class="['partial-segment-text', seg.selected ? 'partial-segment-text-on' : '']">{{ seg.preview }}</text>
            </div>
          </scroller>
          <div class="partial-preview-panel">
            <text class="partial-preview-title">已选内容</text>
            <scroller class="partial-preview-scroll" show-scrollbar>
              <text class="partial-preview-text">{{ partialSelectUI.selectedText || '点击左侧小段选择要复制的内容' }}</text>
            </scroller>
          </div>
        </div>
        <div class="partial-select-actions">
          <div class="partial-action-btn partial-action-small" @click="selectAllPartialSegments">
            <text class="partial-action-txt">全选</text>
          </div>
          <div class="partial-action-btn partial-action-small" @click="clearPartialSegments">
            <text class="partial-action-txt">清空</text>
          </div>
          <div class="partial-action-btn partial-action-main partial-action-copy" @click="copyPartialSelection">
            <text class="partial-action-txt">复制</text>
          </div>
          <div class="partial-action-btn partial-action-main partial-action-quote partial-action-last" @click="quotePartialSelection">
            <text class="partial-action-txt">引用</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 设置弹窗 (超紧凑双列布局) -->
    <div v-if="showSettings" class="modal-overlay">
      <div class="modal-mask" @click="showSettings = false"></div>
      <div class="modal-box">
        <text class="modal-title">连接设置</text>

        <div class="modal-columns">
          <!-- 左列 -->
          <div class="modal-col">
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
          </div>

          <!-- 右列 -->
          <div class="modal-col">
            <div class="modal-field">
              <text class="field-label">后台运行模式</text>
              <div class="field-input bg-toggle-row" @click="toggleBackgroundMode">
                <text class="field-input-txt">{{ backgroundMode ? '已开启 (退出保持)' : '已关闭 (退出断开)' }}</text>
                <div class="bg-toggle" :style="{ backgroundColor: backgroundMode ? '#32d74b' : '#39393d' }">
                  <div :class="['bg-toggle-thumb', backgroundMode ? 'bg-toggle-thumb-on' : '']"></div>
                </div>
              </div>
            </div>
            <div class="status-row">
              <div :class="['status-indicator', wsConnected ? 'status-connected' : 'status-disconnected']"></div>
              <text class="status-text">{{ wsConnected ? '已连接 · ' + selfNick : '未连接' }}</text>
            </div>
          </div>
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

    <!-- 全屏图片查看器 - 只改结构，不改样式 -->
    <div v-if="viewerVisible" class="image-viewer-overlay">
      <!-- 点击空白关闭的底层 -->
      <div class="iv-bg-layer" @click="closeImageViewer"></div>
      <!-- 图片不绑定任何事件 -->
      <image class="image-viewer-img" :src="viewerImageUrl" resize="contain"></image>
      <!-- 按钮去掉 .stop，放在最后保证层级最高 -->
      <div class="iv-close-btn" @click="closeImageViewer">
        <text class="iv-close-txt">关闭</text>
      </div>
      <div class="iv-save-btn" @click="saveViewerImage">
        <text class="iv-save-txt">保存到相册</text>
      </div>
    </div>

  </div>
</template>

<script>
import { qqbotMixin } from '../../res/qqbot.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';

const ALBUM_DIR = '/userdisk/Pictures';

export default {
  name: 'qqbot',

  PAGE_KEY: 'apps_qqbot',
  mixins: [qqbotMixin],
  data() {
    return {
      messageContextMenu: { visible: false, msg: null, left: 280, top: 120 },
      partialSelectUI: { visible: false, text: '', selectedText: '', selectedCount: 0, segments: [], msg: null },
      messageMenuItems: [
        { key: 'copy', label: '复制', icon: require('../../res/svg/chaty/copy.png') },
        { key: 'forward', label: '转发', icon: require('../../res/svg/chaty/share.png') },
        { key: 'partial', label: '部选', icon: require('../../res/svg/chaty/object-group.png') },
        { key: 'recall', label: '撤回', icon: require('../../res/svg/chaty/trash.png') },
        { key: 'quote', label: '引用', icon: require('../../res/svg/chaty/reply.png') },
        { key: 'multi', label: '多选', icon: require('../../res/svg/chaty/list.png') }
      ],
      viewerVisible: false,
      viewerImageUrl: '',
      Fetch: null,
      modal: null,
      shell: null,
      _savingViewerImage: false,
      _saveHandle: null,
      _savePollTimer: null,
      _fetchUpdateToken: null,
      _galleryHandler: null,
      _lastGalleryClick: 0
    }
  },
  mounted: function () {
    try {
      var M = require('bridge');
      if (M.__pageContext) M.__pageContext.setPageId(this.$options.PAGE_KEY);
    } catch(e) {console.error(e)}
    var self = this;
    try { self.modal = weex.requireModule('modal'); } catch (e) {}
    setTimeout(function () {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;

      self.initQQBridge(M);
      if (M && M.Shell) {
        self.shell = M.Shell;
      }
      if (M && M.Fetch) {
        self.Fetch = M.Fetch;
        self._fetchUpdateToken = acquireFetchUpdater(self.Fetch, 32);
      }
    }, 500);
  },
  onShow: function () {
    this.cleanupGallerySelection();
  },
  beforeDestroy: function () {
    if (this._fetchUpdateToken) {
      releaseFetchUpdater(this._fetchUpdateToken);
      this._fetchUpdateToken = null;
    }
    this.cleanupGallerySelection();
    this.cleanupSaveHandle();
  },

  methods: {
    noop: function () {},
    toast: function (msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: String(msg || ''), duration: 1.5 });
      }
    },
    openMessageMenu: function(m, e) {
      if (!m) return;
      var x = (e && (e.pageX || e.x)) || 360;
      var y = (e && (e.pageY || e.y)) || 130;
      var left = x - 117;
      var top = y - 148;
      if (left < 8) left = 8;
      if (left > 508) left = 508;
      if (top < 8) top = y + 12;
      if (top > 156) top = 156;
      this.messageContextMenu = { visible: true, msg: m, left: left, top: top };
      this.selectedMsg = m;
    },
    closeMessageMenu: function() {
      this.messageContextMenu.visible = false;
    },
    runMessageMenuAction: function(key) {
      if (key === 'copy') { this.doMenuCopy(); return; }
      if (key === 'quote') { this.doMenuQuote(); return; }
      if (key === 'recall') { this.doMenuRecall(); return; }
      if (key === 'forward') { this.toast('转发暂未实现'); this.closeMessageMenu(); return; }
      if (key === 'partial') { this.openPartialSelect(); return; }
      if (key === 'multi') { this.toast('多选暂未实现'); this.closeMessageMenu(); return; }
      this.closeMessageMenu();
    },
    doMenuCopy: function() {
      if (!this.messageContextMenu.msg) return;
      this.selectedMsg = this.messageContextMenu.msg;
      this.copyMessage();
      this.closeMessageMenu();
      this.toast('已复制');
    },
    doMenuQuote: function() {
      if (!this.messageContextMenu.msg) return;
      this.selectedMsg = this.messageContextMenu.msg;
      this.closeMessageMenu();
      this.quoteMessage();
    },
    doMenuRecall: function() {
      if (!this.messageContextMenu.msg) return;
      this.selectedMsg = this.messageContextMenu.msg;
      this.closeMessageMenu();
      if (this.canRecallMessage(this.selectedMsg)) {
        this.recallSelectedMessage();
      } else {
        this.toast('仅支持撤回自己发送的消息');
      }
    },
    openPartialSelect: function() {
      var msg = this.messageContextMenu.msg;
      this.closeMessageMenu();
      if (!msg) return;
      if (this.isOnlyImage(msg)) {
        this.toast('纯图片不支持部选');
        return;
      }
      var text = this.getPartialMessageText(msg);
      var segments = this.buildPartialSegments(text);
      this.partialSelectUI = {
        visible: true,
        text: text,
        selectedText: '',
        selectedCount: 0,
        segments: segments,
        msg: msg
      };
      if (segments.length === 1) {
        this.togglePartialSegment(0);
      }
    },
    closePartialSelect: function() {
      this.partialSelectUI = { visible: false, text: '', selectedText: '', selectedCount: 0, segments: [], msg: null };
    },
    getPartialMessageText: function(msg) {
      if (!msg) return '';
      var parts = this.getMsgParts(msg) || [];
      var out = '';
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i] || {};
        if (p.type === 'text') out += p.text || '';
        else if (p.type === 'at') out += '@' + (p.name || this.getAtName(p.qq)) + ' ';
        else if (p.type === 'reply') out += '[回复] ' + this.getReplyText(p) + '\n';
        else if (p.type === 'image') out += '[图片]';
      }
      if (!out && msg.text) out = String(msg.text);
      return out;
    },
    buildPartialSegments: function(text) {
      var src = String(text || '').replace(/\r/g, '');
      var list = [];
      var buf = '';
      var push = function(v) {
        var raw = String(v || '');
        if (!raw) return;
        var preview = raw.replace(/\s+/g, ' ').trim();
        if (!preview) return;
        list.push({
          key: 'part_' + list.length,
          text: raw,
          preview: preview,
          selected: false
        });
      };
      for (var i = 0; i < src.length; i++) {
        var ch = src.charAt(i);
        buf += ch;
        var isPunc = '。！？!?；;\n'.indexOf(ch) >= 0;
        if (buf.length >= 24 || isPunc) {
          push(buf);
          buf = '';
        }
      }
      push(buf);
      return list;
    },
    updatePartialSelectedText: function() {
      var segs = this.partialSelectUI.segments || [];
      var text = '';
      var count = 0;
      for (var i = 0; i < segs.length; i++) {
        if (segs[i] && segs[i].selected) {
          text += segs[i].text || '';
          count++;
        }
      }
      this.partialSelectUI.selectedText = text;
      this.partialSelectUI.selectedCount = count;
    },
    togglePartialSegment: function(index) {
      var segs = this.partialSelectUI.segments || [];
      var next = [];
      for (var i = 0; i < segs.length; i++) {
        var seg = segs[i] || {};
        next.push({
          key: seg.key,
          text: seg.text,
          preview: seg.preview,
          selected: i === index ? !seg.selected : !!seg.selected
        });
      }
      this.partialSelectUI.segments = next;
      this.updatePartialSelectedText();
    },
    selectAllPartialSegments: function() {
      var segs = this.partialSelectUI.segments || [];
      var next = [];
      for (var i = 0; i < segs.length; i++) {
        var seg = segs[i] || {};
        next.push({ key: seg.key, text: seg.text, preview: seg.preview, selected: true });
      }
      this.partialSelectUI.segments = next;
      this.updatePartialSelectedText();
    },
    clearPartialSegments: function() {
      var segs = this.partialSelectUI.segments || [];
      var next = [];
      for (var i = 0; i < segs.length; i++) {
        var seg = segs[i] || {};
        next.push({ key: seg.key, text: seg.text, preview: seg.preview, selected: false });
      }
      this.partialSelectUI.segments = next;
      this.updatePartialSelectedText();
    },
    copyTextToClipboard: function(text) {
      var value = String(text || '');
      if (!value) return false;
      try {
        var arr = [];
        if (this.$qqDbase) {
          var r = this.$qqDbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(value);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(value);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.$qqDbase) this.$qqDbase.write('tools_clipboard_history', arr);
        return true;
      } catch (e) {
        console.error(e);
        return false;
      }
    },
    copyPartialSelection: function() {
      var text = this.partialSelectUI.selectedText || '';
      if (!text) {
        this.toast('先选择要复制的片段');
        return;
      }
      if (this.copyTextToClipboard(text)) {
        this.toast('已复制');
        this.closePartialSelect();
      } else {
        this.toast('复制失败');
      }
    },
    quotePartialSelection: function() {
      var text = this.partialSelectUI.selectedText || '';
      var msg = this.partialSelectUI.msg;
      if (!text) {
        this.toast('先选择要引用的片段');
        return;
      }
      if (!this.wsConnected && !this.backgroundMode) {
        this.toast('当前未连接');
        return;
      }
      this.closePartialSelect();
      var prefix = msg && msg.msgId ? ('[CQ:reply,id=' + msg.msgId + ']' + text) : text;
      var self = this;
      self.callKeyboard(prefix, function(val) {
        var sendText = (val || '').trim();
        if (sendText.length > 0) self.sendWithImages(sendText);
      });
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
    stripFilePrefix: function (url) {
      return String(url || '').replace(/^file:\/\//, '');
    },
    execShell: function (cmd) {
      if (!this.shell || !this.shell.exec) return null;
      try { return this.shell.exec(cmd); } catch (e) { return null; }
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
    cleanupGallerySelection: function() {
      if (typeof $falcon !== 'undefined' && this._galleryHandler) {
        try { $falcon.off('tools_gallery', this._galleryHandler); } catch (e) {}
      }
      this._galleryHandler = null;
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
          self.toast('已保存到相册');
          self._savingViewerImage = false;
        } else if (isError) {
          self.cleanupSaveHandle();
          self.toast('保存失败');
          self._savingViewerImage = false;
        }
      }, 200);
    },

    openGallery: function() {
      var self = this;
      if (!this.currentChat) return;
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
        $falcon.navTo('tools_gallery', { from: 'apps_qqbot' });
      } catch(e) {
        this.cleanupGallerySelection();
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
      var numMsgId = parseInt(msgId, 10);
      var payload = {
        action: 'delete_msg',
        params: { message_id: isNaN(numMsgId) ? msgId : numMsgId },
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
      if (!this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      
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
        this.doSend(msg);
        this.pendingImages = [];
      }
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

    openImageViewer: function(url) {
      if(url) {
        this.viewerImageUrl = url;
        this.viewerVisible = true;
      }
    },
    
    closeImageViewer: function() {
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
      var name = this.findFriendName(qq);
      if (name && name !== String(qq)) return name;
      return qq; // 如果找不到昵称，返回 QQ 号兜底
    },

    // ========== 新增：获取被回复消息的真实内容 ==========
    getReplyText: function(p) {
      if (p.text) return p.text; // 兼容某些直接传递了 text 的后端
      if (!p.id) return '回复消息';
      if (!this.messages || this.messages.length === 0) return '回复消息';
      
      // 倒序查找当前会话中的历史消息，提高匹配效率
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i].msgId === String(p.id)) {
          var txt = this.messages[i].text || '[多媒体消息]';
          return this.messages[i].senderName + ': ' + txt;
        }
      }
      return '回复消息'; // 历史记录太久远找不到时兜底
    }
  }
};
</script>

<style scoped>
/* ========== 全局暗色系 ========== */
.app { flex: 1; height: 100%; background-color: #15171b; flex-direction: row; }

/* ========== 侧边栏 ========== */
.sidebar { width: 240px; height: 100%; background-color: #1b1d22; flex-direction: column; border-right-width: 0px; border-right-color: transparent; }
.side-header { height: 50px; flex-direction: row; align-items: center; justify-content: space-between; padding-left: 12px; padding-right: 12px; border-bottom-width: 0px; border-bottom-color: transparent; flex-shrink: 0; background-color: #202329; }
.user-row { flex-direction: row; align-items: center; flex: 1; }
.avatar-wrap { width: 32px; height: 32px; margin-right: 10px; position: relative; }
.avatar-img-s { width: 32px; height: 32px; border-radius: 16px; }
.avatar-small { width: 32px; height: 32px; border-radius: 16px; background-color: #3c82f6; justify-content: center; align-items: center; }
.av-char { color: #ffffff; font-size: 16px; font-weight: 600; }
.status-dot { width: 10px; height: 10px; border-radius: 5px; position: absolute; bottom: 0px; right: 0px; border-width: 0px; border-color: transparent; }
.status-online { background-color: #22c55e; }
.status-offline { background-color: #f97316; }
.nick-text { color: #f3f4f6; font-size: 15px; font-weight: 600; width: 100px; lines: 1; text-overflow: ellipsis; }

.hdr-btns { flex-direction: row; }
.hdr-btn { width: 32px; height: 32px; border-radius: 16px; background-color: #2a2d33; justify-content: center; align-items: center; margin-left: 6px; }
.hdr-btn-t { color: #d7d9de; font-size: 16px; font-weight: 500; }
.hdr-btn-icon { width: 18px; height: 18px; opacity: 0.5; }

.tabs { height: 40px; flex-direction: row; border-bottom-width: 0px; border-bottom-color: transparent; flex-shrink: 0; background-color: #1d2025; }
.tabs-bottom { background-color: #202329; }
.tab-item { flex: 1; justify-content: center; align-items: center; border-bottom-width: 2px; border-bottom-color: transparent; }
.tab-active { border-bottom-color: #3c82f6; background-color: #252930; }
.tab-txt { color: #8f949d; font-size: 14px; font-weight: 500; }
.tab-txt-active { color: #f3f4f6; font-weight: 600; }

.contact-scroller { flex: 1; background-color: #1b1d22; }
.c-item { flex-direction: row; align-items: center; padding-top: 10px; padding-bottom: 10px; padding-left: 12px; padding-right: 12px; border-bottom-width: 0px; border-bottom-color: transparent; background-color: #1b1d22; }
.c-active { background-color: #252930; }
.c-av-wrap { width: 40px; height: 40px; border-radius: 20px; margin-right: 12px; flex-shrink: 0; overflow: hidden; }
.c-av-img { width: 40px; height: 40px; border-radius: 20px; }
.c-body { flex: 1; justify-content: center; }
.c-row1 { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.c-name { color: #f3f4f6; font-size: 15px; font-weight: 500; flex: 1; lines: 1; text-overflow: ellipsis; }
.c-time { color: #7f858f; font-size: 12px; }
.c-preview { color: #969ca6; font-size: 13px; lines: 1; text-overflow: ellipsis; }

.badge { background-color: #ff5b57; border-radius: 10px; padding-left: 6px; padding-right: 6px; height: 20px; justify-content: center; align-items: center; margin-left: 6px; min-width: 20px; }
.badge-t { color: #ffffff; font-size: 12px; font-weight: 600; }
.empty-hint { justify-content: center; align-items: center; padding-top: 40px; }
.empty-t { color: #7f858f; font-size: 14px; }

/* ========== 聊天区 ========== */
.chat-zone { flex: 1; height: 100%; flex-direction: column; background-color: #14161a; }
.chat-main { flex: 1; flex-direction: column; position: relative; }
.msg-scroll { position: absolute; top: 0; left: 0; right: 0; bottom: 0; padding-top: 12px; padding-bottom: 12px; padding-left: 16px; padding-right: 16px; }
.msg-bottom-anchor { width: 1px; height: 60px; }

.load-more-wrap { justify-content: center; align-items: center; padding-top: 6px; padding-bottom: 12px; }
.load-more-btn { background-color: #23262c; border-width: 0px; border-color: transparent; border-radius: 16px; padding-left: 16px; padding-right: 16px; height: 32px; justify-content: center; align-items: center; }
.load-more-txt { color: #aeb4bd; font-size: 13px; font-weight: 500; }

.msg-wrapper { flex-direction: row; margin-bottom: 12px; }
.msg-self { justify-content: flex-end; align-items: flex-start; }
.msg-other { align-items: flex-start; }
.msg-av-wrap { width: 32px; height: 32px; border-radius: 16px; margin-top: 4px; flex-shrink: 0; overflow: hidden; }
.msg-av-img { width: 32px; height: 32px; border-radius: 16px; }
.msg-content { margin-left: 8px; margin-right: 8px; max-width: 260px; }
.msg-content-self { align-items: flex-end; }
.msg-content-other { align-items: flex-start; }
.msg-sender { color: #8c929c; font-size: 12px; margin-bottom: 4px; }

/* 气泡布局 */
.msg-bubble { padding-top: 8px; padding-bottom: 8px; padding-left: 12px; padding-right: 12px; border-width: 0px; border-color: transparent; flex-direction: row; flex-wrap: wrap; align-items: center; }
.bubble-other { background-color: #26292f; border-top-left-radius: 0px; border-top-right-radius: 18px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-self { background-color: #2f6fe4; border-top-left-radius: 18px; border-top-right-radius: 0px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-selected { background-color: #353942; }
.bubble-image-only { background-color: transparent; border-width: 0px; padding: 0px; }

.msg-text { color: #f3f4f6; font-size: 15px; line-height: 20px; }
.msg-text-other { color: #f3f4f6; }
.msg-text-self { color: #ffffff; }

.msg-reply-box { width: 100%; background-color: rgba(255,255,255,0.08); border-radius: 6px; padding: 6px; margin-bottom: 6px; border-left-width: 0px; border-left-color: transparent; }
.msg-reply-txt { color: #c4cad3; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.msg-at-txt { color: #facc15; font-size: 15px; font-weight: bold; margin-right: 4px; }

.msg-image { width: 160px; height: 160px; border-radius: 8px; margin-top: 6px; margin-bottom: 6px; background-color: #23262c; }
.msg-meta { flex-direction: row; align-items: center; margin-top: 4px; }
.msg-meta-self { justify-content: flex-end; }
.msg-meta-other { justify-content: flex-start; }
.msg-date { color: #6f7681; font-size: 10px; margin-right: 6px; }
.msg-time { color: #818791; font-size: 11px; }

.chat-empty { flex: 1; justify-content: center; align-items: center; background-color: #14161a; }
.empty-logo { font-size: 48px; margin-bottom: 12px; color: #aeb4bd; }
.empty-title { color: #f3f4f6; font-size: 24px; font-weight: 700; margin-bottom: 8px; }
.empty-desc { color: #888e98; font-size: 14px; margin-bottom: 20px; }
.empty-action { padding-left: 24px; padding-right: 24px; height: 36px; background-color: #2f6fe4; border-radius: 18px; justify-content: center; align-items: center; }
.empty-action-txt { color: #ffffff; font-size: 15px; font-weight: 600; }

/* ========== 悬浮操作区 ========== */
.fab-container { position: absolute; right: 24px; bottom: 24px; align-items: flex-end; }
.fab-row { flex-direction: row; align-items: center; }
.fab-btn-wrap { position: relative; margin-left: 12px; }
.fab-btn { width: 50px; height: 50px; border-radius: 25px; justify-content: center; align-items: center; background-color: #2a2d33; }
.fab-img-icon { margin-left: 12px; }
.fab-send-icon { background-color: #2f6fe4; }
.fab-icon { width: 24px; height: 24px; }
.fab-icon-send { width: 22px; height: 22px; margin-right: 2px; margin-top: 2px; }
.fab-badge { position: absolute; top: 0px; right: 0px; width: 18px; height: 18px; border-radius: 9px; background-color: #ef4444; justify-content: center; align-items: center; border-width: 1px; border-color: #14161a; }
.fab-badge-txt { color: #ffffff; font-size: 10px; font-weight: bold; }
.img-pending-row-fab { flex-direction: row; flex-wrap: wrap; justify-content: flex-end; margin-bottom: 12px; }
.img-pending-item-fab { width: 44px; height: 44px; margin-left: 8px; position: relative; }
.img-pending-thumb-fab { width: 44px; height: 44px; border-radius: 4px; background-color: #2a2d33; }
.img-pending-del-fab { position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 9px; background-color: #ef4444; justify-content: center; align-items: center; }
.img-pending-del-t-fab { color: #ffffff; font-size: 12px; font-weight: bold; }

/* ========== 消息操作菜单 ========== */
.msg-menu-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 999; background-color: rgba(6, 7, 10, 0.14); }
.msg-menu-box { position: absolute; width: 234px; height: 138px; background-color: rgba(35, 38, 46, 0.98); border-radius: 18px; padding: 10px; border-width: 1px; border-color: rgba(255,255,255,0.08); }
.msg-menu-grid { width: 214px; height: 118px; flex-direction: row; flex-wrap: wrap; justify-content: space-between; align-content: space-between; }
.msg-menu-item { width: 68px; height: 56px; border-radius: 14px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.045); }
.msg-menu-icon-wrap { width: 24px; height: 24px; border-radius: 0px; margin-bottom: 4px; background-color: transparent; justify-content: center; align-items: center; }
.msg-menu-icon { width: 20px; height: 20px; opacity: 0.96; }
.msg-menu-txt { color: #f4f7fb; font-size: 12px; font-weight: 600; lines: 1; }

/* ========== 部分选择 ========== */
.partial-select-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 1001; }
.partial-select-mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(7, 8, 11, 0.66); z-index: 1001; }
.partial-select-panel { position: fixed; left: 95px; top: 10px; width: 560px; height: 220px; box-sizing: border-box; background-color: #2b2d31; border-radius: 14px; border-width: 1px; border-color: rgba(255,255,255,0.08); padding: 10px; flex-direction: column; z-index: 1002; }
.partial-select-header { height: 28px; flex-direction: row; align-items: center; margin-bottom: 6px; }
.partial-select-title { width: 92px; color: #f3f4f6; font-size: 16px; font-weight: 700; }
.partial-select-count { flex: 1; color: #aeb4bd; font-size: 12px; }
.partial-select-close { width: 58px; height: 28px; border-radius: 8px; background-color: #464a52; justify-content: center; align-items: center; }
.partial-select-close:active { opacity: 0.65; }
.partial-select-close-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.partial-select-body { height: 124px; flex-direction: row; }
.partial-segment-list { width: 342px; height: 124px; margin-right: 8px; }
.partial-segment { width: 334px; height: 36px; box-sizing: border-box; flex-direction: row; align-items: center; padding-left: 8px; padding-right: 8px; margin-bottom: 6px; border-radius: 8px; background-color: #363940; }
.partial-segment:active { background-color: #464a52; }
.partial-segment-on { background-color: #3478f6; }
.partial-segment-index { width: 24px; color: #9da3ad; font-size: 12px; font-weight: 700; }
.partial-segment-index-on { color: #ffffff; }
.partial-segment-text { flex: 1; color: #f3f4f6; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.partial-segment-text-on { color: #ffffff; font-weight: 600; }
.partial-empty { width: 334px; height: 48px; justify-content: center; align-items: center; }
.partial-empty-text { color: #aeb4bd; font-size: 13px; }
.partial-preview-panel { width: 190px; height: 124px; box-sizing: border-box; background-color: #363940; border-radius: 10px; padding: 8px; }
.partial-preview-title { color: #aeb4bd; font-size: 12px; font-weight: 600; }
.partial-preview-scroll { width: 174px; height: 82px; margin-top: 4px; }
.partial-preview-text { color: #f3f4f6; font-size: 12px; line-height: 17px; }
.partial-select-actions { height: 34px; flex-direction: row; margin-top: 8px; }
.partial-action-btn { height: 34px; border-radius: 8px; justify-content: center; align-items: center; margin-right: 8px; background-color: #464a52; }
.partial-action-btn:active { opacity: 0.65; }
.partial-action-small { width: 70px; }
.partial-action-main { flex: 1; }
.partial-action-copy { background-color: #3478f6; }
.partial-action-quote { background-color: #2f6fe4; }
.partial-action-last { margin-right: 0px; }
.partial-action-txt { color: #ffffff; font-size: 13px; font-weight: 700; }

/* ========== 设置弹窗 ========== */
.modal-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 999; }
.modal-mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(7, 8, 11, 0.62); z-index: 999; }
.modal-box { position: fixed; left: 95px; top: 10px; width: 560px; height: 220px; box-sizing: border-box; background-color: #2b2d31; border-radius: 14px; border-width: 1px; border-color: rgba(255,255,255,0.08); padding: 12px; z-index: 1000; }
.modal-title { color: #f3f4f6; font-size: 16px; font-weight: 700; margin-bottom: 8px; text-align: center; }

.modal-columns { flex-direction: row; justify-content: space-between; height: 108px; }
.modal-col { flex: 1; margin-left: 4px; margin-right: 4px; }

.modal-field { margin-bottom: 8px; }
.field-label { color: #a6abb5; font-size: 12px; margin-bottom: 3px; font-weight: 500; }
.field-input { height: 30px; background-color: #363940; border-radius: 8px; justify-content: center; padding-left: 10px; padding-right: 10px; }
.field-input-txt { color: #f3f4f6; font-size: 13px; lines: 1; text-overflow: ellipsis; }

.bg-toggle-row { flex-direction: row; justify-content: space-between; align-items: center; }
.bg-toggle { width: 32px; height: 18px; border-radius: 9px; padding: 2px; position: relative; }
.bg-toggle-thumb { position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 7px; background-color: #ffffff; }
.bg-toggle-thumb-on { left: 16px; }

.status-row { height: 30px; flex-direction: row; align-items: center; margin-top: 0px; padding-left: 10px; padding-right: 10px; background-color: #363940; border-radius: 8px; }
.status-indicator { width: 8px; height: 8px; border-radius: 4px; margin-right: 8px; }
.status-connected { background-color: #22c55e; }
.status-disconnected { background-color: #f97316; }
.status-text { color: #f3f4f6; font-size: 13px; font-weight: 500; lines: 1; text-overflow: ellipsis; }

.modal-btns { flex-direction: row; margin-top: 8px; height: 32px; padding-left: 4px; padding-right: 4px; }
.modal-btn { flex: 1; border-radius: 8px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn-primary { background-color: #3478f6; }
.modal-btn-danger { background-color: #ef5350; }
.modal-btn-secondary { background-color: #464a52; margin-right: 0; }
.modal-btn-txt { color: #ffffff; font-size: 14px; font-weight: 600; }

/* ========== 全屏图片查看器 ========== */
.image-viewer-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(10, 11, 14, 0.94); justify-content: center; align-items: center; z-index: 1000; }
.image-viewer-img { width: 100%; height: 100%; }
.iv-close-btn { position: absolute; top: 40px; right: 40px; width: 60px; height: 32px; background-color: rgba(52, 56, 63, 0.92); border-radius: 16px; justify-content: center; align-items: center; }
.iv-close-txt { color: #ffffff; font-size: 14px; font-weight: bold; }
.iv-save-btn { position: absolute; right: 40px; bottom: 40px; height: 32px; background-color: #2c3036; padding-left: 14px; padding-right: 14px; border-radius: 6px; justify-content: center; align-items: center; }
.iv-save-txt { color: #f3f4f6; font-size: 12px; }
.iv-bg-layer {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}
</style>
