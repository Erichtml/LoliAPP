<template>
  <div class="app" :class="[compactPortrait ? 'y07-portrait-page chaty-y07-portrait' : '', compactPortrait && currentChat ? 'portrait-chat-open' : 'portrait-chat-list']">
    <!-- 侧边栏 -->
    <div v-if="!compactPortrait || !currentChat" class="sidebar" :class="y07Classes('sidebar')">
      <div class="side-header" :class="y07Classes('side-header')">
        <div class="user-row" :class="y07Classes('user-row')">
          <div class="avatar-wrap" :class="y07Classes('avatar-wrap')">
            <image class="avatar-img-s" v-if="getAvatarUrl('private', selfId, '')" :src="getAvatarUrl('private', selfId, '')" @error="onChatyAvatarError('private', selfId, '')" :class="y07Classes('avatar-img-s')"></image>
            <div class="avatar-small" v-else :class="y07Classes('avatar-small')">
              <text class="av-char" :class="y07Classes('av-char')">{{ getChatyAvatarInitial(selfNick) }}</text>
            </div>
            <div :class="['status-dot', wsConnected ? 'status-online' : 'status-offline']"></div>
          </div>
          <text class="nick-text" :class="y07Classes('nick-text')">{{ selfNick || '未连接' }}</text>
        </div>
        <div class="hdr-btns" :class="y07Classes('hdr-btns')">
          <div class="hdr-btn" @click="showSettings = true" :class="y07Classes('hdr-btn')">
            <image class="hdr-btn-icon" :src="require('../../res/svg/setting.png')" style="height: 20px; width: 20px" :class="y07Classes('hdr-btn-icon')"></image>
          </div>
          <div class="hdr-btn" @click="refreshData" :class="y07Classes('hdr-btn')">
            <image class="hdr-btn-icon" :src="require('../../res/svg/refresh.png')" style="height: 16px; width: 16px" :class="y07Classes('hdr-btn-icon')"></image>
          </div>
        </div>
      </div>

      <scroller class="contact-scroller" :class="y07Classes('contact-scroller')">
        <div v-if="activeTab === 'chats'">
          <div v-for="(c, i) in chatList" :key="'chat_' + c.type + '_' + c.id"
               :class="['c-item', isCurrent(c) ? 'c-active' : '']"
               @click="selectChat(c)">
            <div class="c-av-wrap" :class="y07Classes('c-av-wrap')">
              <image class="c-av-img" v-if="getAvatarUrl(c.type, c.id, c.avatar)" :src="getAvatarUrl(c.type, c.id, c.avatar)" @error="onChatyAvatarError(c.type, c.id, c.avatar)" :class="y07Classes('c-av-img')"></image>
              <div class="c-av-placeholder" v-else :class="y07Classes('c-av-placeholder')"><text class="c-av-placeholder-text" :class="y07Classes('c-av-placeholder-text')">{{ getChatyAvatarInitial(c.name) }}</text></div>
              <div class="online-dot-c" v-if="c.type === 'private' && isUserOnline(c.id)" :class="y07Classes('online-dot-c')"></div>
            </div>
            <div class="c-body" :class="y07Classes('c-body')">
              <div class="c-row1" :class="y07Classes('c-row1')">
                <text class="c-name" :class="y07Classes('c-name')">{{ c.name }}</text>
                <text class="c-time" :class="y07Classes('c-time')">{{ fmtTime(c.lastTime) }}</text>
              </div>
              <text class="c-preview" :class="y07Classes('c-preview')">{{ c.lastMsg || ' ' }}</text>
            </div>
            <div class="badge" v-if="c.unread > 0" :class="y07Classes('badge')">
              <text class="badge-t" :class="y07Classes('badge-t')">{{ c.unread > 99 ? '99+' : c.unread }}</text>
            </div>
          </div>
          <div v-if="chatList.length === 0" class="empty-hint" :class="y07Classes('empty-hint')">
            <text class="empty-t" :class="y07Classes('empty-t')">{{ loadingHistory ? '加载中...' : '暂无会话' }}</text>
          </div>
        </div>

        <div v-if="activeTab === 'groups'">
          <div v-for="(g, i) in groupList" :key="'group_' + g.group_id" class="c-item" @click="openGroup(g)" :class="y07Classes('c-item')">
            <div class="c-av-wrap" :class="y07Classes('c-av-wrap')">
              <image class="c-av-img" v-if="getAvatarUrl('group', g.group_id, g.avatar || g.group_avatar)" :src="getAvatarUrl('group', g.group_id, g.avatar || g.group_avatar)" @error="onChatyAvatarError('group', g.group_id, g.avatar || g.group_avatar)" :class="y07Classes('c-av-img')"></image>
              <div class="c-av-placeholder" v-else :class="y07Classes('c-av-placeholder')"><text class="c-av-placeholder-text" :class="y07Classes('c-av-placeholder-text')">{{ getChatyAvatarInitial(g.group_name) }}</text></div>
            </div>
            <div class="c-body" :class="y07Classes('c-body')">
              <text class="c-name" :class="y07Classes('c-name')">{{ g.group_name || g.group_id }}</text>
              <text class="c-preview" :class="y07Classes('c-preview')">{{ g.member_count ? g.member_count + ' 位成员' : '' }} · {{ g.group_id }}</text>
            </div>
          </div>
          <div v-if="groupList.length === 0" class="empty-hint" :class="y07Classes('empty-hint')">
            <text class="empty-t" :class="y07Classes('empty-t')">暂无群组</text>
          </div>
        </div>

        <div v-if="activeTab === 'contacts'">
          <div class="online-count-bar" v-if="friendList.length > 0" :class="y07Classes('online-count-bar')">
            <text class="online-count-text" :class="y07Classes('online-count-text')">在线 {{ onlineCount }} / {{ totalCount || friendList.length }} 人</text>
          </div>
          <div v-for="(f, i) in sortedFriendList" :key="'friend_' + f.user_id" :class="['c-item', selectedContact && selectedContact.user_id === f.user_id ? 'c-active' : '']" @click="selectContact(f)" :style="{ opacity: f._online ? 1 : 0.7 }">
            <div class="c-av-wrap" :class="y07Classes('c-av-wrap')">
              <image class="c-av-img" v-if="getAvatarUrl('private', f.user_id, f.avatar)" :src="getAvatarUrl('private', f.user_id, f.avatar)" @error="onChatyAvatarError('private', f.user_id, f.avatar)" :class="y07Classes('c-av-img')"></image>
              <div class="c-av-placeholder" v-else :class="y07Classes('c-av-placeholder')"><text class="c-av-placeholder-text" :class="y07Classes('c-av-placeholder-text')">{{ getChatyAvatarInitial(f.remark || f.nickname) }}</text></div>
              <div class="online-dot-c" v-if="f._online" :class="y07Classes('online-dot-c')"></div>
            </div>
            <div class="c-body" :class="y07Classes('c-body')">
              <text class="c-name" :class="y07Classes('c-name')">{{ f.remark || f.nickname || f.user_id }}</text>
              <text class="c-preview" :class="y07Classes('c-preview')">{{ formatFriendStatusText(f) }}</text>
            </div>
          </div>
          <div v-if="friendList.length === 0" class="empty-hint" :class="y07Classes('empty-hint')">
            <text class="empty-t" :class="y07Classes('empty-t')">暂无联系人</text>
          </div>
        </div>
      </scroller>

      <div class="tabs tabs-bottom" :class="y07Classes('tabs tabs-bottom')">
        <div :class="['tab-item', compactPortrait ? 'y07-tab-item' : '', activeTab === 'chats' ? 'tab-active' : '']" @click="activeTab = 'chats'">
          <text :class="['tab-txt', compactPortrait ? 'y07-tab-txt' : '', activeTab === 'chats' ? 'tab-txt-active' : '']">消息</text>
        </div>
        <div :class="['tab-item', compactPortrait ? 'y07-tab-item' : '', activeTab === 'groups' ? 'tab-active' : '']" @click="activeTab = 'groups'">
          <text :class="['tab-txt', compactPortrait ? 'y07-tab-txt' : '', activeTab === 'groups' ? 'tab-txt-active' : '']">群组</text>
        </div>
        <div :class="['tab-item', compactPortrait ? 'y07-tab-item' : '', activeTab === 'contacts' ? 'tab-active' : '']" @click="activeTab = 'contacts'">
          <text :class="['tab-txt', compactPortrait ? 'y07-tab-txt' : '', activeTab === 'contacts' ? 'tab-txt-active' : '']">联系人</text>
        </div>
      </div>
    </div>

    <!-- 聊天区 -->
    <div v-if="!compactPortrait || currentChat" class="chat-zone" :class="y07Classes('chat-zone')">
      <div v-if="currentChat" class="chat-main" :class="y07Classes('chat-main')">
        <div v-if="compactPortrait" class="portrait-chat-appbar" :class="y07Classes('portrait-chat-appbar')"><div class="portrait-chat-back" @click="closePortraitChat" :class="y07Classes('portrait-chat-back')"><text class="portrait-chat-back-txt" :class="y07Classes('portrait-chat-back-txt')">‹</text></div><div class="portrait-chat-heading" :class="y07Classes('portrait-chat-heading')"><text class="portrait-chat-title" :class="y07Classes('portrait-chat-title')">{{ currentChat.name || '聊天' }}</text><text class="portrait-chat-state" :class="y07Classes('portrait-chat-state')">{{ wsConnected ? '已连接' : '等待网络' }}</text></div><div class="portrait-chat-more" @click="showChatSettings = true" :class="y07Classes('portrait-chat-more')"><text class="portrait-chat-more-txt" :class="y07Classes('portrait-chat-more-txt')">⋮</text></div></div>
        <scroller class="msg-scroll" ref="msgScroller" :class="y07Classes('msg-scroll')">
          <div v-if="hasMoreMessages" class="load-more-wrap" @click="loadMoreMessages" :class="y07Classes('load-more-wrap')">
            <div class="load-more-btn" :class="y07Classes('load-more-btn')">
              <text class="load-more-txt" :class="y07Classes('load-more-txt')">加载更多历史消息 ({{ loadMoreMessageCount }})</text>
            </div>
          </div>

          <div v-for="(m, i) in displayedMessages" :key="messageRenderKey(m, i)"
               :ref="messageDomRef(m)"
               :class="['msg-wrapper', m.isSelf ? 'msg-self' : 'msg-other']">
            <div class="msg-av-wrap" v-if="!m.isSelf" @click="onAvatarClick(m)" :class="y07Classes('msg-av-wrap')">
              <image class="msg-av-img" v-if="getAvatarUrl('private', m.senderId, m.senderAvatar)" :src="getAvatarUrl('private', m.senderId, m.senderAvatar)" @error="onChatyAvatarError('private', m.senderId, m.senderAvatar)" :class="y07Classes('msg-av-img')"></image>
              <div class="msg-av-placeholder" v-else :class="y07Classes('msg-av-placeholder')"><text class="msg-av-placeholder-text" :class="y07Classes('msg-av-placeholder-text')">{{ getChatyAvatarInitial(m.senderName) }}</text></div>
            </div>
            <div :class="['msg-content', m.isSelf ? 'msg-content-self' : 'msg-content-other']">
              <text class="msg-sender" v-if="!m.isSelf && currentChat.type === 'group'" :class="y07Classes('msg-sender')">{{ m.senderName }}</text>
              
              <div :class="[
                    'msg-bubble', 
                    isOnlyImage(m) ? 'bubble-image-only' : (m.isSelf ? 'bubble-self' : 'bubble-other'), 
                    isSelectedMsg(m) ? 'bubble-selected' : ''
                  ]"
                  @click="openMessageMenu(m, $event)"
                  @longpress="openMessageMenu(m, $event)">
                
                <text v-if="m.recalled" :class="['msg-text', m.isSelf ? 'msg-text-self' : 'msg-text-other']">消息已撤回</text>
                <template v-else>
                  <div v-for="(p, pi) in getReplyParts(m)" :key="'reply_'+pi" class="msg-reply-box" @click.stop="openReplyPreview(p)" :class="y07Classes('msg-reply-box')">
                    <text class="msg-reply-txt" :class="y07Classes('msg-reply-txt')">{{ getReplyText(p) }}</text>
                  </div>

                  <div v-if="getBodyParts(m).length > 0" class="msg-bubble-body" :class="y07Classes('msg-bubble-body')">
                    <template v-for="(p, pi) in getBodyParts(m)" :key="'body_'+pi">
                      <text v-if="p.type === 'at'" class="msg-at-txt" :class="y07Classes('msg-at-txt')">@{{ p.name || getAtName(p.qq, m) }} </text>
                      <text v-if="p.type === 'text'" :class="['msg-text', m.isSelf ? 'msg-text-self' : 'msg-text-other']">{{ p.text }}</text>
                      <image v-if="p.type === 'image'" class="msg-image" :src="p.src" resize="cover" @click="openImageViewer(p.src)" :class="y07Classes('msg-image')"></image>
                      <image v-if="p.type === 'meme' && getMemeSrc(p.id)" class="msg-meme" :src="getMemeSrc(p.id)" resize="cover" @click="openImageViewer(getMemeSrc(p.id))" :class="y07Classes('msg-meme')"></image>
                    </template>
                  </div>
                </template>

              </div>
              <text class="msg-time" :class="y07Classes('msg-time')">{{ getMessageMetaText(m) }}</text>
            </div>
            <div class="msg-av-wrap" v-if="m.isSelf" :class="y07Classes('msg-av-wrap')">
              <image class="msg-av-img" v-if="getAvatarUrl('private', selfId, m.senderAvatar)" :src="getAvatarUrl('private', selfId, m.senderAvatar)" @error="onChatyAvatarError('private', selfId, m.senderAvatar)" :class="y07Classes('msg-av-img')"></image>
              <div class="msg-av-placeholder" v-else :class="y07Classes('msg-av-placeholder')"><text class="msg-av-placeholder-text" :class="y07Classes('msg-av-placeholder-text')">{{ getChatyAvatarInitial(selfNick) }}</text></div>
            </div>
          </div>

          <div v-if="displayedMessages.length === 0" class="empty-hint" style="margin-top:80px;" :class="y07Classes('empty-hint')">
            <text class="empty-t" :class="y07Classes('empty-t')">暂无消息</text>
          </div>
          <text ref="msgBottomAnchor" style="height: 1px; font-size: 1px; line-height: 1px; color: transparent;"> </text>
        </scroller>
        <div class="fab-container" :class="y07Classes('fab-container')">
          <div class="img-pending-row-fab" v-if="pendingImages.length > 0" :class="y07Classes('img-pending-row-fab')">
            <div v-for="(img, ii) in pendingImages" :key="'pimg-'+ii" class="img-pending-item-fab" :class="y07Classes('img-pending-item-fab')">
              <image class="img-pending-thumb-fab" :src="img" :class="y07Classes('img-pending-thumb-fab')"></image>
              <div class="img-pending-del-fab" @click="removePendingImage(ii)" :class="y07Classes('img-pending-del-fab')"><text class="img-pending-del-t-fab" :class="y07Classes('img-pending-del-t-fab')">×</text></div>
            </div>
            <div class="fab-clear-images" @click="pendingImages = []" :class="y07Classes('fab-clear-images')"><text class="fab-clear-images-txt" :class="y07Classes('fab-clear-images-txt')">清空</text></div>
          </div>
          <div class="fab-row" :class="y07Classes('fab-row')">
            <div class="chat-info-capsule" v-if="!selectedGroupMember" :style="{ width: getCurrentChatCapsuleWidth(currentChat) + 'px' }" :class="y07Classes('chat-info-capsule')">
              <div class="chat-info-capsule-text" :class="y07Classes('chat-info-capsule-text')">
                <text class="chat-info-capsule-title" :class="y07Classes('chat-info-capsule-title')">{{ currentChat.name }}</text>
                <text class="chat-info-capsule-sub" :class="y07Classes('chat-info-capsule-sub')">{{ formatCurrentChatSubtext(currentChat) }}</text>
              </div>
              <div class="chat-info-capsule-btn" @click="showChatSettings = true" :class="y07Classes('chat-info-capsule-btn')">
                <image class="chat-info-capsule-icon" :src="require('../../res/svg/setting.png')" :class="y07Classes('chat-info-capsule-icon')"></image>
              </div>
            </div>
            <div class="fab-btn fab-meme-icon" @click="openMemePicker" :class="y07Classes('fab-btn fab-meme-icon')"><image class="fab-icon fab-icon-meme" resize="contain" :src="require('./chaty/face.png')" :class="y07Classes('fab-icon fab-icon-meme')"></image></div>
            <div class="fab-btn fab-img-icon" @click="openGallery" :class="y07Classes('fab-btn fab-img-icon')"><image class="fab-icon fab-icon-image" :src="require('../../res/svg/image.png')" :class="y07Classes('fab-icon fab-icon-image')"></image></div>
            <div class="fab-btn-wrap" @click="handleSendClick" :class="y07Classes('fab-btn-wrap')">
              <div class="fab-btn fab-send-icon" :class="y07Classes('fab-btn fab-send-icon')"><image class="fab-icon-send" :src="require('../../res/svg/telegram.png')" :class="y07Classes('fab-icon-send')"></image></div>
              <div class="fab-badge" v-if="pendingImages.length > 0" :class="y07Classes('fab-badge')"><text class="fab-badge-txt" :class="y07Classes('fab-badge-txt')">{{ pendingImages.length }}</text></div>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="chat-empty" :class="y07Classes('chat-empty')">
        <text class="empty-logo" :class="y07Classes('empty-logo')">Chaty</text>
        <text class="empty-title" :class="y07Classes('empty-title')">砂糖云通讯</text>
        <text class="empty-desc" :class="y07Classes('empty-desc')">{{ wsConnected ? '欢迎使用词典笔专用通讯软件' : '正在连接砂糖服务器...' }}</text>
        <div class="empty-action" @click="showSettings = true" :class="y07Classes('empty-action')">
          <text class="empty-action-txt" :class="y07Classes('empty-action-txt')">连接设置</text>
        </div>
      </div>
    </div>

    <div v-if="messageContextMenu.visible" class="msg-menu-layer" @click="closeMessageMenu" :class="y07Classes('msg-menu-layer')">
      <div class="msg-menu-box" :style="{ left: messageContextMenu.left + 'px', top: messageContextMenu.top + 'px' }" @click.stop="" :class="y07Classes('msg-menu-box')">
        <div class="msg-menu-grid" :class="y07Classes('msg-menu-grid')">
          <div class="msg-menu-item" @click="doMsgCopy" :class="y07Classes('msg-menu-item')"><image class="msg-menu-icon" :src="require('./chaty/copy.png')" :class="y07Classes('msg-menu-icon')"></image><text class="msg-menu-txt" :class="y07Classes('msg-menu-txt')">复制</text></div>
          <div class="msg-menu-item" @click="doMsgQuote" :class="y07Classes('msg-menu-item')"><image class="msg-menu-icon" :src="require('./chaty/reply.png')" :class="y07Classes('msg-menu-icon')"></image><text class="msg-menu-txt" :class="y07Classes('msg-menu-txt')">引用</text></div>
          <div class="msg-menu-item" @click="doMsgAt" :class="y07Classes('msg-menu-item')"><image class="msg-menu-icon" :src="require('./chaty/at.png')" :class="y07Classes('msg-menu-icon')"></image><text class="msg-menu-txt" :class="y07Classes('msg-menu-txt')">At</text></div>
          <div v-if="canRetryContextMessage" class="msg-menu-item" @click="doMsgRetry" :class="y07Classes('msg-menu-item')"><image class="msg-menu-icon" :src="require('../../res/svg/refresh.png')" :class="y07Classes('msg-menu-icon')"></image><text class="msg-menu-txt" :class="y07Classes('msg-menu-txt')">重试发送</text></div>
          <div v-if="canRecallContextMessage" class="msg-menu-item" @click="doMsgRecall" :class="y07Classes('msg-menu-item')"><image class="msg-menu-icon" :src="require('./chaty/trash.png')" :class="y07Classes('msg-menu-icon')"></image><text class="msg-menu-txt" :class="y07Classes('msg-menu-txt')">撤回</text></div>
        </div>
      </div>
    </div>

    <div v-if="selectedGroupMember" class="quick-card" :class="y07Classes('quick-card')">
      <text class="quick-card-title" :class="y07Classes('quick-card-title')">{{ selectedGroupMember.name }} · {{ formatUserStatusText(selectedGroupMember.userId) }}</text>
      <div class="quick-card-actions" :class="y07Classes('quick-card-actions')">
        <div class="quick-card-btn" @click="atGroupMember" :class="y07Classes('quick-card-btn')"><text class="quick-card-btn-txt" :class="y07Classes('quick-card-btn-txt')">@</text></div>
        <div class="quick-card-btn" @click="privateChatMember" :class="y07Classes('quick-card-btn')"><text class="quick-card-btn-txt" :class="y07Classes('quick-card-btn-txt')">私聊</text></div>
        <div class="quick-card-btn" @click="selectedGroupMember = null" :class="y07Classes('quick-card-btn')"><text class="quick-card-btn-txt" :class="y07Classes('quick-card-btn-txt')">关闭</text></div>
      </div>
    </div>

    <div v-if="selectedContact && !currentChat" class="quick-card" :class="y07Classes('quick-card')">
      <text class="quick-card-title" :class="y07Classes('quick-card-title')">{{ selectedContact._name }} · {{ formatUserStatusText(selectedContact.user_id) }}</text>
      <div class="quick-card-actions" :class="y07Classes('quick-card-actions')">
        <div class="quick-card-btn" @click="startPrivateChat" :class="y07Classes('quick-card-btn')"><text class="quick-card-btn-txt" :class="y07Classes('quick-card-btn-txt')">私聊</text></div>
        <div class="quick-card-btn" @click="selectedContact = null" :class="y07Classes('quick-card-btn')"><text class="quick-card-btn-txt" :class="y07Classes('quick-card-btn-txt')">关闭</text></div>
      </div>
    </div>



    <!-- 全屏图片查看器 -->
    <div v-if="viewerVisible" class="image-viewer-overlay" :class="y07Classes('image-viewer-overlay')">
      <div class="iv-bg-layer" :class="y07Classes('iv-bg-layer')"></div>
      <div class="iv-preview-area" :style="viewerViewportStyle" :class="y07Classes('iv-preview-area')">
        <scroller
          class="iv-preview-scroll"
          scroll-direction="vertical"
          show-scrollbar="false"
          :style="viewerScrollerStyle"
          @click="eatImageViewerEvent"
         :class="y07Classes('iv-preview-scroll')">
          <div class="iv-preview-canvas" :style="viewerCanvasStyle" @click="eatImageViewerEvent" :class="y07Classes('iv-preview-canvas')">
            <image class="image-viewer-img" :style="viewerImageStyle" :src="viewerImageUrl" resize="contain" :class="y07Classes('image-viewer-img')"></image>
          </div>
        </scroller>
      </div>
      <div class="iv-controls-left" :class="y07Classes('iv-controls-left')">
        <div class="iv-zoom-btn" @click="closeImageViewer" :class="y07Classes('iv-zoom-btn')">
          <image class="iv-btn-icon" :src="require('../../res/svg/back.png')" resize="contain" :class="y07Classes('iv-btn-icon')"></image>
        </div>
        <div class="iv-zoom-btn" @click="zoomInViewer" :class="y07Classes('iv-zoom-btn')">
          <image class="iv-btn-icon" :src="require('../../res/svg/big.png')" resize="contain" :class="y07Classes('iv-btn-icon')"></image>
        </div>
        <div class="iv-zoom-btn" @click="zoomOutViewer" :class="y07Classes('iv-zoom-btn')">
          <image class="iv-btn-icon" :src="require('../../res/svg/small.png')" resize="contain" :class="y07Classes('iv-btn-icon')"></image>
        </div>
      </div>
      <div class="iv-save-btn" @click="saveViewerImage" :class="y07Classes('iv-save-btn')">
        <text class="iv-save-txt" :class="y07Classes('iv-save-txt')">保存到相册</text>
      </div>
    </div>

    <div v-if="showChatSettings && currentChat" class="modal-overlay" :class="y07Classes('modal-overlay')">
      <div class="modal-box modal-box-small" :class="y07Classes('modal-box modal-box-small')">
        <text class="modal-title" :class="y07Classes('modal-title')">会话设置</text>
        <div class="chat-settings-block" :class="y07Classes('chat-settings-block')">
          <text class="field-label" :class="y07Classes('field-label')">当前会话: {{ currentChat.name }}</text>
          <div class="chat-settings-row" :class="y07Classes('chat-settings-row')">
            <div class="chat-settings-action chat-settings-action-danger" @click="confirmClearCurrentChatHistory" :class="y07Classes('chat-settings-action chat-settings-action-danger')">
              <text class="chat-settings-action-txt" :class="y07Classes('chat-settings-action-txt')">清空聊天记录</text>
            </div>
            <div v-if="currentChat.type === 'private'" class="chat-settings-action" @click="removeChatFromList" :class="y07Classes('chat-settings-action')">
              <text class="chat-settings-action-txt" :class="y07Classes('chat-settings-action-txt')">关闭此私聊</text>
            </div>
          </div>
        </div>
        <div class="modal-btns" :class="y07Classes('modal-btns')">
          <div class="modal-btn modal-btn-secondary" @click="showChatSettings = false" :class="y07Classes('modal-btn modal-btn-secondary')">
            <text class="modal-btn-txt" :class="y07Classes('modal-btn-txt')">返回聊天</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showSettings" class="modal-overlay" :class="y07Classes('modal-overlay')">
      <div class="modal-box" :class="y07Classes('modal-box')">
        <text class="modal-title" :class="y07Classes('modal-title')">连接设置</text>
        <div class="modal-columns" :class="y07Classes('modal-columns')">
          <div class="modal-col" :class="y07Classes('modal-col')">
            <div class="modal-field" :class="y07Classes('modal-field')">
              <text class="field-label" :class="y07Classes('field-label')">昵称</text>
              <div class="field-input" @click="editNickname" :class="y07Classes('field-input')">
                <text class="field-input-txt" :class="y07Classes('field-input-txt')">{{ selfNick || '点击设置昵称' }}</text>
              </div>
            </div>
          </div>
          <div class="modal-col" :class="y07Classes('modal-col')">
            <div class="modal-field" :class="y07Classes('modal-field')">
              <text class="field-label" :class="y07Classes('field-label')">桌面消息显示</text>
              <div class="field-input bg-toggle-row" @click="toggleDesktopNotice" :class="y07Classes('field-input bg-toggle-row')">
                <text class="field-input-txt" :class="y07Classes('field-input-txt')">{{ desktopNoticeEnabled ? '已开启 (桌面显示消息)' : '已关闭 (仅后台运行)' }}</text>
                <div class="bg-toggle" :style="{ backgroundColor: desktopNoticeEnabled ? '#32d74b' : '#39393d' }" :class="y07Classes('bg-toggle')">
                  <div class="bg-toggle-thumb" :style="{ transform: desktopNoticeEnabled ? 'translateX(14px)' : 'translateX(0px)' }" :class="y07Classes('bg-toggle-thumb')"></div>
                </div>
              </div>
            </div>
            <div class="modal-field" :class="y07Classes('modal-field')">
              <text class="field-label" :class="y07Classes('field-label')">弹出消息提示</text>
              <div class="field-input bg-toggle-row" @click="togglePopupNotice" :class="y07Classes('field-input bg-toggle-row')">
                <text class="field-input-txt" :class="y07Classes('field-input-txt')">{{ popupNoticeEnabled ? '已开启 (非 Chaty 页面弹窗提醒)' : '已关闭 (仅保留普通消息记录)' }}</text>
                <div class="bg-toggle" :style="{ backgroundColor: popupNoticeEnabled ? '#32d74b' : '#39393d' }" :class="y07Classes('bg-toggle')">
                  <div class="bg-toggle-thumb" :style="{ transform: popupNoticeEnabled ? 'translateX(14px)' : 'translateX(0px)' }" :class="y07Classes('bg-toggle-thumb')"></div>
                </div>
              </div>
            </div>
            <div class="status-row" :class="y07Classes('status-row')">
              <div :class="['status-indicator', wsConnected ? 'status-connected' : 'status-disconnected']"></div>
              <text class="status-text" :class="y07Classes('status-text')">{{ wsConnected ? '已连接 · ' + selfNick : '未连接' }}</text>
            </div>
          </div>
        </div>
        <div class="modal-btns" :class="y07Classes('modal-btns')">
          <div class="modal-btn modal-btn-primary" @click="setupFixedConnection(true)" :class="y07Classes('modal-btn modal-btn-primary')">
            <text class="modal-btn-txt" :class="y07Classes('modal-btn-txt')">{{ wsConnected ? '重新连接' : '连接' }}</text>
          </div>
          <div class="modal-btn modal-btn-danger" @click="disconnectCurrentConnection" :class="y07Classes('modal-btn modal-btn-danger')">
            <text class="modal-btn-txt" :class="y07Classes('modal-btn-txt')">断开</text>
          </div>
          <div class="modal-btn modal-btn-secondary" @click="showSettings = false" :class="y07Classes('modal-btn modal-btn-secondary')">
            <text class="modal-btn-txt" :class="y07Classes('modal-btn-txt')">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showMemePicker" class="modal-overlay" @click="closeMemePicker" :class="y07Classes('modal-overlay')">
      <div class="modal-box meme-picker-modal" @click.stop="" :class="y07Classes('modal-box meme-picker-modal')">
        <text class="modal-title" :class="y07Classes('modal-title')">发送表情包</text>
        <scroller class="meme-picker-scroll" :class="y07Classes('meme-picker-scroll')">
          <div class="meme-picker-grid" :class="y07Classes('meme-picker-grid')">
            <div v-for="meme in memeList" :key="'meme_' + meme.id" class="meme-picker-item" @click="sendMeme(meme)" :class="y07Classes('meme-picker-item')">
              <image class="meme-picker-image" :src="meme.src" resize="cover" :class="y07Classes('meme-picker-image')"></image>
              <text class="meme-picker-label" :class="y07Classes('meme-picker-label')">{{ meme.label }}</text>
              <text class="meme-picker-id" :class="y07Classes('meme-picker-id')">{{ meme.id }}</text>
            </div>
          </div>
        </scroller>
        <div class="modal-btns" :class="y07Classes('modal-btns')">
          <div class="modal-btn modal-btn-secondary" @click="closeMemePicker" :class="y07Classes('modal-btn modal-btn-secondary')">
            <text class="modal-btn-txt" :class="y07Classes('modal-btn-txt')">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="replyPreviewVisible" class="modal-overlay" @click="closeReplyPreview" :class="y07Classes('modal-overlay')">
      <div class="modal-box reply-preview-modal" @click.stop="" :class="y07Classes('modal-box reply-preview-modal')">
        <text class="modal-title" :class="y07Classes('modal-title')">引用全文</text>
        <scroller class="reply-preview-scroll" :class="y07Classes('reply-preview-scroll')">
          <text class="reply-preview-text" :class="y07Classes('reply-preview-text')">{{ replyPreviewText }}</text>
        </scroller>
        <div class="modal-btns" :class="y07Classes('modal-btns')">
          <div class="modal-btn modal-btn-secondary" @click="closeReplyPreview" :class="y07Classes('modal-btn modal-btn-secondary')">
            <text class="modal-btn-txt" :class="y07Classes('modal-btn-txt')">关闭</text>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<script>
