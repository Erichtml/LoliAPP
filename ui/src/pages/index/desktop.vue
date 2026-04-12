<template>
  <div class="wrapper">
    <slider class="desktop-slider" vertical="true" infinite="false" index="0" auto-play="false" scrollable="true" show-indicators="false">

      <!-- 第 1 页：应用列表 -->
      <div class="page">
        <scroller class="apps-h-scroller" scroll-direction="horizontal" show-scrollbar="false" over-scroll="160" over-fling="160">
          <div class="h-app-list">

            <!-- 系统信息卡片（移除更新按钮） -->
            <div class="sys-card">
              <div class="sys-inner">
                <text class="sys-logo">L</text>
                <text class="sys-title">LoliAPP</text>
                <text class="sys-version">v{{ appVersion }}</text>
                <text class="sys-hint">↑↓ 滑动切页</text>
              </div>
            </div>

            <div class="h-app-item" @click="openApp('qq')">
              <image class="app-icon" :src="require('./src/res/desktop/qq.png')" />
              <text class="app-label">笔上 QQ</text>
            </div>
            <div class="h-app-item" @click="openApp('claude')">
              <image class="app-icon" :src="require('./src/res/desktop/claude.png')" />
              <text class="app-label">Claude AI</text>
            </div>
            <div class="h-app-item" @click="openApp('music')">
              <image class="app-icon" :src="require('./src/res/desktop/music.png')" />
              <text class="app-label">音乐</text>
            </div>
            <div class="h-app-item" @click="openApp('bilibili')">
              <image class="app-icon" :src="require('./src/res/desktop/bili.png')" />
              <text class="app-label">笔上哔哩</text>
            </div>
            <div class="h-app-item" @click="openApp('fanqie')">
              <image class="app-icon" :src="require('./src/res/desktop/fanqie.png')" />
              <text class="app-label">番茄小说</text>
            </div>
            <div class="h-app-item" @click="openApp('camera')">
              <image class="app-icon" :src="require('./src/res/desktop/ios_camera.png')" />
              <text class="app-label">拍照</text>
            </div>
            <div class="h-app-item" @click="openApp('gallery')">
              <image class="app-icon" :src="require('./src/res/desktop/ios_photos.png')" />
              <text class="app-label">相册</text>
            </div>
            <div class="h-app-item" @click="openApp('files')">
              <image class="app-icon" :src="require('./src/res/desktop/files.png')" />
              <text class="app-label">文件管理</text>
            </div>
            <div class="h-app-item" @click="openApp('settings')">
              <image class="app-icon" :src="require('./src/res/desktop/settings.png')" />
              <text class="app-label">系统设置</text>
            </div>
            <div class="h-app-item" @click="openApp('terminal')">
              <image class="app-icon" :src="require('./src/res/desktop/refresh.png')" />
              <text class="app-label">终端</text>
            </div>

          </div>
        </scroller>
      </div>

      <!-- 第 2 页：消息 + 时钟 -->
      <div class="page">
        <div class="screen2-container">

          <!-- 左侧：消息列表 -->
          <div class="messages-section">
            <scroller class="msg-list" over-scroll="20" over-fling="20">
              <!-- 无消息时的占位 -->
              <div class="msg-empty" v-if="desktopMessages.length === 0">
                <text class="msg-empty-txt">暂无新消息</text>
              </div>
              <div
                class="msg-item"
                v-for="(msg, index) in desktopMessages"
                :key="index"
                @click="msg.route ? openApp(msg.route) : null"
              >
                <div class="msg-icon-box" v-if="!msg.avatarUrl" :style="{ backgroundColor: msg.color }">
                  <text class="msg-icon-txt">{{ msg.icon }}</text>
                </div>
                <image class="msg-avatar" v-if="msg.avatarUrl" :src="msg.avatarUrl"></image>
                <div class="msg-content">
                  <div class="msg-title-row">
                    <text class="msg-title">{{ msg.title }}</text>
                    <text class="msg-time">{{ msg.time }}</text>
                  </div>
                  <text class="msg-desc">{{ msg.desc }}</text>
                </div>
                <div class="msg-count-dot" v-if="msg.count && msg.count > 1">
                  <text class="msg-count-txt">{{ msg.count > 99 ? '99+' : msg.count }}</text>
                </div>
              </div>
            </scroller>
          </div>

          <!-- 右侧：时钟 -->
          <div class="clock-section">
            <div class="clock-widget">
              <text class="time-text">{{ time }}</text>
              <div class="date-row">
                <image v-if="qqBgRunning" class="qq-status-icon" :src="require('./src/res/desktop/qq.png')" @click="openApp('qq')" />
                <text class="date-text">{{ date }}</text>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- 第 3 页：音乐播控 -->
      <div class="page">
        <div class="media-card">
          <image class="bg-image" resize="cover" :src="nowPlaying.cover || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=1000&auto=format&fit=crop'" />
          <div class="bg-overlay"></div>
          <div class="media-content">

            <div class="media-left">
              <div class="info-area">
                <image class="cover" :src="nowPlaying.cover || 'https://img.icons8.com/color/96/music-record.png'" />
                <div class="text-area">
                  <text class="song-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
                  <text class="song-subtitle">{{ nowPlaying.singer_text || 'QQ音乐 · 桌面播控' }}</text>
                </div>
              </div>
              <div class="progress-area">
                <div class="progress-bar">
                  <div class="progress-current" :style="{ width: progressPercent + '%' }"></div>
                </div>
                <div class="time-text-box">
                  <text class="time-text-small">{{ formatMs(audioPosition) }}</text>
                  <text class="time-text-small">{{ formatMs(audioDuration) }}</text>
                </div>
              </div>
              <div class="control-area">
                <text class="btn-text" @click="togglePlayMode">{{ playModeText }}</text>
                <text class="btn-text" @click="playPrev">上一首</text>
                <text class="btn-play" @click="togglePlayPause">{{ audioPlaying ? '暂停' : '播放' }}</text>
                <text class="btn-text" @click="playNext">下一首</text>
                <text class="btn-text" @click="showQueue = true">列表</text>
              </div>
            </div>

            <div class="media-right">
              <div v-if="parsedLyrics.length === 0" class="lyric-mask empty-lyric">
                <text class="lyric-line">上下滑动切换页面</text>
                <text class="lyric-line lyric-active" :style="statusStyle">{{ statusText }}</text>
                <text class="lyric-line">桌面后台播放已就绪</text>
              </div>
              <div v-else class="lyric-mask">
                <div class="lyric-wrapper" :style="lyricTransform">
                  <text
                    v-for="(line, index) in parsedLyrics"
                    :key="index"
                    class="lyric-line"
                    :class="[index === currentLyricIndex ? 'lyric-active' : '']"
                  >{{ line.text || ' ' }}</text>
                </div>
              </div>
            </div>

          </div>

          <!-- 播放队列弹窗 -->
          <div v-if="showQueue" class="queue-overlay" @click="showQueue = false">
            <div class="queue-panel" @click.stop="">
              <div class="queue-header">
                <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
                <text class="queue-clear" @click="playQueue = []; showQueue = false">清空</text>
              </div>
              <scroller class="queue-scroll">
                <div v-if="playQueue.length === 0" class="empty-state">
                  <text class="empty-txt">队列为空，请去音乐 App 添加</text>
                </div>
                <div
                  v-for="(qs, qi) in playQueue"
                  :key="'q' + qi"
                  class="queue-item"
                  @click="jumpToQueue(qi)"
                >
                  <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#38bdf8', fontWeight: 'bold' } : {}">
                    {{ qs.title }} - {{ qs.singer_text }}
                  </text>
                </div>
              </scroller>
            </div>
          </div>

        </div>
      </div>

    </slider>
  </div>
