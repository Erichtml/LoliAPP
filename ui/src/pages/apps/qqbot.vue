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
                  @click="selectMessage(m)">
                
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
              <text class="msg-time">{{ fmtTime(m.time) }}</text>
            </div>
            <div class="msg-av-wrap" v-if="m.isSelf">
              <image class="msg-av-img" :src="selfId ? 'https://q1.qlogo.cn/g?b=qq&nk=' + selfId + '&s=640' : ''"></image>
            </div>
          </div>

          <div v-if="displayedMessages.length === 0" class="empty-hint" style="margin-top:80px;">
            <text class="empty-t">暂无消息</text>
          </div>
          <text ref="msgBottomAnchor" style="height: 1px; font-size: 1px; line-height: 1px; color: transparent;"> </text>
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

    <!-- 右侧操作栏 -->
    <div class="ops-panel">
      <div v-if="currentChat" class="ops-content">
        <div class="ops-info">
          <image class="ops-av" :src="getAvatarUrl(currentChat.type, currentChat.id)"></image>
          <div class="ops-info-text">
            <text class="ops-name">{{ currentChat.name }}</text>
            <text class="ops-sub">{{ currentChat.type === 'group' ? '群聊' : '私聊' }} · {{ currentChat.id }}</text>
          </div>
        </div>
        <div class="ops-divider"></div>

        <div v-if="!selectedMsg" class="ops-default">
          <div class="img-pending-row" v-if="pendingImages.length > 0">
            <div v-for="(img, ii) in pendingImages" :key="'pimg-'+ii" class="img-pending-item">
              <image class="img-pending-thumb" :src="img"></image>
              <div class="img-pending-del" @click="removePendingImage(ii)">
                <text class="img-pending-del-t">×</text>
              </div>
            </div>
          </div>
          <div class="ops-btn-row">
            <div class="ops-send-btn" @click="handleSendClick" :style="{ flex: 1, marginRight: '8px' }">
              <text class="ops-send-txt">{{ pendingImages.length > 0 ? '发送 (' + pendingImages.length + ')' : '发送消息' }}</text>
            </div>
            <div class="ops-img-btn" @click="openGallery">
              <text class="ops-img-btn-t">图片</text>
            </div>
          </div>
          <div class="ops-clear-row" v-if="pendingImages.length > 0" @click="pendingImages = []">
            <text class="ops-clear-txt">清空已选图片</text>
          </div>
        </div>

        <div v-if="selectedMsg" class="ops-selected">
          <div class="ops-sel-info">
            <text class="ops-sel-name">{{ selectedMsg.senderName }}</text>
            <text class="ops-sel-preview">{{ selectedMsg.text }}</text>
          </div>
          <div class="ops-sel-btns">
            <div class="ops-action-btn" @click="copyMessage">
              <text class="ops-action-txt">复制</text>
            </div>
            <div class="ops-action-btn" @click="quoteMessage">
              <text class="ops-action-txt">引用</text>
            </div>
            <div class="ops-action-btn" @click="atUser">
              <text class="ops-action-txt">@</text>
            </div>
          </div>
          <div class="ops-cancel-row" @click="selectedMsg = null">
            <text class="ops-cancel-txt">取消选择</text>
          </div>
        </div>
      </div>

      <div v-else class="ops-empty">
        <text class="ops-empty-txt">未选择会话</text>
      </div>
    </div>

    <!-- 设置弹窗 (超紧凑双列布局) -->
    <div v-if="showSettings" class="modal-overlay">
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
                  <div class="bg-toggle-thumb" :style="{ transform: backgroundMode ? 'translateX(14px)' : 'translateX(0px)' }"></div>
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
  mixins: [qqbotMixin],
  data() {
    return {
      viewerVisible: false,
      viewerImageUrl: '',
      Fetch: null,
      modal: null,
      shell: null,
      _savingViewerImage: false,
      _saveHandle: null,
      _savePollTimer: null,
      _fetchUpdateToken: null,
      _selectingImage: false
    }
  },
  mounted: function () {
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
    this._selectingImage = false;
  },
  beforeDestroy: function () {
    if (this._fetchUpdateToken) {
      releaseFetchUpdater(this._fetchUpdateToken);
      this._fetchUpdateToken = null;
    }
    this.cleanupSaveHandle();
  },

  methods: {
    noop: function () {},
    toast: function (msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: String(msg || ''), duration: 1.5 });
      }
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
      if (this._selectingImage) return; // 防止重复触发
      
      this._selectingImage = true;
      try {
        $falcon.navTo('tools_gallery', { from: 'apps_qqbot' });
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
.msg-time { color: #818791; font-size: 11px; margin-top: 4px; }

.chat-empty { flex: 1; justify-content: center; align-items: center; background-color: #14161a; }
.empty-logo { font-size: 48px; margin-bottom: 12px; color: #aeb4bd; }
.empty-title { color: #f3f4f6; font-size: 24px; font-weight: 700; margin-bottom: 8px; }
.empty-desc { color: #888e98; font-size: 14px; margin-bottom: 20px; }
.empty-action { padding-left: 24px; padding-right: 24px; height: 36px; background-color: #2f6fe4; border-radius: 18px; justify-content: center; align-items: center; }
.empty-action-txt { color: #ffffff; font-size: 15px; font-weight: 600; }

/* ========== 右侧操作栏 ========== */
.ops-panel { width: 280px; height: 100%; background-color: #1a1d22; flex-direction: column; border-left-width: 0px; border-left-color: transparent; }
.ops-content { flex: 1; flex-direction: column; }
.ops-info { flex-direction: row; align-items: center; padding: 16px; }
.ops-av { width: 44px; height: 44px; border-radius: 22px; margin-right: 12px; flex-shrink: 0; }
.ops-info-text { flex: 1; flex-direction: column; justify-content: center; }
.ops-name { color: #f3f4f6; font-size: 16px; font-weight: 600; margin-bottom: 3px; lines: 1; text-overflow: ellipsis; }
.ops-sub { color: #838992; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.ops-divider { height: 1px; background-color: transparent; margin-left: 16px; margin-right: 16px; }

.ops-default { flex: 1; flex-direction: column; justify-content: center; align-items: center; padding: 16px; }
.ops-btn-row { flex-direction: row; width: 240px; align-items: center; }
.ops-send-btn { height: 40px; background-color: #2f6fe4; border-radius: 10px; justify-content: center; align-items: center; }
.ops-send-txt { color: #ffffff; font-size: 16px; font-weight: 600; }

.ops-img-btn { width: 60px; height: 40px; background-color: #2a2d33; border-radius: 10px; justify-content: center; align-items: center; }
.ops-img-btn-t { color: #d7d9de; font-size: 14px; font-weight: 600; }

.img-pending-row { flex-direction: row; flex-wrap: wrap; justify-content: center; margin-bottom: 12px; width: 240px; }
.img-pending-item { width: 50px; height: 50px; margin: 4px; position: relative; }
.img-pending-thumb { width: 50px; height: 50px; border-radius: 4px; background-color: #2a2d33; }
.img-pending-del { position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 9px; background-color: #ef4444; justify-content: center; align-items: center; }
.img-pending-del-t { color: #ffffff; font-size: 12px; font-weight: bold; }

.ops-clear-row { margin-top: 12px; }
.ops-clear-txt { color: #838992; font-size: 12px; }

.ops-selected { flex: 1; flex-direction: column; padding-left: 16px; padding-right: 16px; padding-top: 12px; }
.ops-sel-info { margin-bottom: 12px; }
.ops-sel-name { color: #f3f4f6; font-size: 14px; font-weight: 600; margin-bottom: 4px; }
.ops-sel-preview { color: #8d939c; font-size: 13px; lines: 2; text-overflow: ellipsis; }
.ops-sel-btns { flex-direction: row; margin-bottom: 12px; }
.ops-action-btn { flex: 1; height: 36px; background-color: #2a2d33; border-radius: 8px; justify-content: center; align-items: center; margin-right: 8px; }
.ops-action-txt { color: #d7d9de; font-size: 14px; font-weight: 600; }
.ops-cancel-row { height: 32px; justify-content: center; align-items: center; }
.ops-cancel-txt { color: #838992; font-size: 13px; }

.ops-empty { flex: 1; justify-content: center; align-items: center; }
.ops-empty-icon { font-size: 32px; margin-bottom: 8px; color: #c5cad2; }
.ops-empty-txt { color: #838992; font-size: 14px; }

/* ========== 设置弹窗 ========== */
.modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(7, 8, 11, 0.62); justify-content: center; align-items: center; z-index: 999; }
.modal-box { width: 560px; background-color: #23262c; border-radius: 12px; border-width: 0px; border-color: transparent; padding: 16px; }
.modal-title { color: #f3f4f6; font-size: 16px; font-weight: 700; margin-bottom: 12px; text-align: center; }

.modal-columns { flex-direction: row; justify-content: space-between; }
.modal-col { flex: 1; margin-left: 6px; margin-right: 6px; }

.modal-field { margin-bottom: 10px; }
.field-label { color: #9197a1; font-size: 12px; margin-bottom: 4px; font-weight: 500; }
.field-input { height: 32px; background-color: #2c3036; border-radius: 6px; justify-content: center; padding-left: 10px; padding-right: 10px; }
.field-input-txt { color: #f3f4f6; font-size: 13px; lines: 1; text-overflow: ellipsis; }

.bg-toggle-row { flex-direction: row; justify-content: space-between; align-items: center; }
.bg-toggle { width: 32px; height: 18px; border-radius: 9px; justify-content: center; padding: 2px; }
.bg-toggle-thumb { width: 14px; height: 14px; border-radius: 7px; background-color: #ffffff; transition-property: transform; transition-duration: 0.2s; }

.status-row { flex-direction: row; align-items: center; margin-top: 8px; padding: 8px; background-color: #2c3036; border-radius: 6px; }
.status-indicator { width: 8px; height: 8px; border-radius: 4px; margin-right: 8px; }
.status-connected { background-color: #22c55e; }
.status-disconnected { background-color: #f97316; }
.status-text { color: #f3f4f6; font-size: 13px; font-weight: 500; }

.modal-btns { flex-direction: row; margin-top: 12px; height: 36px; padding-left: 6px; padding-right: 6px; }
.modal-btn { flex: 1; border-radius: 8px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn-primary { background-color: #2f6fe4; }
.modal-btn-danger { background-color: #ef4444; }
.modal-btn-secondary { background-color: #3a3f47; margin-right: 0; }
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