import { CHATY_WS_URL } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

import { chatyMixin } from '../../res/chaty.js';
import { compactPortraitPageMixin, y07SemanticClasses } from '../../res/compact_portrait_page.js';

var CHATY_MEME_TOKEN_PREFIX = '[CHATY_MEME:';
var CHATY_MEMES = [
  { id: 'scared', label: '吓一跳', src: require('./chaty/memes/scared.jpg') },
  { id: 'sob', label: '呜呜', src: require('./chaty/memes/sob.jpg') },
  { id: 'wow', label: '哇', src: require('./chaty/memes/wow.jpg') },
  { id: 'hmph', label: '哼', src: require('./chaty/memes/hmph.jpg') },
  { id: 'shy', label: '害羞', src: require('./chaty/memes/shy.jpg') },
  { id: 'hug', label: '抱抱', src: require('./chaty/memes/hug.jpg') },
  { id: 'speechless', label: '无语', src: require('./chaty/memes/speechless.jpg') },
  { id: 'peek', label: '暗中观察', src: require('./chaty/memes/peek.jpg') },
  { id: 'angry', label: '生气', src: require('./chaty/memes/angry.jpg') },
  { id: 'confused', label: '疑惑', src: require('./chaty/memes/confused.jpg') },
  { id: 'awkward', label: '额', src: require('./chaty/memes/awkward.jpg') }
];

