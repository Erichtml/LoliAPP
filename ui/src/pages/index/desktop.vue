<template>
  <div class="wrapper">
    <div v-if="showStartupCover" class="startup-cover" :style="{ opacity: startupCoverOpacity }">
      <image class="startup-icon" :src="require('./src/res/desktop/settings1.png')" :style="{ transform: 'scale(' + startupIconScale + ')' }"></image>
      <text class="startup-text">{{ startupStatusText }}</text>
    </div>
    <image v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg" :src="desktopImageBgSrc" resize="cover" />
    <div v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg-overlay"></div>
    <slider class="desktop-slider" vertical="true" infinite="false" :index="sliderIndex" auto-play="false" :scrollable="!lockDesktop" show-indicators="false">
      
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
            <div class="h-app-item" @click="openApp('qq')"><image class="app-icon" :src="require('./src/res/desktop/qq2.png')" /><text class="app-label">笔上 QQ</text></div>
            <div class="h-app-item" @click="openApp('claude')"><image class="app-icon" :src="require('./src/res/desktop/ai5.png')" /><text class="app-label">Ai 聊天</text></div>
            <div class="h-app-item" @click="openApp('music')"><image class="app-icon" :src="require('./src/res/desktop/music1.png')" /><text class="app-label">QQ 音乐</text></div>
            <div class="h-app-item" @click="openApp('bilibili')"><image class="app-icon" :src="require('./src/res/desktop/bili4.png')" /><text class="app-label">哔哩</text></div>
            <div class="h-app-item" @click="openApp('fanqie')"><image class="app-icon" :src="require('./src/res/desktop/fanqie3.png')" /><text class="app-label">番茄</text></div>
            <div class="h-app-item" @click="openApp('wyyyy')"><image class="app-icon" :src="require('./src/res/desktop/wyyyy0.png')" /><text class="app-label">网易云</text></div>
            <!--<div class="h-app-item" @click="openApp('comic')"><image class="app-icon" :src="require('./src/res/desktop/comic1.png')" /><text class="app-label">漫画</text></div>-->
            <!--<div class="h-app-item" @click="openApp('browser')"><image class="app-icon" :src="require('./src/res/desktop/browser1.png')" /><text class="app-label">浏览器</text></div>-->
            <div class="h-app-item" @click="openApp('onion')"><image class="app-icon" :src="require('./src/res/desktop/onion0.png')" /><text class="app-label">洋葱视频</text></div>
            <div class="h-app-item" @click="openApp('chaty')"><image class="app-icon" :src="require('./src/res/desktop/chaty1.png')" /><text class="app-label">Chaty</text></div>
            <div class="h-app-item" @click="openApp('shop')"><image class="app-icon" :src="require('./src/res/desktop/shop2.png')" /><text class="app-label">应用商店</text></div>
            <div class="h-app-item" @click="openApp('tools')"><image class="app-icon" :src="require('./src/res/desktop/tools0.png')" /><text class="app-label">工具箱</text></div>
            <div class="h-app-item" @click="openApp('assis')"><image class="app-icon" :src="require('./src/res/desktop/assis0.png')" /><text class="app-label">千问助手</text></div>
            <div class="h-app-item" @click="openApp('games')"><image class="app-icon" :src="require('./src/res/desktop/games1.png')" /><text class="app-label">游戏中心</text></div>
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
              <div class="msg-item" v-for="(msg, index) in desktopMessages" :key="index" @click="msg.route ? openApp(msg.route) : null">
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
                <div class="progress-bar"><div class="progress-current" :style="{ width: progressPercent + '%' }"></div></div>
                <div class="time-text-box"><text class="time-text-small">{{ formatMs(audioPosition) }}</text><text class="time-text-small">{{ formatMs(audioDuration) }}</text></div>
              </div>
              <div class="control-area">
                <text class="btn-text" @click="togglePlayMode">{{ playModeText }}</text>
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

    <div v-if="showUpdatePopup" class="update-popup-overlay update-popup-overlay-topmost">
      <div class="update-popup-card">
        <text class="popup-title">发现新版本 v{{ latestVersion }}</text>
        <text class="popup-desc">新版本已自动下载完成，是否立即重启软件以完成更新？</text>
        <div class="popup-actions">
          <text class="popup-btn btn-now" @click="installNow">立即重启</text>
        </div>
      </div>
    </div>

    <!-- 缺少必备应用弹窗 -->
    <div v-if="showMissingAppsPopup" class="update-popup-overlay">
      <div class="update-popup-card">
        <text class="popup-title">插件管理器</text>
        <div style="width: 100%; margin-bottom: 16px;">
          <text class="popup-desc" style="text-align: left; margin-bottom: 6px; margin-top: 0;" v-for="(ma, index) in missingApps" :key="index">
            {{ ma.name }}  [未安装]
          </text>
        </div>
        
        <div class="update-progress-box" v-if="installingAppId" style="margin-bottom: 24px; width: 100%;">
          <text class="progress-txt" style="color: #8e8e93;">正在下载并安装... {{ installProgress }}%</text>
          <div class="progress-track" style="background-color: rgba(255,255,255,0.1);">
            <div class="progress-bar" :style="{ width: installProgress + '%', backgroundColor: '#34C759', height: '100%' }"></div>
          </div>
        </div>

        <div class="popup-actions" v-if="!installingAppId">
          <text class="popup-btn btn-later" @click="skipMissingApps">取消</text>
          <text class="popup-btn btn-now" @click="installMissingApps">【一键安装】</text>
        </div>
      </div>
    </div>

    <modal
      v-if="globalNotificationVisible"
      class="dynamic-island-modal"
      :floating="true"
      :focusable="false"
      :cancelable="false"
      :touch-through="true"
      @dismiss="dismissGlobalNotification"
    >
      <div class="dynamic-island-container" :class="[islandExpanded ? 'island-expanded' : 'island-collapsed', islandAnimationClass]" @click="toggleIsland">
        <!-- 缩略态 -->
        <div v-if="!islandExpanded" class="island-collapsed-content">
          <image class="island-icon-small" :src="globalNotificationData.avatarUrl || globalNotificationData.icon || require('./src/res/desktop/settings1.png')" />
          <text class="island-text-small">{{ getCollapsedText() }}</text>
        </div>

        <!-- 展开态 -->
        <div v-if="islandExpanded" class="island-expanded-content" @click.stop="">
          <div class="island-head">
            <image class="island-icon-large" :src="globalNotificationData.avatarUrl || globalNotificationData.icon || require('./src/res/desktop/settings1.png')" />
            <div class="island-head-text">
              <text class="island-app-name">{{ globalNotificationData.title || '系统通知' }}</text>
              <text class="island-time">{{ globalNotificationData.time || '' }}</text>
            </div>
          </div>
          <text class="island-desc">{{ globalNotificationData.desc || '你有一条新的消息' }}</text>
          <text class="island-count" v-if="globalNotificationData.count > 1">共 {{ globalNotificationData.count }} 条未读</text>
          <div class="island-actions">
            <text class="island-btn island-btn-ignore" @click.stop="dismissGlobalNotification">忽略</text>
            <text class="island-btn island-btn-open" @click.stop="openGlobalNotification">打开</text>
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
import { APP_VERSION2_URL, createAppDownloadUrl } from '../../res/base.js';
import { nowVersion } from '../../res/version.js';