</template>

<script>
import { musicMixin } from '../../res/music.js';
import { qqBgMixin } from '../../res/qqbot.js';
import { nowVersion } from '../../res/version.js';

export default {
  name: 'desktop',
  mixins: [musicMixin, qqBgMixin],

  data() {
    return {
      appVersion: nowVersion || '1.0.0',
      desktopMessages: [],
      time: '12:00',
      date: '10月24日 周四',
      timer: null,
      Shell: null
    };
  },

  computed: {
    qqBgRunning() {
      return this.qqBgEnabled === true && this.qqBgConnected === true;
    }
  },

  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
  },

  mounted() {
    var self = this;
    this.$nextTick(function() {
      var M = null;
      try { M = require('bridge'); } catch(e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      self.initDesktop(M);
    });
  },

  beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
  },

  methods: {
    updateTime() {
      var now = new Date();
      this.time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      this.date = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + weekDays[now.getDay()];
    },

    openApp(type) {
      var routes = {
        'files':    'tools_files',
        'qq':       'apps_qqbot',
        'claude':   'apps_chats',
        'music':    'apps_music',
        'bilibili': 'apps_bilis',
        'fanqie':   'apps_fanqie',
        'camera':   'tools_camera',
        'gallery':  'tools_gallery',
        'settings': 'tools_settings',
        'terminal': 'tools_terminal'
      };
      if (routes[type] && typeof $falcon !== 'undefined') {
        if (type === 'qq' && this.clearQQDesktopMessages) {
          this.clearQQDesktopMessages();
        }
        $falcon.navTo(routes[type], { from: 'desktop' });
      }
    },

    initDesktop(M) {
      if (this.initBridge) {
        this.initBridge(M);
      }
      if (typeof $falcon !== 'undefined') {
        $falcon.on('music_command', this.handleMusicCommand);
      }
      if (M) {
        var actualM = M.default ? M.default : M;
        if (actualM.Shell) this.Shell = actualM.Shell;
        else if (M.Shell) this.Shell = M.Shell;
      }
      if (this.initQQBackground) {
        this.initQQBackground(M);
      }
      // 不进行任何自动更新检查
    }
  }
}
</script>

