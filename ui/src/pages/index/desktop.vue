<template>
  <div class="wrapper">
    <div v-if="showStartupCover" class="startup-cover" :style="{ opacity: startupCoverOpacity }">
      <image class="startup-icon" :src="require('./src/res/desktop/settings1.png')" :style="{ transform: 'scale(' + startupIconScale + ')' }"></image>
      <text class="startup-text">{{ startupStatusText }}</text>
    </div>
    <image v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg" :src="desktopImageBgSrc" resize="cover" />
    <div v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg-overlay"></div>
    <div v-if="isY07Portrait" class="y07-desktop-root">
      <div v-if="!desktopImageBgEnabled || !desktopImageBgSrc" class="y07-default-wallpaper"></div>
      <div class="y07-wallpaper-dim"></div>
      <slider class="y07-desktop-pager" vertical="true" infinite="false" :index="y07DesktopPage" :current="y07DesktopPage" auto-play="false" show-indicators="false" @change="onY07DesktopPageChange">
        <div class="y07-page y07-music-page">
          <div class="y07-safe-page">
            <div class="y07-page-handle" @click="goY07Home"><div class="y07-handle-bar"></div><text class="y07-handle-label">上滑返回</text></div>
            <div class="y07-music-main" @touchstart="onY07PagerTouchStart($event, 'music')" @touchend="onY07PagerTouchEnd($event, 'music')">
              <image class="y07-music-cover" :src="nowPlaying.cover || require('./src/res/desktop/music1.png')" mode="aspectFill"></image>
              <text class="y07-music-title">{{ nowPlaying.title || '暂无正在播放' }}</text>
              <text class="y07-music-artist">{{ nowPlaying.singer_text || '从音乐应用选择一首歌曲' }}</text>
              <seekbar class="y07-music-seek" :min="0" :max="normalizedAudioDuration || 1" :value="currentDisplayAudioTime" active-color="#ffffff" background-color="rgba(255,255,255,0.28)" :track-size="4" :handle-size="16" handle-color="#ffffff" @changing="onAudioSeekChanging" @change="onAudioSeekChange"></seekbar>
              <div class="y07-music-time-row"><text class="y07-music-time">{{ formatMs(currentDisplayAudioTime) }}</text><text class="y07-music-time">{{ formatMs(normalizedAudioDuration) }}</text></div>
              <div class="y07-music-controls">
                <div class="y07-music-secondary" @click="togglePlayMode"><text class="y07-music-secondary-txt">{{ playModeText }}</text></div>
                <div class="y07-music-control" @click="playPrev"><image class="y07-music-control-icon" :src="require('./src/res/svg/front.png')" mode="aspectFit"></image></div>
                <div class="y07-music-play" @click="togglePlayPause"><image class="y07-music-play-icon" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" mode="aspectFit"></image></div>
                <div class="y07-music-control" @click="playNext"><image class="y07-music-control-icon y07-music-next" :src="require('./src/res/svg/front.png')" mode="aspectFit"></image></div>
                <div class="y07-music-secondary" @click="openQueueDrawer"><text class="y07-music-secondary-txt">列表</text></div>
              </div>
            </div>
            <div class="y07-lyrics-panel">
              <text v-if="parsedLyrics.length === 0" class="y07-lyric-empty">暂无歌词</text>
              <div v-else class="y07-lyric-window"><div class="y07-lyric-track" :style="y07LyricTransform"><text v-for="(line, index) in parsedLyrics" :key="'y07l' + index" class="y07-lyric-line" :class="index === currentLyricIndex ? 'y07-lyric-active' : ''">{{ line.text || ' ' }}</text></div></div>
            </div>
          </div>
        </div>

        <div class="y07-page y07-lock-page">
          <div class="y07-safe-page" @touchstart="onY07PagerTouchStart($event, 'home')" @touchend="onY07PagerTouchEnd($event, 'home')">
            <div class="y07-status-row">
              <text class="y07-status-left">{{ y07WifiText }}</text>
              <div class="y07-status-right"><text class="y07-status-item">音量 {{ y07VolumePercent }}%</text><text v-if="y07BatteryLevel >= 0" class="y07-status-item">{{ y07BatteryCharging ? '⚡ ' : '' }}{{ y07BatteryLevel }}%</text></div>
            </div>
            <div class="y07-clock-block"><text class="y07-clock">{{ time }}</text><text class="y07-date">{{ date }}</text></div>
            <div class="y07-notification-area">
              <div v-if="y07VisibleNotifications.length === 0" class="y07-no-notifications"><text class="y07-no-notifications-text">暂无通知</text></div>
              <div v-for="(msg, index) in y07VisibleNotifications" :key="'y07n' + index" class="y07-notification-card" @touchstart="onY07NotificationTouchStart($event, index)" @touchend="onY07NotificationTouchEnd($event, index)" @click="openY07Notification(msg, index)">
                <image v-if="msg.avatarUrl || msg.icon" class="y07-notification-icon" :src="msg.avatarUrl || msg.icon"></image>
                <div v-else class="y07-notification-fallback" :style="{ backgroundColor: msg.color || '#5b8def' }"><text class="y07-notification-fallback-txt">{{ (msg.title || '?').slice(0, 1) }}</text></div>
                <div class="y07-notification-content"><div class="y07-notification-title-row"><text class="y07-notification-title">{{ msg.title || '应用通知' }}</text><text class="y07-notification-time">{{ msg.time || '' }}</text></div><text class="y07-notification-desc">{{ msg.desc || '你有一条新通知' }}</text></div>
                <div v-if="msg.count > 1" class="y07-notification-count"><text class="y07-notification-count-txt">{{ msg.count > 99 ? '99+' : msg.count }}</text></div>
              </div>
              <div v-if="desktopMessages.length > 4" class="y07-more-notifications" @click="y07ShowNotifications = true"><text class="y07-more-notifications-txt">还有 {{ desktopMessages.length - 4 }} 条通知</text></div>
            </div>
            <div class="y07-page-directions"><text class="y07-direction-text">↓ 音乐</text><div class="y07-direction-pill"></div><text class="y07-direction-text">应用 ↑</text></div>
          </div>
        </div>

        <div class="y07-page y07-drawer-page">
          <div class="y07-safe-page">
            <div class="y07-page-handle" @click="goY07Home" @touchstart="onY07PagerTouchStart($event, 'drawer-handle')" @touchend="onY07PagerTouchEnd($event, 'drawer-handle')"><text class="y07-handle-label">下拉返回</text><div class="y07-handle-bar"></div></div>
            <text class="y07-drawer-title">所有应用</text>
            <div class="y07-app-search" @click="openY07DrawerSearch"><text class="y07-app-search-text">{{ y07AppSearch || '搜索应用' }}</text><text v-if="y07AppSearch" class="y07-app-search-clear" @click="clearY07DrawerSearch">×</text></div>
            <scroller class="y07-app-scroll" scroll-direction="vertical" show-scrollbar="false" @scroll="onY07DrawerScroll" @touchstart="onY07PagerTouchStart($event, 'drawer-scroll')" @touchend="onY07PagerTouchEnd($event, 'drawer-scroll')">
              <div v-for="section in y07FilteredAppSections" :key="section.key" class="y07-app-section">
                <text class="y07-app-section-title">{{ section.label }}</text>
                <div v-for="(row, rowIndex) in section.rows" :key="section.key + rowIndex" class="y07-app-row">
                  <div v-for="app in row" :key="app.type" class="y07-app-item" @click="openApp(app.type)"><image class="y07-app-icon" :src="app.icon" mode="aspectFit"></image><text class="y07-app-label">{{ app.label }}</text></div>
                  <div v-for="empty in Math.max(0, 3 - row.length)" :key="'empty' + empty" class="y07-app-item y07-app-empty"></div>
                </div>
              </div>
              <div class="y07-drawer-bottom-space"></div>
            </scroller>
          </div>
        </div>
      </slider>
    </div>

    <slider v-if="!isY07Portrait" class="desktop-slider" vertical="true" infinite="false" :index="sliderIndex" auto-play="false" :scrollable="!lockDesktop" show-indicators="false">
      
      <!-- 第 1 页 -->
      <div class="page">
        <scroller class="apps-h-scroller" scroll-direction="horizontal" show-scrollbar="false" over-scroll="160" over-fling="160">
          <div class="h-app-list">
            <div class="calculator-card">
              <div class="calculator-inner">
                <text class="sys-title">计算器</text>
                <text class="sys-version">当前版本 {{ appVersion }}</text>
                <div class="btn-update" @click="checkUpdate(false)" v-if="updateStep === 'idle' || updateStep === 'ready'">
                  <text class="btn-update-txt">检查更新</text>
                </div>
                <div class="btn-update" v-if="updateStep === 'checking'">
                  <text class="btn-update-txt">检查中...</text>
                </div>
                <div class="update-progress-box" v-if="updateStep === 'downloading'">
                  <text class="progress-txt">下载中 {{ updateProgress }}%</text>
                  <div class="progress-track">
                    <div class="progress-bar" :style="{ width: updateProgress + '%' }"></div>
                  </div>
                </div>
              </div>
            </div>
            <div class="h-app-item" @click="openApp('music')"><image class="app-icon" :src="require('./src/res/desktop/music1.png')" /><text class="app-label">QQ 音乐</text></div>
            <div class="h-app-item" @click="openApp('claude')"><image class="app-icon" :src="require('./src/res/desktop/ai5.png')" /><text class="app-label">Ai 聊天</text></div>
            <div class="h-app-item" @click="openApp('browser')"><image class="app-icon" :src="require('./src/res/desktop/browser1.png')" /><text class="app-label">浏览器</text></div>
            <div class="h-app-item" @click="openApp('qq')"><image class="app-icon" :src="require('./src/res/desktop/qq2.png')" /><text class="app-label">笔上 QQ</text></div>
            <div class="h-app-item" @click="openApp('chaty')"><image class="app-icon" :src="require('./src/res/desktop/chaty1.png')" /><text class="app-label">Chaty</text></div>
            <div class="h-app-item" @click="openApp('onion')"><image class="app-icon" :src="require('./src/res/desktop/onion0.png')" /><text class="app-label">洋葱</text></div>
            <div class="h-app-item" @click="openApp('bilibili')"><image class="app-icon" :src="require('./src/res/desktop/bili5.png')" /><text class="app-label">哔哩</text></div>
            <div class="h-app-item" @click="openApp('fanqie')"><image class="app-icon" :src="require('./src/res/desktop/fanqie3.png')" /><text class="app-label">番茄</text></div>
            <div class="h-app-item" @click="openApp('comic')"><image class="app-icon" :src="require('./src/res/desktop/comic2.png')" /><text class="app-label">漫画</text></div>
            <div class="h-app-item" @click="openApp('wyyyy')"><image class="app-icon" :src="require('./src/res/desktop/wyyyy0.png')" /><text class="app-label">网易云</text></div>
            <div class="h-app-item" @click="openApp('shop')"><image class="app-icon" :src="require('./src/res/desktop/shop2.png')" /><text class="app-label">应用商店</text></div>
            <div class="h-app-item" @click="openApp('assis')"><image class="app-icon" :src="require('./src/res/desktop/assis0.png')" /><text class="app-label">千问助手</text></div>
            <div class="h-app-item" @click="openApp('tools')"><image class="app-icon" :src="require('./src/res/desktop/tools0.png')" /><text class="app-label">工具箱</text></div>
            <div v-if="enableShell" class="h-app-item" @click="openApp('shell')"><image class="app-icon" :src="require('./src/res/desktop/shell1.png')" /><text class="app-label">终端</text></div>
            <div class="h-app-item" @click="openApp('camera')"><image class="app-icon" :src="require('./src/res/desktop/xj1.png')" /><text class="app-label">拍照</text></div>
            <div class="h-app-item" @click="openApp('gallery')"><image class="app-icon" :src="require('./src/res/desktop/xc1.png')" /><text class="app-label">相册</text></div>
            <div class="h-app-item" @click="openApp('files')"><image class="app-icon" :src="require('./src/res/desktop/files1.png')" /><text class="app-label">文件管理</text></div>
            <div class="h-app-item" @click="openApp('settings')"><image class="app-icon" :src="require('./src/res/desktop/settings1.png')"/><text class="app-label">系统设置</text></div>
          </div>
        </scroller>
      </div>

      <!-- 第 2 页 -->
      <div class="page">
        <div class="screen2-container">
          <div class="messages-section">
            <scroller class="msg-list" over-scroll="20" over-fling="20" @touchstart.stop @touchmove.stop @touchend.stop>
              <div class="msg-item" v-for="(msg, index) in desktopMessages" :key="index" @click="handleMessageClick(msg, index)">
                <div class="msg-icon-box" v-if="!msg.avatarUrl" :style="{ backgroundColor: msg.color }"><text class="msg-icon-txt">{{ msg.icon }}</text></div>
                <image class="msg-avatar" v-if="msg.avatarUrl" :src="msg.avatarUrl"></image>
                <div class="msg-content">
                  <div class="msg-title-row"><text class="msg-title">{{ msg.title }}</text><text class="msg-time">{{ msg.time }}</text></div>
                  <text class="msg-desc">{{ msg.desc }}</text>
                </div>
                <div class="msg-count-dot" v-if="msg.count && msg.count > 1"><text class="msg-count-txt">{{ msg.count > 99 ? '99+' : msg.count }}</text></div>
              </div>
            </scroller>
          </div>
          <div class="clock-section">
            <div class="clock-widget">
              <text class="time-text">{{ time }}</text>
              <div class="date-row">
                  <image v-if="chatyBgRunning" class="qq-status-icon" :src="require('./src/res/desktop/chaty1.png')" @click="openApp('chaty')" />
                <image v-if="qqBgRunning" class="qq-status-icon" :src="require('./src/res/desktop/qq2.png')" @click="openApp('qq')" />
                <text class="date-text">{{ date }}</text>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 第 3 页：播控中心 -->
      <div class="page">
        <div class="media-card">
          <image class="bg-image" resize="cover" :src="blurredBgImage" />
          <div class="bg-overlay"></div>
          <div class="media-content">
            <div class="media-left">
              <div class="info-area">
                <image class="cover" :src="nowPlaying.cover || 'https://img.icons8.com/color/96/music-record.png'" @click="onCoverClick" />
                <div class="text-area">
                  <text class="song-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
                  <text class="song-subtitle">{{ nowPlaying.singer_text || 'QQ音乐 - 桌面播控' }}</text>
                </div>
              </div>
              <div class="progress-area">
                <seekbar class="audio-seekbar" :min="0" :max="normalizedAudioDuration" :value="currentDisplayAudioTime"
                  active-color="#38bdf8" background-color="rgba(255, 255, 255, 0.1)"
                  :track-size="6" :handle-size="16" handle-color="#ffffff"
                  @changing="onAudioSeekChanging" @change="onAudioSeekChange" />
                <div class="time-text-box"><text class="time-text-small">{{ formatMs(currentDisplayAudioTime) }}</text><text class="time-text-small">{{ formatMs(normalizedAudioDuration) }}</text></div>
              </div>
              <div class="control-area">
                <div class="btn-text-group">
                  <text class="btn-text" @click="togglePlayMode">{{ playModeText }}</text>
                  <text class="btn-text btn-speed" @click="cycleSpeed">{{ speedLabel }}</text>
                </div>
                <div class="btn-icon" @click="playPrev">
                  <image class="btn-icon-img" :src="require('./src/res/svg/front.png')" mode="aspectFit" />
                </div>
                <div class="btn-play" @click="togglePlayPause">
                  <image class="btn-play-icon" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" mode="aspectFit" />
                </div>
                <div class="btn-icon" @click="playNext">
              <image class="btn-icon-img btn-icon-img-next" :src="require('./src/res/svg/front.png')" mode="aspectFit" />
            </div>
            <text class="btn-text" @click="openQueueDrawer">列表</text>
          </div>
        </div>
        <div class="media-right">
              <div v-if="parsedLyrics.length === 0" class="lyric-mask empty-lyric">
                <text class="lyric-line">上滑/下滑切换桌面</text>
                <text class="lyric-line lyric-active" :style="statusStyle">{{ statusText }}</text>
                <text class="lyric-line">桌面后台播放引擎已就绪</text>
              </div>
              <div v-else class="lyric-mask">
                <div class="lyric-wrapper" :style="lyricTransform">
                  <text v-for="(line, index) in parsedLyrics" :key="index" class="lyric-line" :class="[index === currentLyricIndex ? 'lyric-active' : '']">{{ line.text || ' ' }}</text>
                </div>
              </div>
            </div>
          </div>
          <div v-if="showQueue" class="queue-overlay" :class="{'queue-overlay-show': drawerVisible}" @click="closeQueueDrawer">
            <div class="queue-drawer" :class="{'queue-drawer-show': drawerVisible}" @click.stop="">
              <div class="queue-header">
                <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
                <div class="queue-header-actions">
                  <text class="queue-clear" @click="clearDesktopQueue">清空</text>
                </div>
              </div>
              <scroller ref="queueScroller" class="queue-scroll">
                <div v-if="playQueue.length === 0" class="empty-state"><text class="empty-txt">队列为空，请去音乐 App 添加</text></div>
                <div
                  v-for="(qs, qi) in playQueue.slice(0, displayQueueLimit)"
                  :key="'q' + qi"
                  :ref="queueItemRef(qi)"
                  class="queue-item"
                  :class="{ 'queue-item-active': qi === playQueueIdx }"
                  @click="jumpToQueue(qi)"
                >
                  <div class="queue-item-main">
                    <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#38bdf8', fontWeight: 'bold' } : {}">{{ qs.title || '未知歌曲' }}</text>
                    <text class="queue-item-sub">{{ qs.singer_text || '未知歌手' }}</text>
                  </div>
                  <div class="queue-remove-btn" @click.stop="removeDesktopQueueItem(qi)">
                    <text class="queue-remove-txt">移除</text>
                  </div>
                </div>
              </scroller>
            </div>
          </div>
        </div>
      </div>

    </slider>

    <div v-if="isY07Portrait && y07ShowNotifications" class="y07-sheet-root">
      <div class="y07-sheet-scrim" @click="y07ShowNotifications = false"></div>
      <div class="y07-sheet">
        <div class="y07-sheet-handle"></div><div class="y07-sheet-header"><text class="y07-sheet-title">全部通知</text><text class="y07-sheet-close" @click="y07ShowNotifications = false">关闭</text></div>
        <scroller class="y07-sheet-scroll"><div v-for="(msg, index) in desktopMessages" :key="'alln' + index" class="y07-sheet-notification" @click="openY07Notification(msg, index)"><text class="y07-sheet-notification-title">{{ msg.title || '应用通知' }}</text><text class="y07-sheet-notification-desc">{{ msg.desc || '你有一条新通知' }}</text></div></scroller>
      </div>
    </div>

    <div v-if="isY07Portrait && showQueue" class="y07-sheet-root">
      <div class="y07-sheet-scrim" @click="closeQueueDrawer"></div>
      <div class="y07-sheet">
        <div class="y07-sheet-handle"></div>
        <div class="y07-sheet-header">
          <text class="y07-sheet-title">播放队列 ({{ playQueue.length }})</text>
          <text class="y07-sheet-close" @click="closeQueueDrawer">关闭</text>
        </div>
        <scroller ref="queueScrollerY07" class="y07-sheet-scroll">
          <div v-if="playQueue.length === 0" class="y07-sheet-empty"><text class="y07-sheet-notification-desc">队列为空，请从音乐应用添加</text></div>
          <div v-for="(qs, qi) in playQueue" :key="'y07q' + qi" class="y07-sheet-notification" :class="qi === playQueueIdx ? 'y07-queue-active' : ''" @click="jumpToQueue(qi)">
            <div class="y07-queue-main"><text class="y07-sheet-notification-title">{{ qs.title || '未知歌曲' }}</text><text class="y07-sheet-notification-desc">{{ qs.singer_text || '未知歌手' }}</text></div>
            <text class="y07-queue-remove" @click="removeDesktopQueueItem(qi)">移除</text>
          </div>
        </scroller>
      </div>
    </div>

    <div v-if="showLockDialog" class="update-popup-overlay" @click="cancelLockDesktop">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">是否锁定在播控页面？</text>
        <text class="popup-desc">锁定后将禁止轮番图滚动，始终停留在播控页面。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="cancelLockDesktop">取消</text>
          <text class="popup-btn btn-now" @click="confirmLockDesktop">确定</text>
        </div>
      </div>
    </div>

    <div v-if="showBetaDialog" class="update-popup-overlay" @click="showBetaDialog = false">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">提示</text>
        <text class="popup-desc">非内测账户无法使用</text>
        <div class="popup-actions">
          <text class="popup-btn btn-now" @click="showBetaDialog = false">确定</text>
        </div>
      </div>
    </div>

    <div v-if="showUpdatePopup" class="update-popup-overlay update-popup-overlay-topmost">
      <div class="update-popup-card">
        <text class="popup-title">发现新版本 v{{ latestVersion }}</text>
        <text class="popup-desc">新版本已自动下载完成，是否立即重启软件以完成更新？</text>
        <div class="popup-actions">
          <text class="popup-btn btn-now" @click="installNow">立即重启</text>
        </div>
      </div>
    </div>

    <!-- 悬浮小球被删除 -->

    <!-- 控制中心下拉面板 -->
    <modal
      v-if="showControlPanel"
      class="cp-modal"
      :floating="true"
      :focusable="true"
      :cancelable="false"
      :touch-through="false"
      @dismiss="closeControlPanel"
    >
      <div class="cp-overlay" @click="closeControlPanel">
        <div class="cp-panel" :class="controlPanelAnimClass" @click.stop="">
          <div class="cp-content">
            <!-- 左侧：消息列表 -->
            <div class="cp-left">
              <text class="cp-section-title">通知中心</text>
              <scroller class="cp-msg-list" show-scrollbar="false">
                <div v-if="desktopMessages.length === 0" class="cp-empty-msg">
                  <text class="cp-empty-txt">暂无通知</text>
                </div>
                <div class="cp-msg-item" v-for="(msg, index) in desktopMessages" :key="index" @click="handleMessageClick(msg, index)">
                  <div class="cp-msg-icon-box" v-if="!msg.avatarUrl" :style="{ backgroundColor: msg.color }"><text class="cp-msg-icon-txt">{{ msg.icon }}</text></div>
                  <image class="cp-msg-avatar" v-if="msg.avatarUrl" :src="msg.avatarUrl"></image>
                  <div class="cp-msg-content">
                    <div class="cp-msg-title-row"><text class="cp-msg-title">{{ msg.title }}</text><text class="cp-msg-time">{{ msg.time }}</text></div>
                    <text class="cp-msg-desc">{{ msg.desc }}</text>
                  </div>
                  <div class="cp-msg-count-dot" v-if="msg.count && msg.count > 1"><text class="cp-msg-count-txt">{{ msg.count > 99 ? '99+' : msg.count }}</text></div>
                </div>
              </scroller>
            </div>
            <!-- 右侧：控制按钮 -->
            <div class="cp-right">
              <text class="cp-section-title">控制中心</text>
              <div class="cp-grid">
                <div class="cp-btn" @click="doScreenshot">
                  <image class="cp-btn-icon" :src="require('./src/res/desktop/settings1.png')" />
                  <text class="cp-btn-txt">截屏</text>
                </div>
                <div class="cp-btn" @click="doCamera">
                  <image class="cp-btn-icon" :src="require('./src/res/desktop/xj1.png')" />
                  <text class="cp-btn-txt">相机</text>
                </div>
                <div class="cp-btn cp-btn-active" @click="doPlayPause">
                  <image class="cp-btn-icon" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" />
                  <text class="cp-btn-txt">{{ audioPlaying ? '暂停' : '播放' }}</text>
                </div>
                <div class="cp-btn" @click="doNext">
                  <image class="cp-btn-icon" :src="require('./src/res/svg/front.png')" style="transform: rotate(180deg);" />
                  <text class="cp-btn-txt">下一首</text>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </modal>

    <modal
      v-if="globalNotificationVisible"
      class="chaty-popup-modal"
      :floating="true"
      :focusable="true"
      :cancelable="true"
      :touch-through="false"
      @dismiss="dismissGlobalNotification"
    >
      <div class="chaty-popup-overlay" :class="[globalNotificationClosing ? 'chaty-popup-overlay-closing' : '']" @click="dismissGlobalNotification"></div>
      <div class="chaty-popup-stage">
        <div class="chaty-popup-card" :class="[globalNotificationClosing ? 'chaty-popup-card-closing' : '', globalNotificationExpanded ? 'chaty-popup-card-expanded' : 'chaty-popup-card-compact']">
          
          <!-- 胶囊模式 -->
          <div v-if="!globalNotificationExpanded" class="chaty-popup-compact" @click="expandGlobalNotification">
            <image class="chaty-popup-compact-icon" :src="globalNotificationData.avatarUrl || globalNotificationData.icon || require('./src/res/desktop/settings1.png')" />
            <text class="chaty-popup-compact-text">{{ shortNotificationText }}</text>
          </div>

          <!-- 展开模式 -->
          <div v-if="globalNotificationExpanded" class="chaty-popup-expanded">
            <div class="chaty-popup-head">
              <image class="chaty-popup-icon" :src="globalNotificationData.avatarUrl || globalNotificationData.icon || require('./src/res/desktop/settings1.png')" />
              <text class="chaty-popup-app">{{ globalNotificationData.title || '系统通知' }}</text>
            </div>
            <text class="chaty-popup-title">{{ globalNotificationData.desc || '你有一条新的消息' }}</text>
            <text class="chaty-popup-desc" v-if="globalNotificationData.count > 1">共 {{ globalNotificationData.count }} 条未读</text>
            <div class="chaty-popup-actions">
              <text class="chaty-popup-btn chaty-popup-btn-secondary" @click="dismissGlobalNotification">稍后</text>
              <text class="chaty-popup-btn chaty-popup-btn-primary" @click="openGlobalNotification">立即查看</text>
            </div>
          </div>

        </div>
      </div>
    </modal>


  </div>
