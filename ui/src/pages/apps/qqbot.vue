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
            <text class="hdr-btn-t">设</text>
          </div>
          <div class="hdr-btn" @click="refreshData">
            <text class="hdr-btn-t">刷</text>
          </div>
        </div>
      </div>

      <div class="tabs">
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
            <div class="msg-av-wrap" v-if="!m.isSelf">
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
        <text class="empty-logo">💬</text>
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
          <div class="ops-send-btn" @click="openInputKB">
            <text class="ops-send-txt">发送消息</text>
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
        <text class="ops-empty-icon">📌</text>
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

    <!-- 全屏图片查看器 -->
    <div v-if="viewerVisible" class="image-viewer-overlay" @click="closeImageViewer">
      <image class="image-viewer-img" :src="viewerImageUrl" resize="contain"></image>
      <div class="iv-close-btn">
        <text class="iv-close-txt">关闭</text>
      </div>
    </div>

  </div>
</template>

<script>
import { qqbotMixin } from '../../res/qqbot.js';

export default {
  name: 'qqbot',
  mixins: [qqbotMixin],
  data() {
    return {
      viewerVisible: false,
      viewerImageUrl: ''
    }
  },
  mounted: function () {
    var self = this;
    setTimeout(function () {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;

      self.initQQBridge(M);
    }, 500);
  },

  methods: {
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
.app { flex: 1; height: 100%; background-color: #000000; flex-direction: row; }

/* ========== 侧边栏 ========== */
.sidebar { width: 240px; height: 100%; background-color: #1c1c1e; flex-direction: column; border-right-width: 1px; border-right-color: #38383a; }
.side-header { height: 50px; flex-direction: row; align-items: center; justify-content: space-between; padding-left: 12px; padding-right: 12px; border-bottom-width: 1px; border-bottom-color: #38383a; flex-shrink: 0; background-color: #1c1c1e; }
.user-row { flex-direction: row; align-items: center; flex: 1; }
.avatar-wrap { width: 32px; height: 32px; margin-right: 10px; position: relative; }
.avatar-img-s { width: 32px; height: 32px; border-radius: 16px; }
.avatar-small { width: 32px; height: 32px; border-radius: 16px; background-color: #0a84ff; justify-content: center; align-items: center; }
.av-char { color: #ffffff; font-size: 16px; font-weight: 600; }
.status-dot { width: 10px; height: 10px; border-radius: 5px; position: absolute; bottom: 0px; right: 0px; border-width: 2px; border-color: #1c1c1e; }
.status-online { background-color: #32d74b; }
.status-offline { background-color: #ff453a; }
.nick-text { color: #ffffff; font-size: 15px; font-weight: 600; width: 100px; lines: 1; text-overflow: ellipsis; }

.hdr-btns { flex-direction: row; }
.hdr-btn { width: 32px; height: 32px; border-radius: 16px; background-color: #2c2c2e; justify-content: center; align-items: center; margin-left: 6px; }
.hdr-btn-t { color: #0a84ff; font-size: 16px; font-weight: 500; }

.tabs { height: 40px; flex-direction: row; border-bottom-width: 1px; border-bottom-color: #38383a; flex-shrink: 0; background-color: #1c1c1e; }
.tab-item { flex: 1; justify-content: center; align-items: center; border-bottom-width: 2px; border-bottom-color: transparent; }
.tab-active { border-bottom-color: #0a84ff; background-color: #2c2c2e; }
.tab-txt { color: #8e8e93; font-size: 14px; font-weight: 500; }
.tab-txt-active { color: #0a84ff; font-weight: 600; }

.contact-scroller { flex: 1; background-color: #1c1c1e; }
.c-item { flex-direction: row; align-items: center; padding-top: 10px; padding-bottom: 10px; padding-left: 12px; padding-right: 12px; border-bottom-width: 1px; border-bottom-color: #2c2c2e; }
.c-active { background-color: #2c2c2e; }
.c-av-wrap { width: 40px; height: 40px; border-radius: 20px; margin-right: 12px; flex-shrink: 0; overflow: hidden; }
.c-av-img { width: 40px; height: 40px; border-radius: 20px; }
.c-body { flex: 1; justify-content: center; }
.c-row1 { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.c-name { color: #ffffff; font-size: 15px; font-weight: 500; flex: 1; lines: 1; text-overflow: ellipsis; }
.c-time { color: #8e8e93; font-size: 12px; }
.c-preview { color: #8e8e93; font-size: 13px; lines: 1; text-overflow: ellipsis; }

.badge { background-color: #ff453a; border-radius: 10px; padding-left: 6px; padding-right: 6px; height: 20px; justify-content: center; align-items: center; margin-left: 6px; min-width: 20px; }
.badge-t { color: #ffffff; font-size: 12px; font-weight: 600; }
.empty-hint { justify-content: center; align-items: center; padding-top: 40px; }
.empty-t { color: #8e8e93; font-size: 14px; }

/* ========== 聊天区 ========== */
.chat-zone { flex: 1; height: 100%; flex-direction: column; background-color: #000000; }
.chat-main { flex: 1; flex-direction: column; position: relative; }
.msg-scroll { position: absolute; top: 0; left: 0; right: 0; bottom: 0; padding-top: 12px; padding-bottom: 12px; padding-left: 16px; padding-right: 16px; }

.load-more-wrap { justify-content: center; align-items: center; padding-top: 6px; padding-bottom: 12px; }
.load-more-btn { background-color: #1c1c1e; border-width: 1px; border-color: #38383a; border-radius: 16px; padding-left: 16px; padding-right: 16px; height: 32px; justify-content: center; align-items: center; }
.load-more-txt { color: #0a84ff; font-size: 13px; font-weight: 500; }

.msg-wrapper { flex-direction: row; margin-bottom: 12px; }
.msg-self { justify-content: flex-end; align-items: flex-start; }
.msg-other { align-items: flex-start; }
.msg-av-wrap { width: 32px; height: 32px; border-radius: 16px; margin-top: 4px; flex-shrink: 0; overflow: hidden; }
.msg-av-img { width: 32px; height: 32px; border-radius: 16px; }
.msg-content { margin-left: 8px; margin-right: 8px; max-width: 260px; }
.msg-content-self { align-items: flex-end; }
.msg-content-other { align-items: flex-start; }
.msg-sender { color: #8e8e93; font-size: 12px; margin-bottom: 4px; }

/* 气泡布局 */
.msg-bubble { padding-top: 8px; padding-bottom: 8px; padding-left: 12px; padding-right: 12px; border-width: 2px; border-color: transparent; flex-direction: row; flex-wrap: wrap; align-items: center; }
.bubble-other { background-color: #2c2c2e; border-top-left-radius: 0px; border-top-right-radius: 18px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-self { background-color: #0a84ff; border-top-left-radius: 18px; border-top-right-radius: 0px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-selected { border-color: #ff9f0a; }
.bubble-image-only { background-color: transparent; border-width: 0px; padding: 0px; }

/* 消息内容文字全部强制白色 */
.msg-text { color: #ffffff; font-size: 15px; line-height: 20px; }
.msg-text-other { color: #ffffff; }
.msg-text-self { color: #ffffff; }

.msg-reply-box { width: 100%; background-color: rgba(255,255,255,0.1); border-radius: 6px; padding: 6px; margin-bottom: 6px; border-left-width: 3px; border-left-color: #ff9f0a; }
.msg-reply-txt { color: #ffffff; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.msg-at-txt { color: #ffd60a; font-size: 15px; font-weight: bold; margin-right: 4px; }

.msg-image { width: 160px; height: 160px; border-radius: 8px; margin-top: 6px; margin-bottom: 6px; background-color: #1c1c1e; }
.msg-time { color: #8e8e93; font-size: 11px; margin-top: 4px; }

.chat-empty { flex: 1; justify-content: center; align-items: center; background-color: #000000; }
.empty-logo { font-size: 48px; margin-bottom: 12px; color: #ffffff; }
.empty-title { color: #ffffff; font-size: 24px; font-weight: 700; margin-bottom: 8px; }
.empty-desc { color: #8e8e93; font-size: 14px; margin-bottom: 20px; }
.empty-action { padding-left: 24px; padding-right: 24px; height: 36px; background-color: #0a84ff; border-radius: 18px; justify-content: center; align-items: center; }
.empty-action-txt { color: #ffffff; font-size: 15px; font-weight: 600; }

/* ========== 右侧操作栏 ========== */
.ops-panel { width: 280px; height: 100%; background-color: #1c1c1e; flex-direction: column; border-left-width: 1px; border-left-color: #38383a; }
.ops-content { flex: 1; flex-direction: column; }
.ops-info { flex-direction: row; align-items: center; padding: 16px; }
.ops-av { width: 44px; height: 44px; border-radius: 22px; margin-right: 12px; flex-shrink: 0; }
.ops-info-text { flex: 1; flex-direction: column; justify-content: center; }
.ops-name { color: #ffffff; font-size: 16px; font-weight: 600; margin-bottom: 3px; lines: 1; text-overflow: ellipsis; }
.ops-sub { color: #8e8e93; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.ops-divider { height: 1px; background-color: #38383a; margin-left: 16px; margin-right: 16px; }

.ops-default { flex: 1; justify-content: center; align-items: center; padding: 16px; }
.ops-send-btn { width: 200px; height: 40px; background-color: #0a84ff; border-radius: 10px; justify-content: center; align-items: center; }
.ops-send-txt { color: #ffffff; font-size: 16px; font-weight: 600; }

.ops-selected { flex: 1; flex-direction: column; padding-left: 16px; padding-right: 16px; padding-top: 12px; }
.ops-sel-info { margin-bottom: 12px; }
.ops-sel-name { color: #ffffff; font-size: 14px; font-weight: 600; margin-bottom: 4px; }
.ops-sel-preview { color: #8e8e93; font-size: 13px; lines: 2; text-overflow: ellipsis; }
.ops-sel-btns { flex-direction: row; margin-bottom: 12px; }
.ops-action-btn { flex: 1; height: 36px; background-color: #2c2c2e; border-radius: 8px; justify-content: center; align-items: center; margin-right: 8px; }
.ops-action-txt { color: #0a84ff; font-size: 14px; font-weight: 600; }
.ops-cancel-row { height: 32px; justify-content: center; align-items: center; }
.ops-cancel-txt { color: #8e8e93; font-size: 13px; }

.ops-empty { flex: 1; justify-content: center; align-items: center; }
.ops-empty-icon { font-size: 32px; margin-bottom: 8px; color: #ffffff; }
.ops-empty-txt { color: #8e8e93; font-size: 14px; }

/* ========== 设置弹窗 ========== */
.modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.75); justify-content: center; align-items: center; z-index: 999; }
.modal-box { width: 560px; background-color: #1c1c1e; border-radius: 12px; border-width: 1px; border-color: #38383a; padding: 16px; }
.modal-title { color: #ffffff; font-size: 16px; font-weight: 700; margin-bottom: 12px; text-align: center; }

.modal-columns { flex-direction: row; justify-content: space-between; }
.modal-col { flex: 1; margin-left: 6px; margin-right: 6px; }

.modal-field { margin-bottom: 10px; }
.field-label { color: #8e8e93; font-size: 12px; margin-bottom: 4px; font-weight: 500; }
.field-input { height: 32px; background-color: #2c2c2e; border-radius: 6px; justify-content: center; padding-left: 10px; padding-right: 10px; }
.field-input-txt { color: #ffffff; font-size: 13px; lines: 1; text-overflow: ellipsis; }

.bg-toggle-row { flex-direction: row; justify-content: space-between; align-items: center; }
.bg-toggle { width: 32px; height: 18px; border-radius: 9px; justify-content: center; padding: 2px; }
.bg-toggle-thumb { width: 14px; height: 14px; border-radius: 7px; background-color: #ffffff; transition-property: transform; transition-duration: 0.2s; }

.status-row { flex-direction: row; align-items: center; margin-top: 8px; padding: 8px; background-color: #2c2c2e; border-radius: 6px; }
.status-indicator { width: 8px; height: 8px; border-radius: 4px; margin-right: 8px; }
.status-connected { background-color: #32d74b; }
.status-disconnected { background-color: #ff453a; }
.status-text { color: #ffffff; font-size: 13px; font-weight: 500; }

.modal-btns { flex-direction: row; margin-top: 12px; height: 36px; padding-left: 6px; padding-right: 6px; }
.modal-btn { flex: 1; border-radius: 8px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn-primary { background-color: #0a84ff; }
.modal-btn-danger { background-color: #ff453a; }
.modal-btn-secondary { background-color: #38383a; margin-right: 0; }
.modal-btn-txt { color: #ffffff; font-size: 14px; font-weight: 600; }

/* ========== 全屏图片查看器 ========== */
.image-viewer-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.95); justify-content: center; align-items: center; z-index: 1000; }
.image-viewer-img { width: 100%; height: 100%; }
.iv-close-btn { position: absolute; top: 40px; right: 40px; width: 60px; height: 32px; background-color: rgba(255,255,255,0.2); border-radius: 16px; justify-content: center; align-items: center; }
.iv-close-txt { color: #ffffff; font-size: 14px; font-weight: bold; }
</style>