<style scoped>
.wrapper { background-color: #000000; width: 640px; height: 260px; position: relative; }
.desktop-slider { width: 640px; height: 260px; }
.page { width: 640px; height: 260px; justify-content: center; align-items: center; }

/* ===== 第1页：应用列表 ===== */
.apps-h-scroller { width: 640px; height: 260px; flex-direction: row; }
.h-app-list { flex-direction: row; align-items: center; height: 260px; padding-left: 12px; padding-right: 12px; }

/* 系统信息卡片 */
.sys-card {
  width: 120px;
  height: 200px;
  margin-right: 20px;
  background-color: #5b21b6;
  border-radius: 24px;
  padding: 4px;
}
.sys-inner {
  flex: 1;
  justify-content: center;
  align-items: center;
  padding: 14px 10px;
}
.sys-logo {
  color: #ffffff;
  font-size: 36px;
  font-weight: bold;
  margin-bottom: 6px;
}
.sys-title {
  color: #ffffff;
  font-size: 15px;
  font-weight: bold;
  margin-bottom: 4px;
}
.sys-version {
  color: rgba(255,255,255,0.65);
  font-size: 11px;
  margin-bottom: 14px;
}
.sys-hint {
  color: rgba(255,255,255,0.5);
  font-size: 10px;
  text-align: center;
}

/* 应用图标 */
.h-app-item {
  width: 96px;
  height: 200px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
}
.h-app-item:active { opacity: 0.65; }
.app-icon { width: 72px; height: 72px; margin-bottom: 10px; border-radius: 18px; }
.app-label { color: #e2e8f0; font-size: 12px; text-align: center; }

/* ===== 第2页：消息+时钟 ===== */
.screen2-container { flex-direction: row; width: 640px; height: 260px; }

.messages-section {
  width: 410px;
  height: 260px;
  padding-top: 12px;
  padding-left: 12px;
  padding-bottom: 12px;
  padding-right: 8px;
}
.msg-list { width: 390px; height: 236px; }

.msg-empty {
  flex: 1;
  justify-content: center;
  align-items: center;
  padding-top: 80px;
}
.msg-empty-txt { color: #475569; font-size: 13px; }

.msg-item {
  flex-direction: row;
  align-items: center;
  padding-top: 9px;
  padding-bottom: 9px;
  padding-left: 12px;
  padding-right: 12px;
  background-color: #ffffff;
  border-radius: 18px;
  margin-bottom: 7px;
}
.msg-item:active { opacity: 0.7; }

.msg-icon-box {
  width: 38px;
  height: 38px;
  border-radius: 19px;
  justify-content: center;
  align-items: center;
  margin-right: 10px;
}
.msg-icon-txt { font-size: 16px; }
.msg-content { flex: 1; }
.msg-title-row {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 3px;
}
.msg-title { color: #1e293b; font-size: 14px; font-weight: bold; }
.msg-time { color: #94a3b8; font-size: 11px; }
.msg-desc { color: #64748b; font-size: 12px; }
.msg-avatar { width: 38px; height: 38px; border-radius: 19px; margin-right: 10px; background-color: #e5e5e7; }
.msg-count-dot {
  min-width: 20px;
  height: 20px;
  border-radius: 10px;
  background-color: #ef4444;
  justify-content: center;
  align-items: center;
  padding-left: 5px;
  padding-right: 5px;
  margin-left: 6px;
}
.msg-count-txt { color: #ffffff; font-size: 10px; font-weight: bold; }

/* 时钟 */
.clock-section {
  width: 230px;
  height: 260px;
  justify-content: center;
  align-items: center;
  padding-right: 18px;
}
.clock-widget { align-items: flex-end; width: 100%; }
.time-text { color: #ddd6fe; font-size: 52px; font-weight: 200; line-height: 58px; text-align: right; }
.date-row { flex-direction: row; align-items: center; justify-content: flex-end; margin-top: 8px; }
.qq-status-icon { width: 18px; height: 18px; border-radius: 5px; margin-right: 6px; }
.qq-status-icon:active { opacity: 0.6; }
.date-text { color: #64748b; font-size: 13px; text-align: right; }

/* ===== 第3页：音乐播控 ===== */
.media-card { width: 640px; height: 260px; background-color: #080810; position: relative; overflow: hidden; }
.bg-image { position: absolute; top: 0; left: 0; width: 640px; height: 260px; opacity: 0.4; }
.bg-overlay { position: absolute; top: 0; left: 0; width: 640px; height: 260px; background-color: rgba(0,0,0,0.78); }
.media-content {
  flex: 1;
  flex-direction: row;
  padding-top: 22px;
  padding-bottom: 22px;
  padding-left: 28px;
  padding-right: 28px;
}
.media-left {
  flex: 1.2;
  flex-direction: column;
  justify-content: space-between;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.08);
  border-right-style: solid;
  padding-right: 22px;
}
.info-area { flex-direction: row; align-items: center; }
.cover { width: 70px; height: 70px; border-radius: 16px; margin-right: 14px; background-color: #1a1a2e; }
.text-area { flex: 1; }
.song-title { color: #f8fafc; font-size: 17px; font-weight: bold; }
.song-subtitle { color: #64748b; font-size: 12px; margin-top: 5px; }

.progress-area { margin-top: 8px; }
.progress-bar { height: 4px; background-color: rgba(255,255,255,0.1); border-radius: 2px; }
.progress-current { height: 4px; background-color: #818cf8; border-radius: 2px; }
.time-text-box { flex-direction: row; justify-content: space-between; margin-top: 5px; }
.time-text-small { color: #475569; font-size: 11px; }

.control-area { flex-direction: row; justify-content: space-between; align-items: center; }
.btn-text { color: #94a3b8; font-size: 14px; }
.btn-play { color: #818cf8; font-size: 18px; font-weight: bold; }
.btn-text:active { opacity: 0.5; }
.btn-play:active { opacity: 0.5; }

.media-right { flex: 1; padding-left: 16px; padding-right: 8px; justify-content: center; align-items: center; }
.lyric-mask { width: 100%; height: 160px; overflow: hidden; position: relative; }
.empty-lyric { justify-content: center; align-items: center; }
.lyric-wrapper {
  width: 100%;
  position: absolute;
  top: 64px;
  transition-property: transform;
  transition-duration: 0.4s;
  transition-timing-function: ease-in-out;
}
.lyric-line { width: 100%; height: 32px; line-height: 32px; text-align: center; color: rgba(255,255,255,0.28); font-size: 13px; }
.lyric-active { color: #f8fafc; font-size: 15px; font-weight: bold; }

/* 播放队列 */
.queue-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0,0,0,0.6);
  justify-content: center;
  align-items: center;
}
.queue-panel {
  width: 380px;
  height: 190px;
  background-color: #13131f;
  border-radius: 20px;
  padding: 16px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
  border-style: solid;
}
.queue-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255,255,255,0.08);
  border-bottom-style: solid;
  padding-bottom: 10px;
}
.queue-title { color: #ffffff; font-size: 14px; font-weight: bold; }
.queue-clear { color: #6b7280; font-size: 12px; }
.queue-scroll { width: 352px; height: 128px; }
.queue-item { padding-top: 9px; padding-bottom: 9px; padding-left: 10px; padding-right: 10px; border-radius: 10px; margin-bottom: 3px; }
.queue-item:active { background-color: #1e1e2e; }
.queue-item-txt { color: #8E8E93; font-size: 12px; }
.empty-state { align-items: center; justify-content: center; padding-top: 36px; }
.empty-txt { color: #64748b; font-size: 13px; }
</style>