</template>

<script>
import { musicMixin } from '../../res/music.js';
import { qqBgMixin } from '../../res/qqbot.js';
import { chatyBgMixin } from '../../res/chaty.js';
import { otherMixin } from '../../res/other.js';
import {
  clearDesktopActivity,
  markDesktopActivity,
  readDesktopActivity,
  writeDesktopRuntimeStatus
} from '../../res/activity-status.js';
import { APP_VERSION2_URL, createAppDownloadUrl, openKeyboard } from '../../res/base.js';
import { nowVersion, isCvi, nativeTarget } from '../../res/version.js';
import { createUiProfile, y07StaticProfile } from '../../res/ui_profile.js';

// Dbase.appendLog 是同步落盘（ensure_directory + fopen/fwrite/fclose），排查启动耗时才打开
const DESKTOP_TRACE = false;

function chunkApps(items) {
  var rows = [];
  for (var i = 0; i < items.length; i += 3) rows.push(items.slice(i, i + 3));
  return rows;
}

function buildY07AppSections() {
  return [
    { key: 'communication', label: '通信', apps: [
      { type: 'chaty', label: 'Chatty', icon: require('./src/res/desktop/chaty1.png') },
      { type: 'qq', label: '笔上 QQ', icon: require('./src/res/desktop/qq2.png') },
      { type: 'claude', label: 'AI 聊天', icon: require('./src/res/desktop/ai5.png') },
      { type: 'assis', label: '千问助手', icon: require('./src/res/desktop/assis0.png') }
    ] },
    { key: 'media', label: '媒体', apps: [
      { type: 'music', label: 'QQ 音乐', icon: require('./src/res/desktop/music1.png') },
      { type: 'wyyyy', label: '网易云', icon: require('./src/res/desktop/wyyyy0.png') },
      { type: 'bilibili', label: '哔哩', icon: require('./src/res/desktop/bili5.png') },
      { type: 'onion', label: '洋葱', icon: require('./src/res/desktop/onion0.png') },
      { type: 'camera', label: '相机', icon: require('./src/res/desktop/xj1.png') },
      { type: 'gallery', label: '相册', icon: require('./src/res/desktop/xc1.png') }
    ] },
    { key: 'reading', label: '阅读', apps: [
      { type: 'fanqie', label: '番茄小说', icon: require('./src/res/desktop/fanqie3.png') },
      { type: 'comic', label: '漫画', icon: require('./src/res/desktop/comic2.png') },
      { type: 'browser', label: '浏览器', icon: require('./src/res/desktop/browser1.png') }
    ] },
    { key: 'tools', label: '工具', apps: [
      { type: 'tools', label: '工具箱', icon: require('./src/res/desktop/tools0.png') },
      { type: 'files', label: '文件管理', icon: require('./src/res/desktop/files1.png') },
      { type: 'shell', label: '终端', icon: require('./src/res/desktop/shell1.png'), shellOnly: true }
    ] },
    { key: 'system', label: '系统', apps: [
      { type: 'settings', label: '系统设置', icon: require('./src/res/desktop/settings1.png') },
      { type: 'shop', label: '应用商店', icon: require('./src/res/desktop/shop2.png') }
    ] }
  ];
}