export default {
  name: 'desktop',
  mixins: [musicMixin, qqBgMixin, chatyBgMixin, otherMixin],
  
  data() {
    return {
      appVersion: nowVersion || 'V1.2.0',
      desktopMessages: [],
      time: '12:00', 
      date: '10 月 24 日 星期四', 
      timer: null,
      Shell: null,
      desktopLyricOffsetSeconds: 2,
      desktopImageBgEnabled: false,
      desktopImageBgPath: '',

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
      displayQueueLimit: 20,
      drawerVisible: false,
      desktopStatusMonitorTimer: null,
      lastDesktopRuntimeStatusStr: '',

      globalNotificationVisible: false,
      globalNotificationData: {},
      islandExpanded: false,
      islandDismissTimer: null,
      islandAnimationClass: 'island-enter'
    }
  },

  computed: {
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
      return 'https://api.loliyc.com/blur?url=' + encodeURIComponent(cover);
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
    this.$nextTick(() => {
      var M = null;
      try { M = require('bridge'); } catch(e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      
      this.initDesktop(M);
      this.startStartupSequence();
    });
  },
  
    beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.updateTimer) clearInterval(this.updateTimer);
    this.stopDlPoll();
    this.clearStartupTimers();
    this.stopDesktopStatusMonitor();
    this.clearIslandDismissTimer();
    writeDesktopRuntimeStatus(this, null);
  },
  
  methods: {
    onShow() {
      clearDesktopActivity(this);
      this.syncDesktopRuntimeStatus();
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

    startStartupSequence() {
      var self = this;
      this.clearStartupTimers();
      this.showStartupCover = true;
      this.startupCoverOpacity = 1;
      this.startupIconScale = 0.5;
      this.startupStatusText = '正在启动...';

      this.startupScaleTimer = setTimeout(function() {
        self.startupIconScale = 1;
      }, 350);

      this.startupCheckTimer = setTimeout(function() {
        self.runStartupVersionFlow();
      }, 700);
    },

    runStartupVersionFlow() {
      var self = this;
      this.startupStatusText = '正在获取最新版本...';
      this.checkPendingUpdate({
        onLatest: function() { self.fadeStartupCover(); },
        onError: function() { self.fadeStartupCover(); },
        onUpdateFound: function() { self.handleStartupUpdateFound(); },
        onReady: function() { self.handleStartupUpdateReady(); }
      });
    },

    fadeStartupCover() {
      if (!this.showStartupCover) return;
      var self = this;
      if (this.startupFadeTimer) clearInterval(this.startupFadeTimer);
      this.startupFadeTimer = setInterval(function() {
        self.startupCoverOpacity -= 0.05;
        if (self.startupCoverOpacity <= 0) {
          self.startupCoverOpacity = 0;
          clearInterval(self.startupFadeTimer);
          self.startupFadeTimer = null;
          self.showStartupCover = false;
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

    openApp(type) {
      markDesktopActivity(this, type);
      if (type === 'onion' || type === 'tools') {
        if (type === 'tools') {
          markDesktopActivity(this, 'miniapp_tools');
        }
        var appId = (type === 'onion' ? '800999911110002' : '800999911110001');
        
        // 如果未安装，则强制弹出安装卡片
        if (typeof this.isAppInstalled === 'function' && !this.isAppInstalled(appId)) {
          if (typeof this.checkRequiredApps === 'function') {
            this.checkRequiredApps(true);
          }
          return;
        }

        if (this.Shell && this.Shell.exec) {
          try {
            this.Shell.exec('miniapp_cli start "' + this.escapeShellDoubleQuoted(appId) + '" > /dev/null 2>&1 &');
            if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('正在启动...');
          } catch (e) {}
          return;
        }
      }
      var routes = { 
        'files': 'tools_files', 'qq': 'apps_qqbot', 'claude': 'apps_chats', 'chaty': 'apps_chaty', 
        'music': 'apps_music', 'bilibili': 'apps_bilis', 'shop': 'apps_shop', 'camera': 'tools_camera', 
        'comic': 'apps_comic', 'browser': 'apps_webui', 'assis': 'apps_assis', 'wyyyy': 'apps_wyyyy',
        'gallery': 'tools_gallery', 'settings': 'tools_settings', 'fanqie': 'apps_fanqie' , 'games': 'apps_games'
      };
      if (routes[type] && typeof $falcon !== 'undefined') {
        if (type === 'qq' && this.clearQQDesktopMessages) {
          this.clearQQDesktopMessages();
        }
        if (type === 'chaty' && this.clearChatyDesktopMessages) {
          this.clearChatyDesktopMessages();
        }
        $falcon.navTo(routes[type], { from: 'desktop' });
      }
    },

    // ★ 修复：移除 qqBgRunning 的硬编码赋值
    initDesktop(M) {
      if (this.initBridge) {
        this.initBridge(M);
      }
      this.loadDesktopLyricOffsetSeconds();
      this.loadDesktopImageBackground();
      this.loadDesktopMessages();

      if (typeof $falcon !== 'undefined') {
        $falcon.on('music_command', this.handleMusicCommand);
        $falcon.on('desktop_notification_pushed', this.handleNotificationPushed);
        $falcon.on('show_global_notification_modal', this.handleGlobalNotificationModal);
      }

      if (M) {
        var actualM = M.default ? M.default : M;
        if (actualM.Shell) this.Shell = actualM.Shell;
        else if (M.Shell) this.Shell = M.Shell;
      }

      if (this.initQQBackground) {
        this.initQQBackground(M);
        // ★ 不再写 this.qqBgRunning = true，改用 computed 自动判断
      }
      if (this.initChatyBackground) {
        this.initChatyBackground(M);
      }
      if (this.initOther) {
        this.initOther(M);
      }
      this.startDesktopStatusMonitor();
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
      var runtime = this.buildDesktopRuntimeStatus();
      var nextStr = JSON.stringify(runtime || {});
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
          self.audioPosition = info.position || 0;
          if (info.duration && info.duration > 0) self.audioDuration = info.duration;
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
            if (self.audioDuration > 0 && self.audioPosition > 0) {
              var durationMs = self.audioDuration;
              if (durationMs > 0 && durationMs < 3600) durationMs = durationMs * 1000;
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

    checkPendingUpdate(hooks) {
      hooks = hooks || {};
      if (this.$Dbase && this.Shell) {
        try {
          var pending = this.$Dbase.read('desktop_pending_update');
          if (pending && pending.path) {
            this.downloadSavedPath = pending.path;
            this.$Dbase.write('desktop_pending_update', null);
            this.startupStatusText = '正在安装更新...';
            this.startInstall();
            return true;
          }
        } catch(e) {}
      }
      this.checkUpdate(true, hooks);
      return false;
    },

    isNewerVersion(latest, current) {
      var a = latest.replace(/[^\d.]/g, '').split('.');
      var b = current.replace(/[^\d.]/g, '').split('.');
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
      if (!this.$Fetch) {
        if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('网络模块未就绪');
        if (typeof hooks.onError === 'function') hooks.onError();
        return;
      }
      this.updateStep = 'checking';
      var self = this;
      
      this.$Fetch.fetch(APP_VERSION2_URL, { method: 'GET', timeout: 5000 })
        .then(function(res) {
          if (res && res.ok) {
            var jsonStr = res.body || res.data;
            if (!jsonStr && typeof res.text === 'function') jsonStr = res.text();
            var json = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
            if (json && json.version) {
              if (self.isNewerVersion(json.version, self.appVersion)) {
                self.latestVersion = json.version;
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
                if (typeof hooks.onLatest === 'function') hooks.onLatest(json.version);
                if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('已经是最新版本');
              }
            } else {
              self.updateStep = 'idle';
              if (typeof hooks.onError === 'function') hooks.onError();
            }
          } else {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        })
        .catch(function() {
          self.updateStep = 'idle';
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
        var fileName = 'loli_v' + this.latestVersion + '.amr';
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
      var fileName = 'loli_v' + this.latestVersion + '.amr';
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
    },

    handleNotificationPushed(payload) {
      if (payload && Array.isArray(payload.allMessages)) {
        this.desktopMessages = payload.allMessages;
      }
    },

    handleGlobalNotificationModal(msg) {
      if (msg) {
        this.globalNotificationData = msg;
        this.islandAnimationClass = 'island-enter';
        this.globalNotificationVisible = true;
        this.islandExpanded = false;
        this.resetIslandDismissTimer();
      }
    },

    resetIslandDismissTimer() {
      this.clearIslandDismissTimer();
      var self = this;
      this.islandDismissTimer = setTimeout(function() {
        if (!self.islandExpanded) {
          self.dismissGlobalNotification();
        }
      }, 5000);
    },

    clearIslandDismissTimer() {
      if (this.islandDismissTimer) {
        clearTimeout(this.islandDismissTimer);
        this.islandDismissTimer = null;
      }
    },

    toggleIsland() {
      this.islandExpanded = !this.islandExpanded;
      if (this.islandExpanded) {
        this.clearIslandDismissTimer();
      } else {
        this.resetIslandDismissTimer();
      }
    },

    getCollapsedText() {
      var count = this.globalNotificationData.count || 1;
      var title = this.globalNotificationData.title || '';
      var route = this.globalNotificationData.route || '';
      
      if (route === 'qq' || route === 'chaty') {
        var isAt = String(this.globalNotificationData.desc || '').indexOf('@') !== -1;
        if (isAt) return '收到 ' + count + ' 条群聊 @ 消息';
        return '收到 ' + count + ' 条私聊/群聊消息';
      }
      
      if (title.indexOf('下载') !== -1) return title;
      
      return '收到 ' + count + ' 条新通知';
    },

    dismissGlobalNotification() {
      this.clearIslandDismissTimer();
      this.islandAnimationClass = 'island-leave';
      var self = this;
      setTimeout(function() {
        self.globalNotificationVisible = false;
      }, 400); // Wait for animation to finish
    },

    openGlobalNotification() {
      this.clearIslandDismissTimer();
      this.islandAnimationClass = 'island-leave';
      var self = this;
      setTimeout(function() {
        self.globalNotificationVisible = false;
        var route = self.globalNotificationData.route;
        if (route) {
          self.openApp(route);
        }
      }, 400); // Wait for animation to finish
    },

    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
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
.app-icon { width: 120px; height: 120px; margin-bottom: 12px; border-radius: 18px; object-fit: cover; }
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
.time-text { color: #e9d5ff; font-size: 96px; font-weight: 200; line-height: 100px; text-shadow: 0 0 20px rgba(139, 92, 246, 0.4); text-align: right; }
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
.progress-bar { height: 6px; background-color: rgba(255, 255, 255, 0.1); border-radius: 3px; }
.progress-current { height: 6px; background-color: #38bdf8; border-radius: 3px; }
.time-text-box { flex-direction: row; justify-content: space-between; margin-top: 8px; }
.time-text-small { color: #475569; font-size: 12px; }
.control-area { flex-direction: row; justify-content: space-between; align-items: center; }
.btn-text { color: #94a3b8; font-size: 16px; }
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
.lyric-active { color: #f8fafc; font-size: 19px; font-weight: bold; text-shadow: 0 0 15px rgba(56, 189, 248, 0.4); }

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
.update-popup-card { width: 320px; background-color: #1c1c1e; border-radius: 20px; padding: 24px; align-items: center; border: 1px solid rgba(255, 255, 255, 0.1); }
.popup-title { color: #ffffff; font-size: 18px; font-weight: bold; margin-bottom: 12px; }
.popup-desc { color: #8e8e93; font-size: 14px; text-align: center; margin-bottom: 24px; line-height: 20px; }
.popup-actions { flex-direction: row; width: 100%; justify-content: space-between; }
.popup-btn { flex: 1; text-align: center; padding: 12px 0; border-radius: 12px; font-size: 14px; font-weight: bold; }
.btn-later { background-color: #2c2c2e; color: #ffffff; margin-right: 10px; }
.btn-later:active { background-color: #3a3a3c; }
.btn-now { background-color: #34C759; color: #ffffff; margin-left: 0; }
.btn-now:active { background-color: #248a3d; }

.dynamic-island-modal { justify-content: flex-start; align-items: center; padding-top: 30px; }
.dynamic-island-container { background-color: #000000; border-radius: 36px; overflow: hidden; transition-property: width, height, border-radius; transition-duration: 0.4s; transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275); border-width: 1px; border-color: rgba(255,255,255,0.1); box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
.island-collapsed { width: 220px; height: 44px; justify-content: center; align-items: center; }
.island-expanded { width: 340px; height: 180px; border-radius: 28px; }

.island-enter { transform: translateY(0); opacity: 1; animation-name: islandEnter; animation-duration: 0.4s; animation-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275); }
.island-leave { transform: translateY(-100px); opacity: 0; transition-property: transform, opacity; transition-duration: 0.4s; transition-timing-function: ease-in; }

@keyframes islandEnter {
  0% { transform: translateY(-100px); opacity: 0; }
  100% { transform: translateY(0); opacity: 1; }
}

.island-collapsed-content { flex-direction: row; align-items: center; justify-content: center; width: 100%; height: 100%; padding: 0 16px; }
.island-icon-small { width: 24px; height: 24px; border-radius: 12px; margin-right: 10px; }
.island-text-small { color: #ffffff; font-size: 14px; font-weight: bold; lines: 1; text-overflow: ellipsis; flex: 1; text-align: center; }

.island-expanded-content { width: 100%; height: 100%; padding: 20px; flex-direction: column; justify-content: space-between; }
.island-head { flex-direction: row; align-items: center; }
.island-icon-large { width: 44px; height: 44px; border-radius: 14px; margin-right: 14px; }
.island-head-text { flex: 1; justify-content: center; }
.island-app-name { color: #ffffff; font-size: 16px; font-weight: bold; margin-bottom: 4px; }
.island-time { color: #9ca3af; font-size: 12px; }
.island-desc { color: #e5e7eb; font-size: 15px; margin-top: 12px; lines: 2; text-overflow: ellipsis; line-height: 22px; }
.island-count { color: #60a5fa; font-size: 13px; margin-top: 6px; font-weight: bold; }
.island-actions { flex-direction: row; justify-content: space-between; margin-top: 16px; }
.island-btn { flex: 1; text-align: center; padding: 10px 0; border-radius: 14px; font-size: 14px; font-weight: bold; transition-property: background-color; transition-duration: 0.2s; }
.island-btn-ignore { background-color: #27272a; color: #d1d5db; margin-right: 12px; }
.island-btn-ignore:active { background-color: #3f3f46; }
.island-btn-open { background-color: #3b82f6; color: #ffffff; }
.island-btn-open:active { background-color: #2563eb; }
</style>