function buildChatyMemeToken(id) {
  var key = String(id || '').trim();
  return key ? (CHATY_MEME_TOKEN_PREFIX + key + ']') : '';
}

const ALBUM_DIR = '/userdisk/Pictures';
const DEFAULT_WS_URL = 'ws://loli.tesbin.top:66/';
const CHATY_DB_KEY_INIT = 'chaty_db_init';
const CHATY_DB_KEY_DESKTOP_NOTICE = 'chaty_desktop_notice_enabled';
const CHATY_DB_KEY_POPUP_NOTICE = 'chaty_popup_notice_enabled';
const CHATY_DB_KEY_WS_CONFIG = 'chaty_ws_config';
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
const VIEWER_SCALE_MAX = 3;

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
  mixins: [chatyMixin, compactPortraitPageMixin],
  data() {
    return {
      showSettings: false,
      showChatSettings: false,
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
      showMemePicker: false,
      memeList: CHATY_MEMES,
      replyPreviewVisible: false,
      replyPreviewText: '',
      selectedGroupMember: null,
      selectedContact: null,
      desktopNoticeEnabled: true,
      popupNoticeEnabled: true,
      messageContextMenu: { visible: false, msg: null, left: 280, top: 120 },
      chatyPageInitialized: false,
      chatyInitTimer: null,
      chatyInitAttempt: 0
    }
  },
  watch: {
    currentChat: function(val) {
      this.selectedGroupMember = null;
      this.showMemePicker = false;
      if (val) {
        this.selectedContact = null;
      }
    }
  },
  computed: {
    sortedFriendList: function () {
      var list = this.friendList || [];
      return list.slice().sort(function (a, b) {
        if (a._online && !b._online) return -1;
        if (!a._online && b._online) return 1;
        return 0;
      });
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
    canRetryContextMessage: function () {
      var message = this.messageContextMenu.msg;
      return !!(message && message.isSelf && message.localId && (message.sendStatus === 'uncertain' || message.sendStatus === 'failed'));
    },
    viewerViewportWidth: function () {
      return Math.max(Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH, 1);
    },
    viewerViewportHeight: function () {
      return Math.max(Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT, 1);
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
    try { this.modal = weex.requireModule('modal'); } catch (e) {}
    this.initializeChatyPage(0);
  },
  beforeDestroy: function () {
    if (this.chatyInitTimer) {
      clearTimeout(this.chatyInitTimer);
      this.chatyInitTimer = null;
    }
    this.cleanupSaveHandle();
    clearDesktopActivity(this, 'apps_chaty');
  },
  onShow: function () {
    markDesktopActivity(this, 'apps_chaty');
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_chaty');
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_chaty');
  },

  methods: {
    y07Classes: function (classNames) {
      if (!this.compactPortrait) return '';
      return y07SemanticClasses(classNames);
    },
    closePortraitChat() {
      if (!this.compactPortrait) return;
      this.currentChat = null;
      this.selectedContact = null;
      this.selectedGroupMember = null;
    },
    initializeChatyPage: function (attempt) {
      if (this.chatyPageInitialized) return;
      if (this.chatyInitTimer) clearTimeout(this.chatyInitTimer);
      this.chatyInitAttempt = Math.max(0, Number(attempt) || 0);
      var self = this;
      this.chatyInitTimer = setTimeout(function () {
        self.chatyInitTimer = null;
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        var actualM = M && M.default ? M.default : M;
        self.initChatyBridge(M);
        if (!self.dbInitialized || !self.$qqDbase) {
          if (self.chatyInitAttempt < 16) self.initializeChatyPage(self.chatyInitAttempt + 1);
          return;
        }
        self.shell = actualM && actualM.Shell ? actualM.Shell : self.$qqShell;
        self.Fetch = actualM && actualM.Fetch ? actualM.Fetch : self.$qqFetch;
        self.chatyPageInitialized = true;
        self.updateScreenSize();
        self.resetForegroundSessionState();
        self.loadCachedListsFromDB();
        self.setupFixedConnection();
      }, this.chatyInitAttempt === 0 ? 500 : 250);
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
            if (!this.compactPortrait && (r === 90 || r === 270) && w < h) {
              var t = w; w = h; h = t;
            }
            this.screenWidth = (this.compactPortrait ? w : Math.max(w, h)) || DEFAULT_SCREEN_WIDTH;
            this.screenHeight = (this.compactPortrait ? h : Math.min(w, h)) || DEFAULT_SCREEN_HEIGHT;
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
      if (chat.type === 'group') return '群聊';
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
        }
      } catch (e) {}
    },
    saveSettings: function () {
      if (!this.$qqDbase) return;
      try {
        var current = this.$qqDbase.read(CHATY_DB_KEY_WS_CONFIG) || {};
        this.$qqDbase.write(CHATY_DB_KEY_WS_CONFIG, Object.assign({}, current, {
          wsUrl: this.wsUrl,
          wsToken: this.wsToken,
          transportMac: this.transportMac,
          selfId: this.selfId,
          selfNick: this.selfNick
        }));
      } catch (e) {}
    },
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
        return this.mergeChatyOutboxForChat(window.messages || [], chatType, chatId);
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
    refreshData: function () {
      this.resetChatyAvatarFailures();
      this.resetForegroundSessionState();
      this.loadAllChatsFromDB();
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
      if (this._startBgSync) this._startBgSync();
      if (this._fullSyncFromDB) this._fullSyncFromDB();

      var self = this;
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
        if (!self.selfId || self.selfId === 'unknown') self.selfId = token;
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
    },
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
      var dateParts = this.formatDateParts(d);
      var timeText = dateParts.hour + ':' + dateParts.minute;
      if (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      ) {
        return timeText;
      }
      if (d.getFullYear() === now.getFullYear()) {
        return dateParts.month + '-' + dateParts.day + ' ' + timeText;
      }
      return dateParts.year + '-' + dateParts.month + '-' + dateParts.day + ' ' + timeText;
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
      if (!this.currentChat) return;
      this.showMemePicker = true;
    },
    closeMemePicker: function () {
      this.showMemePicker = false;
    },
    sendMeme: function (meme) {
      if (!meme || !meme.id) return;
      if (!this.currentChat) return;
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

      var self = this;
      self.callKeyboard(self.pendingDraftText || '', function (val) {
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
          msg += '[CQ:image,file=' + fileVal + ']';
        }
      }
      if (msg) {
        if (this.doSend(msg) === true) {
          this.pendingImages = [];
          this.pendingDraftText = '';
          return true;
        }
        this.pendingDraftText = text || '';
        return false;
      }
      return false;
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
      if (String(this.selfId) === String(qq)) {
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
      var parts = this.getMsgParts(m);
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (parts[i] && parts[i].type === 'reply') out.push(parts[i]);
      }
      return out;
    },
    getBodyParts: function (m) {
      var parts = this.getMsgParts(m);
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i] || parts[i].type === 'reply') continue;
        out.push(parts[i]);
      }
      return out;
    },

    messageRenderKey: function(m, i) {
      if (m && m.msgId) return 'msg_' + m.msgId;
      if (m && m.localId) return 'local_' + m.localId;
      return 'fallback_' + [m && m.senderId ? m.senderId : 'u', m && m.time ? m.time : 0, i].join('_');
    },

    getMessageMetaText: function(m) {
      var timeText = this.fmtTime(m && m.time);
      if (!m || !m.isSelf) return timeText;
      if (m.sendStatus === 'queued') return timeText ? (timeText + ' · 等待网络') : '等待网络';
      if (m.sendStatus === 'preparing' || m.sendStatus === 'sending') return timeText ? (timeText + ' · 发送中') : '发送中';
      if (m.sendStatus === 'awaiting_ack') return timeText ? (timeText + ' · 等待确认') : '等待确认';
      if (m.sendStatus === 'uncertain') return timeText ? (timeText + ' · 待确认') : '待确认';
      if (m.sendStatus === 'failed') return timeText ? (timeText + ' · 发送失败') : '发送失败';
      return timeText;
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
      this.cancelChatyOutboxForChat(chatType, chatId);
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

    doMsgRetry: function() {
      if (!this.canRetryContextMessage) return;
      var message = this.messageContextMenu.msg;
      this.closeMessageMenu();
      if (this.retryOutgoingMessage(message) && this.toast) this.toast('已加入待发队列');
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
</script>

<style scoped>
@import "../../styles/y07-portrait.css";
/* ========== QQ9 Dark Theme ========== */
.app { flex: 1; height: 100%; background-color: #15171b; flex-direction: row; }

/* ========== Sidebar ========== */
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
.online-count-bar { height: 32px; background-color: #252930; justify-content: center; align-items: center; border-bottom-width: 0px; border-bottom-color: transparent; }
.online-count-text { color: #32d74b; font-size: 13px; font-weight: 500; }
.c-item { flex-direction: row; align-items: center; padding-top: 10px; padding-bottom: 10px; padding-left: 12px; padding-right: 12px; border-bottom-width: 0px; border-bottom-color: transparent; background-color: #1b1d22; }
.c-active { background-color: #252930; }
.c-av-wrap { width: 40px; height: 40px; margin-right: 12px; flex-shrink: 0; position: relative; }
.c-av-img { width: 40px; height: 40px; border-radius: 20px; }
.c-av-placeholder { width: 40px; height: 40px; border-radius: 20px; background-color: #343943; justify-content: center; align-items: center; }
.c-av-placeholder-text { color: #f3f4f6; font-size: 17px; font-weight: 600; }
.online-dot-c { position: absolute; bottom: -1px; right: -1px; width: 12px; height: 12px; border-radius: 6px; background-color: #22c55e; border-width: 2px; border-color: #1b1d22; }
.c-body { flex: 1; justify-content: center; }
.c-row1 { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.c-name { color: #f3f4f6; font-size: 15px; font-weight: 500; flex: 1; lines: 1; text-overflow: ellipsis; }
.c-time { color: #7f858f; font-size: 12px; }
.c-preview { color: #969ca6; font-size: 13px; lines: 1; text-overflow: ellipsis; }

.badge { background-color: #ff5b57; border-radius: 10px; padding-left: 6px; padding-right: 6px; height: 20px; justify-content: center; align-items: center; margin-left: 6px; min-width: 20px; }
.badge-t { color: #ffffff; font-size: 12px; font-weight: 600; }
.empty-hint { justify-content: center; align-items: center; padding-top: 40px; }
.empty-t { color: #7f858f; font-size: 14px; }

/* ========== Chat Zone ========== */
.chat-zone { flex: 1; height: 100%; flex-direction: column; background-color: #14161a; }
.chat-main { flex: 1; flex-direction: column; position: relative; min-height: 0; }
.msg-scroll { flex: 1; min-height: 0; padding-top: 72px; padding-bottom: 12px; padding-left: 16px; padding-right: 16px; }

.load-more-wrap { justify-content: center; align-items: center; padding-top: 6px; padding-bottom: 12px; }
.load-more-btn { background-color: #23262c; border-width: 0px; border-color: transparent; border-radius: 16px; padding-left: 16px; padding-right: 16px; height: 32px; justify-content: center; align-items: center; }
.load-more-txt { color: #aeb4bd; font-size: 13px; font-weight: 500; }

.msg-wrapper { flex-direction: row; margin-bottom: 12px; }
.msg-self { justify-content: flex-end; align-items: flex-start; }
.msg-other { align-items: flex-start; }
.msg-av-wrap { width: 32px; height: 32px; border-radius: 16px; margin-top: 4px; flex-shrink: 0; overflow: hidden; }
.msg-av-img { width: 32px; height: 32px; border-radius: 16px; }
.msg-av-placeholder { width: 32px; height: 32px; border-radius: 16px; background-color: #343943; justify-content: center; align-items: center; }
.msg-av-placeholder-text { color: #f3f4f6; font-size: 14px; font-weight: 600; }
.msg-content { margin-left: 8px; margin-right: 8px; max-width: 72%; }
.msg-content-self { align-items: flex-end; }
.msg-content-other { align-items: flex-start; }
.msg-sender { color: #8c929c; font-size: 12px; margin-bottom: 4px; }

.msg-bubble { padding-top: 8px; padding-bottom: 8px; padding-left: 12px; padding-right: 12px; border-width: 0px; border-color: transparent; flex-direction: column; align-items: stretch; }
.bubble-other { background-color: #26292f; border-top-left-radius: 0px; border-top-right-radius: 18px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-self { background-color: #2f6fe4; border-top-left-radius: 18px; border-top-right-radius: 0px; border-bottom-right-radius: 18px; border-bottom-left-radius: 18px; }
.bubble-selected { background-color: #353942; }
.bubble-image-only { background-color: transparent; border-width: 0px; padding: 0px; }
.msg-bubble-body { max-width: 100%; flex-direction: row; flex-wrap: wrap; align-items: center; align-self: flex-start; }

.msg-text { color: #f3f4f6; font-size: 15px; line-height: 20px; }
.msg-text-other { color: #f3f4f6; }
.msg-text-self { color: #ffffff; }

.msg-reply-box { max-width: 100%; align-self: stretch; background-color: rgba(255,255,255,0.08); border-radius: 6px; padding: 6px; margin-bottom: 6px; border-left-width: 0px; border-left-color: transparent; }
.msg-reply-txt { max-width: 100%; width: 100%; color: #c4cad3; font-size: 12px; line-height: 16px; flex-wrap: wrap; }
.msg-at-txt { color: #facc15; font-size: 15px; font-weight: bold; margin-right: 4px; }

.msg-image { width: 160px; height: 160px; border-radius: 8px; margin-top: 6px; margin-bottom: 6px; background-color: #23262c; }
.msg-meme { width: 108px; height: 108px; border-radius: 10px; margin-top: 6px; margin-bottom: 6px; background-color: #23262c; }
.msg-time { color: #818791; font-size: 11px; margin-top: 4px; }

.chat-empty { flex: 1; justify-content: center; align-items: center; background-color: #14161a; }
.empty-logo { font-size: 26px; margin-bottom: 12px; color: #aeb4bd; }
.empty-title { color: #f3f4f6; font-size: 20px; font-weight: 700; margin-bottom: 8px; }
.empty-desc { color: #888e98; font-size: 14px; margin-bottom: 20px; }
.empty-action { padding-left: 24px; padding-right: 24px; height: 36px; background-color: #2f6fe4; border-radius: 18px; justify-content: center; align-items: center; }
.empty-action-txt { color: #ffffff; font-size: 15px; font-weight: 600; }

.fab-container { position: absolute; top: 10px; right: 16px; z-index: 20; flex-direction: column; align-items: flex-end; }
.fab-row { flex-direction: row; align-items: center; justify-content: flex-end; }
.fab-btn-wrap { position: relative; margin-left: 8px; }
.fab-btn { width: 50px; height: 50px; border-radius: 25px; justify-content: center; align-items: center; background-color: #2a2d33; }
.fab-meme-icon { margin-left: 8px; }
.fab-img-icon { margin-left: 8px; }
.fab-send-icon { background-color: #2f6fe4; }
.fab-icon { width: 24px; height: 24px; }
.fab-icon-image { width: 28px; height: 28px; }
.fab-icon-send { width: 22px; height: 22px; margin-right: 2px; margin-top: 2px; }
.fab-badge { position: absolute; top: 0px; right: 0px; width: 18px; height: 18px; border-radius: 9px; background-color: #ef4444; justify-content: center; align-items: center; border-width: 1px; border-color: #14161a; }
.fab-badge-txt { color: #ffffff; font-size: 10px; font-weight: bold; }
.img-pending-row-fab { flex-direction: row; flex-wrap: wrap; justify-content: flex-end; margin-bottom: 8px; max-width: 220px; }
.img-pending-item-fab { width: 36px; height: 36px; margin-left: 8px; position: relative; }
.img-pending-thumb-fab { width: 36px; height: 36px; border-radius: 4px; background-color: #2a2d33; }
.img-pending-del-fab { position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 9px; background-color: #ef4444; justify-content: center; align-items: center; }
.img-pending-del-t-fab { color: #ffffff; font-size: 12px; font-weight: bold; }
.fab-clear-images { height: 22px; margin-left: 8px; padding-left: 8px; padding-right: 8px; border-radius: 11px; background-color: #3a3f47; justify-content: center; align-items: center; }
.fab-clear-images-txt { color: #d7d9de; font-size: 12px; }
.msg-menu-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 999; background-color: rgba(6, 7, 10, 0.14); }
.msg-menu-box { position: absolute; background-color: rgba(35, 38, 46, 0.98); border-radius: 14px; padding: 6px; border-width: 1px; border-color: rgba(255,255,255,0.08); }
.msg-menu-grid { flex-direction: row; align-items: center; }
.msg-menu-item { flex-direction: row; height: 38px; padding-left: 12px; padding-right: 12px; border-radius: 8px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.045); margin: 4px; }
.msg-menu-icon { width: 16px; height: 16px; margin-right: 6px; }
.msg-menu-txt { color: #f4f7fb; font-size: 13px; font-weight: 600; }
.quick-card { position: absolute; right: 24px; top: 16px; max-width: 320px; padding: 10px; border-radius: 12px; background-color: #2b2d31; border-width: 1px; border-color: rgba(255,255,255,0.08); z-index: 20; }
.quick-card-title { color: #f3f4f6; font-size: 13px; margin-bottom: 8px; lines: 1; text-overflow: ellipsis; }
.quick-card-actions { flex-direction: row; }
.quick-card-btn { height: 30px; min-width: 52px; margin-right: 6px; padding-left: 10px; padding-right: 10px; border-radius: 8px; background-color: #3a3f47; justify-content: center; align-items: center; }
.quick-card-btn-txt { color: #f3f4f6; font-size: 13px; font-weight: 600; }
.chat-info-capsule { height: 50px; border-radius: 25px; background-color: rgba(42, 45, 51, 0.92); flex-direction: row; align-items: center; padding-left: 16px; padding-right: 10px; margin-right: 0px; flex-shrink: 0; border-width: 1px; border-color: #4b5563; }
.chat-info-capsule-text { flex: 1; flex-direction: column; justify-content: center; align-items: flex-start; margin-right: 8px; overflow: hidden; }
.chat-info-capsule-title { width: 100%; color: #f3f4f6; font-size: 14px; font-weight: 600; text-overflow: ellipsis; lines: 1; }
.chat-info-capsule-sub { width: 100%; color: #aeb4bd; font-size: 11px; margin-top: 2px; text-overflow: ellipsis; lines: 1; }
.chat-info-capsule-btn { width: 28px; height: 28px; border-radius: 14px; background-color: #3a3f47; justify-content: center; align-items: center; flex-shrink: 0; }
.chat-info-capsule-icon { width: 14px; height: 14px; opacity: 0.8; }

/* ========== Settings Modal ========== */
.modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(7, 8, 11, 0.62); justify-content: center; align-items: center; z-index: 999; }
.modal-box { width: 560px; background-color: #23262c; border-radius: 12px; border-width: 0px; border-color: transparent; padding: 16px; }
.modal-box-small { width: 340px; padding: 20px; }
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
.chat-settings-block { margin-bottom: 12px; }
.modal-divider { height: 1px; background-color: rgba(255,255,255,0.06); margin-top: 16px; margin-bottom: 4px; }
.chat-settings-row { flex-direction: row; margin-top: 8px; }
.chat-settings-action { flex: 1; height: 30px; margin-left: 6px; margin-right: 6px; border-radius: 7px; background-color: #3a3f47; justify-content: center; align-items: center; }
.chat-settings-action-danger { background-color: #653334; }
.chat-settings-action-txt { color: #f3f4f6; font-size: 12px; font-weight: 600; }

.modal-btns { flex-direction: row; margin-top: 12px; height: 36px; padding-left: 6px; padding-right: 6px; }
.modal-btn { flex: 1; border-radius: 8px; justify-content: center; align-items: center; margin-right: 8px; }
.modal-btn-primary { background-color: #2f6fe4; }
.modal-btn-danger { background-color: #ef4444; }
.modal-btn-secondary { background-color: #3a3f47; margin-right: 0; }
.modal-btn-txt { color: #ffffff; font-size: 14px; font-weight: 600; }
.meme-picker-modal { width: 456px; height: 100%; max-height: 100%; padding: 18px; flex-direction: column; }
.meme-picker-scroll { flex: 1; min-height: 0; width: 100%; }
.meme-picker-grid { flex-direction: row; flex-wrap: wrap; }
.meme-picker-item { width: 120px; margin: 8px; padding: 8px; border-radius: 10px; background-color: #2c3036; align-items: center; }
.meme-picker-image { width: 96px; height: 96px; border-radius: 8px; background-color: #23262c; }
.meme-picker-label { color: #f3f4f6; font-size: 12px; font-weight: 600; margin-top: 8px; lines: 1; text-overflow: ellipsis; }
.meme-picker-id { color: #8f949d; font-size: 10px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.fab-icon-meme { width: 30px; height: 16px; }
.reply-preview-modal { width: 420px; padding: 18px; }
.reply-preview-scroll { max-height: 260px; background-color: #2c3036; border-radius: 8px; padding: 12px; }
.reply-preview-text { color: #f3f4f6; font-size: 13px; line-height: 20px; flex-wrap: wrap; }

/* ========== Image Viewer ========== */
.image-viewer-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; z-index: 9999; }
.iv-preview-area { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 10; justify-content: center; align-items: center; }
.iv-preview-scroll { justify-content: flex-start; align-items: center; }
.iv-preview-canvas { justify-content: flex-start; align-items: center; }
.image-viewer-img { background-color: transparent; }
.iv-controls-left { position: absolute; top: 0; bottom: 0; left: 8px; width: 64px; z-index: 20; flex-direction: column; align-items: center; justify-content: flex-start; padding-top: 14px; }
.iv-zoom-btn { width: 48px; height: 48px; border-radius: 12px; justify-content: center; align-items: center; margin-top: 8px; margin-bottom: 8px; background-color: #1a1b1f; }
.iv-btn-icon { width: 22px; height: 22px; }
.iv-save-btn { position: absolute; right: 40px; bottom: 40px; height: 32px; background-color: #2c3036; padding-left: 14px; padding-right: 14px; border-radius: 6px; justify-content: center; align-items: center; z-index: 20; }
.iv-save-txt { color: #f3f4f6; font-size: 12px; }
.iv-bg-layer {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  background-color: rgba(10, 11, 14, 0.94);
}

.y07-sidebar,
.y07-sidebar { width:100%; height:100%; border-right-width:0; }
.y07-side-header,
.y07-side-header { height:229px; padding:83px 42px 0; }
.y07-avatar-wrap,
.y07-avatar-wrap { width:94px; height:94px; margin-right:22px; }
.y07-avatar-img-s,.y07-avatar-small,
.y07-avatar-img-s,.y07-avatar-small { width:94px; height:94px; border-radius:47px; }
.y07-nick-text,.y07-nick-text { width:430px; font-size:42px; }
.y07-hdr-btn,.y07-hdr-btn { width:125px; height:125px; border-radius:63px; }
.y07-hdr-btn-icon,.y07-hdr-btn-icon { width:52px; height:52px; }
.y07-contact-scroller,.y07-contact-scroller { padding-bottom:249px; }
.y07-c-item,.y07-c-item { min-height:166px; padding:22px 42px; }
.y07-c-av-wrap,.y07-c-av-wrap { width:104px; height:104px; margin-right:26px; }
.y07-c-av-img,.y07-c-av-placeholder,
.y07-c-av-img { width:104px; height:104px; border-radius:52px; }
.y07-c-name,.y07-c-name { font-size:42px; }
.y07-c-preview,.y07-c-preview { font-size:34px; }
.y07-tabs-bottom,.y07-tabs-bottom { position:absolute; left:0; right:0; bottom:0; height:249px; padding:10px 42px 83px; }
.y07-tab-item { min-height:146px; }
.y07-tab-txt { font-size:38px; }
.y07-chat-zone,.y07-chat-zone { width:100%; height:100%; }
.y07-chat-main,.y07-chat-main { width:100%; height:100%; }
.portrait-chat-appbar { height:229px; padding:83px 42px 0; flex-direction:row; align-items:center; background-color:#202329; flex-shrink:0; }
.portrait-chat-back,.portrait-chat-more { width:125px; height:125px; border-radius:63px; justify-content:center; align-items:center; }
.portrait-chat-back { background-color:#2a2d33; }
.portrait-chat-back-txt { color:#ffffff; font-size:88px; line-height:112px; }
.portrait-chat-heading { flex:1; min-width:0; padding-left:22px; }
.portrait-chat-title { color:#ffffff; font-size:46px; font-weight:600; lines:1; text-overflow:ellipsis; }
.portrait-chat-state { color:#8f949d; font-size:34px; margin-top:6px; }
.portrait-chat-more-txt { color:#ffffff; font-size:58px; }
.y07-msg-scroll,.y07-msg-scroll { padding:20px 30px 310px; }
.y07-msg-text,.y07-msg-text { font-size:40px; line-height:56px; }
.y07-msg-image,.y07-msg-image { max-width:650px; max-height:650px; }
.y07-fab-container,.y07-fab-container { left:42px; right:42px; bottom:83px; }
.y07-fab-row,.y07-fab-row { min-height:146px; }
.y07-fab-btn,.y07-fab-btn { width:125px; height:125px; border-radius:63px; }
</style>