export default {
  name: 'desktop',
  mixins: [musicMixin, qqBgMixin, chatyBgMixin, otherMixin],
  
  data() {
    return {
      appVersion: nowVersion || 'V1.2.0',
      desktopMessages: [],
      isY07Portrait: nativeTarget === 'y07',
      y07UiProfile: y07StaticProfile(),
      y07DesktopPage: 1,
      y07AppSearch: '',
      y07AppSections: buildY07AppSections(),
      y07ShowNotifications: false,
      y07NotificationTouch: null,
      y07NotificationDismissAt: 0,
      y07PagerTouch: null,
      y07DrawerOffset: 0,
      y07BatteryLevel: -1,
      y07BatteryCharging: false,
      y07WifiText: 'Wi-Fi --',
      y07VolumePercent: 0,
      y07StatusTimer: null,
      time: '12:00', 
      date: '10 月 24 日 星期四', 
      timer: null,
      Shell: null,
      desktopLyricOffsetSeconds: 2,
      desktopImageBgEnabled: false,
      desktopImageBgPath: '',
      enableShell: false,

      latestVersion: '',
      updateStep: 'idle',
      updateProgress: 0,
      dlHandle: null,
      dlPollTimer: null,
      dlShellPid: '',
      downloadSavedPath: '',
      showUpdatePopup: false,
      showStartupCover: true,
      startupCoverOpacity: 1,
      startupIconScale: 0.5,
      startupStatusText: '正在启动...',
      startupScaleTimer: null,
      startupCheckTimer: null,
      startupFadeTimer: null,

      coverClickCount: 0,
      lockDesktop: false,
      showLockDialog: false,
      showBetaDialog: false,
      displayQueueLimit: 20,
      drawerVisible: false,
      desktopStatusMonitorTimer: null,
      lastDesktopRuntimeStatusStr: '',

      isAudioDragging: false,
      dragAudioTime: 0,

      globalNotificationVisible: false,
      globalNotificationClosing: false,
      globalNotificationExpanded: false,
      globalNotificationExpandAnimating: false,
      globalNotificationData: {},

      showControlPanel: false,
      controlPanelAnimClass: '',
      desktopTraceStartAt: 0,
      desktopTraceLastAt: 0,
      desktopTraceSeq: 0,
      desktopTraceBuffer: [],
      desktopLogFilePath: ''
    }
  },

  computed: {
    currentDisplayAudioTime() {
      var time = this.isAudioDragging ? this.dragAudioTime : this.audioPosition;
      var duration = this.normalizedAudioDuration;
      if (duration > 0 && time > duration) return duration;
      return time;
    },
    normalizedAudioDuration() {
      if (typeof this.normalizeDurationToMs === 'function') {
        return this.normalizeDurationToMs(this.audioDuration);
      }
      return this.audioDuration || 0;
    },
    shortNotificationText() {
      var desc = this.globalNotificationData.desc || '';
      var title = this.globalNotificationData.title || '';
      var route = this.globalNotificationData.route || '';
      if (route === 'bilibili' || title.indexOf('哔哩') !== -1 || route === 'assis' || title.indexOf('AI ') === 0) {
        return desc || title || '应用通知';
      }
      if (desc.indexOf('群') !== -1 || desc.indexOf('@') !== -1) {
        return title + ' 收到一条群聊@';
      } else if (desc.indexOf('私信') !== -1 || desc.indexOf('好友') !== -1) {
        return title + ' 收到一条私信';
      } else {
        return title + ' 收到一条新消息';
      }
    },
    // ★ 修复1：用 mixin 的实际连接状态判断，而不是硬编码
    qqBgRunning() {
      // 必须后台模式开启 + 实际连接成功 + 桌面有QQ相关消息
      return this.qqBgEnabled === true && this.qqBgConnected === true;
    },
    chatyBgRunning() {
      return this.chatyBgEnabled === true && this.chatyBgConnected === true;
    },
    blurredBgImage() {
      var cover = this.nowPlaying.cover || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=1000&auto=format&fit=crop';
      return 'https://api.loliyc.com/blur?radius=200&url=' + encodeURIComponent(cover);
    },

    sliderIndex() {
      return this.lockDesktop ? 2 : 1;
    },

    desktopImageBgSrc() {
      var p = String(this.desktopImageBgPath || '').trim();
      if (!p) return '';
      if (/^https?:\/\//i.test(p)) return p;
      if (/^file:\/\//i.test(p)) return p;
      return 'file://' + p;
    },
    y07VisibleNotifications() {
      return Array.isArray(this.desktopMessages) ? this.desktopMessages.slice(0, 4) : [];
    },
    y07FilteredAppSections() {
      var keyword = String(this.y07AppSearch || '').trim().toLowerCase();
      var shellEnabled = !!this.enableShell;
      return (this.y07AppSections || []).map(function (section) {
        var apps = (section.apps || []).filter(function (app) {
          if (app.shellOnly && !shellEnabled) return false;
          return !keyword || String(app.label || '').toLowerCase().indexOf(keyword) !== -1;
        });
        return { key: section.key, label: section.label, apps: apps, rows: chunkApps(apps) };
      }).filter(function (section) { return section.apps.length > 0; });
    },
    y07LyricTransform() {
      var index = Math.max(0, Number(this.currentLyricIndex || 0));
      return { transform: 'translateY(' + (-index * 78) + 'px)' };
    }
  },

  watch: {
    // 监听移除，接管显示隐藏
  },

  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
  },

  mounted() {
    this.resetDesktopTraceSession('desktop mounted');
    this.$nextTick(() => {
      this.logDesktopTrace('mounted_next_tick');
      var M = null;
      try { M = require('bridge'); } catch(e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      this.logDesktopTrace('bridge_resolved', 'hasBridge=' + (!!M));

      var self = this;
      this.startStartupSequence(function() {
        self.logDesktopTrace('startup_sequence_done');
        setTimeout(function() {
          self.logDesktopTrace('initDesktop_call_begin');
          self.initDesktop(M);
          self.logDesktopTrace('initDesktop_call_end');
          setTimeout(function() {
            self.logDesktopTrace('runStartupVersionFlow_call_begin');
            self.runStartupVersionFlow();
            self.logDesktopTrace('runStartupVersionFlow_call_end');
          }, 30);
        }, 30);
      });
    });
  },
  
    beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.updateTimer) clearInterval(this.updateTimer);
    if (this.audioInfoTimer) clearInterval(this.audioInfoTimer);
    if (this.y07StatusTimer) clearInterval(this.y07StatusTimer);
    this.stopDlPoll();
    this.clearStartupTimers();
    this.stopDesktopStatusMonitor();
    
    if (typeof $falcon !== 'undefined') {
      if (this._musicCommandBound) $falcon.off('music_command', this._musicCommandBound);
      if (this._notificationPushedBound) $falcon.off('desktop_notification_pushed', this._notificationPushedBound);
      if (this._globalNotificationBound) $falcon.off('show_global_notification_modal', this._globalNotificationBound);
    }

    writeDesktopRuntimeStatus(this, null);
  },
  
  methods: {
    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },
    onAudioSeekChanging(e) {
      var val = this.getEventValue(e); if (val < 0) return;
      this.isAudioDragging = true;
      this.dragAudioTime = val;
    },
    onAudioSeekChange(e) {
      var val = this.getEventValue(e);
      this.isAudioDragging = false;
      if (val < 0) return;
      if (this.$videoPlayer && typeof this.$videoPlayer.seekAudio === 'function') {
        try { this.$videoPlayer.seekAudio(val); } catch(err) {}
      }
      this.audioPosition = val;
    },
    onY07DesktopPageChange(event) {
      var index = event && event.index !== undefined ? Number(event.index) :
        (event && event.detail && event.detail.index !== undefined ? Number(event.detail.index) : 1);
      if (!isFinite(index)) index = 1;
      this.y07DesktopPage = Math.max(0, Math.min(2, Math.round(index)));
    },
    goY07Home() {
      this.y07DesktopPage = 1;
    },
    async openY07DrawerSearch() {
      try {
        var result = await openKeyboard(this.y07AppSearch || '', {
          eventName: 'y07_app_search_' + Date.now(),
          loadOptions: { inputMode: 'text', placeholder: '搜索应用' }
        });
        if (result !== null && result !== undefined) this.y07AppSearch = String(result);
      } catch (e) {}
    },
    clearY07DrawerSearch(event) {
      this.y07AppSearch = '';
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
    },
    y07TouchX(event) {
      var touch = event && event.changedTouches && event.changedTouches[0] ? event.changedTouches[0] :
        (event && event.touches && event.touches[0] ? event.touches[0] : event || {});
      var value = touch.pageX !== undefined ? touch.pageX : (touch.screenX !== undefined ? touch.screenX : touch.clientX);
      return isFinite(Number(value)) ? Number(value) : 0;
    },
    y07TouchY(event) {
      var touch = event && event.changedTouches && event.changedTouches[0] ? event.changedTouches[0] :
        (event && event.touches && event.touches[0] ? event.touches[0] : event || {});
      var value = touch.pageY !== undefined ? touch.pageY : (touch.screenY !== undefined ? touch.screenY : touch.clientY);
      return isFinite(Number(value)) ? Number(value) : 0;
    },
    onY07DrawerScroll(event) {
      var offset = event && event.contentOffset && Number(event.contentOffset.y);
      if (!isFinite(offset) && event && event.detail && event.detail.contentOffset) {
        offset = Number(event.detail.contentOffset.y);
      }
      if (isFinite(offset)) this.y07DrawerOffset = offset;
    },
    onY07PagerTouchStart(event, zone) {
      this.y07PagerTouch = {
        zone: String(zone || ''),
        x: this.y07TouchX(event),
        y: this.y07TouchY(event),
        page: this.y07DesktopPage
      };
    },
    onY07PagerTouchEnd(event, zone) {
      var state = this.y07PagerTouch;
      this.y07PagerTouch = null;
      if (!state || state.zone !== String(zone || '')) return;
      var dx = this.y07TouchX(event) - state.x;
      var dy = this.y07TouchY(event) - state.y;
      if (Math.abs(dy) < 120 || Math.abs(dy) < Math.abs(dx) * 1.25) return;
      var direction = dy < 0 ? 1 : -1;
      if (state.zone === 'music' && direction !== 1) return;
      if ((state.zone === 'drawer-handle' || state.zone === 'drawer-scroll') && direction !== -1) return;
      if (state.zone === 'drawer-scroll' && Math.abs(Number(this.y07DrawerOffset) || 0) > 4) return;
      this.y07DesktopPage = Math.max(0, Math.min(2, Number(state.page) + direction));
    },
    onY07NotificationTouchStart(event, index) {
      this.y07NotificationTouch = { index: index, x: this.y07TouchX(event), at: Date.now() };
    },
    onY07NotificationTouchEnd(event, index) {
      var state = this.y07NotificationTouch;
      this.y07NotificationTouch = null;
      if (!state || state.index !== index) return;
      var delta = this.y07TouchX(event) - state.x;
      if (Math.abs(delta) < 64) return;
      this.y07NotificationDismissAt = Date.now();
      if (index >= 0 && index < this.desktopMessages.length) {
        this.desktopMessages.splice(index, 1);
        try { if (this.$Dbase) this.$Dbase.write('ob_desktop_messages', this.desktopMessages); } catch (e) {}
      }
    },
    openY07Notification(msg, index) {
      if (Date.now() - Number(this.y07NotificationDismissAt || 0) < 450) return;
      this.y07ShowNotifications = false;
      this.handleMessageClick(msg, index);
    },
    startY07StatusMonitor() {
      if (!this.isY07Portrait) return;
      if (this.y07StatusTimer) clearInterval(this.y07StatusTimer);
      this.refreshY07SystemStatus();
      var self = this;
      this.y07StatusTimer = setInterval(function () { self.refreshY07SystemStatus(); }, 30000);
    },
    async refreshY07SystemStatus() {
      if (!this.isY07Portrait) return;
      try {
        if (this.Shell && typeof this.Shell.getScreenSize === 'function') {
          var screen = this.Shell.getScreenSize();
          this.y07UiProfile = createUiProfile(screen || {});
          this.isY07Portrait = this.y07UiProfile.formFactor === 'compact-portrait';
        }
      } catch (e) {}
      try {
        if (this.Shell && typeof this.Shell.getBatteryInfoAsync === 'function') {
          var battery = await this.Shell.getBatteryInfoAsync();
          var level = Number(battery && (battery.level !== undefined ? battery.level : battery.capacity));
          if (isFinite(level)) this.y07BatteryLevel = Math.max(0, Math.min(100, Math.round(level)));
          var state = String(battery && (battery.status || battery.state) || '').toLowerCase();
          this.y07BatteryCharging = state === 'charging' || state === 'full';
        }
      } catch (e) {}
      try {
        if (this.Shell && typeof this.Shell.wifiStatus === 'function') {
          var wifi = this.Shell.wifiStatus();
          if (wifi && typeof wifi.then === 'function') wifi = await wifi;
          var output = String(wifi && wifi.output !== undefined ? wifi.output : wifi || '');
          var match = output.match(/ssid[=:\s]+([^\n]+)/i);
          this.y07WifiText = match && match[1] ? String(match[1]).trim().slice(0, 18) : (output && !/disconnected|inactive/i.test(output) ? 'Wi-Fi 已连接' : 'Wi-Fi --');
        }
      } catch (e) {}
      try {
        var custom = typeof $falcon !== 'undefined' && $falcon.env ? $falcon.env.custom : null;
        var volume = Number(custom && custom.volumeValue);
        if (isFinite(volume)) this.y07VolumePercent = Math.round(Math.max(0, Math.min(1, volume)) * 100);
      } catch (e) {}
    },
    getIslandIcon(data) {
      if (!data) return require('./src/res/desktop/settings1.png');
      var avatarUrl = typeof data.avatarUrl === 'string' ? data.avatarUrl.trim() : '';
      var iconUrl = typeof data.icon === 'string' ? data.icon.trim() : '';
      var route = typeof data.route === 'string' ? data.route.trim() : '';
      if (avatarUrl) return avatarUrl;
      if (/^(https?:\/\/|file:\/\/|data:image\/)/i.test(iconUrl)) return iconUrl;
      if (route === 'chaty') return require('./src/res/desktop/chaty1.png');
      if (route === 'qq') return require('./src/res/desktop/qq2.png');
      if (route === 'bilibili') return require('./src/res/desktop/bili5.png');
      return require('./src/res/desktop/settings1.png');
    },
    onShow() {
      this.logDesktopTrace('page_on_show');
      clearDesktopActivity(this);
      if (typeof this.restoreState === 'function') {
        this.restoreState();
      }
      this.syncDesktopRuntimeStatus();
      this.loadEnableShell();
      if (this.isY07Portrait) {
        this.y07DesktopPage = 1;
        this.refreshY07SystemStatus();
      }
    },
    resetDesktopTraceSession(reason) {
      var now = Date.now();
      this.desktopTraceStartAt = now;
      this.desktopTraceLastAt = now;
      this.desktopTraceSeq = 0;
      this.desktopTraceBuffer = [];
      this.logDesktopTrace('session_start', reason || '');
    },
    flushDesktopTraceBuffer() {
      if (!this.$Dbase || typeof this.$Dbase.appendLog !== 'function') return;
      if (!Array.isArray(this.desktopTraceBuffer) || this.desktopTraceBuffer.length === 0) return;
      while (this.desktopTraceBuffer.length > 0) {
        var line = this.desktopTraceBuffer.shift();
        try {
          var filePath = this.$Dbase.appendLog('desktop', line);
          if (filePath) this.desktopLogFilePath = String(filePath);
        } catch (e) {
          this.desktopTraceBuffer.unshift(line);
          break;
        }
      }
    },
    logDesktopTrace(step, detail) {
      if (!DESKTOP_TRACE) return;
      try {
        var now = Date.now();
        if (!this.desktopTraceStartAt) this.desktopTraceStartAt = now;
        var delta = this.desktopTraceLastAt ? (now - this.desktopTraceLastAt) : 0;
        var total = now - this.desktopTraceStartAt;
        this.desktopTraceLastAt = now;
        this.desktopTraceSeq = (this.desktopTraceSeq || 0) + 1;
        var line = '#' + this.desktopTraceSeq + ' +' + delta + 'ms total=' + total + 'ms ' + String(step || 'unknown');
        if (detail) line += ' | ' + String(detail);
        if (!Array.isArray(this.desktopTraceBuffer)) this.desktopTraceBuffer = [];
        this.desktopTraceBuffer.push(line);
        if (this.desktopTraceBuffer.length > 400) this.desktopTraceBuffer.shift();
        this.flushDesktopTraceBuffer();
      } catch (e) {}
    },
    clearStartupTimers() {
      if (this.startupScaleTimer) {
        clearTimeout(this.startupScaleTimer);
        this.startupScaleTimer = null;
      }
      if (this.startupCheckTimer) {
        clearTimeout(this.startupCheckTimer);
        this.startupCheckTimer = null;
      }
      if (this.startupFadeTimer) {
        clearInterval(this.startupFadeTimer);
        this.startupFadeTimer = null;
      }
    },

    startStartupSequence(onDone) {
      var self = this;
      this.logDesktopTrace('startup_sequence_begin');
      this.clearStartupTimers();
      this.showStartupCover = true;
      this.startupCoverOpacity = 1;
      this.startupIconScale = 0.5;
      this.startupStatusText = '正在启动...';

      this.startupScaleTimer = setTimeout(function() {
        self.startupIconScale = 1;
        self.logDesktopTrace('startup_icon_scaled');
      }, 350);

      this.startupCheckTimer = setTimeout(function() {
        self.logDesktopTrace('startup_cover_fade_begin');
        self.fadeStartupCover(function() {
          self.logDesktopTrace('startup_cover_fade_end');
          if (typeof onDone === 'function') onDone();
        });
      }, 1150);
    },

    runStartupVersionFlow() {
      this.logDesktopTrace('startup_version_flow_begin');
      this.checkPendingUpdate({
        onLatest: function() {},
        onError: function() {},
        onUpdateFound: function() {},
        onReady: function() {}
      });
    },

    fadeStartupCover(onDone) {
      if (!this.showStartupCover) {
        if (typeof onDone === 'function') onDone();
        return;
      }
      var self = this;
      if (this.startupFadeTimer) clearInterval(this.startupFadeTimer);
      this.startupFadeTimer = setInterval(function() {
        self.startupCoverOpacity -= 0.05;
        if (self.startupCoverOpacity <= 0) {
          self.startupCoverOpacity = 0;
          clearInterval(self.startupFadeTimer);
          self.startupFadeTimer = null;
          self.showStartupCover = false;
          if (typeof onDone === 'function') onDone();
        }
      }, 30);
    },

    handleStartupUpdateFound() {
      this.startupStatusText = '正在下载更新...';
    },

    handleStartupUpdateReady() {
      this.startupStatusText = '更新已就绪';
    },

    updateTime() {
      var now = new Date();
      this.time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      this.date = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + weekDays[now.getDay()];
    },

    onCoverClick() {
      if (this.isY07Portrait) return;
      this.coverClickCount++;
      if (this.coverClickCount >= 5) {
        this.coverClickCount = 0;
        this.showLockDialog = true;
      }
    },

    confirmLockDesktop() {
      this.lockDesktop = true;
      this.showLockDialog = false;
      this.coverClickCount = 0;
    },

    cancelLockDesktop() {
      this.showLockDialog = false;
      this.coverClickCount = 0;
    },

    queueItemRef(index) {
      return 'queueItem' + index;
    },

    openQueueDrawer() {
      this.showQueue = true;
      this.displayQueueLimit = 20;
      let self = this;
      setTimeout(() => {
        self.drawerVisible = true;
        setTimeout(() => {
          self.displayQueueLimit = 9999;
          self.scrollQueueToCurrent();
        }, 350);
      }, 30);
    },

    closeQueueDrawer() {
      this.drawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showQueue = false;
      }, 300);
    },

    scrollQueueToCurrent() {
      if (this.playQueueIdx < 0) return;
      var self = this;
      var run = function() {
        try {
          var scroller = self.$refs.queueScroller;
          var refs = self.$refs[self.queueItemRef(self.playQueueIdx)];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (scroller && el && scroller.scrollToElement) {
            scroller.scrollToElement(el, { animated: true });
          } else if (self.$page && self.$page.$dom && self.$page.$dom.scrollToElement && el) {
            self.$page.$dom.scrollToElement(el, { offset: -60 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() {
          setTimeout(run, 30);
          setTimeout(run, 90);
        });
      } else {
        setTimeout(run, 60);
      }
    },

    clearDesktopQueue() {
      this.clearQueue();
    },

    removeDesktopQueueItem(index) {
      this.removeQueueItem(index);
    },

    openApp(type, payload) {
      if (['browser', 'shell', 'comic'].indexOf(type) !== -1) {
        if (type === 'shell' && this.enableShell) {
          // pass
        } else {
          this.showBetaDialog = true;
          return;
        }
      }
      markDesktopActivity(this, type);
      var routes = { 
        'files': 'tools_files', 'qq': 'apps_qqbot', 'claude': 'apps_chats', 'chaty': 'apps_chaty', 
        'music': 'apps_music', 'bilibili': 'apps_bilis', 'shop': 'apps_shop', 'camera': 'tools_camera', 
        'comic': 'apps_comic', 'browser': 'apps_webui', 'assis': 'apps_assis', 'wyyyy': 'apps_wyyyy',
        'gallery': 'tools_gallery', 'settings': 'tools_settings', 'fanqie': 'apps_fanqie',
        'tools': 'apps_tools', 'shell': 'tools_shell', 'onion': 'apps_onion'
      };
      if (routes[type] && typeof $falcon !== 'undefined') {
        if (this.isY07Portrait) this.y07DesktopPage = 1;
        if (type === 'qq' && this.clearQQDesktopMessages) {
          this.clearQQDesktopMessages();
        }
        if (type === 'chaty' && this.clearChatyDesktopMessages) {
          this.clearChatyDesktopMessages();
        }
        if (type === 'bilibili' && this.clearBiliDesktopMessages) {
          this.clearBiliDesktopMessages();
        }
        var navPayload = { from: 'desktop' };
        if (payload && payload._aiChatId) navPayload.chatId = String(payload._aiChatId);
        $falcon.navTo(routes[type], navPayload);
      }
    },

    // ★ 修复：移除 qqBgRunning 的硬编码赋值
    initDesktop(M) {
      this.logDesktopTrace('initDesktop_begin');
      if (this.initBridge) {
        this.logDesktopTrace('initBridge_begin');
        this.initBridge(M);
        this.logDesktopTrace('initBridge_end');
      }
      this.flushDesktopTraceBuffer();
      this.logDesktopTrace('loadDesktopLyricOffsetSeconds_begin');
      this.loadDesktopLyricOffsetSeconds();
      this.logDesktopTrace('loadDesktopLyricOffsetSeconds_end');
      this.logDesktopTrace('loadDesktopImageBackground_begin');
      this.loadDesktopImageBackground();
      this.logDesktopTrace('loadDesktopImageBackground_end');
      this.loadEnableShell();
      this.logDesktopTrace('loadDesktopMessages_begin');
      this.loadDesktopMessages();
      this.logDesktopTrace('loadDesktopMessages_end');
      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._musicCommandBound = function(e) { self.handleMusicCommand(e); };
        this._notificationPushedBound = function(e) { self.handleNotificationPushed(e); };
        this._globalNotificationBound = function(e) { self.handleGlobalNotificationModal(e); };

        $falcon.on('music_command', this._musicCommandBound);
        $falcon.on('desktop_notification_pushed', this._notificationPushedBound);
        $falcon.on('show_global_notification_modal', this._globalNotificationBound);
        this.logDesktopTrace('falcon_handlers_bound');
      }

      if (M) {
        var actualM = M.default ? M.default : M;
        if (actualM.Shell) this.Shell = actualM.Shell;
        else if (M.Shell) this.Shell = M.Shell;
      }
      if (this.isY07Portrait) this.startY07StatusMonitor();

      if (this.initQQBackground) {
        this.logDesktopTrace('initQQBackground_begin');
        this.initQQBackground(M);
        this.logDesktopTrace('initQQBackground_end');
        // ★ 不再写 this.qqBgRunning = true，改用 computed 自动判断
      }
      if (this.initChatyBackground) {
        this.logDesktopTrace('initChatyBackground_begin');
        this.initChatyBackground(M);
        this.logDesktopTrace('initChatyBackground_end');
      }
      if (this.initOther) {
        this.logDesktopTrace('initOther_begin');
        this.initOther(M);
        this.logDesktopTrace('initOther_end');
      }
      this.logDesktopTrace('startDesktopStatusMonitor_begin');
      this.startDesktopStatusMonitor();
      this.logDesktopTrace('startDesktopStatusMonitor_end');
      this.logDesktopTrace('initDesktop_finish');
    },

    startDesktopStatusMonitor() {
      this.stopDesktopStatusMonitor();
      this.syncDesktopRuntimeStatus();
      var self = this;
      this.desktopStatusMonitorTimer = setInterval(function () {
        self.syncDesktopRuntimeStatus();
      }, 3000);
    },

    stopDesktopStatusMonitor() {
      if (this.desktopStatusMonitorTimer) {
        clearInterval(this.desktopStatusMonitorTimer);
        this.desktopStatusMonitorTimer = null;
      }
    },

    readDesktopPlayerState() {
      if (!this.$Dbase || typeof this.$Dbase.read !== 'function') return null;
      try {
        var state = this.$Dbase.read('desktop_player_state');
        return state && typeof state === 'object' ? state : null;
      } catch (e) {
        return null;
      }
    },

    buildDesktopRuntimeStatus() {
      var activity = readDesktopActivity(this);
      var playerState = this.readDesktopPlayerState();
      var now = Date.now();
      var activeStatus = activity && activity.active !== false ? activity : null;
      var hasBgMusic = !!(playerState && playerState.playing && playerState.nowPlaying);

      if (activeStatus && parseInt(activeStatus.priority, 10) >= 100) {
        return {
          status: activeStatus.label || '',
          scene: activeStatus.scene || '',
          source: 'activity',
          priority: parseInt(activeStatus.priority, 10) || 0,
          pageKey: activeStatus.pageKey || '',
          updatedAt: now
        };
      }

      if (hasBgMusic) {
        var song = playerState.nowPlaying || {};
        return {
          status: '听歌ing',
          scene: 'music',
          source: 'background_music',
          priority: 80,
          pageKey: '',
          songTitle: song.title || '',
          songArtist: song.singer_text || '',
          updatedAt: now
        };
      }

      if (activeStatus && parseInt(activeStatus.priority, 10) > 0) {
        return {
          status: activeStatus.label || '',
          scene: activeStatus.scene || '',
          source: 'activity',
          priority: parseInt(activeStatus.priority, 10) || 0,
          pageKey: activeStatus.pageKey || '',
          updatedAt: now
        };
      }

      return {
        status: '摸鱼ing',
        scene: 'idle',
        source: 'idle',
        priority: 10,
        pageKey: '',
        updatedAt: now
      };
    },

    syncDesktopRuntimeStatus() {
      var runtime = this.buildDesktopRuntimeStatus() || {};
      // updatedAt 每次都变，不能进比较键，否则去重永远不生效
      var nextStr = JSON.stringify([
        runtime.status, runtime.scene, runtime.source, runtime.priority,
        runtime.pageKey, runtime.songTitle, runtime.songArtist
      ]);
      if (nextStr === this.lastDesktopRuntimeStatusStr) return;
      this.lastDesktopRuntimeStatusStr = nextStr;
      writeDesktopRuntimeStatus(this, runtime);
    },

    loadDesktopLyricOffsetSeconds() {
      var offset = 2;
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object' && configs.desktopLyricOffsetSeconds !== undefined) {
            var n = parseFloat(String(configs.desktopLyricOffsetSeconds));
            if (!isNaN(n)) offset = n;
          }
        } catch(e) {}
      }
      this.desktopLyricOffsetSeconds = offset;
      this.logDesktopTrace('desktop_lyric_offset_loaded', 'offset=' + offset);
    },

    loadDesktopImageBackground() {
      var enabled = false;
      var path = '';
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object') {
            enabled = !!configs.useDesktopImageBackground;
            path = String(configs.desktopBackgroundImagePath || '').replace(/^file:\/\//, '');
          }
        } catch(e) {}
      }
      this.desktopImageBgEnabled = enabled;
      this.desktopImageBgPath = path;
      this.logDesktopTrace('desktop_image_background_loaded', 'enabled=' + enabled + ', path=' + (path ? 'set' : 'empty'));
    },

    loadEnableShell() {
      var enabled = false;
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object') {
            enabled = !!configs.enableShell;
          }
        } catch(e) {}
      }
      this.enableShell = enabled;
      this.logDesktopTrace('enable_shell_loaded', 'enabled=' + enabled);
    },

    startAudioInfoPolling() {
      this.stopAudioInfoPolling();
      var lastPosition = 0; var lastPlayingState = true;
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer) return;
        var info = null; var isPlaying = false;
        try { info = self.$videoPlayer.getAudioInfo(); isPlaying = self.$videoPlayer.isAudioPlaying(); } catch (e) { return; }
        if (info) {
          if (!self.isAudioDragging) {
            self.audioPosition = info.position || 0;
          }
          if (info.duration && info.duration > 0) self.audioDuration = self.normalizeDurationToMs(info.duration);
          if (self.parsedLyrics.length > 0 && self.audioPosition > 0) {
            var lyricPos = self.audioPosition;
            var offsetMs = (typeof self.desktopLyricOffsetSeconds === 'number' ? self.desktopLyricOffsetSeconds : parseFloat(String(self.desktopLyricOffsetSeconds))) * 1000;
            if (!isNaN(offsetMs) && offsetMs !== 0) lyricPos = lyricPos - offsetMs;
            var idx = -1;
            for (var li = 0; li < self.parsedLyrics.length; li++) {
              if (self.parsedLyrics[li].time > lyricPos) { idx = li - 1; break; }
            }
            if (idx === -1) idx = self.parsedLyrics.length - 1;
            if (idx < 0) idx = 0;
            self.currentLyricIndex = idx;
          }
        }
        if (isPlaying) {
          self.audioPlaying = true; self.audioPaused = false;
          if (self.audioPosition > 0) lastPosition = self.audioPosition;
          lastPlayingState = true;
        } else {
          if (!self.audioPaused && (self.audioPlaying || lastPlayingState)) {
            var shouldAutoNext = false;
            if (self.audioPosition <= 500 && lastPosition > 3000) shouldAutoNext = true;
            if (self.normalizedAudioDuration > 0 && self.audioPosition > 0) {
              var durationMs = self.normalizedAudioDuration;
              if (self.audioPosition >= durationMs - 2000) shouldAutoNext = true;
            }
            if (lastPlayingState && lastPosition > 10000) shouldAutoNext = true;
            
            if (shouldAutoNext) {
              self.audioPlaying = false; lastPosition = 0; lastPlayingState = false;
              self.stopAudioInfoPolling(); self.handleAutoNext();
            } else { 
              self.audioPlaying = false; lastPlayingState = false; 
            }
          }
        }
        self.syncStateToDbase();
      }, 500);
    },

    handleMessageClick(msg, index) {
      if (msg && msg.route) {
        var routeToClear = msg.route;
        var nextMessages = [];
        for (var i = 0; i < this.desktopMessages.length; i++) {
          if (this.desktopMessages[i] && this.desktopMessages[i].route !== routeToClear) {
            nextMessages.push(this.desktopMessages[i]);
          }
        }
        this.desktopMessages = nextMessages;
        if (this.$Dbase && typeof this.$Dbase.write === 'function') {
          try { this.$Dbase.write('ob_desktop_messages', this.desktopMessages); } catch (e) {}
        }
        this.openApp(msg.route, msg);
      } else if (index >= 0 && index < this.desktopMessages.length) {
        this.desktopMessages.splice(index, 1);
        if (this.$Dbase && typeof this.$Dbase.write === 'function') {
          try { this.$Dbase.write('ob_desktop_messages', this.desktopMessages); } catch (e) {}
        }
      }
    },

    checkPendingUpdate(hooks) {
      hooks = hooks || {};
      this.logDesktopTrace('checkPendingUpdate_begin');
      if (this.$Dbase && this.Shell) {
        try {
          var pending = this.$Dbase.read('desktop_pending_update');
          if (pending && pending.path) {
            this.$Dbase.write('desktop_pending_update', null);
            var pendingVersion = pending.version || this.getUpdateVersionFromPath(pending.path);
            if (!pendingVersion || this.isNewerVersion(pendingVersion, this.appVersion)) {
              this.downloadSavedPath = pending.path;
              this.startupStatusText = '正在安装更新...';
              this.logDesktopTrace('checkPendingUpdate_pending_install', this.downloadSavedPath);
              this.startInstall();
              return true;
            }
            this.logDesktopTrace('checkPendingUpdate_rejected_downgrade',
              'pending=' + pendingVersion + ' current=' + this.appVersion);
          }
        } catch(e) {}
      }
      this.logDesktopTrace('checkPendingUpdate_checkUpdate');
      this.checkUpdate(true, hooks);
      return false;
    },

    getUpdateVersionFromPath(path) {
      var match = String(path || '').match(/(?:loli|cvi)_v([0-9]+(?:\.[0-9]+)*)\.amr(?:$|[?#])/i);
      return match ? match[1] : '';
    },

    isNewerVersion(latest, current) {
      var a = String(latest || '').replace(/[^\d.]/g, '').split('.');
      var b = String(current || '').replace(/[^\d.]/g, '').split('.');
      var len = Math.max(a.length, b.length);
      for (var i = 0; i < len; i++) {
        var numA = parseInt(a[i] || 0, 10);
        var numB = parseInt(b[i] || 0, 10);
        if (numA > numB) return true;
        if (numA < numB) return false;
      }
      return false;
    },

    checkUpdate(isSilent, hooks) {
      hooks = hooks || {};
      this.logDesktopTrace('checkUpdate_begin', 'silent=' + (!!isSilent));
      if (!this.$Fetch) {
        this.logDesktopTrace('checkUpdate_no_fetch');
        if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('网络模块未就绪');
        if (typeof hooks.onError === 'function') hooks.onError();
        return;
      }
      this.updateStep = 'checking';
      var self = this;
      
      this.$Fetch.fetch(APP_VERSION2_URL, { method: 'GET', timeout: 5000 })
        .then(function(res) {
          self.logDesktopTrace('checkUpdate_fetch_resolved', 'ok=' + (!!(res && res.ok)));
          if (res && res.ok) {
            var jsonStr = res.body || res.data;
            if (!jsonStr && typeof res.text === 'function') jsonStr = res.text();
            var json = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
            var latestVer = json ? (isCvi ? json.version_cvi : json.version) : null;
            if (json && latestVer) {
              if (self.isNewerVersion(latestVer, self.appVersion)) {
                self.latestVersion = latestVer;
                self.logDesktopTrace('checkUpdate_update_found', 'version=' + latestVer);
                try {
                  if (self.Shell && self.Shell.exec) {
                    self.Shell.exec('miniapp_cli uninstall 800999911110001');
                    self.Shell.exec('miniapp_cli uninstall 800999911110002');
                  }
                } catch(e) {}
                if (typeof hooks.onUpdateFound === 'function') hooks.onUpdateFound(json.version);
                self.startDownload(hooks);
              } else {
                self.updateStep = 'idle';
                self.logDesktopTrace('checkUpdate_latest', 'version=' + json.version);
                if (typeof hooks.onLatest === 'function') hooks.onLatest(json.version);
                if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('已经是最新版本');
              }
            } else {
              self.updateStep = 'idle';
              self.logDesktopTrace('checkUpdate_invalid_payload');
              if (typeof hooks.onError === 'function') hooks.onError();
            }
          } else {
            self.updateStep = 'idle';
            self.logDesktopTrace('checkUpdate_not_ok');
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        })
        .catch(function(err) {
          self.updateStep = 'idle';
          self.logDesktopTrace('checkUpdate_error', err && err.message ? err.message : 'unknown');
          if (typeof hooks.onError === 'function') hooks.onError();
        });
    },

    startDownload(hooks) {
      hooks = hooks || {};
      if (!this.$Fetch || !this.$Fetch.downloadFile) {
        if (!this.Shell) {
          this.updateStep = 'idle';
          if (typeof hooks.onError === 'function') hooks.onError();
          return;
        }
        this.updateStep = 'downloading';
        this.updateProgress = 0;
        var fileName = (isCvi ? 'cvi_v' : 'loli_v') + this.latestVersion + '.amr';
        var downloadUrl = createAppDownloadUrl(fileName);
        this.downloadSavedPath = '/userdisk/Favorite/' + fileName;
        var self = this;
        this.updateTimer = setInterval(function() { if (self.updateProgress < 95) self.updateProgress += 2; }, 100);
        var cmd = 'curl -k -L "' + downloadUrl + '" -o "' + this.downloadSavedPath + '"';
        setTimeout(async function() {
          try {
            if (typeof self.Shell.execAsync === 'function') {
              await self.Shell.execAsync(cmd);
              clearInterval(self.updateTimer);
              self.updateProgress = 100;
              var check = await self.Shell.execAsync('ls -l "' + self.downloadSavedPath + '"');
              var out = (typeof check === 'object' ? check.output : check) || "";
              if (out.indexOf(fileName) !== -1) {
                self.updateStep = 'ready';
                self.showUpdatePopup = true;
                if (typeof hooks.onReady === 'function') hooks.onReady();
              }
              else {
                self.updateStep = 'idle';
                if (typeof hooks.onError === 'function') hooks.onError();
              }
            } else {
              try { self.Shell.exec('rm -f "' + self.downloadSavedPath + '"'); } catch (e2) {}
              var pidRes = self.Shell.exec('sh -c \'curl -k -L "' + self.escapeShellDoubleQuoted(downloadUrl) + '" -o "' + self.escapeShellDoubleQuoted(self.downloadSavedPath) + '" >/dev/null 2>&1 & echo $!\'');
              var pid = ((typeof pidRes === 'object' ? pidRes.output : pidRes) || "").trim();
              if (!pid) throw new Error('no pid');
              self.startShellDlPoll(pid, fileName, hooks);
            }
          } catch(e) {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        }, 500);
        return;
      }
      this.updateStep = 'downloading';
      this.updateProgress = 0;
      var fileName = (isCvi ? 'cvi_v' : 'loli_v') + this.latestVersion + '.amr';
      var downloadUrl = createAppDownloadUrl(fileName);
      this.downloadSavedPath = '/userdisk/Favorite/' + fileName;
      var self = this;
      this.dlHandle = this.$Fetch.downloadFile(downloadUrl, this.downloadSavedPath, { timeout: 600 });
      this.startDlPoll(fileName, hooks);
    },

    startDlPoll(fileName, hooks) {
      hooks = hooks || {};
      var self = this;
      self.stopDlPoll();
      self.dlPollTimer = setInterval(function() {
        if (!self.dlHandle) { self.stopDlPoll(); return; }
        var events = self.dlHandle.poll();
        var done = false, hasErr = false;
        for (var i = 0; i < events.length; i++) {
          var e = events[i];
          if (e.type === 'progress') {
            if (e.total > 0) {
              self.updateProgress = Math.round((e.downloaded / e.total) * 100);
            }
          } else if (e.type === 'done') {
            done = true;
          } else if (e.type === 'error') {
            done = true; hasErr = true;
          }
        }
        if (self.dlHandle.isFinished()) done = true;
        if (done) {
          self.stopDlPoll();
          if (!hasErr) {
            self.updateProgress = 100;
            self.updateStep = 'ready';
            self.showUpdatePopup = true;
            if (typeof hooks.onReady === 'function') hooks.onReady();
          } else {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
          if (self.dlHandle) { try { self.dlHandle.destroy(); } catch(e) {} self.dlHandle = null; }
        }
      }, 200);
    },

    stopDlPoll() {
      if (this.dlPollTimer) { clearInterval(this.dlPollTimer); this.dlPollTimer = null; }
      this.dlShellPid = '';
    },
    startShellDlPoll(pid, fileName, hooks) {
      hooks = hooks || {};
      var self = this;
      self.stopDlPoll();
      self.dlShellPid = String(pid || '');
      self.dlPollTimer = setInterval(function() {
        if (!self.dlShellPid) {
          self.stopDlPoll();
          return;
        }
        var running = '0';
        try {
          running = ((typeof self.Shell.exec === 'function'
            ? self.Shell.exec('sh -c "kill -0 ' + self.dlShellPid + ' 2>/dev/null && echo 1 || echo 0"')
            : '0'));
          running = (typeof running === 'object' ? running.output : running) || '0';
          running = String(running).trim();
        } catch (e) {}
        if (running === '1') return;

        self.stopDlPoll();
        clearInterval(self.updateTimer);
        self.updateProgress = 100;
        try {
          var check = self.Shell.exec('ls -l "' + self.downloadSavedPath + '"');
          var out = (typeof check === 'object' ? check.output : check) || "";
          if (out.indexOf(fileName) !== -1) {
            self.updateStep = 'ready';
            self.showUpdatePopup = true;
            if (typeof hooks.onReady === 'function') hooks.onReady();
          }
          else {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        } catch (e2) {
          self.updateStep = 'idle';
          if (typeof hooks.onError === 'function') hooks.onError();
        }
      }, 500);
    },

    installNow() { this.showUpdatePopup = false; this.startInstall(); },
    startInstall() {
      if (!this.Shell) return;
      try {
        if (typeof this.Shell.execAsync === 'function') {
          this.Shell.execAsync('miniapp_cli install "' + this.downloadSavedPath + '" && rm -f "' + this.downloadSavedPath + '"');
        } else {
          this.Shell.exec('sh -c \'miniapp_cli install "' + this.downloadSavedPath + '" && rm -f "' + this.downloadSavedPath + '"\' > /dev/null 2>&1 &');
        }
      } catch (e) {}
    },
    loadDesktopMessages() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read('ob_desktop_messages');
        if (Array.isArray(saved)) {
          this.desktopMessages = saved;
        }
      } catch (e) {}
      this.logDesktopTrace('desktop_messages_loaded', 'count=' + ((this.desktopMessages && this.desktopMessages.length) || 0));
    },

    handleNotificationPushed(payload) {
      if (payload && Array.isArray(payload.allMessages)) {
        this.desktopMessages = [].concat(payload.allMessages);
      } else if (payload && payload.data && Array.isArray(payload.data.allMessages)) {
        this.desktopMessages = [].concat(payload.data.allMessages);
      } else {
        this.loadDesktopMessages();
      }
      this.logDesktopTrace('desktop_notification_pushed', 'count=' + ((this.desktopMessages && this.desktopMessages.length) || 0));
    },

    handleGlobalNotificationModal(msg) {
      var eventMsg = msg && msg.data !== undefined ? msg.data : msg;
      if (eventMsg) {
        this.logDesktopTrace('global_notification_modal', 'route=' + (eventMsg.route || '') + ', title=' + (eventMsg.title || ''));
        var shouldReplace = !!(eventMsg && eventMsg.replaceExisting);
        if (!shouldReplace && this.globalNotificationVisible && this.globalNotificationData && this.globalNotificationData.route === (eventMsg.route || '')) {
          var nextCount = (this.globalNotificationData.count || 1) + (eventMsg.count || 1);
          this.globalNotificationData = {
            title: eventMsg.title || this.globalNotificationData.title || '',
            desc: eventMsg.desc || this.globalNotificationData.desc || '',
            time: eventMsg.time || this.globalNotificationData.time || '',
            icon: eventMsg.icon || this.globalNotificationData.icon || '',
            color: eventMsg.color || this.globalNotificationData.color || '#60a5fa',
            route: eventMsg.route || this.globalNotificationData.route || '',
            avatarUrl: typeof eventMsg.avatarUrl === 'string' && eventMsg.avatarUrl ? eventMsg.avatarUrl : (this.globalNotificationData.avatarUrl || ''),
            _aiChatId: eventMsg._aiChatId || this.globalNotificationData._aiChatId || '',
            count: nextCount
          };
          return;
        }
        this.globalNotificationData = {
          title: eventMsg.title || '',
          desc: eventMsg.desc || '',
          time: eventMsg.time || '',
          icon: eventMsg.icon || '',
          color: eventMsg.color || '#60a5fa',
          route: eventMsg.route || '',
          avatarUrl: typeof eventMsg.avatarUrl === 'string' ? eventMsg.avatarUrl : '',
          _aiChatId: eventMsg._aiChatId || '',
          count: eventMsg.count || 1
        };
        this.globalNotificationClosing = false;
        this.globalNotificationExpanded = false;
        this.globalNotificationExpandAnimating = false;
        this.globalNotificationVisible = true;
      }
    },

    expandGlobalNotification() {
      if (this.globalNotificationExpandAnimating) return;
      this.globalNotificationExpandAnimating = true;
      this.globalNotificationExpanded = true;
      var self = this;
      setTimeout(function() {
        self.globalNotificationExpandAnimating = false;
      }, 350); // 略长于 CSS transition 的 300ms
    },

    dismissGlobalNotification() {
      if (this.globalNotificationClosing) return;
      if (this.globalNotificationExpandAnimating) return; // 拦截展开动画期间的关闭
      this.globalNotificationClosing = true;
      var self = this;
      setTimeout(function() {
        self.globalNotificationVisible = false;
        self.globalNotificationClosing = false;
      }, 300);
    },

    openGlobalNotification() {
      if (this.globalNotificationClosing) return;
      this.globalNotificationClosing = true;
      var msg = this.globalNotificationData;
      var route = msg.route;
      var self = this;
      setTimeout(function() {
        self.globalNotificationVisible = false;
        self.globalNotificationClosing = false;
        if (route) {
          self.openApp(route, msg);
        }
      }, 300);
    },





    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

    toggleControlPanel() {
      if (this.showControlPanel) {
        this.closeControlPanel();
      } else {
        this.showControlPanel = true;
        this.controlPanelAnimClass = 'panel-enter';
      }
    },
    closeControlPanel() {
      this.controlPanelAnimClass = 'panel-leave';
      var self = this;
      setTimeout(function() {
        self.showControlPanel = false;
      }, 300);
    },
    doScreenshot() {
      if (typeof $falcon !== 'undefined' && $falcon.toast) {
        $falcon.toast('截屏已触发');
      }
      this.closeControlPanel();
    },
    doCamera() {
      this.openApp('camera');
      this.closeControlPanel();
    },
    doPlayPause() {
      this.togglePlayPause();
    },
    doNext() {
      this.playNext();
    }
  }
}
</script>

<style scoped>
.wrapper { background-color: #000000; width: 100%; height: 100%; position: relative; }
.startup-cover { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #1c1c1e; z-index: 1000; justify-content: center; align-items: center; flex-direction: column; }
.startup-icon { width: 80px; height: 80px; transition-property: transform; transition-duration: 300ms; transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275); }
.startup-text { color: rgba(255, 255, 255, 0.7); font-size: 14px; margin-top: 18px; }
.desktop-image-bg { position: absolute; left: 0; right: 0; bottom: 0; top: 0; }
.desktop-image-bg-overlay { position: absolute; left: 0; right: 0; bottom: 0; top: 0; background-color: rgba(0, 0, 0, 0.35); }
.desktop-slider { width: 100%; height: 100%; z-index: 1; }
.page { width: 100%; height: 100%; justify-content: center; align-items: center; }

.apps-h-scroller { width: 100%; height: 100%; flex-direction: row; }
.h-app-list { flex-direction: row; align-items: center; height: 100%; padding: 0 30px; }
.calculator-card { width: 200px; height: 200px; margin-right: 50px; background-color: #7c3aed; border-radius: 24px; padding: 4px; }
.calculator-inner { flex: 1; justify-content: center; align-items: flex-start; padding: 24px; }
.sys-title { color: #ffffff; font-size: 24px; font-weight: bold; margin-bottom: 8px; }
.sys-version { color: rgba(255, 255, 255, 0.7); font-size: 14px; margin-bottom: 24px; }
.btn-update { background-color: rgba(255, 255, 255, 0.2); padding: 8px 20px; border-radius: 16px; border-width: 1px; border-color: rgba(255, 255, 255, 0.5); }
.btn-update:active { opacity: 0.6; }
.btn-update-txt { color: #ffffff; font-size: 13px; font-weight: bold; }
.update-progress-box { width: 100%; align-items: flex-start; }
.progress-txt { color: #ffffff; font-size: 12px; margin-bottom: 6px; font-weight: bold; }
.progress-track { width: 100%; height: 6px; background-color: rgba(0,0,0,0.3); border-radius: 3px; overflow: hidden; }
.h-app-item { width: 140px; height: 180px; justify-content: center; align-items: center; margin-right: 16px;  transform: scale(1); transition: transform 200ms ease; }
.h-app-item:active { opacity: 0.8; transform: scale(0.92); }
.app-icon { width: 120px; height: 120px; margin-bottom: 12px; border-radius: 18px; }
.app-label { color: #e2e8f0; font-size: 14px; }

.screen2-container { flex-direction: row; width: 100%; height: 100%; padding: 0; }
.messages-section { flex: 1; margin: 0; padding-top: 20px; margin-left: 30px; }
.msg-list { flex: 1; }
.msg-item { flex-direction: row; align-items: center; padding: 16px; background-color: #ffffff; border-radius: 20px; margin-bottom: 12px; }
.msg-item:active { opacity: 0.7; }
.msg-icon-box { width: 44px; height: 44px; border-radius: 22px; justify-content: center; align-items: center; margin-right: 16px; }
.msg-icon-txt { font-size: 20px; }
.msg-content { flex: 1; }
.msg-title-row { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.msg-title { color: #1e293b; font-size: 16px; font-weight: bold; }
.msg-time { color: #94a3b8; font-size: 12px; }
.msg-desc { color: #64748b; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.msg-avatar { width: 44px; height: 44px; border-radius: 22px; margin-right: 16px; background-color: #e5e5e7; }
.msg-count-dot { min-width: 22px; height: 22px; border-radius: 11px; background-color: #636366; justify-content: center; align-items: center; padding-left: 6px; padding-right: 6px; margin-left: 8px; }
.msg-count-txt { color: #ffffff; font-size: 11px; font-weight: bold; }

.clock-section { flex: 1; justify-content: center; align-items: center; margin-right: 30px; }
.clock-widget { align-items: flex-end; width: 100%; }
.time-text { color: #e9d5ff; font-size: 96px; font-weight: 200; line-height: 100px; text-align: right; }
.date-row { flex-direction: row; align-items: center; justify-content: flex-end; margin-top: 10px; }
.qq-status-icon { width: 22px; height: 22px; border-radius: 5px; margin-right: 10px; }
.qq-status-icon:active { opacity: 0.6; }
.date-text { color: #64748b; font-size: 22px; letter-spacing: 1px; text-align: right; }

.media-card { width: 100%; height: 100%; background-color: #0a0a0a; position: relative; overflow: hidden; border-radius: 18px; }
.bg-image { position: absolute; top: 0; left: 0; right: 0; bottom: 0; }
.bg-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.2); }
.media-content { flex: 1; flex-direction: row; padding: 30px 40px; }
.media-left { flex: 1.2; flex-direction: column; justify-content: space-between; border-right-width: 1px; border-right-color: rgba(255, 255, 255, 0.1); padding-right: 32px; }
.info-area { flex-direction: row; align-items: center; }
.cover { width: 80px; height: 80px; border-radius: 14px; margin-right: 20px; background-color: #1a1a1a; }
.song-title { color: #f8fafc; font-size: 22px; font-weight: bold; lines: 1; text-overflow: ellipsis; }
.song-subtitle { color: #64748b; font-size: 14px; margin-top: 6px; lines: 1; text-overflow: ellipsis; }
.progress-area { margin-top: 10px; }
.audio-seekbar { width: 100%; height: 30px; margin-bottom: -6px; }
.progress-bar { height: 6px; background-color: rgba(255, 255, 255, 0.1); border-radius: 3px; }
.progress-current { height: 6px; background-color: #38bdf8; border-radius: 3px; }
.time-text-box { flex-direction: row; justify-content: space-between; margin-top: 8px; }
.time-text-small { color: #475569; font-size: 12px; }
.control-area { flex-direction: row; justify-content: space-between; align-items: center; }
.btn-text-group { flex-direction: column; align-items: center; }
.btn-text { color: #94a3b8; font-size: 16px; }
.btn-speed { font-size: 12px; color: #64748b; margin-top: 4px; }
.btn-icon { width: 40px; height: 40px; justify-content: center; align-items: center; }
.btn-icon-img { width: 28px; height: 28px; opacity: 0.8; }
.btn-icon-img-next { transform: rotate(180deg); }
.btn-play { width: 56px; height: 56px; justify-content: center; align-items: center; opacity: 0.8; }
.btn-play-icon { width: 42px; height: 42px; }
.btn-text:active, .btn-play:active, .btn-icon:active { opacity: 0.5; }

.media-right { flex: 1; padding: 0 20px; justify-content: center; align-items: center; }
.lyric-mask { width: 100%; height: 180px; overflow: hidden; position: relative; }
.empty-lyric { justify-content: center; align-items: center; }
.lyric-wrapper { width: 100%; position: absolute; top: 72px; transition-property: transform; transition-duration: 0.4s; transition-timing-function: ease-in-out; }
.lyric-line { width: 100%; height: 36px; line-height: 36px; text-align: center; color: rgba(255, 255, 255, 0.3); font-size: 15px; lines: 1; text-overflow: ellipsis; transition-property: color, font-size; transition-duration: 0.3s; }
.lyric-active { color: #f8fafc; font-size: 19px; font-weight: bold; }

.queue-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0); justify-content: center; align-items: center; transition-property: background-color; transition-duration: 0.3s; }
.queue-overlay-show { background-color: rgba(0,0,0,0.6); }
.queue-drawer { position: absolute; right: 0; top: 0; bottom: 0; width: 360px; height: 100%; background-color: #10141c; padding: 18px 16px 14px; border-left-width: 1px; border-left-color: rgba(255,255,255,0.08); transform: translateX(360px); transition-property: transform; transition-duration: 0.3s; transition-timing-function: ease-out; }
.queue-drawer-show { transform: translateX(0); }
.queue-header { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 14px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.08); padding-bottom: 12px; }
.queue-title { color: #f8fafc; font-size: 15px; font-weight: bold; }
.queue-header-actions { flex-direction: row; align-items: center; }
.queue-clear { color: #94a3b8; font-size: 12px; padding: 6px 10px; }
.queue-scroll { flex: 1; }
.queue-item { flex-direction: row; align-items: center; padding: 12px; border-radius: 14px; margin-bottom: 8px; background-color: rgba(255,255,255,0.04); border-width: 1px; border-color: transparent; }
.queue-item-active { background-color: rgba(56,189,248,0.12); border-color: rgba(56,189,248,0.24); }
.queue-item:active { background-color: #1C1C22; }
.queue-item-main { flex: 1; min-width: 0px; }
.queue-item-txt { color: #dbeafe; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.queue-item-sub { color: #64748b; font-size: 11px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.queue-remove-btn { height: 30px; min-width: 48px; padding: 0 12px; border-radius: 15px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.07); margin-left: 12px; }
.queue-remove-txt { color: #f8fafc; font-size: 11px; }
.empty-state { align-items: center; justify-content: center; padding-top: 40px; }
.empty-txt { color: #64748b; font-size: 12px; }

.update-popup-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; z-index: 999; }
.update-popup-overlay-topmost { z-index: 1100; }
.update-popup-card { width: 320px; background-color: #1c1c1e; border-radius: 20px; padding: 24px; align-items: center; border-width: 1px; border-style: solid; border-color: rgba(255, 255, 255, 0.1); }
.popup-title { color: #ffffff; font-size: 18px; font-weight: bold; margin-bottom: 12px; }
.popup-desc { color: #8e8e93; font-size: 14px; text-align: center; margin-bottom: 24px; line-height: 20px; }
.popup-actions { flex-direction: row; width: 100%; justify-content: space-between; }
.popup-btn { flex: 1; text-align: center; padding: 12px 0; border-radius: 12px; font-size: 14px; font-weight: bold; }
.btn-later { background-color: #2c2c2e; color: #ffffff; margin-right: 10px; }
.btn-later:active { background-color: #3a3a3c; }
.btn-now { background-color: #34C759; color: #ffffff; margin-left: 0; }
.chaty-popup-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; justify-content: flex-start; align-items: center; }
.chaty-popup-stage { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; width: 100%; height: 100%; justify-content: flex-start; align-items: center; flex-direction: column; padding-top: 18px; }

@keyframes popupOverlayFadeIn {
  0% { opacity: 0; }
  100% { opacity: 1; }
}
@keyframes popupOverlayFadeOut {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
.chaty-popup-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 0; width: 100%; height: 100%; background-color: rgba(0, 0, 0, 0.4); animation-name: popupOverlayFadeIn; animation-duration: 300ms; animation-timing-function: ease-out; animation-fill-mode: both; }
.chaty-popup-overlay-closing { animation-name: popupOverlayFadeOut; animation-duration: 300ms; animation-timing-function: ease-in; animation-fill-mode: both; }

@keyframes popupCardDropIn {
  0% { transform: translateY(-50px); }
  100% { transform: translateY(0); }
}
@keyframes popupCardDropOut {
  0% { transform: translateY(0); }
  100% { transform: translateY(-100%); }
}
.chaty-popup-card { position: relative; z-index: 1; overflow: hidden; background-color: rgba(8, 8, 10, 0.96); border-width: 1px; border-color: rgba(255,255,255,0.09); box-shadow: 0 18px 40px rgba(0,0,0,0.48); animation-name: popupCardDropIn; animation-duration: 400ms; animation-timing-function: ease-out; animation-fill-mode: both; transition-property: width, height, border-radius, padding; transition-duration: 300ms; transition-timing-function: ease-in-out; }
.chaty-popup-card-expanded { width: 430px; height: 160px; border-radius: 34px; padding: 18px 20px 16px; }
.chaty-popup-card-compact { width: 240px; height: 48px; border-radius: 26px; padding: 8px 16px 8px 8px; }

@keyframes contentFadeIn {
  0% { opacity: 0; }
  100% { opacity: 1; }
}

.chaty-popup-compact { flex-direction: row; align-items: center; width: 100%; height: 32px; animation-name: contentFadeIn; animation-duration: 300ms; animation-fill-mode: both; }
.chaty-popup-compact-icon { width: 32px; height: 32px; border-radius: 16px; margin-right: 10px; }
.chaty-popup-compact-text { color: #ffffff; font-size: 14px; font-weight: bold; lines: 1; text-overflow: ellipsis; flex: 1; }

.chaty-popup-expanded { flex-direction: column; width: 100%; height: 126px; animation-name: contentFadeIn; animation-duration: 400ms; animation-fill-mode: both; }

.chaty-popup-card-closing { animation-name: popupCardDropOut; animation-duration: 300ms; animation-timing-function: ease-in; animation-fill-mode: both; }
.chaty-popup-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.chaty-popup-icon { width: 34px; height: 34px; border-radius: 17px; margin-right: 10px; }
.chaty-popup-app { color: #f5f5f7; font-size: 15px; font-weight: bold; opacity: 0.92; }
.chaty-popup-title { color: #ffffff; font-size: 18px; font-weight: bold; margin-bottom: 8px; lines: 1; text-overflow: ellipsis; }
.chaty-popup-desc { color: rgba(255,255,255,0.68); font-size: 13px; line-height: 18px; margin-bottom: 14px; }
.chaty-popup-actions { flex-direction: row; justify-content: space-between; width: 100%; }
.chaty-popup-btn { flex: 1; text-align: center; padding: 10px 0; border-radius: 18px; font-size: 13px; font-weight: bold; }
.chaty-popup-btn-secondary { color: rgba(255,255,255,0.82); background-color: rgba(255,255,255,0.08); margin-right: 10px; }
.chaty-popup-btn-primary { color: #ffffff; background-color: rgba(255,255,255,0.16); }



.cp-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1050; }
.cp-overlay { width: 100%; height: 100%; background-color: rgba(0, 0, 0, 0.6); justify-content: flex-start; align-items: center; }
.cp-panel { width: 90%; max-width: 800px; height: 360px; background-color: rgba(28, 28, 30, 0.96); border-radius: 32px; margin-top: 40px; padding: 24px; border-width: 1px; border-color: rgba(255,255,255,0.1); overflow: hidden; }

.panel-enter { transform: translateY(-40px); opacity: 0; animation-name: cpEnter; animation-duration: 0.3s; animation-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1); animation-fill-mode: forwards; }
.panel-leave { animation-name: cpLeave; animation-duration: 0.3s; animation-timing-function: ease-in; animation-fill-mode: forwards; }

@keyframes cpEnter {
  0% { transform: translateY(-40px); opacity: 0; }
  100% { transform: translateY(0); opacity: 1; }
}
@keyframes cpLeave {
  0% { transform: translateY(0); opacity: 1; }
  100% { transform: translateY(-40px); opacity: 0; }
}

.cp-content { flex-direction: row; width: 100%; height: 100%; }
.cp-left { flex: 1.2; margin-right: 20px; border-right-width: 1px; border-right-color: rgba(255,255,255,0.1); padding-right: 20px; }
.cp-right { flex: 1; }
.cp-section-title { color: #ffffff; font-size: 16px; font-weight: bold; margin-bottom: 16px; margin-left: 8px; }

.cp-msg-list { flex: 1; }
.cp-empty-msg { align-items: center; justify-content: center; margin-top: 40px; }
.cp-empty-txt { color: rgba(255,255,255,0.4); font-size: 14px; }
.cp-msg-item { flex-direction: row; align-items: center; padding: 12px; background-color: rgba(255,255,255,0.05); border-radius: 16px; margin-bottom: 10px; }
.cp-msg-item:active { background-color: rgba(255,255,255,0.1); }
.cp-msg-icon-box { width: 36px; height: 36px; border-radius: 18px; justify-content: center; align-items: center; margin-right: 12px; }
.cp-msg-icon-txt { font-size: 16px; }
.cp-msg-avatar { width: 36px; height: 36px; border-radius: 18px; margin-right: 12px; background-color: rgba(255,255,255,0.1); }
.cp-msg-content { flex: 1; }
.cp-msg-title-row { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 2px; }
.cp-msg-title { color: #ffffff; font-size: 14px; font-weight: bold; }
.cp-msg-time { color: rgba(255,255,255,0.5); font-size: 11px; }
.cp-msg-desc { color: rgba(255,255,255,0.6); font-size: 12px; lines: 1; text-overflow: ellipsis; }
.cp-msg-count-dot { min-width: 18px; height: 18px; border-radius: 9px; background-color: #0a84ff; justify-content: center; align-items: center; padding: 0 4px; margin-left: 8px; }
.cp-msg-count-txt { color: #ffffff; font-size: 10px; font-weight: bold; }

.cp-grid { flex-direction: row; flex-wrap: wrap; justify-content: space-between; }
.cp-btn { width: 47%; height: 100px; background-color: rgba(255,255,255,0.05); border-radius: 24px; justify-content: center; align-items: center; margin-bottom: 16px; transition-property: background-color, transform; transition-duration: 0.2s; }
.cp-btn:active { background-color: rgba(255,255,255,0.1); transform: scale(0.95); }
.cp-btn-active { background-color: rgba(10, 132, 255, 0.15); border-width: 1px; border-color: rgba(10, 132, 255, 0.3); }
.cp-btn-icon { width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.9; }
.cp-btn-txt { color: #ffffff; font-size: 14px; font-weight: 600; }

/* Y07 compact portrait desktop uses Falcon's 936px logical width.  Values
   below are Android-style dp values scaled by 936 / 360. */
.y07-desktop-root { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 2; background-color: #11131a; }
.y07-default-wallpaper { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: #172033; }
.y07-wallpaper-dim { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0,0,0,0.28); }
.y07-desktop-pager, .y07-page { width: 100%; height: 100%; }
.y07-safe-page { width: 100%; height: 100%; padding-top: 83px; padding-bottom: 83px; padding-left: 42px; padding-right: 42px; box-sizing: border-box; }
.y07-page-handle { width: 100%; min-height: 84px; justify-content: center; align-items: center; flex-shrink: 0; }
.y07-handle-bar { width: 104px; height: 10px; border-radius: 5px; background-color: rgba(255,255,255,0.68); }
.y07-handle-label { color: rgba(255,255,255,0.72); font-size: 29px; margin-top: 10px; }
.y07-music-main { width: 100%; align-items: center; flex-shrink: 0; }
.y07-music-cover { width: 520px; height: 520px; border-radius: 52px; background-color: #272a32; margin-top: 18px; margin-bottom: 34px; }
.y07-music-title { width: 100%; color: #ffffff; font-size: 52px; font-weight: 700; text-align: center; lines: 1; text-overflow: ellipsis; }
.y07-music-artist { width: 100%; color: rgba(255,255,255,0.68); font-size: 34px; text-align: center; margin-top: 13px; lines: 1; text-overflow: ellipsis; }
.y07-music-seek { width: 100%; height: 76px; margin-top: 20px; }
.y07-music-time-row { width: 100%; height: 36px; flex-direction: row; justify-content: space-between; }
.y07-music-time { color: rgba(255,255,255,0.7); font-size: 28px; }
.y07-music-controls { width: 100%; height: 146px; flex-direction: row; align-items: center; justify-content: space-between; margin-top: 13px; }
.y07-music-control, .y07-music-secondary { width: 125px; height: 125px; justify-content: center; align-items: center; }
.y07-music-play { width: 146px; height: 146px; border-radius: 73px; background-color: rgba(255,255,255,0.15); justify-content: center; align-items: center; }
.y07-music-control-icon { width: 73px; height: 73px; opacity: 0.92; }
.y07-music-next { transform: rotate(180deg); }
.y07-music-play-icon { width: 94px; height: 94px; }
.y07-music-secondary-txt { color: #ffffff; font-size: 31px; }
.y07-lyrics-panel { flex: 1; min-height: 260px; width: 100%; margin-top: 26px; overflow: hidden; justify-content: center; align-items: center; }
.y07-lyric-window { width: 100%; height: 100%; overflow: hidden; position: relative; }
.y07-lyric-track { width: 100%; position: absolute; top: 120px; transition-property: transform; transition-duration: 300ms; }
.y07-lyric-line { width: 100%; height: 78px; line-height: 78px; color: rgba(255,255,255,0.4); font-size: 34px; text-align: center; lines: 1; text-overflow: ellipsis; }
.y07-lyric-active { color: #ffffff; font-size: 42px; font-weight: 600; }
.y07-lyric-empty { color: rgba(255,255,255,0.55); font-size: 34px; }

.y07-status-row { width: 100%; height: 84px; flex-direction: row; align-items: center; justify-content: space-between; }
.y07-status-left, .y07-status-item { color: rgba(255,255,255,0.88); font-size: 31px; }
.y07-status-right { flex-direction: row; align-items: center; }
.y07-status-item { margin-left: 24px; }
.y07-clock-block { width: 100%; align-items: center; margin-top: 62px; margin-bottom: 76px; }
.y07-clock { color: #ffffff; font-size: 210px; font-weight: 200; line-height: 230px; letter-spacing: -4px; }
.y07-date { color: rgba(255,255,255,0.86); font-size: 42px; margin-top: 10px; }
.y07-notification-area { width: 100%; flex: 1; }
.y07-no-notifications { flex: 1; min-height: 240px; justify-content: center; align-items: center; }
.y07-no-notifications-text { color: rgba(255,255,255,0.55); font-size: 36px; }
.y07-notification-card { width: 100%; min-height: 156px; border-radius: 42px; background-color: rgba(245,246,250,0.94); margin-bottom: 20px; padding: 22px 26px; flex-direction: row; align-items: center; }
.y07-notification-icon, .y07-notification-fallback { width: 94px; height: 94px; border-radius: 47px; margin-right: 24px; flex-shrink: 0; }
.y07-notification-fallback { justify-content: center; align-items: center; }
.y07-notification-fallback-txt { color: #ffffff; font-size: 42px; font-weight: 600; }
.y07-notification-content { flex: 1; min-width: 0; }
.y07-notification-title-row { width: 100%; flex-direction: row; align-items: center; justify-content: space-between; }
.y07-notification-title { flex: 1; color: #17181c; font-size: 39px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.y07-notification-time { color: #747780; font-size: 28px; margin-left: 18px; }
.y07-notification-desc { width: 100%; color: #5f626b; font-size: 32px; margin-top: 10px; lines: 1; text-overflow: ellipsis; }
.y07-notification-count { min-width: 58px; height: 58px; border-radius: 29px; background-color: #4f67d8; margin-left: 18px; padding-left: 13px; padding-right: 13px; justify-content: center; align-items: center; }
.y07-notification-count-txt { color: #ffffff; font-size: 26px; }
.y07-more-notifications { width: 100%; min-height: 104px; justify-content: center; align-items: center; }
.y07-more-notifications-txt { color: #ffffff; font-size: 32px; }
.y07-page-directions { width: 100%; height: 76px; flex-direction: row; align-items: center; justify-content: center; flex-shrink: 0; }
.y07-direction-text { color: rgba(255,255,255,0.68); font-size: 28px; }
.y07-direction-pill { width: 13px; height: 13px; border-radius: 7px; background-color: rgba(255,255,255,0.82); margin-left: 30px; margin-right: 30px; }

.y07-drawer-title { color: #ffffff; font-size: 62px; font-weight: 700; margin-top: 18px; margin-bottom: 26px; }
.y07-app-search { width: 100%; height: 125px; border-radius: 62px; padding-left: 42px; padding-right: 26px; background-color: rgba(255,255,255,0.12); flex-direction: row; align-items: center; margin-bottom: 28px; }
.y07-app-search-text { flex: 1; color: rgba(255,255,255,0.72); font-size: 36px; }
.y07-app-search-clear { width: 94px; height: 94px; line-height: 94px; text-align: center; color: #ffffff; font-size: 52px; }
.y07-app-scroll { flex: 1; width: 100%; }
.y07-app-section { width: 100%; margin-bottom: 22px; }
.y07-app-section-title { color: rgba(255,255,255,0.62); font-size: 38px; margin-left: 8px; margin-bottom: 18px; }
.y07-app-row { width: 100%; flex-direction: row; justify-content: space-between; }
.y07-app-item { width: 260px; min-height: 230px; align-items: center; justify-content: flex-start; padding-top: 12px; margin-bottom: 20px; }
.y07-app-empty { opacity: 0; }
.y07-app-icon { width: 150px; height: 150px; border-radius: 36px; background-color: rgba(255,255,255,0.08); }
.y07-app-label { width: 240px; color: #ffffff; font-size: 38px; text-align: center; margin-top: 16px; lines: 1; text-overflow: ellipsis; }
.y07-drawer-bottom-space { height: 100px; }

.y07-sheet-root { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 5200; justify-content: flex-end; }
.y07-sheet-scrim { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0,0,0,0.6); }
.y07-sheet { width: 100%; height: 1350px; border-top-left-radius: 62px; border-top-right-radius: 62px; background-color: #202126; padding: 31px 42px 83px; }
.y07-sheet-handle { width: 104px; height: 10px; border-radius: 5px; background-color: #747780; align-self: center; margin-bottom: 28px; }
.y07-sheet-header { width: 100%; height: 110px; flex-direction: row; align-items: center; justify-content: space-between; }
.y07-sheet-title { color: #ffffff; font-size: 52px; font-weight: 600; }
.y07-sheet-close { min-width: 125px; height: 100px; line-height: 100px; text-align: right; color: #7aa2ff; font-size: 34px; }
.y07-sheet-scroll { flex: 1; width: 100%; }
.y07-sheet-notification { width: 100%; min-height: 146px; border-radius: 31px; background-color: #2b2d34; padding: 24px 30px; margin-bottom: 20px; }
.y07-sheet-notification-title { color: #ffffff; font-size: 39px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.y07-sheet-notification-desc { color: #a7aab3; font-size: 31px; margin-top: 10px; lines: 2; text-overflow: ellipsis; }
.y07-sheet-empty { min-height: 240px; justify-content: center; align-items: center; }
.y07-queue-active { border-width: 3px; border-color: #4f8cff; }
.y07-queue-main { flex: 1; min-width: 0; }
.y07-queue-remove { width: 125px; min-height: 100px; line-height: 100px; text-align: right; color: #ff7a8a; font-size: 31px; }
</style>
